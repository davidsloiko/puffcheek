import { type Environment, run } from "./environment.ts";

const day = 24 * 60 * 60 * 1000;

const month = 30 * day;

export const noteCall = (
	env: Environment,
	service: string,
	status: number,
	token: { id: string; account: string },
) =>
	run(
		env,
		"INSERT INTO calls (account, token, service, status, at) VALUES (?, ?, ?, ?, ?)",
		token.account,
		token.id,
		service,
		status,
		Date.now(),
	);

export const forgetCalls = async (env: Environment) => {
	await run(env, "DELETE FROM calls WHERE at < ?", Date.now() - month);
	const yesterday = Math.floor(Date.now() / day) - 1;
	await run(env, "DELETE FROM borrowed WHERE day < ?", yesterday);
};
