import { expect, test } from "bun:test";
import { formsOf, hiding } from "./hiding.ts";

test("a key in the answer is hidden in every usual form, however it's split up", async () => {
	const key = 'ab"c+d/ef=12345';
	const forms = [
		key,
		encodeURIComponent(key),
		JSON.stringify(key).slice(1, -1),
		btoa(key),
		btoa(`${key}:`),
		btoa(`api:${key}`),
		btoa(`user:${key}`),
		btoa(`x-key:${key}:x`),
	];
	const text = `start ${forms.join(" and ")} end ab"c+d`;
	const visible = [
		key,
		encodeURIComponent(key),
		JSON.stringify(key).slice(1, -1),
	];
	const middle = btoa(key).slice(4, 16);
	for (let size = 1; size <= 60; size++) {
		const parts = new ReadableStream<Uint8Array>({
			start(out) {
				for (let at = 0; at < text.length; at += size)
					out.enqueue(new TextEncoder().encode(text.slice(at, at + size)));
				out.close();
			},
		});
		const clean = await new Response(
			parts.pipeThrough(hiding(formsOf(key))),
		).text();
		expect(clean.match(/KEY_HIDDEN/g)).toHaveLength(forms.length);
		for (const form of [...visible, middle]) expect(clean).not.toInclude(form);
		expect(clean).toStartWith("start KEY_HIDDEN and");
		expect(clean).toEndWith('end ab"c+d');
	}
});
