import { apis, holderOf } from "./apis.ts";
import { inCents, leftOf } from "./billing.ts";
import { type Environment, problem, rows } from "./environment.ts";
import { keyShape, openClaim, readKey } from "./public/vault.js";
import { keyVariable, name, site } from "./site.ts";

const dollars = (micros: number) => inCents(micros) / 100;

export const describeKey = async (request: Request, env: Environment) => {
	const given = request.headers.get("authorization")?.match(keyShape)?.[0];
	const { id } = given ? await readKey(given) : { id: "" };
	const [token] = await rows<{ account: string; changes: number }>(
		env,
		"SELECT account, changes FROM tokens WHERE id = ?",
		id,
	);
	if (!token)
		return problem(
			401,
			`Send a ${name} key as "Authorization: Bearer". Make one at ${site}/account.`,
		);
	const [{ balance, left }, held] = await Promise.all([
		leftOf(env, { id, account: token.account }),
		rows<{ service: string }>(
			env,
			"SELECT service FROM keys WHERE account = ?1 UNION SELECT service FROM borrows WHERE account = ?1",
			token.account,
		),
	]);
	const ready = new Set(held.map(({ service }) => service));
	return Response.json(
		{
			apis_with_a_key: apis
				.filter((api) => api.key && ready.has(holderOf(api)))
				.map(({ id }) => id),
			can_change_things: Boolean(token.changes),
			dollars_left: dollars(Math.max(0, Math.min(balance, left ?? balance))),
			settings: `${site}/account`,
		},
		{ headers: { "Cache-Control": "no-store" } },
	);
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
			`This link was used or has expired. Ask the user for a new one from ${site}/account.`,
		);
	return new Response(
		`${keyVariable}=${await openClaim(lock, claim.sealed)}\n`,
		{ headers: { "Cache-Control": "no-store" } },
	);
};
