import { Buffer } from "node:buffer";
import { apis, holders } from "./apis.ts";
import { creditsOf, settlePending, startTopup, thisMonth } from "./billing.ts";
import {
	type Environment,
	problem,
	readJson,
	rows,
	run,
} from "./environment.ts";
import { tryKey } from "./send.ts";
import { canShare, changeCap, isTaken, saveShare, sharesOf } from "./shares.ts";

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
	const [logins, tokens, keys, marks, calls, [own], credits, shares] =
		await Promise.all([
			rows(
				env,
				"SELECT id, kind, added, id = ? AS now FROM logins WHERE account = ? ORDER BY added",
				id,
				account,
			),
			rows(
				env,
				`SELECT id, sealed, cap, added,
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
				"SELECT service, token, status, at FROM calls WHERE account = ? ORDER BY at DESC LIMIT 8",
				account,
			),
			rows<{ borrows: number }>(
				env,
				"SELECT borrows FROM accounts WHERE id = ?",
				account,
			),
			creditsOf(env, account),
			sharesOf(env, account),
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
			borrows: Boolean(own?.borrows),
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
	(table: "logins" | "tokens" | "keys" | "shares", by: "id" | "service") =>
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
		"INSERT INTO tokens (id, account, vault, sealed, cap, added) VALUES (?, ?, ?, ?, ?, ?)",
		token,
		login.account,
		vault,
		key,
		cap,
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
		"UPDATE tokens SET sealed = ?, cap = ? WHERE account = ? AND id = ?",
		key,
		cap,
		login.account,
		which,
	);
	return done();
};

const saveKey = async ({ env, login, which, text }: Asked) => {
	const key = text("sealed", sealed);
	if (!key || !holders.some(({ id }) => id === which)) return incomplete();
	await run(
		env,
		"INSERT INTO keys (account, service, sealed, added) VALUES (?, ?, ?, ?) ON CONFLICT DO UPDATE SET sealed = excluded.sealed, added = excluded.added",
		login.account,
		which,
		key,
		Date.now(),
	);
	return done();
};

const leastShared = 100;

const mostShared = 1_000_000;

const shareKey = async (asked: Asked) => {
	const { env, login, which, given, text } = asked;
	const key = text("key", /^[\x21-\x7e]{8,1000}$/);
	const holder = holders.find(({ id }) => id === which);
	const [api] = holder?.canShare ? holder.users : [];
	if (!holder || !api || !canShare(env)) return incomplete();
	const { cap, fine } = capIn(asked);
	const limit = api.paid ? Number(cap) : null;
	if (limit !== null && !(fine && limit >= leastShared && limit <= mostShared))
		return problem(
			400,
			`Pick a limit from $${leastShared / 100} to $${mostShared / 100}.`,
		);
	if (limit !== null && given.key === undefined)
		return (await changeCap(env, login.account, which, limit))
			? done()
			: incomplete();
	if (!key) return incomplete();
	if (key.toUpperCase() === "DEMO_KEY")
		return problem(400, "That's a public test key, not yours.");
	if (await isTaken(env, login.account, which, key))
		return problem(400, "Another account already shares that key.");
	const { ok, busy } = await tryKey(api, key);
	if (busy)
		return problem(502, `${holder.name} isn't answering. Try again later.`);
	if (!ok) return problem(400, `${holder.name} doesn't accept that key.`);
	await saveShare(env, login.account, which, key, limit);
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
	"DELETE tokens": remove("tokens", "id"),
	"PUT keys": saveKey,
	"DELETE keys": remove("keys", "service"),
	"PUT shares": shareKey,
	"DELETE shares": remove("shares", "service"),
	"PUT borrows": async ({ env, login, given }) => {
		await run(
			env,
			"UPDATE accounts SET borrows = ? WHERE id = ?",
			given.on === true ? 1 : 0,
			login.account,
		);
		return done();
	},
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
