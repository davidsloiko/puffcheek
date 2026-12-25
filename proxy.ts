import { Buffer } from "node:buffer";
import { type Api, apis, holderOf, onlyReads, queryOf } from "./apis.ts";
import { borrow, missingKey } from "./borrow.ts";
import { noteCall } from "./calls.ts";
import {
	type Context,
	type Environment,
	problem,
	rows,
} from "./environment.ts";
import {
	keyShape,
	loginShape,
	openKey,
	openVault,
	readKey,
} from "./public/vault.js";
import { headersFor, ourName, partsOf, type Sent, send } from "./send.ts";
import { canShare, offeredTo } from "./shares.ts";
import { name, site } from "./site.ts";

const aboutTheCaller =
	/^(cf-|sec-|x-forwarded-|x-real-ip$|host$|cookie$|referer$)/;

const unnamed =
	/^($|curl|wget|python|node|undici|axios|got|deno|bun|go-http|java|okhttp|ruby|php|libwww)/i;

const aboutOurSite = [
	"alt-svc",
	"clear-site-data",
	"nel",
	"report-to",
	"service-worker-allowed",
	"set-cookie",
	"strict-transport-security",
];

export const within = (hosts: string[], address: string) =>
	hosts.some((host) =>
		address.startsWith(host.includes("/") ? host : `${host}/`),
	);

const decoded = (header: string) => {
	const basic = header.match(/^Basic +(\S+)$/i)?.[1];
	return basic ? Buffer.from(basic, "base64").toString() : header;
};

export const formsOf = (key: string) => {
	const inBase64 = [0, 1, 2].map((before) =>
		Buffer.concat([Buffer.alloc(before), Buffer.from(key)])
			.toString("base64")
			.slice(
				Math.ceil((before * 8) / 6),
				Math.floor(((before + key.length) * 8) / 6),
			),
	);
	return [
		...new Set([
			key,
			encodeURIComponent(key),
			JSON.stringify(key).slice(1, -1),
			...inBase64,
		]),
	].filter(({ length }) => length >= 8);
};

const shown = Buffer.from("KEY_HIDDEN");

export const hiding = (forms: string[]) => {
	const hidden = forms.map((form) => Buffer.from(form));
	const longest = Math.max(...hidden.map(({ length }) => length));
	let held = Buffer.alloc(0);
	return new TransformStream<Uint8Array, Uint8Array>({
		transform(chunk, out) {
			let rest = Buffer.concat([held, chunk]);
			const send = (part: Buffer) => {
				if (part.length) out.enqueue(new Uint8Array(part));
			};
			for (;;) {
				const [found] = hidden
					.map((form) => ({ at: rest.indexOf(form), length: form.length }))
					.filter(({ at }) => at >= 0)
					.sort((one, two) => one.at - two.at || two.length - one.length);
				if (!found) break;
				send(rest.subarray(0, found.at));
				send(shown);
				rest = rest.subarray(found.at + found.length);
			}
			let holding = Math.min(longest - 1, rest.length);
			const mayGoOn = () => {
				const end = rest.subarray(rest.length - holding);
				return hidden.some((form) => form.subarray(0, holding).equals(end));
			};
			while (holding && !mayGoOn()) holding--;
			send(rest.subarray(0, rest.length - holding));
			held = Buffer.from(rest.subarray(rest.length - holding));
		},
		flush(out) {
			if (held.length) out.enqueue(new Uint8Array(held));
		},
	});
};

const unlock = async (env: Environment, api: Api, token: string) => {
	const service = holderOf(api);
	const { id, lock } = await readKey(token);
	const [holder] = await rows<{
		account: string;
		vault: string;
		sealed: string | null;
		borrows: string | null;
		most: number;
		changes: number;
	}>(
		env,
		"SELECT tokens.account, tokens.vault, keys.sealed, borrows.service AS borrows, borrows.most, tokens.changes FROM tokens LEFT JOIN keys ON keys.account = tokens.account AND keys.service = ?1 LEFT JOIN borrows ON borrows.account = tokens.account AND borrows.service = ?1 WHERE tokens.id = ?2",
		service,
		id,
	);
	if (!holder) return undefined;
	const key =
		holder.sealed &&
		(await openKey(
			await openVault(lock, holder.vault),
			service,
			holder.sealed,
		));
	return {
		id,
		account: holder.account,
		key,
		borrows: canShare(env) && Boolean(holder.borrows),
		most: holder.most,
		changes: Boolean(holder.changes),
	};
};

const headersFrom = (request: Request) => {
	const headers = new Headers(request.headers);
	for (const header of [...headers.keys()])
		if (aboutTheCaller.test(header)) headers.delete(header);
	if (unnamed.test(headers.get("user-agent") ?? ""))
		headers.set("User-Agent", ourName);
	return headers;
};

const cleaned = (answer: Headers, forms: string[]) => {
	for (const [header, value] of [...answer]) {
		let clean = value;
		for (const form of forms)
			clean = clean.replaceAll(form, () => shown.toString());
		if (clean !== value) answer.set(header, clean);
	}
	answer.delete("content-length");
};

const passBack = (
	{ response, target, key }: Awaited<ReturnType<typeof send>>,
	api: Api,
	url: URL,
	token: string | undefined,
	plain: boolean,
) => {
	const headers = new Headers(response.headers);
	for (const header of aboutOurSite) headers.delete(header);
	const location = headers.get("location");
	if (location) {
		const next = new URL(location, target);
		if (within(api.hosts, next.host + next.pathname)) {
			const query = queryOf(api);
			const kept = next.search
				.slice(1)
				.split("&")
				.map((part) =>
					key && part.split("=")[0] === query ? `${query}=${token}` : part,
				);
			next.search = kept.join("&");
			next.pathname = `/${next.host}${next.pathname}`;
			next.host = url.host;
			next.protocol = url.protocol;
		}
		headers.set("location", next.href);
	}
	headers.set("Content-Security-Policy", "sandbox");
	headers.set("X-Content-Type-Options", "nosniff");
	if (plain) headers.set("Content-Type", "text/plain; charset=utf-8");
	const { status, statusText, body } = response;
	const forms = key ? partsOf(api, key).flatMap(formsOf) : [];
	if (!forms.length) return new Response(body, { status, statusText, headers });
	cleaned(headers, forms);
	const hidden = body?.pipeThrough(hiding(forms)) ?? null;
	return new Response(hidden, { status, statusText, headers });
};

export const call = async (
	request: Request,
	url: URL,
	env: Environment,
	context: Context,
) => {
	const given = url.pathname.split("/")[1] ?? "";
	const host = given.toLowerCase();
	const path = url.pathname.slice(given.length + 1) || "/";
	const api = apis.find((api) => within(api.hosts, host + path));
	if (!api)
		return problem(
			404,
			`${host}${path} isn't one of our APIs. See ${site}/llms.txt for what is.`,
		);

	const headers = headersFrom(request);
	const query = queryOf(api);
	const inQuery = (part: string) => part.split("=")[0] === query;
	let asked = url.search ? url.search.slice(1).split("&") : [];

	const everything = () => [
		...[...headers.values()].map(decoded),
		path,
		...asked,
	];
	if (everything().some((text) => loginShape.test(text)))
		return problem(
			400,
			`That's what you log in to ${name} with, and it should stay private. Use a key from ${site}/account instead. It starts with puffcheek_key_.`,
		);
	const token = everything()
		.map((text) => text.match(keyShape)?.[0])
		.find(Boolean);
	const usesKey = api.key && !within(api.open ?? [], host + path);
	const needsKey = usesKey && api.key === "required";
	if (!token && needsKey)
		return problem(
			401,
			`${api.name} needs a ${name} key. Make one at ${site}/account, and send it as "Authorization: Bearer".`,
		);

	if (token) {
		const ours = ["Authorization", ...Object.keys(headersFor(api, []))];
		for (const header of ours)
			if (decoded(headers.get(header) ?? "").includes(token))
				headers.delete(header);
		asked = asked.filter((part) => !(inQuery(part) && part.includes(token)));
		if (everything().some((text) => text.includes(token)))
			return problem(
				400,
				`Send the ${name} key as "Authorization: Bearer" and nowhere else in the call.`,
			);
	}
	const holder = token ? await unlock(env, api, token) : undefined;
	if (token && !holder)
		return problem(
			401,
			`That ${name} key doesn't work. It may have been revoked. Make a new one at ${site}/account.`,
		);
	const sent: Sent = {
		api,
		host,
		path,
		asked,
		method: request.method,
		headers,
		body: request.body,
	};
	const own = holder && usesKey ? holder.key : undefined;
	const careful = own && !holder?.changes;
	if (careful)
		for (const header of [...headers.keys()])
			if (/^x-(http-)?method/.test(header)) headers.delete(header);
	if (careful && !onlyReads(api, `${request.method} ${host}${path}`))
		return problem(
			403,
			`This key can only read from ${api.name}. To let it change things there, edit the key at ${site}/account.`,
		);
	const borrowing =
		needsKey && !own && holder?.borrows
			? borrow(env, holder, sent)
			: Promise.resolve(undefined);
	context.waitUntil(borrowing.catch(() => {}));
	const lent = await borrowing;
	if (lent?.refused) return lent.refused;
	if (needsKey && !own && !lent) {
		const offered = holder ? await offeredTo(env, holder.account) : [];
		return missingKey(api, {
			asked: Boolean(holder?.borrows),
			offered: offered.some(({ service }) => service === holderOf(api)),
		});
	}

	const answer = lent?.answer ?? (await send(sent, own || undefined));
	const { status } = answer.response;
	if (holder)
		context.waitUntil(noteCall(env, api.id, status, holder, lent?.micros ?? 0));
	const plain = request.headers.get("sec-fetch-mode") === "navigate";
	return passBack(answer, api, url, token, plain);
};
