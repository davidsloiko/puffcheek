import { Buffer } from "node:buffer";

const shown = "KEY_HIDDEN";

export const formsOf = (key: string) => {
	const inBase64 = [0, 1, 2].map((before) => {
		const bytes = Buffer.concat([Buffer.alloc(before), Buffer.from(key)]);
		return bytes
			.toString("base64")
			.slice(Math.ceil((before * 8) / 6), Math.floor((bytes.length * 8) / 6));
	});
	return [
		...new Set([
			key,
			encodeURIComponent(key),
			JSON.stringify(key).slice(1, -1),
			...inBase64,
		]),
	].filter(({ length }) => length >= 8);
};

const anyOf = (forms: string[]) =>
	new RegExp(
		[...forms]
			.sort((one, two) => two.length - one.length)
			.map((form) => form.replace(/[\\^$.*+?()[\]{}|/-]/g, "\\$&"))
			.join("|"),
		"g",
	);

export const hideIn = (headers: Headers, forms: string[]) => {
	const pattern = anyOf(forms);
	for (const [header, value] of [...headers]) {
		const clean = value.replace(pattern, shown);
		if (clean !== value) headers.set(header, clean);
	}
};

export const hiding = (forms: string[]) => {
	const secrets = forms.map((form) => Buffer.from(form));
	const pattern = anyOf(secrets.map((secret) => secret.toString("latin1")));
	const longest = Math.max(...secrets.map(({ length }) => length));
	const mayGoOn = (end: Buffer) =>
		secrets.some((secret) => secret.subarray(0, end.length).equals(end));
	let held = Buffer.alloc(0);
	return new TransformStream<Uint8Array, Uint8Array>({
		transform(chunk, out) {
			let rest = Buffer.concat([held, chunk]);
			if (secrets.some((secret) => rest.includes(secret)))
				rest = Buffer.from(
					rest.toString("latin1").replace(pattern, shown),
					"latin1",
				);
			let ready = Math.max(0, rest.length - longest + 1);
			while (ready < rest.length && !mayGoOn(rest.subarray(ready))) ready++;
			if (ready) out.enqueue(new Uint8Array(rest.subarray(0, ready)));
			held = Buffer.from(rest.subarray(ready));
		},
		flush(out) {
			if (held.length) out.enqueue(new Uint8Array(held));
		},
	});
};
