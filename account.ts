import { Buffer } from "node:buffer";
import { apis, holderFor, holders } from "./apis.ts";
import {
	creditsOf,
	mostPerCall,
	settlePending,
	startTopup,
	thisMonth,
} from "./billing.ts";
import {
	type Environment,
	problem,
	readJson,
	rows,
	run,
} from "./environment.ts";
import { openKey, unpack } from "./public/vault.js";
import { tryKey } from "./send.ts";
import {
	borrowsOf,
	canShare,
	isTaken,
	offeredTo,
	saveShare,
	sharesOf,
	wantedBy,
} from "./shares.ts";

const id = /^[\w-]{43}$/;

const sealed = /^[\w-]{48,2000}$/;

const sealedNote = /^[\w-]{38,30000}$/;

const hash = async (login: string) =>
	Buffer.from(
		await crypto.subtle.digest("SHA-256", new TextEncoder().encode(login)),
	).toString("hex");

type Login = { id: string; account: string; vault: string };

const overview = async (env: Environment, { id, account, vault }: Login) => {
	await settlePending(env, account);
	const [
		logins,
		tokens,
		keys,
		marks,
		calls,
		credits,
		shares,
		borrows,
		offered,
		wanted,
	] = await Promise.all([
		rows(
			env,
			"SELECT id, kind, added, id = ? AS now FROM logins WHERE account = ? ORDER BY added",
			id,
			account,
		),
		rows(
			env,
			`SELECT id, sealed, cap, changes, added,
			(SELECT max(at) FROM calls WHERE token = tokens.id) AS used,
			(SELECT coalesce(-sum(micros), 0) / 10000.0 FROM ledger WHERE token = tokens.id AND at >= ?) AS spent
			FROM tokens WHERE account = ? ORDER BY added DESC`,
			thisMonth(),
			account,
		),
		rows(
			env,
			"SELECT service, added FROM keys WHERE account = ? ORDER BY added",
			account,
		),
		rows(
			env,
			"SELECT service, star, note FROM marks WHERE account = ?",
			account,
		),
		rows<{ service: string }>(
			env,
			"SELECT service, token, status, micros, at FROM calls WHERE account = ? ORDER BY at DESC LIMIT 8",
			account,
		),
		creditsOf(env, account),
		sharesOf(env, account),
		borrowsOf(env, account),
		offeredTo(env, account),
		wantedBy(env, account),
	]);
	const named = calls.map((call) => ({
		...call,
		name: apis.find(({ id }) => id === call.service)?.name ?? call.service,
	}));
	return Response.json(
		{
			vault,
			logins,
			tokens,
			keys,
			marks,
			calls: named,
			credits,
			shares,
			borrows,
			offered,
			wanted,
		},
		{ headers: { "Cache-Control": "no-store" } },
	);
};

type Asked = {
	env: Environment;
	login: Login;
	which: string;
	origin: string;
	given: Record<string, unknown>;
	text: (name: string, shape: RegExp) => string | undefined;
};

const done = () => new Response(null, { status: 204 });

const created = () => new Response(null, { status: 201 });

const incomplete = () => problem(400, "Something's missing. Reload the page.");

const newLogin = async (
	{ env, text }: Pick<Asked, "env" | "text">,
	secret: string,
	account: string,
) => {
	const vault = text("vault", sealed);
	const kind = text("kind", /^(passkey|password)$/);
	if (!vault || !kind) return undefined;
	const add = env.DB.prepare(
		"INSERT INTO logins (id, account, kind, vault, added) VALUES (?, ?, ?, ?, ?)",
	).bind(await hash(secret), account, kind, vault, Date.now());
	return { add, kind };
};

const signUp = async (asked: Pick<Asked, "env" | "text">, secret: string) => {
	const { env } = asked;
	const account = crypto.randomUUID();
	const login = await newLogin(asked, secret, account);
	if (!login) return incomplete();
	const add = env.DB.prepare(
		"INSERT INTO accounts (id, added) VALUES (?, ?)",
	).bind(account, Date.now());
	await env.DB.batch([add, login.add]);
	return created();
};

const remove =
	(
		table: "logins" | "tokens" | "keys" | "shares" | "borrows",
		by: "id" | "service",
	) =>
	async ({ env, login, which }: Asked) => {
		await run(
			env,
			`DELETE FROM ${table} WHERE account = ? AND ${by} = ?`,
			login.account,
			which,
		);
		return done();
	};

const capIn = ({ given }: Asked) => {
	const { cap = null } = given;
	const fine = cap === null || (Number.isInteger(cap) && Number(cap) >= 0);
	return { cap, fine };
};

const addLogin = async (asked: Asked) => {
	const { env, login, text } = asked;
	const next = text("login", id);
	const made = next && (await newLogin(asked, next, login.account));
	if (!made) return incomplete();
	const old = env.DB.prepare(
		"DELETE FROM logins WHERE account = ? AND kind = 'password'",
	).bind(login.account);
	await env.DB.batch(made.kind === "password" ? [old, made.add] : [made.add]);
	return created();
};

const addToken = async (asked: Asked) => {
	const { env, login, text } = asked;
	const [vault, key] = [text("vault", sealed), text("sealed", sealed)];
	const token = text("id", id);
	const { cap, fine } = capIn(asked);
	if (!vault || !token || !key || !fine) return incomplete();
	await run(
		env,
		"INSERT INTO tokens (id, account, vault, sealed, cap, changes, added) VALUES (?, ?, ?, ?, ?, ?, ?)",
		token,
		login.account,
		vault,
		key,
		cap,
		Number(asked.given.changes === true),
		Date.now(),
	);
	return created();
};

const changeToken = async (asked: Asked) => {
	const { env, login, which, text } = asked;
	const key = text("sealed", sealed);
	const { cap, fine } = capIn(asked);
	if (!key || !fine) return incomplete();
	await run(
		env,
		"UPDATE tokens SET sealed = ?, cap = ?, changes = ? WHERE account = ? AND id = ?",
		key,
		cap,
		Number(asked.given.changes === true),
		login.account,
		which,
	);
	return done();
};

const offerClaim = async ({ env, login, text }: Asked) => {
	const [claim, token] = [text("id", id), text("token", id)];
	const key = text("sealed", sealed);
	if (!claim || !token || !key) return incomplete();
	const made = await rows(
		env,
		"INSERT INTO claims (id, token, sealed, until) SELECT ?, id, ?, ? FROM tokens WHERE id = ? AND account = ? RETURNING 1",
		claim,
		key,
		Date.now() + 60 * 60 * 1000,
		token,
		login.account,
	);
	return made.length ? created() : incomplete();
};

const saveKey = async ({ env, login, which, text }: Asked) => {
	const key = text("sealed", sealed);
	if (!key || !holders.some(({ id }) => id === which)) return incomplete();
	const forget = (table: "shares" | "borrows") =>
		env.DB.prepare(
			`DELETE FROM ${table} WHERE account = ? AND service = ?`,
		).bind(login.account, which);
	await env.DB.batch([
		forget("shares"),
		forget("borrows"),
		env.DB.prepare(
			"INSERT INTO keys (account, service, sealed, added) VALUES (?, ?, ?, ?) ON CONFLICT DO UPDATE SET sealed = excluded.sealed, added = excluded.added",
		).bind(login.account, which, key, Date.now()),
	]);
	return done();
};

const limits = { least: 100, most: 1_000_000 };

const prices = {
	free: { least: 0, most: 0 },
	dollar: { least: 10_000, most: 1_000_000 },
	credit: { least: 100, most: mostPerCall },
	call: { least: 100, most: mostPerCall },
};

const within = (value: unknown, { least, most }: typeof limits) =>
	Number.isInteger(value) && Number(value) >= least && Number(value) <= most
		? Number(value)
		: undefined;

const shareKey = async (asked: Asked) => {
	const { env, login, which, given, text } = asked;
	const vault = text("vault", id);
	const holder = holderFor(which);
	const { priced, users: [api] = [] } = holder ?? {};
	if (!vault || !holder || !priced || !api || !canShare(env))
		return incomplete();
	const limit = priced === "free" ? null : within(given.cap, limits);
	const price = within(given.price, prices[priced]);
	if (limit === undefined || price === undefined) return incomplete();
	const [held] = await rows<{ sealed: string }>(
		env,
		"SELECT sealed FROM keys WHERE account = ? AND service = ?",
		login.account,
		which,
	);
	const key =
		held &&
		(await openKey(unpack(vault), which, held.sealed).catch(() => undefined));
	if (!key) return incomplete();
	if (key.toUpperCase() === "DEMO_KEY")
		return problem(400, "That's a public test key, not yours.");
	if (await isTaken(env, login.account, which, key))
		return problem(400, "Another account already shares that key.");
	const { ok, busy } = await tryKey(api, key);
	if (busy)
		return problem(502, `${holder.name} isn't answering. Try again later.`);
	if (!ok) return problem(400, `${holder.name} doesn't accept that key.`);
	await saveShare(env, login.account, which, key, limit, price);
	return done();
};

const borrowKey = async ({ env, login, which, given }: Asked) => {
	const priced = holderFor(which)?.priced;
	const most = priced && within(given.most, prices[priced]);
	if (most === undefined) return incomplete();
	await run(
		env,
		"INSERT INTO borrows (account, service, most) VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET most = excluded.most",
		login.account,
		which,
		most,
	);
	return done();
};

const saveMark = async ({ env, login, which, given, text }: Asked) => {
	const note = text("note", sealedNote) ?? null;
	if (!apis.some(({ id }) => id === which)) return incomplete();
	if (given.note && !note) return problem(400, "That note is too long.");
	await run(
		env,
		"INSERT INTO marks (account, service, star, note) VALUES (?1, ?2, coalesce(?3, 0), ?4) ON CONFLICT DO UPDATE SET star = coalesce(?3, star), note = CASE WHEN ?5 THEN ?4 ELSE note END",
		login.account,
		which,
		typeof given.star === "boolean" ? Number(given.star) : null,
		note,
		given.note === undefined ? 0 : 1,
	);
	return done();
};

const actions: Record<string, (asked: Asked) => Promise<Response>> = {
	"GET account": ({ env, login }) => overview(env, login),
	"DELETE account": async ({ env, login }) => {
		await run(env, "DELETE FROM accounts WHERE id = ?", login.account);
		return done();
	},
	"POST logins": addLogin,
	"DELETE logins": async (asked) =>
		asked.which === asked.login.id
			? problem(400, "You're logged in with that one.")
			: remove("logins", "id")(asked),
	"POST tokens": addToken,
	"PUT tokens": changeToken,
	"POST claims": offerClaim,
	"DELETE tokens": remove("tokens", "id"),
	"PUT keys": saveKey,
	"DELETE keys": remove("keys", "service"),
	"PUT shares": shareKey,
	"DELETE shares": remove("shares", "service"),
	"PUT borrows": borrowKey,
	"DELETE borrows": remove("borrows", "service"),
	"PUT marks": saveMark,
	"POST topups": ({ env, login, given, origin }) =>
		startTopup(env, login.account, given.cents, origin),
};

export const manage = async (request: Request, url: URL, env: Environment) => {
	const secret = request.headers.get("authorization")?.replace(/^Bearer /, "");
	if (!secret || !id.test(secret)) return problem(401, "Log in first.");
	const [, , what = "", which = ""] = url.pathname.split("/");
	const action = `${request.method} ${what}`;
	const given = await readJson(request);
	const text = (name: string, shape: RegExp) => {
		const value = given[name];
		return typeof value === "string" && shape.test(value) ? value : undefined;
	};
	const [login] = await rows<Login>(
		env,
		"SELECT id, account, vault FROM logins WHERE id = ?",
		await hash(secret),
	);
	if (action === "POST account")
		return login ? created() : signUp({ env, text }, secret);
	if (!login) return problem(401, "No account has that login.");
	const act = Object.hasOwn(actions, action) && actions[action];
	if (!act) return problem(404, "There's nothing here.");
	return act({ env, login, which, origin: url.origin, given, text });
};
