import { Buffer } from "node:buffer";
import { addToken, changeToken, offerClaim } from "./agents.ts";
import { apiCalled, holderFor } from "./catalog.ts";
import { earnedBy, spentBy } from "./credits.ts";
import {
	created,
	done,
	type Environment,
	incomplete,
	problem,
	readJson,
	rows,
	run,
	sql,
	together,
} from "./environment.ts";
import { mostPerCall } from "./public/prices.js";
import { borrowKey, canShare, shareKey, usable } from "./shares.ts";
import { settleWaiting, startTopup } from "./stripe.ts";

const id = /^[\w-]{43}$/;

const sealed = /^[\w-]{48,2000}$/;

const shapes = {
	id,
	login: id,
	token: id,
	part: id,
	sealed,
	vault: sealed,
	note: /^[\w-]{38,30000}$/,
	kind: /^(passkey|password)$/,
};

const readerOf =
	(given: Record<string, unknown>) => (name: keyof typeof shapes) => {
		const value = given[name];
		return typeof value === "string" && shapes[name].test(value)
			? value
			: undefined;
	};

export type Asked = {
	env: Environment;
	login: { id: string; account: string };
	which: string;
	origin: string;
	given: Record<string, unknown>;
	text: ReturnType<typeof readerOf>;
};

const hash = async (login: string) =>
	Buffer.from(
		await crypto.subtle.digest("SHA-256", new TextEncoder().encode(login)),
	).toString("hex");

const unknownLogin = () => problem(401, "No account has that login.");

const mine = "(SELECT account FROM logins WHERE id = ?1)";

const overview = async (env: Environment, login: string): Promise<Response> => {
	const about = (text: string) => sql(env, text, login);
	const [
		[now],
		logins,
		tokens,
		keys,
		marks,
		calls,
		borrows,
		[money],
		entries,
		waiting,
		shares,
		offered,
		wanted,
	] = await together<
		[
			{ vault: string }[],
			object[],
			object[],
			object[],
			object[],
			{ service: string }[],
			object[],
			object[],
			object[],
			{ session: string }[],
			object[],
			object[],
			object[],
		]
	>(
		env,
		about("SELECT vault FROM logins WHERE id = ?1"),
		about(
			`SELECT id, kind, added, id = ?1 AS now FROM logins WHERE account = ${mine} ORDER BY added`,
		),
		about(
			`SELECT id, sealed, cap, changes, used, added, ${spentBy.token} AS spent
			FROM tokens WHERE account = ${mine} ORDER BY added DESC`,
		),
		about(
			`SELECT service, added FROM keys WHERE account = ${mine} ORDER BY added`,
		),
		about(`SELECT service, star, note FROM marks WHERE account = ${mine}`),
		about(
			`SELECT service, token, status, micros, at FROM calls WHERE account = ${mine} ORDER BY at DESC LIMIT 12`,
		),
		about(`SELECT service, most FROM borrows WHERE account = ${mine}`),
		about(
			`SELECT micros, ${spentBy.account} AS spent, ${earnedBy.account} AS earned
			FROM accounts WHERE id = ${mine}`,
		),
		about(
			`SELECT what, NULL AS service, micros, at FROM payments WHERE account = ${mine}
			UNION ALL SELECT NULL, service, micros, at FROM earned WHERE account = ${mine}
			ORDER BY at DESC LIMIT 12`,
		),
		about(
			`SELECT session FROM topups WHERE account = ${mine} AND payment IS NULL`,
		),
		about(
			`SELECT service, refused, cap, price, ${earnedBy.share} AS used FROM shares WHERE account = ${mine}`,
		),
		about(
			`SELECT service, min(price) AS price, count(*) AS keys FROM shares
			WHERE account != ${mine} AND ${usable} GROUP BY service`,
		),
		about(
			`SELECT service, max(most) AS most FROM borrows JOIN accounts ON accounts.id = borrows.account
			WHERE account != ${mine} AND most > 0 AND micros >= ${mostPerCall} GROUP BY service`,
		),
	);
	if (!now) return unknownLogin();
	const unpaid = env.STRIPE_KEY ? waiting.map(({ session }) => session) : [];
	if (unpaid.length && (await settleWaiting(env, unpaid)))
		return overview(env, login);
	const sharing = canShare(env);
	return Response.json(
		{
			vault: now.vault,
			logins,
			tokens,
			keys,
			marks,
			calls: calls.map((call) => ({
				...call,
				name: apiCalled(call.service)?.name ?? call.service,
			})),
			borrows,
			credits: env.STRIPE_KEY ? { ...money, entries } : null,
			shares: sharing ? shares : null,
			offered: sharing ? offered : [],
			wanted: sharing ? wanted : [],
		},
		{ headers: { "Cache-Control": "no-store" } },
	);
};

const newLogin = async (
	env: Environment,
	text: Asked["text"],
	secret: string,
	account: string,
) => {
	const [vault, kind] = [text("vault"), text("kind")];
	if (!vault || !kind) return undefined;
	const add = sql(
		env,
		"INSERT INTO logins (id, account, kind, vault, added) VALUES (?, ?, ?, ?, ?)",
		await hash(secret),
		account,
		kind,
		vault,
		Date.now(),
	);
	return { add, kind };
};

const signUp = async (
	env: Environment,
	text: Asked["text"],
	secret: string,
) => {
	const account = crypto.randomUUID();
	const made = await newLogin(env, text, secret, account);
	if (!made) return incomplete();
	await env.DB.batch([
		sql(
			env,
			"INSERT INTO accounts (id, added) VALUES (?, ?)",
			account,
			Date.now(),
		),
		made.add,
	]);
	return created();
};

const addLogin = async ({ env, login: { account }, text }: Asked) => {
	const next = text("login");
	const made = next && (await newLogin(env, text, next, account));
	if (!made) return incomplete();
	const old = sql(
		env,
		"DELETE FROM logins WHERE account = ? AND kind = 'password'",
		account,
	);
	await env.DB.batch(made.kind === "password" ? [old, made.add] : [made.add]);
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

const saveKey = async ({ env, login: { account }, which, text }: Asked) => {
	const key = text("sealed");
	if (!key || !holderFor(which)) return incomplete();
	const forget = (table: "shares" | "borrows") =>
		sql(
			env,
			`DELETE FROM ${table} WHERE account = ? AND service = ?`,
			account,
			which,
		);
	await env.DB.batch([
		forget("shares"),
		forget("borrows"),
		sql(
			env,
			"INSERT INTO keys (account, service, sealed, added) VALUES (?, ?, ?, ?) ON CONFLICT DO UPDATE SET sealed = excluded.sealed, added = excluded.added",
			account,
			which,
			key,
			Date.now(),
		),
	]);
	return done();
};

const saveMark = async ({ env, login, which, given, text }: Asked) => {
	const note = text("note") ?? null;
	if (!apiCalled(which)) return incomplete();
	if (given.note && !note) return problem(400, "That note is too long.");
	await run(
		env,
		"INSERT INTO marks (account, service, star, note) VALUES (?1, ?2, coalesce(?3, 0), ?4) ON CONFLICT DO UPDATE SET star = coalesce(?3, star), note = CASE WHEN ?5 THEN ?4 ELSE note END",
		login.account,
		which,
		typeof given.star === "boolean" ? Number(given.star) : null,
		note,
		Number(given.note !== undefined),
	);
	return done();
};

const actions: Record<string, (asked: Asked) => Promise<Response>> = {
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
	"POST claims": offerClaim,
	"PUT keys": saveKey,
	"DELETE keys": remove("keys", "service"),
	"PUT shares": shareKey,
	"DELETE shares": remove("shares", "service"),
	"PUT borrows": borrowKey,
	"DELETE borrows": remove("borrows", "service"),
	"PUT marks": saveMark,
	"POST topups": ({ env, login, given, origin }) =>
		startTopup(env, login.account, given.micros, origin),
};

export const manage = async (request: Request, url: URL, env: Environment) => {
	const secret = request.headers.get("authorization")?.replace(/^Bearer /, "");
	if (!secret || !id.test(secret)) return problem(401, "Log in first.");
	const [, , what = "", which = ""] = url.pathname.split("/");
	const action = `${request.method} ${what}`;
	const hashed = await hash(secret);
	if (action === "GET account") return overview(env, hashed);
	const given = await readJson(request);
	const text = readerOf(given);
	const [login] = await rows<Asked["login"]>(
		env,
		"SELECT id, account FROM logins WHERE id = ?",
		hashed,
	);
	if (action === "POST account")
		return login ? created() : signUp(env, text, secret);
	if (!login) return unknownLogin();
	const act = Object.hasOwn(actions, action) && actions[action];
	if (!act) return problem(404, "There's nothing here.");
	return act({ env, login, which, origin: url.origin, given, text });
};
