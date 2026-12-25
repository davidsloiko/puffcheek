import { brand } from "./tools.js";
import { makeKey } from "./vault.js";

const input = new TextEncoder().encode("log in");
const random = (length) => crypto.getRandomValues(new Uint8Array(length));
const prfOf = (credential) => credential.getClientExtensionResults().prf;
const loginFrom = (secret) => makeKey("passkey", new Uint8Array(secret));

const ask = (id) =>
	navigator.credentials.get({
		publicKey: {
			challenge: random(32),
			rpId: location.hostname,
			userVerification: "required",
			allowCredentials: id ? [{ type: "public-key", id }] : [],
			extensions: { prf: { eval: { first: input } } },
		},
	});

const refuse = (message) => Object.assign(new Error(message), { clear: true });

const tried = async (attempt) => {
	try {
		return await attempt();
	} catch (error) {
		if (error.clear) throw error;
		throw new Error(
			error.name === "NotAllowedError"
				? "Your device didn't confirm the passkey"
				: "Your browser couldn't use a passkey",
		);
	}
};

const able = (async () => {
	if (!window.PublicKeyCredential) return false;
	const can = await PublicKeyCredential.getClientCapabilities?.().catch(
		() => undefined,
	);
	return can?.["extension:prf"] !== false;
})();

const check = async () => {
	if (!(await able))
		throw refuse("This browser can't use passkeys here. Use a password.");
};

const forget = (credentialId) =>
	PublicKeyCredential.signalUnknownCredential?.({
		rpId: location.hostname,
		credentialId,
	}).catch(() => {});

export const readPasskey = () =>
	tried(async () => {
		await check();
		const found = await ask();
		const secret = prfOf(found)?.results?.first;
		if (!secret) throw refuse("That passkey can't log you in here");
		return { login: loginFrom(secret), forget: () => forget(found.id) };
	});

export const createPasskey = () =>
	tried(async () => {
		await check();
		const name = `${brand} ${new Date().toLocaleDateString("en-GB")}`;
		const made = await navigator.credentials.create({
			publicKey: {
				challenge: random(32),
				rp: { id: location.hostname, name: brand },
				user: { id: random(16), name, displayName: name },
				pubKeyCredParams: [
					{ type: "public-key", alg: -7 },
					{ type: "public-key", alg: -257 },
				],
				authenticatorSelection: {
					residentKey: "required",
					requireResidentKey: true,
					userVerification: "required",
				},
				extensions: { prf: { eval: { first: input } } },
			},
		});
		const given = prfOf(made);
		const secret =
			given?.results?.first ??
			(given?.enabled && prfOf(await ask(made.rawId))?.results?.first);
		if (secret) return loginFrom(secret);
		await forget(made.id);
		throw refuse(
			"That passkey can't lock your keys. Try another, or use a password.",
		);
	});
