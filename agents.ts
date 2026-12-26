import type { Asked } from "./account.ts";
import { apis } from "./apis.ts";
import { holderOf } from "./catalog.ts";
import { type Left, leftFor } from "./credits.ts";
import {
	created,
	done,
	type Environment,
	incomplete,
	minute,
	problem,
	rows,
	run,
	sql,
	together,
} from "./environment.ts";
import { dollar, tokenCaps, within } from "./public/prices.js";
import { keyShape, openClaim, readKey } from "./public/vault.js";
import { canShare } from "./shares.ts";
import { homeOf, keyVariable, name } from "./site.ts";

const termsOf = ({ given, text }: Asked) => {
	const { cap = null, changes } = given;
	const sealed = text("sealed");
	if (!sealed || !(cap === null || within(cap, tokenCaps))) return undefined;
	return { sealed, cap, changes: Number(changes === true) };
};

export const addToken = async (asked: Asked) => {
	const { env, login, text } = asked;
	const [id, vault, terms] = [text("id"), text("vault"), termsOf(asked)];
	if (!id || !vault || !terms) return incomplete();
	await run(
		env,
		"INSERT INTO tokens (id, account, vault, sealed, cap, changes, added) VALUES (?, ?, ?, ?, ?, ?, ?)",
		id,
		login.account,
		vault,
		terms.sealed,
		terms.cap,
		terms.changes,
		Date.now(),
	);
	return created();
};

export const changeToken = async (asked: Asked) => {
	const { env, login, which } = asked;
	const terms = termsOf(asked);
	if (!terms) return incomplete();
	await run(
		env,
		"UPDATE tokens SET sealed = ?, cap = ?, changes = ? WHERE account = ? AND id = ?",
		terms.sealed,
		terms.cap,
		terms.changes,
		login.account,
		which,
	);
	return done();
};

export const offerClaim = async ({ env, login, text }: Asked) => {
	const [id, token, sealed] = [text("id"), text("token"), text("sealed")];
	if (!id || !token || !sealed) return incomplete();
	const made = await rows(
		env,
		"INSERT INTO claims (id, token, sealed, until) SELECT ?, id, ?, ? FROM tokens WHERE id = ? AND account = ? RETURNING 1",
		id,
		sealed,
		Date.now() + 60 * minute,
		token,
		login.account,
	);
	return made.length ? created() : incomplete();
};

export const claimKey = async (
	request: Request,
	env: Environment,
	secret: string,
	origin: string,
) => {
	if (request.method !== "POST")
		return new Response(
			`This link gives a ${name} key, once. Save it without printing it:\n\ncurl -fsS -X POST ${origin}/claim/${secret} >> .env\n`,
			{ status: 405, headers: { Allow: "POST" } },
		);
	const { id, lock } = await readKey(`puffcheek_claim_${secret}`);
	const [claim] = await rows<{ sealed: string }>(
		env,
		"DELETE FROM claims WHERE id = ? AND until > ? RETURNING sealed",
		id,
		Date.now(),
	);
	if (!claim)
		return problem(
			410,
			`This link was used or has expired. Ask the user for a new one from ${homeOf(origin)}/account.`,
		);
	return new Response(
		`${keyVariable}=${await openClaim(lock, claim.sealed)}\n`,
		{ headers: { "Cache-Control": "no-store" } },
	);
};

export const describeKey = async (
	request: Request,
	env: Environment,
	origin: string,
) => {
	const settings = `${homeOf(origin)}/account`;
	const given = request.headers.get("authorization")?.match(keyShape)?.[0];
	const { id } = given ? await readKey(given) : { id: "" };
	const account = "(SELECT account FROM tokens WHERE id = ?1)";
	const [[token], keys, borrows] = await together<
		[Left[], { service: string }[], { service: string }[]]
	>(
		env,
		sql(env, leftFor, id),
		sql(env, `SELECT service FROM keys WHERE account = ${account}`, id),
		sql(env, `SELECT service FROM borrows WHERE account = ${account}`, id),
	);
	if (!token)
		return problem(
			401,
			`Send a ${name} key as "Authorization: Bearer". Make one at ${settings}.`,
		);
	const { balance, allowed, changes } = token;
	const ready = new Set(
		[...keys, ...(canShare(env) ? borrows : [])].map(({ service }) => service),
	);
	return Response.json(
		{
			apis_with_a_key: apis
				.filter((api) => api.key && ready.has(holderOf(api)))
				.map(({ id }) => id),
			can_change_things: Boolean(changes),
			dollars_left: Math.max(0, Math.min(balance, allowed ?? balance)) / dollar,
			settings,
		},
		{ headers: { "Cache-Control": "no-store" } },
	);
};
