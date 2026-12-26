import { Database } from "bun:sqlite";
import { afterEach, beforeEach, spyOn } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import type { Environment, Statement } from "./environment.ts";
import { cent, dollar } from "./public/prices.js";
import {
	keyLabel,
	makeKey,
	makeVault,
	openVault,
	pack,
	partOf,
	readKey,
	sealText,
	sealVault,
} from "./public/vault.js";
import { frontOf, site } from "./site.ts";
import worker from "./worker.ts";

export const front = frontOf(site);
export const real = "real+key/123456";
export const series = `${front}/api.stlouisfed.org/fred/series?series_id=GDP`;

export const here = (path: string) => new URL(path, import.meta.url);

export type World = {
	sqlite: Database;
	env: Environment;
	sent: Request[];
	trips: number;
	reply: (request: Request) => Response | Promise<Response>;
};

export const world = {} as World;

const upstream = spyOn(globalThis, "fetch");

const databaseOn = (sqlite: Database) => {
	const prepare = (
		text: string,
		values: unknown[] = [],
	): Statement & { read: () => unknown[] } => {
		const read = () => sqlite.query(text).all(...(values as string[]));
		return {
			read,
			bind: (...given) => prepare(text, given),
			all: async <T>() => {
				world.trips++;
				return { results: read() as T[] };
			},
			run: async () => {
				world.trips++;
				read();
			},
		};
	};
	return {
		prepare,
		batch: async (statements: Statement[]) => {
			world.trips++;
			return sqlite.transaction(() =>
				(statements as ReturnType<typeof prepare>[]).map(({ read }) => ({
					results: read(),
				})),
			)();
		},
	};
};

export const startOver = () => {
	beforeEach(() => {
		const sqlite = new Database(":memory:");
		sqlite.exec("PRAGMA foreign_keys = ON");
		for (const name of readdirSync(here("migrations")).sort())
			sqlite.exec(readFileSync(here(`migrations/${name}`), "utf8"));
		Object.assign(world, {
			sqlite,
			env: {
				DB: databaseOn(sqlite),
				LIMIT: { limit: async () => ({ success: true }) },
			},
			sent: [],
			trips: 0,
			reply: () => new Response("ok"),
		});
		upstream.mockImplementation((async (url: string, init: RequestInit) => {
			const request = new Request(url, init);
			world.sent.push(request);
			return world.reply(request);
		}) as unknown as typeof fetch);
	});
	afterEach(() => {
		upstream.mockReset();
	});
};

export const ask = async (url: string, init: RequestInit = {}) => {
	const { body } = init;
	const headers = new Headers(init.headers);
	if (typeof body === "string" && !headers.has("content-length"))
		headers.set("Content-Length", String(Buffer.byteLength(body)));
	const waiting: Promise<unknown>[] = [];
	const response = await worker.fetch(
		new Request(url, { ...init, headers }),
		world.env,
		{ waitUntil: (work) => waiting.push(work) },
	);
	await Promise.all(waiting);
	return response;
};

export const tick = () => worker.scheduled(undefined, world.env);

export const bearer = (token: string, more = {}) => ({
	headers: { Authorization: `Bearer ${token}`, ...more },
});

export const pageAt = async (path: string, origin = site) =>
	(await ask(origin + path, { headers: { Accept: "text/html" } })).text();

export const start = async () => {
	const key = makeKey("passkey");
	const vault = makeVault();
	const { id, lock } = await readKey(key);
	const manage = (method: string, path: string, body?: object, as = id) =>
		ask(`${site}/api/${path}`, {
			method,
			headers: { Authorization: `Bearer ${as}` },
			body: body && JSON.stringify(body),
		});
	await manage("POST", "account", {
		kind: "passkey",
		vault: await sealVault(lock, vault),
	});
	const { account } = world.sqlite
		.query("SELECT account FROM logins WHERE id = ?")
		.get(new Bun.CryptoHasher("sha256").update(id).digest("hex")) as {
		account: string;
	};
	return {
		key,
		login: id,
		account,
		vault,
		manage,
		read: async () => (await manage("GET", "account")).json(),
		hire: async (cap?: number, changes = false) => {
			await Bun.sleep(2);
			const token = makeKey("key");
			const agent = await readKey(token);
			await manage("POST", "tokens", {
				id: agent.id,
				vault: await sealVault(agent.lock, vault),
				sealed: await sealText(vault, "agent key", token),
				cap,
				changes,
			});
			return { token, id: agent.id };
		},
		add: async (service: string, value = real) =>
			manage("PUT", `keys/${service}`, {
				sealed: await sealText(vault, keyLabel(service), value),
			}),
		lend: async (service: string, cap?: number, price = cap ? dollar : 0) =>
			manage("PUT", `shares/${service}`, {
				part: pack(await partOf(vault, keyLabel(service))),
				cap,
				price,
			}),
		addLogin: async (kind: string) => {
			await Bun.sleep(2);
			const next = await readKey(makeKey(kind));
			const { vault: stored } = await (await manage("GET", "account")).json();
			await manage("POST", "logins", {
				login: next.id,
				kind,
				vault: await sealVault(next.lock, await openVault(lock, stored)),
			});
			return next.id;
		},
	};
};

export const paidUp = () => {
	const secret = "whsec_test";
	world.env.STRIPE_KEY = "sk_test_x";
	world.env.STRIPE_WEBHOOK_SECRET = secret;
	const session = {
		id: "cs_1",
		url: "https://checkout.stripe.com/c/1",
		status: "open",
		payment_status: "unpaid",
		payment_intent: null as string | null,
		amount_total: 3245,
	};
	world.reply = () => Response.json(session);
	const pay = () =>
		Object.assign(session, {
			status: "complete",
			payment_status: "paid",
			payment_intent: "pi_1",
		});
	const hear = (
		type: string,
		object: object,
		using = secret,
		at = Date.now(),
	) => {
		const body = JSON.stringify({ type, data: { object } });
		const time = Math.floor(at / 1000);
		const signature = new Bun.CryptoHasher("sha256", using)
			.update(`${time}.${body}`)
			.digest("hex");
		return ask(`${site}/api/stripe`, {
			method: "POST",
			headers: { "Stripe-Signature": `t=${time},v1=${signature}` },
			body,
		});
	};
	return { session, pay, hear };
};

export const sharing = async (cents = 1000, cap?: number) => {
	paidUp();
	world.env.SHARE_KEY = "s".repeat(43);
	world.reply = () => new Response("ok");
	const lender = await start();
	const borrower = await start();
	world.sqlite
		.query("UPDATE accounts SET micros = ? WHERE id = ?")
		.run(cents * cent, borrower.account);
	const { token, id } = await borrower.hire(cap);
	const inCents = async ({ read }: typeof lender) =>
		(await read()).credits.micros / cent;
	return {
		lender,
		borrower,
		share: async (
			key = real,
			service = "fred",
			limit?: number,
			price?: number,
		) => {
			await lender.add(service, key);
			return lender.lend(service, limit, price);
		},
		token,
		id,
		give: async () => {
			await borrower.add("eia", "my-eia-key-1");
			return borrower.lend("eia");
		},
		allow: (service = "fred", most = service === "fred" ? 0 : dollar) =>
			borrower.manage("PUT", `borrows/${service}`, { most }),
		call: (more = {}) => ask(series, { ...bearer(token), ...more }),
		search: (more = {}, path = "api.exa.ai/search") =>
			ask(`${front}/${path}`, {
				method: "POST",
				body: '{"query":"heat pumps"}',
				...bearer(token, { "Content-Type": "application/json" }),
				...more,
			}),
		cents: async () => [await inCents(lender), await inCents(borrower)],
	};
};

export const costs =
	(dollars: unknown, more = {}) =>
	() =>
		Response.json({ results: [], costDollars: { total: dollars }, ...more });
