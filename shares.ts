import { Buffer } from "node:buffer";
import { createHmac } from "node:crypto";
import type { Asked } from "./account.ts";
import { holderFor } from "./catalog.ts";
import { shareHasRoom } from "./credits.ts";
import {
	done,
	type Environment,
	incomplete,
	minute,
	problem,
	rows,
	run,
	time,
} from "./environment.ts";
import { freePerDay, prices, shareCaps, within } from "./public/prices.js";
import {
	keyLabel,
	openPart,
	openText,
	sealText,
	unpack,
} from "./public/vault.js";
import { tryKey } from "./send.ts";

export const canShare = (env: Environment) =>
	Boolean(env.STRIPE_KEY && env.SHARE_KEY);

export const usable = `(refused IS NULL OR refused < ${time.now} - ${60 * minute}) AND rests < ${time.now}`;

const secretOf = (env: Environment) =>
	new Uint8Array(Buffer.from(env.SHARE_KEY ?? "", "base64url"));

const label = (service: string, account: string) =>
	`shared key for ${service} from ${account}`;

const markOf = (env: Environment, service: string, key: string) =>
	createHmac("sha256", secretOf(env)).update(`${service} ${key}`).digest("hex");

const isTaken = async (
	env: Environment,
	service: string,
	mark: string,
	account: string,
) => {
	const found = await rows(
		env,
		"SELECT 1 FROM shares WHERE service = ? AND mark = ? AND account != ?",
		service,
		mark,
		account,
	);
	return found.length > 0;
};

export const shareKey = async ({ env, login, which, given, text }: Asked) => {
	const { account } = login;
	const holder = holderFor(which);
	const part = text("part");
	const { price } = given;
	if (!canShare(env) || !holder?.priced || !part) return incomplete();
	const cap = holder.priced === "free" ? null : given.cap;
	if (!within(price, prices[holder.priced])) return incomplete();
	if (cap !== null && !within(cap, shareCaps)) return incomplete();
	const [held] = await rows<{ sealed: string }>(
		env,
		"SELECT sealed FROM keys WHERE account = ? AND service = ?",
		account,
		which,
	);
	const key =
		held &&
		(await openPart(unpack(part), keyLabel(which), held.sealed).catch(
			() => undefined,
		));
	if (!key) return incomplete();
	if (key.toUpperCase() === "DEMO_KEY")
		return problem(400, "That's a public test key, not yours.");
	const mark = markOf(env, which, key);
	if (await isTaken(env, which, mark, account))
		return problem(400, "Another account already shares that key.");
	const { ok, busy } = await tryKey(holder.first, key);
	if (busy)
		return problem(502, `${holder.name} isn't answering. Try again later.`);
	if (!ok) return problem(400, `${holder.name} doesn't accept that key.`);
	await run(
		env,
		"INSERT INTO shares (account, service, sealed, mark, cap, price, added) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT (account, service) DO UPDATE SET sealed = excluded.sealed, mark = excluded.mark, cap = excluded.cap, price = excluded.price, added = excluded.added, refused = NULL",
		account,
		which,
		await sealText(secretOf(env), label(which, account), key),
		mark,
		cap,
		price,
		Date.now(),
	);
	return done();
};

export const borrowKey = async ({ env, login, which, given }: Asked) => {
	const priced = holderFor(which)?.priced;
	if (!priced || !within(given.most, prices[priced])) return incomplete();
	await run(
		env,
		"INSERT INTO borrows (account, service, most) VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET most = excluded.most",
		login.account,
		which,
		given.most,
	);
	return done();
};

type Found = {
	account: string;
	sealed: string;
	refused: number | null;
	price: number;
};

const lenderFrom = (
	env: Environment,
	service: string,
	{ account, sealed, refused, price }: Found,
) => {
	const change = (set: string, where = "true", ...values: unknown[]) =>
		rows(
			env,
			`UPDATE shares SET ${set} WHERE account = ?1 AND service = ?2 AND ${where} RETURNING 1`,
			account,
			service,
			...values,
		);
	return {
		account,
		price,
		key: () =>
			openText(secretOf(env), label(service, account), sealed).catch(
				() => undefined,
			),
		dueForCheck: async () => {
			const due = `checked < ${time.now} - ${minute}`;
			return (await change(`checked = ${time.now}`, due)).length > 0;
		},
		accept: async () => {
			if (refused) await change("refused = NULL");
		},
		rest: () => change(`rests = ${time.now} + ${minute}`),
		refuse: () => change(`refused = ${time.now}`, "sealed = ?3", sealed),
	};
};

export type Lender = ReturnType<typeof lenderFrom>;

const lendersOf = async (
	env: Environment,
	service: string,
	borrower: string,
	rest: string,
	...values: unknown[]
) => {
	const found = await rows<Found>(
		env,
		`SELECT account, sealed, refused, price FROM shares WHERE service = ? AND account != ? AND ${usable} ${rest}`,
		service,
		borrower,
		...values,
	);
	return found.map((one) => lenderFrom(env, service, one));
};

export const freeLendersOf = (
	env: Environment,
	service: string,
	borrower: string,
) => lendersOf(env, service, borrower, "ORDER BY random() LIMIT 3");

export const paidLendersOf = (
	env: Environment,
	service: string,
	borrower: string,
	most: number,
) =>
	lendersOf(
		env,
		service,
		borrower,
		`AND price <= ? AND ${shareHasRoom} ORDER BY price, random() LIMIT 5`,
		most,
	);

export const isOffered = async (
	env: Environment,
	service: string,
	account: string,
) =>
	canShare(env) &&
	(await lendersOf(env, service, account, "LIMIT 1")).length > 0;

export const isLending = async (env: Environment, account: string) => {
	const found = await rows(
		env,
		`SELECT 1 FROM shares WHERE account = ? AND ${usable} LIMIT 1`,
		account,
	);
	return found.length > 0;
};

export const countBorrow = async (
	env: Environment,
	account: string,
	service: string,
) => {
	const counted = await rows(
		env,
		`INSERT INTO borrowed (account, service, day, calls) VALUES (?1, ?2, ${time.today}, 1)
		ON CONFLICT DO UPDATE SET calls = calls + 1 WHERE calls < ?3 RETURNING 1`,
		account,
		service,
		freePerDay,
	);
	return counted.length > 0;
};
