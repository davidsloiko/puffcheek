import { Buffer } from "node:buffer";
import { createHash } from "node:crypto";
import type { Api } from "./apis.ts";
import { exampleOf, queryOf } from "./catalog.ts";
import { problem } from "./environment.ts";
import { name, site } from "./site.ts";

export const partsOf = (api: Api, key: string) => {
	if (!api.pair) return [key];
	const [first = "", ...rest] = key.split(":");
	return [first, rest.join(":")];
};

export const headersFor = (api: Api, [first = "", second = ""]: string[]) => {
	if (api.id === "podcast-index") {
		const date = String(Math.floor(Date.now() / 1000));
		return {
			"X-Auth-Key": first,
			"X-Auth-Date": date,
			Authorization: createHash("sha1")
				.update(first + second + date)
				.digest("hex"),
		};
	}
	const headers: Record<string, string> = {};
	for (const line of [api.header, api.second]) {
		const [, header, basic, value] =
			line?.match(/^([\w-]+): (Basic )?(.+)$/) ?? [];
		if (!header || !value) continue;
		const filled = value
			.replace("$KEY_2", () => second)
			.replace("$KEY", () => first);
		headers[header] = basic
			? `Basic ${Buffer.from(filled).toString("base64")}`
			: filled;
	}
	return headers;
};

export type Sent = {
	api: Api;
	host: string;
	path: string;
	asked: string[];
	method: string;
	headers: Headers;
	body?: RequestInit["body"];
};

export const send = async (sent: Sent, key = "") => {
	const { api, host, path, method, body } = sent;
	const headers = new Headers(sent.headers);
	const query = queryOf(api);
	let asked = sent.asked;
	if (key) {
		for (const header of ["range", "if-range"]) headers.delete(header);
		headers.set("Accept-Encoding", "gzip");
		const filled = Object.entries(headersFor(api, partsOf(api, key)));
		for (const [header, value] of filled) headers.set(header, value);
		if (query)
			asked = [
				...asked.filter((part) => part.split("=")[0] !== query),
				`${query}=${encodeURIComponent(key)}`,
			];
	}
	const target = `https://${host}${path}${asked.length ? `?${asked.join("&")}` : ""}`;
	const response = await fetch(target, {
		method,
		headers,
		body,
		redirect: "manual",
		cache: "no-store",
	}).catch(() => problem(502, `${host} couldn't be reached.`));
	return { response, target, key };
};

export const ourName = `${name}/1.0 (+${site})`;

export const tryKey = async (api: Api, key: string) => {
	const { check = api.body ? { call: api.call, body: "{}" } : undefined } =
		api.lend ?? {};
	const { host, pathname, search } = new URL(
		`https://${check?.call ?? exampleOf(api)}`,
	);
	const { response } = await send(
		{
			api,
			host,
			path: pathname,
			asked: search ? search.slice(1).split("&") : [],
			method: check?.body ? "POST" : "GET",
			headers: new Headers({
				Accept: api.accept ?? "application/json",
				"User-Agent": ourName,
				...(check?.body && { "Content-Type": "application/json" }),
			}),
			body: check?.body,
		},
		key,
	);
	const text = await response.text().catch(() => "");
	const { ok, status } = response;
	const busy = status === 429 || status >= 500;
	const wrong =
		[401, 402, 403].includes(status) || api.lend?.refused?.test(text);
	const accepted = check ? !busy && !wrong : ok;
	return { ok: accepted, busy };
};
