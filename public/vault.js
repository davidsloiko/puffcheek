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

export const readKey = async (key) => {
	const secret = await crypto.subtle.importKey(
		"raw",
		bytes(key),
		"HKDF",
		false,
		["deriveBits", "deriveKey"],
	);
	const part = (info) => ({
		name: "HKDF",
		hash: "SHA-256",
		salt: new Uint8Array(),
		info: bytes(info),
	});
	return {
		id: pack(await crypto.subtle.deriveBits(part("id"), secret, 256)),
		lock: await crypto.subtle.deriveKey(
			part("lock"),
			secret,
			{ name: "AES-GCM", length: 256 },
			false,
			["encrypt", "decrypt"],
		),
	};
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

const lockOf = (vault) =>
	crypto.subtle.importKey("raw", vault, "AES-GCM", false, [
		"encrypt",
		"decrypt",
	]);

export const makeVault = () => crypto.getRandomValues(new Uint8Array(32));

export const sealVault = (lock, vault) => seal(lock, "vault", vault);

export const openVault = (lock, stored) => open(lock, "vault", stored);

export const sealClaim = (lock, key) => seal(lock, "claim", bytes(key));

export const openClaim = async (lock, stored) =>
	new TextDecoder().decode(await open(lock, "claim", stored));

export const sealText = async (vault, label, text) =>
	seal(await lockOf(vault), label, bytes(text));

export const openText = async (vault, label, stored) =>
	new TextDecoder().decode(await open(await lockOf(vault), label, stored));

export const sealKey = (vault, service, key) =>
	sealText(vault, `key for ${service}`, key);

export const openKey = (vault, service, stored) =>
	openText(vault, `key for ${service}`, stored);
