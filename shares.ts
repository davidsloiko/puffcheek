import { Buffer } from "node:buffer";
import { createHmac } from "node:crypto";
import { inCents, lentThisMonth, mostPerCall, thisMonth } from "./billing.ts";
import { type Environment, rows, run } from "./environment.ts";
import { openText, sealText } from "./public/vault.js";

export const freePerDay = 500;

export const canShare = (env: Environment) =>
	Boolean(env.STRIPE_KEY && env.SHARE_KEY);

const lock = (env: Environment) =>
	new Uint8Array(Buffer.from(env.SHARE_KEY ?? "", "base64url"));

const label = (service: string, account: string) =>
	`shared key for ${service} from ${account}`;

const markOf = (env: Environment, service: string, key: string) =>
	createHmac("sha256", lock(env)).update(`${service} ${key}`).digest("hex");

export const isTaken = async (
	env: Environment,
	account: string,
	service: string,
	key: string,
) =>
	(
		await rows(
			env,
			"SELECT 1 FROM shares WHERE service = ? AND mark = ? AND account != ?",
			service,
			markOf(env, service, key),
			account,
		)
	).length > 0;

const usable =
	"(refused IS NULL OR refused < ?) AND rests < unixepoch() * 1000";

const anHourAgo = () => Date.now() - 60 * 60 * 1000;

export const saveShare = async (
	env: Environment,
	account: string,
	service: string,
	key: string,
	cap: number | null,
	price: number,
) =>
	run(
		env,
		"INSERT INTO shares (account, service, sealed, mark, cap, price, added) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT (account, service) DO UPDATE SET sealed = excluded.sealed, mark = excluded.mark, cap = excluded.cap, price = excluded.price, added = excluded.added, refused = NULL",
		account,
		service,
		await sealText(lock(env), label(service, account), key),
		markOf(env, service, key),
		cap,
		price,
		Date.now(),
	);

type Found = {
	account: string;
	sealed: string;
	refused: number | null;
	price: number;
};

const lenders = (env: Environment, service: string, found: Found[]) =>
	found.map(({ account, sealed, refused, price }) => ({
		account,
		price,
		dueForCheck: async () =>
			(
				await rows(
					env,
					"UPDATE shares SET checked = ?1 WHERE account = ?2 AND service = ?3 AND checked < ?1 - 60000 RETURNING 1",
					Date.now(),
					account,
					service,
				)
			).length > 0,
		accept: async () => {
			if (refused)
				await run(
					env,
					"UPDATE shares SET refused = NULL WHERE account = ? AND service = ?",
					account,
					service,
				);
		},
		rest: () =>
			run(
				env,
				"UPDATE shares SET rests = ? WHERE account = ? AND service = ?",
				Date.now() + 60_000,
				account,
				service,
			),
		key: () =>
			openText(lock(env), label(service, account), sealed).catch(
				() => undefined,
			),
		refuse: () =>
			run(
				env,
				"UPDATE shares SET refused = ? WHERE account = ? AND service = ? AND sealed = ?",
				Date.now(),
				account,
				service,
				sealed,
			),
	}));

export type Lender = ReturnType<typeof lenders>[number];

export const freeLendersOf = async (
	env: Environment,
	service: string,
	borrower: string,
) =>
	lenders(
		env,
		service,
		await rows<Found>(
			env,
			`SELECT account, sealed, refused, price FROM shares WHERE service = ? AND account != ? AND ${usable} ORDER BY random() LIMIT 3`,
			service,
			borrower,
			anHourAgo(),
		),
	);

export const paidLendersOf = async (
	env: Environment,
	service: string,
	borrower: string,
	most: number,
) =>
	lenders(
		env,
		service,
		await rows<Found>(
			env,
			`SELECT account, sealed, refused, price FROM shares WHERE service = ? AND account != ? AND ${usable} AND cap * 10000 - ${lentThisMonth} >= ? AND price <= ? ORDER BY price, random() LIMIT 5`,
			service,
			borrower,
			anHourAgo(),
			thisMonth(),
			mostPerCall,
			most,
		),
	);

export const sharesWorking = async (env: Environment, account: string) =>
	(
		await rows(
			env,
			`SELECT 1 FROM shares WHERE account = ? AND ${usable} LIMIT 1`,
			account,
			anHourAgo(),
		)
	).length > 0;

export const countBorrow = async (
	env: Environment,
	account: string,
	service: string,
) =>
	(
		await rows(
			env,
			"INSERT INTO borrowed (account, service, day, calls) VALUES (?1, ?2, ?3, 1) ON CONFLICT DO UPDATE SET calls = calls + 1 WHERE calls < ?4 RETURNING 1",
			account,
			service,
			Math.floor(Date.now() / 86_400_000),
			freePerDay,
		)
	).length > 0;

export const offeredTo = (env: Environment, account: string) =>
	canShare(env)
		? rows<{ service: string; price: number; keys: number }>(
				env,
				`SELECT service, min(price) AS price, count(*) AS keys FROM shares WHERE account != ? AND ${usable} GROUP BY service`,
				account,
				anHourAgo(),
			)
		: [];

export const wantedBy = (env: Environment, account: string) =>
	canShare(env)
		? rows<{ service: string; most: number }>(
				env,
				"SELECT service, max(most) AS most FROM borrows WHERE account != ? AND (most = 0 OR (SELECT coalesce(sum(micros), 0) FROM ledger WHERE ledger.account = borrows.account) >= ?) GROUP BY service",
				account,
				mostPerCall,
			)
		: [];

export const borrowsOf = (env: Environment, account: string) =>
	rows<{ service: string; most: number }>(
		env,
		"SELECT service, most FROM borrows WHERE account = ?",
		account,
	);

export const sharesOf = async (env: Environment, account: string) => {
	if (!canShare(env)) return null;
	const found = await rows<{
		service: string;
		refused: number | null;
		cap: number | null;
		price: number;
		used: number;
	}>(
		env,
		`SELECT service, refused, cap, price, ${lentThisMonth} AS used FROM shares WHERE account = ?`,
		thisMonth(),
		account,
	);
	return found.map(({ used, ...share }) => ({ ...share, used: inCents(used) }));
};
