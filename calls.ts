import { type Environment, minute, sql, time } from "./environment.ts";

export const noteCall = (
	env: Environment,
	service: string,
	status: number,
	token: { id: string; account: string },
	micros: number,
) => {
	const now = Date.now();
	return env.DB.batch([
		sql(
			env,
			"INSERT INTO calls (account, token, service, status, micros, at) SELECT id, ?2, ?3, ?4, ?5, ?6 FROM accounts WHERE id = ?1",
			token.account,
			token.id,
			service,
			status,
			micros,
			now,
		),
		sql(env, "UPDATE tokens SET used = ? WHERE id = ?", now, token.id),
	]);
};

export const forgetOld = (env: Environment) => {
	const now = Date.now();
	const monthAgo = now - 30 * 24 * 60 * minute;
	return env.DB.batch([
		sql(env, "DELETE FROM calls WHERE at < ?", monthAgo),
		sql(env, "DELETE FROM claims WHERE until < ?", now),
		sql(env, `DELETE FROM borrowed WHERE day < ${time.today}`),
		sql(env, `DELETE FROM spent WHERE month < ${time.month}`),
		sql(
			env,
			`DELETE FROM earned WHERE at < ? AND day < ${time.month}`,
			monthAgo,
		),
	]);
};
