import { type Environment, rows, run } from "./environment.ts";
import { compared, name, repository } from "./site.ts";

type Check = { matches: number; at: number };

const minute = 60_000;

export const askGitHub = async (env: Environment) => {
	if (!compared) return;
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

let kept: { env?: Environment; check?: Check; read: number } = { read: 0 };

export const lastCheck = async (env: Environment) => {
	if (kept.env !== env || Date.now() - kept.read > minute) {
		const [check] = await rows<Check>(env, "SELECT matches, at FROM checks");
		kept = { env, check, read: Date.now() };
	}
	const { check } = kept;
	return check && Date.now() - check.at < 24 * 60 * minute ? check : undefined;
};

export const ago = (at: number) => {
	const minutes = Math.max(1, Math.round((Date.now() - at) / minute));
	const hours = Math.round(minutes / 60);
	if (minutes < 60) return `${minutes} min ago`;
	return hours === 1 ? "an hour ago" : `${hours} hours ago`;
};
