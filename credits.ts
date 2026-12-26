import {
	type Environment,
	minute,
	rows,
	run,
	sql,
	time,
} from "./environment.ts";
import { mostPerCall } from "./public/prices.js";

const sumOf = (table: string, which: string) =>
	`(SELECT coalesce(sum(micros), 0) FROM ${table} WHERE ${which})`;

export const spentBy = {
	account: sumOf(
		"spent",
		`spent.account = accounts.id AND month = ${time.month}`,
	),
	token: sumOf(
		"spent",
		`spent.account = tokens.account AND month = ${time.month} AND spent.token = tokens.id`,
	),
};

export const earnedBy = {
	account: sumOf(
		"earned",
		`earned.account = accounts.id AND day >= ${time.month}`,
	),
	share: sumOf(
		"earned",
		`earned.account = shares.account AND earned.service = shares.service AND day >= ${time.month}`,
	),
};

const left = {
	account: `accounts.micros - ${sumOf("holds", "holds.account = accounts.id")}`,
	token: `tokens.cap - ${spentBy.token} - ${sumOf("holds", "holds.account = tokens.account AND holds.token = tokens.id")}`,
	share: `shares.cap - ${earnedBy.share} - ${sumOf("holds", "holds.lender = shares.account AND holds.service = shares.service")}`,
};

export const shareHasRoom = `${left.share} >= ${mostPerCall}`;

export const leftFor = `SELECT tokens.changes, ${left.account} AS balance, ${left.token} AS allowed
	FROM tokens JOIN accounts ON accounts.id = tokens.account WHERE tokens.id = ?1`;

export type Left = { changes: number; balance: number; allowed: number | null };

export type Borrower = { id: string; account: string };

export const hold = async (
	env: Environment,
	borrower: Borrower,
	lender: Borrower["account"],
	service: string,
) => {
	const id = crypto.randomUUID();
	const made = await rows(
		env,
		`INSERT INTO holds (id, account, token, lender, service, micros, at)
		SELECT ?1, tokens.account, tokens.id, shares.account, shares.service, ?2, ?3
		FROM tokens JOIN accounts ON accounts.id = tokens.account JOIN shares
		WHERE tokens.id = ?4 AND shares.account = ?5 AND shares.service = ?6
		AND ${left.account} >= ?2 AND coalesce(${left.token}, ?2) >= ?2 AND ${shareHasRoom}
		RETURNING 1`,
		id,
		mostPerCall,
		Date.now(),
		borrower.id,
		lender,
		service,
	);
	if (!made.length) return undefined;
	const drop = "DELETE FROM holds WHERE id = ?";
	return {
		release: () => run(env, drop, id),
		settle: (cost: number) => {
			const micros = Math.min(cost, mostPerCall);
			if (!micros) return run(env, drop, id);
			return env.DB.batch([
				sql(env, drop, id),
				sql(
					env,
					"UPDATE accounts SET micros = micros + CASE id WHEN ?1 THEN -?3 ELSE ?3 END WHERE id IN (?1, ?2)",
					borrower.account,
					lender,
					micros,
				),
				sql(
					env,
					`INSERT INTO spent (account, month, token, micros)
					SELECT id, ${time.month}, ?2, ?3 FROM accounts WHERE id = ?1
					ON CONFLICT DO UPDATE SET micros = micros + excluded.micros`,
					borrower.account,
					borrower.id,
					micros,
				),
				sql(
					env,
					`INSERT INTO earned (account, service, day, micros, at)
					SELECT id, ?2, ${time.today}, ?3, ?4 FROM accounts WHERE id = ?1
					ON CONFLICT DO UPDATE SET micros = micros + excluded.micros, at = excluded.at`,
					lender,
					service,
					micros,
					Date.now(),
				),
			]);
		},
	};
};

export const releaseHolds = (env: Environment) =>
	run(env, "DELETE FROM holds WHERE at < ?", Date.now() - 10 * minute);
