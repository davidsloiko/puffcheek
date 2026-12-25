export type Statement = {
	bind: (...values: unknown[]) => Statement;
	all: <T>() => Promise<{ results: T[] }>;
	run: () => Promise<unknown>;
};

export type Environment = {
	DB: {
		prepare: (sql: string) => Statement;
		batch: (statements: Statement[]) => Promise<unknown>;
	};
	LIMIT: { limit: (by: { key: string }) => Promise<{ success: boolean }> };
	STRIPE_KEY?: string;
	STRIPE_WEBHOOK_SECRET?: string;
	SHARE_KEY?: string;
};

export type Context = { waitUntil: (work: Promise<unknown>) => void };

export const problem = (status: number, error: string) =>
	Response.json({ error }, { status });

export const readJson = async (request: Request) =>
	((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>;

export const rows = async <T>(
	env: Environment,
	sql: string,
	...values: unknown[]
) =>
	(
		await env.DB.prepare(sql)
			.bind(...values)
			.all<T>()
	).results;

export const run = (env: Environment, sql: string, ...values: unknown[]) =>
	env.DB.prepare(sql)
		.bind(...values)
		.run();
