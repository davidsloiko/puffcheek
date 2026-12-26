import {
	type Context,
	type Environment,
	minute,
	rows,
	run,
} from "./environment.ts";
import { name, repository } from "./site.ts";

type Check = { matches: number; at: number };

export const askGitHub = async (env: Environment) => {
	const path = new URL(repository).pathname;
	const response = await fetch(
		`https://api.github.com/repos${path}/actions/workflows/live.yml/runs?status=completed&per_page=1`,
		{ headers: { "User-Agent": name } },
	);
	if (!response.ok) return;
	const { workflow_runs: [last] = [] } = (await response
		.json()
		.catch(() => ({}))) as {
		workflow_runs?: { conclusion: string; updated_at: string }[];
	};
	if (!last) return;
	await run(
		env,
		"INSERT INTO checks (id, matches, at) VALUES (1, ?1, ?2) ON CONFLICT DO UPDATE SET matches = ?1, at = ?2",
		Number(last.conclusion === "success"),
		Date.parse(last.updated_at),
	);
};

type Kept = { check?: Check; read: number };

const kept = new WeakMap<Environment, Kept>();

const read = async (env: Environment) => {
	const [check] = await rows<Check>(
		env,
		"SELECT matches, at FROM checks",
	).catch(() => [kept.get(env)?.check]);
	const now = { check, read: Date.now() };
	kept.set(env, now);
	return now;
};

export const lastCheck = async (env: Environment, context: Context) => {
	const known = kept.get(env);
	if (known && Date.now() - known.read > minute) context.waitUntil(read(env));
	const { check } = known ?? (await read(env));
	return check && Date.now() - check.at < 24 * 60 * minute ? check : undefined;
};

export const ago = (at: number) => {
	const minutes = Math.max(1, Math.round((Date.now() - at) / minute));
	const hours = Math.round(minutes / 60);
	if (minutes < 60) return `${minutes} min ago`;
	return hours === 1 ? "an hour ago" : `${hours} hours ago`;
};
