import { Buffer } from "node:buffer";
import type { Api } from "./apis.ts";
import { borrow } from "./borrow.ts";
import { noteCall } from "./calls.ts";
import { apiAt, holderOf, onlyReads, queryOf, within } from "./catalog.ts";
import {
	type Context,
	type Environment,
	problem,
	rows,
} from "./environment.ts";
import { formsOf, hideIn, hiding } from "./hiding.ts";
import {
	keyLabel,
	keyShape,
	loginShape,
	openText,
	openVault,
	readKey,
} from "./public/vault.js";
import { headersFor, ourName, partsOf, type Sent, send } from "./send.ts";
import { canShare, isOffered } from "./shares.ts";
import { homeOf, name } from "./site.ts";

const aboutTheCaller =
	/^(cf-|sec-|x-forwarded-|x-real-ip$|true-client-ip$|forwarded$|host$|cookie$|referer$)/;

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

const headersFrom = (request: Request) => {
	const headers = new Headers(request.headers);
	for (const header of [...headers.keys()])
		if (aboutTheCaller.test(header)) headers.delete(header);
	if (unnamed.test(headers.get("user-agent") ?? ""))
		headers.set("User-Agent", ourName);
	return headers;
};

const decoded = (header: string) => {
	const basic = header.match(/^Basic +(\S+)$/i)?.[1];
	return basic ? Buffer.from(basic, "base64").toString() : header;
};

const nameOf = (part: string) => part.split("=")[0];

const takeToken = (
	sent: Sent,
	home: string,
): { token?: string; refused?: Response } => {
	const { api, headers, path } = sent;
	const texts = () => [
		...[...headers.values()].map(decoded),
		path,
		...sent.asked,
	];
	if (texts().some((text) => loginShape.test(text)))
		return {
			refused: problem(
				400,
				`That's what you log in to ${name} with, and it should stay private. Use a key from ${home}/account instead. It starts with puffcheek_key_.`,
			),
		};
	const token = texts()
		.map((text) => text.match(keyShape)?.[0])
		.find(Boolean);
	if (!token) return {};
	for (const header of ["Authorization", ...Object.keys(headersFor(api, []))])
		if (decoded(headers.get(header) ?? "").includes(token))
			headers.delete(header);
	const query = queryOf(api);
	sent.asked = sent.asked.filter(
		(part) => nameOf(part) !== query || !part.includes(token),
	);
	if (texts().some((text) => text.includes(token)))
		return {
			refused: problem(
				400,
				`Send the ${name} key as "Authorization: Bearer" and nowhere else in the call.`,
			),
		};
	return { token };
};

const unlock = async (env: Environment, token: string, service: string) => {
	const { id, lock } = await readKey(token);
	const [holder] = await rows<{
		account: string;
		vault: string;
		changes: number;
		sealed: string | null;
		most: number | null;
	}>(
		env,
		`SELECT tokens.account, tokens.vault, tokens.changes, keys.sealed, borrows.most FROM tokens
		LEFT JOIN keys ON keys.account = tokens.account AND keys.service = ?1
		LEFT JOIN borrows ON borrows.account = tokens.account AND borrows.service = ?1
		WHERE tokens.id = ?2`,
		service,
		id,
	);
	if (!holder) return undefined;
	const { account, vault, changes, sealed, most } = holder;
	return {
		id,
		account,
		changes: Boolean(changes),
		most: canShare(env) ? most : null,
		key:
			sealed &&
			(await openText(await openVault(lock, vault), keyLabel(service), sealed)),
	};
};

const missingKey = async (
	env: Environment,
	api: Api,
	holder: { account: string; most: number | null } | undefined,
	home: string,
) => {
	const add = `Add your own at ${home}/#${api.id}, and this call will work.`;
	if (holder && holder.most !== null)
		return problem(
			401,
			`There's no ${api.name} key you can use right now. ${add}`,
		);
	const offered =
		holder && (await isOffered(env, holderOf(api), holder.account));
	const offer = api.lend
		? " Or use someone else's there, and pay for each call with credits."
		: " Or use someone else's there.";
	return problem(
		401,
		`${api.name} needs its own key. ${add}${offered ? offer : ""}`,
	);
};

const throughUs = (next: URL, api: Api, url: URL, token?: string) => {
	const query = queryOf(api);
	next.search = next.search
		.slice(1)
		.split("&")
		.map((part) =>
			token && nameOf(part) === query ? `${query}=${token}` : part,
		)
		.join("&");
	next.pathname = `/${next.host}${next.pathname}`;
	next.host = url.host;
	next.protocol = url.protocol;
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
	const next = URL.parse(headers.get("location") ?? "", target);
	if (headers.has("location") && next) {
		if (within(api.hosts, next.host + next.pathname))
			throughUs(next, api, url, key && token);
		headers.set("location", next.href);
	}
	headers.set("Content-Security-Policy", "sandbox");
	headers.set("X-Content-Type-Options", "nosniff");
	if (plain) headers.set("Content-Type", "text/plain; charset=utf-8");
	const { status, statusText, body } = response;
	const forms = key ? partsOf(api, key).flatMap(formsOf) : [];
	if (!forms.length) return new Response(body, { status, statusText, headers });
	hideIn(headers, forms);
	headers.delete("content-length");
	const hidden = body?.pipeThrough(hiding(forms)) ?? null;
	return new Response(hidden, { status, statusText, headers });
};

export const call = async (
	request: Request,
	url: URL,
	env: Environment,
	context: Context,
) => {
	const home = homeOf(url.origin);
	const { method } = request;
	const given = url.pathname.split("/")[1] ?? "";
	const host = given.toLowerCase();
	const path = url.pathname.slice(given.length + 1) || "/";
	const api = apiAt(host, path);
	if (!api)
		return problem(
			404,
			`${host}${path} isn't one of our APIs. See ${home}/llms.txt for what is.`,
		);
	if (request.headers.get("upgrade")?.toLowerCase() === "websocket")
		return problem(501, "WebSockets don't work through here.");

	const sent: Sent = {
		api,
		host,
		path,
		asked: url.search ? url.search.slice(1).split("&") : [],
		method,
		headers: headersFrom(request),
		body: request.body,
	};
	const { token, refused } = takeToken(sent, home);
	if (refused) return refused;
	const usesKey = Boolean(api.key) && !within(api.open ?? [], host + path);
	const needsKey = usesKey && api.key === "required";
	if (!token && needsKey)
		return problem(
			401,
			`${api.name} needs a ${name} key. Make one at ${home}/account, and send it as "Authorization: Bearer".`,
		);
	const holder = token
		? await unlock(env, token, usesKey ? holderOf(api) : "")
		: undefined;
	if (token && !holder)
		return problem(
			401,
			`That ${name} key doesn't work. It may have been revoked. Make a new one at ${home}/account.`,
		);

	const own = holder?.key || undefined;
	if (own && !holder?.changes) {
		for (const header of [...sent.headers.keys()])
			if (/^x-(http-)?method/.test(header)) sent.headers.delete(header);
		const query = api.graphql && (await request.text());
		if (query) sent.body = query;
		const asked = query && !sent.asked.length ? query : undefined;
		if (!onlyReads(api, `${method} ${host}${path}`, asked))
			return problem(
				403,
				`This key can only read from ${api.name}. To let it change things there, edit the key at ${home}/account.`,
			);
	}
	let answer: Awaited<ReturnType<typeof send>> | undefined;
	let micros = 0;
	if (needsKey && !own && holder) {
		if (holder.most !== null) {
			const borrowing = borrow(
				env,
				{ id: holder.id, account: holder.account, most: holder.most },
				sent,
				home,
			);
			context.waitUntil(borrowing.catch(() => {}));
			const lent = await borrowing;
			if (lent?.refused) return lent.refused;
			if (lent) ({ answer, micros } = lent);
		}
		if (!answer) return missingKey(env, api, holder, home);
	}
	answer ??= await send(sent, own);
	if (holder)
		context.waitUntil(
			noteCall(env, api.id, answer.response.status, holder, micros),
		);
	const plain = request.headers.get("sec-fetch-mode") === "navigate";
	return passBack(answer, api, url, token, plain);
};
