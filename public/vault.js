const bytes = (text) => new TextEncoder().encode(text);

export const pack = (data) =>
	btoa(String.fromCharCode(...new Uint8Array(data)))
		.replaceAll("+", "-")
		.replaceAll("/", "_")
		.replaceAll("=", "");

export const unpack = (text) =>
	Uint8Array.from(
		atob(text.replaceAll("-", "+").replaceAll("_", "/")),
		(letter) => letter.charCodeAt(0),
	);

export const loginShape = /puffcheek_(?:passkey|password)_[\w-]{43}/;

export const keyShape = /puffcheek_key_[\w-]{43}/;

export const makeKey = (
	kind,
	random = crypto.getRandomValues(new Uint8Array(32)),
) => `puffcheek_${kind}_${pack(random)}`;

const derive = async (secret) => {
	const from = await crypto.subtle.importKey("raw", secret, "HKDF", false, [
		"deriveBits",
	]);
	return async (info) =>
		new Uint8Array(
			await crypto.subtle.deriveBits(
				{
					name: "HKDF",
					hash: "SHA-256",
					salt: new Uint8Array(),
					info: bytes(info),
				},
				from,
				256,
			),
		);
};

const lockOf = (secret) =>
	crypto.subtle.importKey("raw", secret, "AES-GCM", false, [
		"encrypt",
		"decrypt",
	]);

export const readKey = async (key) => {
	const part = await derive(bytes(key));
	return { id: pack(await part("id")), lock: await lockOf(await part("lock")) };
};

const seal = async (lock, label, data) => {
	const iv = crypto.getRandomValues(new Uint8Array(12));
	const sealed = await crypto.subtle.encrypt(
		{ name: "AES-GCM", iv, additionalData: bytes(label) },
		lock,
		data,
	);
	return pack([...iv, ...new Uint8Array(sealed)]);
};

const open = async (lock, label, stored) => {
	const sealed = unpack(stored);
	return new Uint8Array(
		await crypto.subtle.decrypt(
			{
				name: "AES-GCM",
				iv: sealed.slice(0, 12),
				additionalData: bytes(label),
			},
			lock,
			sealed.slice(12),
		),
	);
};

export const makeVault = () => crypto.getRandomValues(new Uint8Array(32));

export const sealVault = (lock, vault) => seal(lock, "vault", vault);

export const openVault = (lock, stored) => open(lock, "vault", stored);

export const sealClaim = (lock, key) => seal(lock, "claim", bytes(key));

export const openClaim = async (lock, stored) =>
	new TextDecoder().decode(await open(lock, "claim", stored));

export const partOf = async (vault, label) => (await derive(vault))(label);

export const openPart = async (part, label, stored) =>
	new TextDecoder().decode(await open(await lockOf(part), label, stored));

export const sealText = async (vault, label, text) =>
	seal(await lockOf(await partOf(vault, label)), label, bytes(text));

export const openText = async (vault, label, stored) =>
	openPart(await partOf(vault, label), label, stored);

export const keyLabel = (service) => `key for ${service}`;
