export type Statement = {
	bind: (...values: unknown[]) => Statement;
	all: <T>() => Promise<{ results: T[] }>;
	run: () => Promise<unknown>;
};

export type Environment = {
	DB: {
		prepare: (text: string) => Statement;
		batch: (statements: Statement[]) => Promise<{ results: unknown[] }[]>;
	};
	LIMIT: { limit: (by: { key: string }) => Promise<{ success: boolean }> };
	STRIPE_KEY?: string;
	STRIPE_WEBHOOK_SECRET?: string;
	SHARE_KEY?: string;
};

export type Context = { waitUntil: (work: Promise<unknown>) => void };

export const minute = 60_000;

export const time = {
	now: "unixepoch() * 1000",
	today: "unixepoch('now', 'start of day') * 1000",
	month: "unixepoch('now', 'start of month') * 1000",
};

export const sql = (env: Environment, text: string, ...values: unknown[]) =>
	env.DB.prepare(text).bind(...values);

export const rows = async <T>(
	env: Environment,
	text: string,
	...values: unknown[]
) => (await sql(env, text, ...values).all<T>()).results;

export const run = (env: Environment, text: string, ...values: unknown[]) =>
	sql(env, text, ...values).run();

export const together = async <T extends unknown[][]>(
	env: Environment,
	...statements: Statement[]
) => (await env.DB.batch(statements)).map(({ results }) => results) as T;

export const problem = (status: number, error: string) =>
	Response.json({ error }, { status });

export const incomplete = () =>
	problem(400, "Something's missing. Reload the page.");

export const done = () => new Response(null, { status: 204 });

export const created = () => new Response(null, { status: 201 });

export const readJson = async (request: Request) =>
	((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>;
