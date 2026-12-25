import { Database } from "bun:sqlite";
import { afterEach, beforeEach, expect, spyOn, test } from "bun:test";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { apis, holderOf, holders, lentCalls, queryOf } from "./apis.ts";
import type { Environment, Statement } from "./environment.ts";
import { formsOf, hiding } from "./proxy.ts";
import {
	makeKey,
	makeVault,
	openText,
	openVault,
	pack,
	readKey,
	sealClaim,
	sealKey,
	sealText,
	sealVault,
} from "./public/vault.js";
import { frontOf, site } from "./site.ts";
import worker from "./worker.ts";

const front = frontOf(site);
const real = "real+key/123456";
const month = 30 * 24 * 60 * 60 * 1000;

const here = (path: string) => new URL(path, import.meta.url);

let sqlite: Database;
let env: Environment;
let sent: Request[];
let reply: (request: Request) => Response;
let waiting: Promise<unknown>[];
const upstream = spyOn(globalThis, "fetch");

beforeEach(() => {
	sqlite = new Database(":memory:");
	sqlite.exec("PRAGMA foreign_keys = ON");
	for (const name of readdirSync(here("migrations")).sort())
		sqlite.exec(readFileSync(here(`migrations/${name}`), "utf8"));
	const prepare = (sql: string, values: unknown[] = []): Statement => ({
		bind: (...given) => prepare(sql, given),
		all: async <T>() => ({
			results: sqlite.query(sql).all(...(values as string[])) as T[],
		}),
		run: async () => sqlite.query(sql).run(...(values as string[])),
	});
	env = {
		DB: {
			prepare,
			batch: async (statements) => {
				for (const statement of statements) await statement.run();
			},
		},
		LIMIT: { limit: async () => ({ success: true }) },
	};
	sent = [];
	waiting = [];
	reply = () => new Response("ok");
	upstream.mockImplementation((async (url: string, init: RequestInit) => {
		const request = new Request(url, init);
		sent.push(request);
		return reply(request);
	}) as unknown as typeof fetch);
});

afterEach(() => {
	upstream.mockReset();
});

const ask = async (url: string, init?: RequestInit) => {
	const response = await worker.fetch(new Request(url, init), env, {
		waitUntil: (work) => waiting.push(work),
	});
	await Promise.all(waiting);
	return response;
};

const start = async () => {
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
	return {
		key,
		login: id,
		vault,
		manage,
		read: async () => (await manage("GET", "account")).json(),
		hire: async (cap?: number, changes = false) => {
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
				sealed: await sealKey(vault, service, value),
			}),
		lend: async (service: string, cap?: number, price = cap ? 1_000_000 : 0) =>
			manage("PUT", `shares/${service}`, { vault: pack(vault), cap, price }),
		addLogin: async (kind: string) => {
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

const bearer = (token: string, more = {}) => ({
	headers: { Authorization: `Bearer ${token}`, ...more },
});

const series = `${front}/api.stlouisfed.org/fred/series?series_id=GDP`;

test("the real key goes where the API reads it, and nothing else changes", async () => {
	const { add, hire } = await start();
	const { token } = await hire();
	await add("fred");
	await add("companies-house");
	await add("courtlistener");
	await ask(`${series}&tags=a;b%20c&x[]=1`, bearer(token));
	expect(sent[0]?.url).toBe(
		`https://api.stlouisfed.org/fred/series?series_id=GDP&tags=a;b%20c&x[]=1&api_key=${encodeURIComponent(real)}`,
	);
	expect(sent[0]?.headers.has("authorization")).toBeFalse();
	const house = "api.company-information.service.gov.uk/company/1";
	await ask(`${front}/${house}`, bearer(token));
	expect(sent[1]?.headers.get("authorization")).toBe(
		`Basic ${btoa(`${real}:`)}`,
	);
	await ask(`${front}/www.courtlistener.com/api/rest/v4/`, bearer(token));
	expect(sent[2]?.headers.get("authorization")).toBe(`Token ${real}`);
});

test("an agent key works in the place the API's docs name, too", async () => {
	const { add, hire } = await start();
	const { token } = await hire();
	await add("fred");
	await add("companies-house");
	await ask(`${series}&api_key=${token}`);
	expect(sent[0]?.url).toBe(
		`https://api.stlouisfed.org/fred/series?series_id=GDP&api_key=${encodeURIComponent(real)}`,
	);
	await ask(`${front}/api.company-information.service.gov.uk/company/1`, {
		headers: { Authorization: `Basic ${btoa(`${token}:`)}` },
	});
	expect(sent[1]?.headers.get("authorization")).toBe(
		`Basic ${btoa(`${real}:`)}`,
	);
});

test("an agent can't have the real key put anywhere else", async () => {
	const { add, hire } = await start();
	const { token } = await hire(undefined, true);
	await add("fred");
	await add("jina");
	await add("github");
	const attempts: [string, RequestInit][] = [
		[`${front}/r.jina.ai/https://evil.com/?k=${token}`, bearer(token)],
		[`${series}&note=${token}`, bearer(token)],
		[`${front}/api.stlouisfed.org/${token}`, {}],
		[series, bearer(token, { "X-Note": token })],
	];
	for (const [url, init] of attempts)
		expect((await ask(url, init)).status).toBe(400);
	expect(sent).toEqual([]);
	const body = JSON.stringify({ files: { a: { content: token } } });
	for (const type of ["application/json", "APPLICATION/JSON", "text/plain"])
		await ask(`${front}/api.github.com/gists`, {
			method: "POST",
			...bearer(token, { "Content-Type": type }),
			body,
		});
	expect(sent).toHaveLength(3);
	for (const request of sent) expect(await request.text()).toBe(body);
});

test("an agent key can't log in, or read anything about the account", async () => {
	const { add, hire, read, login, manage } = await start();
	const { token, id } = await hire();
	await add("fred");
	const { id: derived } = await readKey(token);
	for (const as of [token, id, derived])
		for (const [method, path] of [
			["GET", "account"],
			["PUT", "keys/fred"],
			["DELETE", "account"],
			["POST", "tokens"],
		] as const)
			expect((await manage(method, path, {}, as)).status).toBe(401);
	const [stored] = sqlite.query("SELECT sealed FROM keys").all() as {
		sealed: string;
	}[];
	const overview = JSON.stringify(await read());
	expect(overview).toInclude('"service":"fred"');
	expect(overview).not.toInclude(stored?.sealed ?? "");
	expect(overview).not.toInclude(login);
});

test("the database holds nothing that opens a key or logs in", async () => {
	const { add, hire, key, login } = await start();
	const { token } = await hire();
	await add("fred");
	await ask(series, bearer(token));
	const held = JSON.stringify(
		["accounts", "logins", "tokens", "keys", "marks", "calls"].map((table) =>
			sqlite.query(`SELECT * FROM ${table}`).all(),
		),
	);
	expect(held).toInclude('"service":"fred"');
	for (const secret of [real, key, login, token])
		expect(held).not.toInclude(secret);
	const { login: stored } = sqlite
		.query("SELECT id AS login FROM logins")
		.get() as {
		login: string;
	};
	expect((await ask(`${site}/api/account`, bearer(stored))).status).toBe(401);
});

test("keys, notes and stars come back to their owner, and only encrypted", async () => {
	const { hire, manage, read, vault } = await start();
	const { token, id } = await hire();
	const note = await sealText(vault, "note for fred", "resets monthly");
	await manage("PUT", "marks/fred", { star: true, note });
	await manage("PUT", "marks/sec", { star: true });
	await manage("PUT", "marks/sec", { star: false });
	const mine = await read();
	expect(mine.marks).toEqual([
		{ service: "fred", star: 1, note },
		{ service: "sec", star: 0, note: null },
	]);
	expect(JSON.stringify(mine)).not.toInclude(token);
	expect(await openText(vault, "note for fred", note)).toBe("resets monthly");
	expect(await openText(vault, "agent key", mine.tokens[0].sealed)).toBe(token);
	expect(openText(makeVault(), "note for fred", note)).rejects.toThrow();
	const renamed = await sealText(vault, "agent key", token);
	const theirs = await start();
	await theirs.manage("PUT", `tokens/${id}`, { sealed: note });
	await manage("PUT", `tokens/${id}`, { sealed: renamed });
	expect((await read()).tokens[0].sealed).toBe(renamed);
	expect((await manage("PUT", "marks/evil", { star: true })).status).toBe(400);
	expect(
		(await manage("PUT", "marks/fred", { note: "x".repeat(40_000) })).status,
	).toBe(400);
});

test("a revoked agent stops at once, and the others go on", async () => {
	const { add, hire, manage } = await start();
	const [one, two] = [await hire(), await hire()];
	await add("fred");
	expect((await ask(series, bearer(one.token))).status).toBe(200);
	await manage("DELETE", `tokens/${one.id}`);
	expect((await ask(series, bearer(one.token))).status).toBe(401);
	expect((await ask(series, bearer(two.token))).status).toBe(200);
});

test("an account can have several ways in, and only one password", async () => {
	const { add, addLogin, login, manage } = await start();
	await add("fred");
	const old = await addLogin("password");
	const next = await addLogin("password");
	const phone = await addLogin("passkey");
	const status = async (as: string) =>
		(await manage("GET", "account", undefined, as)).status;
	expect(await status(old)).toBe(401);
	for (const as of [login, next, phone]) expect(await status(as)).toBe(200);
	const seen = async (as: string) =>
		(await manage("GET", "account", undefined, as)).json();
	const { logins, keys } = await seen(phone);
	expect(keys).toMatchObject([{ service: "fred" }]);
	expect(logins.map(({ kind }: { kind: string }) => kind)).toEqual([
		"passkey",
		"password",
		"passkey",
	]);
	const [first, , mine] = logins;
	expect((await manage("DELETE", `logins/${mine.id}`, {}, phone)).status).toBe(
		400,
	);
	await (await start()).manage("DELETE", `logins/${first.id}`);
	expect(await status(login)).toBe(200);
	await manage("DELETE", `logins/${first.id}`, {}, phone);
	expect(await status(login)).toBe(401);
	expect(JSON.stringify(logins)).not.toInclude(phone);
});

test("one account can't use or change another's things", async () => {
	const [mine, theirs] = [await start(), await start()];
	await mine.add("fred");
	const { id } = await mine.hire();
	const { token } = await theirs.hire();
	expect((await ask(series, bearer(token))).status).toBe(401);
	await theirs.manage("DELETE", `tokens/${id}`);
	await theirs.manage("DELETE", "keys/fred");
	expect(await mine.read()).toMatchObject({
		tokens: [{ id }],
		keys: [{ service: "fred" }],
	});
});

test("deleting an account deletes everything in it", async () => {
	const { add, hire, manage } = await start();
	const { token } = await hire();
	await add("fred");
	await ask(series, bearer(token));
	await manage("DELETE", "account");
	for (const table of [
		"accounts",
		"logins",
		"tokens",
		"keys",
		"marks",
		"calls",
	])
		expect(sqlite.query(`SELECT * FROM ${table}`).all()).toEqual([]);
});

test("a stored key opens only for the API it was sealed for", async () => {
	const { add, hire } = await start();
	const { token } = await hire();
	await add("fred");
	sqlite.query("UPDATE keys SET service = 'jina'").run();
	await expect(
		ask(`${front}/r.jina.ai/https://a.com`, bearer(token)),
	).rejects.toThrow();
	expect(sent).toEqual([]);
});

test("an API that needs no key works without one, and gets none", async () => {
	expect(
		(await ask(`${front}/api.gleif.org/api/v1/lei-records?a=1`)).status,
	).toBe(200);
	expect(sent[0]?.url).toBe("https://api.gleif.org/api/v1/lei-records?a=1");
	const { add, hire } = await start();
	const { token } = await hire();
	await ask(`${front}/api.gleif.org/`, bearer(token));
	expect(sent[1]?.headers.has("authorization")).toBeFalse();
	await add("census");
	await ask(`${front}/geocoding.geo.census.gov/geocoder/`, bearer(token));
	expect(sent[2]?.url).toBe("https://geocoding.geo.census.gov/geocoder/");
	expect(sqlite.query("SELECT count(*) AS n FROM calls").get()).toEqual({
		n: 2,
	});
});

test("nothing is sent without a needed key, or outside the catalog", async () => {
	const { hire, key } = await start();
	const { token } = await hire();
	expect((await ask(series)).status).toBe(401);
	const missing = await ask(series, bearer(token));
	expect(missing.status).toBe(401);
	expect(await missing.text()).toInclude(`${site}/#fred`);
	const wrong = await ask(series, bearer(key));
	expect(wrong.status).toBe(400);
	expect(await wrong.text()).toInclude("log in to");
	for (const path of [
		"/evil.com/",
		"/api.gleif.org:8080/",
		"/api.gleif.org@evil.com/",
		"/api.gleif.org%2f.evil.com/",
	])
		expect((await ask(front + path, bearer(token))).status).toBe(404);
	expect(sent).toEqual([]);
});

test("a host that's listed with a path is only reached under that path", async () => {
	const raw = `${front}/raw.githubusercontent.com`;
	expect((await ask(`${raw}/cisagov/kev-data/main/a.json`)).ok).toBeTrue();
	for (const path of [
		"/someone/else/main/a.html",
		"/cisagov/kev-data/../../someone/else/a.html",
		"/cisagov/kev-data/%2e%2e/%2e%2e/someone/else/a.html",
	])
		expect((await ask(raw + path)).status).toBe(404);
	expect(sent).toHaveLength(1);
});

test("a key in the answer is hidden in every usual form, however it's split up", async () => {
	const key = 'ab"c+d/ef=12345';
	const forms = [
		key,
		encodeURIComponent(key),
		JSON.stringify(key).slice(1, -1),
		btoa(key),
		btoa(`${key}:`),
		btoa(`api:${key}`),
		btoa(`user:${key}`),
		btoa(`x-key:${key}:x`),
	];
	const text = `start ${forms.join(" and ")} end ab"c+d`;
	const visible = [
		key,
		encodeURIComponent(key),
		JSON.stringify(key).slice(1, -1),
	];
	const middle = btoa(key).slice(4, 16);
	for (let size = 1; size <= 60; size++) {
		const parts = new ReadableStream<Uint8Array>({
			start(out) {
				for (let at = 0; at < text.length; at += size)
					out.enqueue(new TextEncoder().encode(text.slice(at, at + size)));
				out.close();
			},
		});
		const clean = await new Response(
			parts.pipeThrough(hiding(formsOf(key))),
		).text();
		expect(clean.match(/KEY_HIDDEN/g)).toHaveLength(forms.length);
		for (const form of [...visible, middle]) expect(clean).not.toInclude(form);
		expect(clean).toStartWith("start KEY_HIDDEN and");
		expect(clean).toEndWith('end ab"c+d');
	}
});

test("redirects aren't followed, and come back through us without the key", async () => {
	const { add, hire } = await start();
	const { token } = await hire();
	await add("fred");
	const location = async (to: string) => {
		reply = () =>
			new Response(null, { status: 302, headers: { location: to } });
		return (await ask(series, bearer(token))).headers.get("location");
	};
	expect(await location(`/v2?a=1&api_key=${encodeURIComponent(real)}`)).toBe(
		`${front}/api.stlouisfed.org/v2?a=1&api_key=${token}`,
	);
	expect(
		await location(`https://elsewhere.com/?k=${encodeURIComponent(real)}`),
	).toBe("https://elsewhere.com/?k=KEY_HIDDEN");
	expect(sent.every(({ redirect }) => redirect === "manual")).toBeTrue();
});

test("both keys of an API that has two are filled in, and hidden again", async () => {
	const { add, hire } = await start();
	const { token } = await hire();
	await add("porkbun", "pk1_first:sk1_second:part");
	reply = () => new Response("saw pk1_first and sk1_second:part");
	const response = await ask(
		`${front}/api.porkbun.com/api/json/v3/ping`,
		bearer(token),
	);
	expect(sent[0]?.headers.get("x-api-key")).toBe("pk1_first");
	expect(sent[0]?.headers.get("x-secret-api-key")).toBe("sk1_second:part");
	expect(await response.text()).toBe("saw KEY_HIDDEN and KEY_HIDDEN");
});

test("Podcast Index calls are signed on the way", async () => {
	const { add, hire } = await start();
	const { token } = await hire();
	await add("podcast-index", "THEKEY12:thesecret");
	await ask(
		`${front}/api.podcastindex.org/api/1.0/podcasts/trending`,
		bearer(token),
	);
	const headers = sent[0]?.headers;
	const date = headers?.get("x-auth-date") ?? "";
	expect(headers?.get("x-auth-key")).toBe("THEKEY12");
	expect(headers?.get("authorization")).toBe(
		new Bun.CryptoHasher("sha1")
			.update(`THEKEY12thesecret${date}`)
			.digest("hex"),
	);
});

test("one shared key serves every API that takes it, and no other", async () => {
	const { add, hire } = await start();
	const { token } = await hire();
	const sharing = apis.filter((api) => holderOf(api) === "api-data-gov");
	expect(sharing.length).toBeGreaterThan(5);
	await add("api-data-gov");
	for (const api of sharing) {
		await ask(`${front}/${api.call.replace("$KEY", token)}`);
		expect(sent.at(-1)?.url).toInclude(encodeURIComponent(real));
	}
	expect((await ask(series, bearer(token))).status).toBe(401);
});

test("an answer can't act as part of our site", async () => {
	reply = () =>
		new Response("<script>", {
			headers: { "Set-Cookie": "a=1", "Content-Type": "text/html" },
		});
	const response = await ask(`${front}/web.archive.org/web/2020/x`);
	expect(response.headers.get("content-security-policy")).toBe("sandbox");
	expect(response.headers.has("set-cookie")).toBeFalse();
	expect(response.headers.get("content-type")).toBe("text/html");
	const opened = await ask(`${front}/web.archive.org/web/2020/x`, {
		headers: { "Sec-Fetch-Mode": "navigate" },
	});
	expect(opened.headers.get("content-type")).toInclude("text/plain");
	const beside = await ask(`${site}/web.archive.org/web/2020/x`);
	expect(beside.status).toBe(404);
	expect(sent).toHaveLength(2);
});

test("who's calling isn't passed on, and a tool's default name is replaced", async () => {
	const seen = async (headers: Record<string, string>) => {
		await ask(`${front}/api.gleif.org/`, { headers });
		return Object.fromEntries(sent.at(-1)?.headers ?? []);
	};
	const headers = await seen({
		"CF-Connecting-IP": "192.0.2.1",
		"X-Forwarded-For": "192.0.2.1",
		"User-Agent": "curl/8.14.1",
		Accept: "application/json",
	});
	expect(Object.keys(headers).sort()).toEqual(["accept", "user-agent"]);
	expect(headers["user-agent"]).toInclude("Puffcheek");
	expect(
		await seen({ "User-Agent": "Jane Doe jane@example.com" }),
	).toMatchObject({
		"user-agent": "Jane Doe jane@example.com",
	});
});

test("calls are forgotten after 30 days", async () => {
	const { hire } = await start();
	const { token } = await hire();
	await ask(`${front}/api.gleif.org/`, bearer(token));
	await ask(`${front}/api.fdic.gov/banks/`, bearer(token));
	sqlite
		.query("UPDATE calls SET at = ? WHERE service = 'gleif'")
		.run(Date.now() - month - 1);
	await worker.scheduled(undefined, env);
	expect(sqlite.query("SELECT service FROM calls").all()).toEqual([
		{ service: "fdic" },
	]);
});

test("www and plain HTTP go to the bare domain, and calls refuse plain HTTP", async () => {
	const visit = async (url: string) => {
		const response = await ask(url, { headers: { Accept: "text/html" } });
		return response.headers.get("location") ?? response.status;
	};
	expect(await visit(`http://${new URL(site).host}/login?a=1`)).toBe(
		`${site}/login?a=1`,
	);
	expect(await visit(`${site.replace("://", "://www.")}/login`)).toBe(
		`${site}/login`,
	);
	expect(await visit("http://localhost:3000/")).toBe(200);
	expect(await visit(`${site}/fred`)).toBe(`${site}/#fred`);
	expect(await visit(series.replace("https:", "http:"))).toBe(403);
});

const paidUp = () => {
	const secret = "whsec_test";
	env.STRIPE_KEY = "sk_test_x";
	env.STRIPE_WEBHOOK_SECRET = secret;
	const session = {
		id: "cs_1",
		url: "https://checkout.stripe.com/c/1",
		status: "open",
		payment_status: "unpaid",
		payment_intent: null as string | null,
		amount_total: 3245,
	};
	reply = () => Response.json(session);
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

test("a top-up counts once, and only when it's paid", async () => {
	const { manage, read } = await start();
	const { session, pay, hear } = paidUp();
	const cents = async () => (await read()).credits.cents;
	expect(
		await (await manage("POST", "topups", { cents: 2500 })).json(),
	).toEqual({
		url: session.url,
	});
	const asked = new URLSearchParams(await sent[0]?.text());
	expect(asked.get("line_items[0][price_data][unit_amount]")).toBe("2500");
	expect(asked.get("line_items[1][price_data][unit_amount]")).toBe("280");
	expect(await cents()).toBe(0);
	await hear("checkout.session.completed", session);
	expect(await cents()).toBe(0);
	pay();
	await hear("checkout.session.completed", session);
	await hear("checkout.session.completed", session);
	expect(await cents()).toBe(2500);
});

test("a top-up arrives even if Stripe's message doesn't", async () => {
	const { manage, read } = await start();
	const { pay } = paidUp();
	await manage("POST", "topups", { cents: 1000 });
	pay();
	await worker.scheduled(undefined, env);
	expect((await read()).credits.cents).toBe(1000);
});

test("refunds and disputes take credits back, and undone ones return them", async () => {
	const { manage, read } = await start();
	const { session, pay, hear } = paidUp();
	const cents = async () => (await read()).credits.cents;
	await manage("POST", "topups", { cents: 2500 });
	pay();
	await hear("checkout.session.completed", session);
	const refund = { id: "re_1", amount: 1623, payment_intent: "pi_1" };
	await hear("refund.created", { ...refund, status: "pending" });
	await hear("refund.updated", { ...refund, status: "succeeded" });
	expect(await cents()).toBe(1250);
	await hear("refund.failed", { ...refund, status: "failed" });
	expect(await cents()).toBe(2500);
	const dispute = { id: "du_1", amount: 3120, payment_intent: "pi_1" };
	await hear("charge.dispute.created", {
		...dispute,
		status: "needs_response",
	});
	expect(await cents()).toBe(0);
	await hear("charge.dispute.closed", { ...dispute, status: "won" });
	expect(await cents()).toBe(2500);
});

test("a disputed payment that was partly refunded only loses what's left", async () => {
	const { manage, read } = await start();
	const { session, pay, hear } = paidUp();
	await manage("POST", "topups", { cents: 1234 });
	pay();
	await hear("checkout.session.completed", session);
	const about = { payment_intent: "pi_1" };
	await hear("refund.created", {
		...about,
		id: "re_1",
		amount: 1000,
		status: "succeeded",
	});
	await hear("charge.dispute.created", {
		...about,
		id: "du_1",
		amount: 3245,
		status: "needs_response",
	});
	expect((await read()).credits.cents).toBe(0);
});

test("only Stripe can say that something was paid", async () => {
	const { manage, read } = await start();
	const { session, hear } = paidUp();
	await manage("POST", "topups", { cents: 1000 });
	const paid = { ...session, payment_status: "paid", payment_intent: "pi_9" };
	const minute = 60_000;
	for (const attempt of [
		hear("checkout.session.completed", paid, "wrong"),
		hear(
			"checkout.session.completed",
			paid,
			"whsec_test",
			Date.now() - 6 * minute,
		),
		ask(`${site}/api/stripe`, { method: "POST", body: "{}" }),
	])
		expect((await attempt).status).toBe(400);
	expect((await read()).credits.cents).toBe(0);
	for (const cents of [499, 100_001, 500.5, "1000", null])
		expect((await manage("POST", "topups", { cents })).status).toBe(400);
	env.STRIPE_KEY = undefined;
	expect((await read()).credits).toBeNull();
});

test("the catalog is sound", () => {
	const ids = [...apis, ...holders].map(({ id }) => id);
	expect(new Set(apis.map(({ id }) => id)).size).toBe(apis.length);
	expect(ids.every((id) => /^[a-z\d-]+$/.test(id))).toBeTrue();
	for (const api of apis) {
		expect(existsSync(here(`public/logos/${api.id}.webp`))).toBeTrue();
		expect(
			api.hosts.some((host) =>
				api.call.startsWith(host.includes("/") ? host : `${host}/`),
			),
		).toBeTrue();
		expect(Boolean(api.key)).toBe(
			Boolean(queryOf(api) ?? api.header) || api.id === "podcast-index",
		);
		expect(api.body ?? "").not.toInclude("$KEY");
	}
});

test("Try it makes an API's own example call, and nothing else", async () => {
	const attempt = (id: string, more = {}) =>
		ask(`${site}/api/try/${id}`, { method: "POST", ...more });
	const first = await attempt("gleif");
	expect(first.headers.get("content-type")).toStartWith("text/plain");
	expect(await first.text()).toBe("ok");
	expect(sent.map(({ url }) => new URL(url).host)).toEqual(["api.gleif.org"]);
	expect((await attempt("fred")).status).toBe(401);
	expect((await attempt("gleif/more")).status).toBe(401);
	expect((await attempt("gleif", { body: "null" })).status).toBe(200);
	sent.pop();
	expect((await ask(`${site}/api/try/gleif`)).status).toBe(401);
	expect(sent.length).toBe(1);
	const { add, hire } = await start();
	await add("fred");
	const { token } = await hire();
	const response = await attempt("fred", bearer(token));
	expect(response.status).toBe(200);
	expect(sent[1]?.url).toInclude(`series_id=GDP`);
	expect(sent[1]?.url).toInclude("api_key=");
	expect(sent[1]?.url).not.toInclude(token);
	const custom = (call: string, more = {}) =>
		attempt("fred", { ...bearer(token, more), body: JSON.stringify({ call }) });
	expect((await custom("api.stlouisfed.org/fred/releases?a=1")).status).toBe(
		200,
	);
	expect(sent[2]?.url).toStartWith(
		"https://api.stlouisfed.org/fred/releases?a",
	);
	for (const call of [
		"api.gleif.org/api/v1/lei-records",
		"api.stlouisfed.org.evil.com/fred",
		"evil.com/api.stlouisfed.org/",
		"api.stlouisfed.org/../evil.com/",
		"/evil.com",
		"",
	])
		expect((await custom(call)).status).toBe(400);
	const elsewhere = { "Sec-Fetch-Site": "cross-site" };
	const crossed = await custom("api.stlouisfed.org/fred/", elsewhere);
	expect(crossed.status).toBe(401);
	expect(sent).toHaveLength(3);
	const { calls } = await (await start()).read();
	expect(calls).toEqual([]);
});

const sharing = async (cents = 1000, cap?: number) => {
	paidUp();
	env.SHARE_KEY = "s".repeat(43);
	reply = () => new Response("ok");
	const lender = await start();
	const borrower = await start();
	const share = async (
		key = real,
		service = "fred",
		limit?: number,
		price?: number,
	) => {
		await lender.add(service, key);
		return lender.lend(service, limit, price);
	};
	const { account } = sqlite
		.query("SELECT account FROM logins ORDER BY rowid DESC")
		.get() as { account: string };
	sqlite.exec(
		`INSERT INTO ledger (id, account, micros, what, at, payment) VALUES ('t', '${account}', ${cents * 10_000}, 'Top-up', 1, 'pi')`,
	);
	const { token, id } = await borrower.hire(cap);
	const body = '{"query":"heat pumps"}';
	return {
		lender,
		borrower,
		share,
		token,
		id,
		give: async () => {
			await borrower.add("eia", "my-eia-key-1");
			return borrower.lend("eia");
		},
		allow: (service = "fred", most = service === "fred" ? 0 : 1_000_000) =>
			borrower.manage("PUT", `borrows/${service}`, { most }),
		call: (more = {}) => ask(series, { ...bearer(token), ...more }),
		search: (more = {}, path = "api.exa.ai/search") =>
			ask(`${front}/${path}`, {
				method: "POST",
				body,
				...bearer(token, { "Content-Type": "application/json" }),
				...more,
			}),
		cents: async () => [
			(await lender.read()).credits.cents,
			(await borrower.read()).credits.cents,
		],
	};
};

const costs =
	(dollars: unknown, more = {}) =>
	() =>
		Response.json({ results: [], costDollars: { total: dollars }, ...more });

test("a paid call on a shared key costs what the API says it cost", async () => {
	const { lender, borrower, share, allow, search, cents, token } =
		await sharing();
	const invalid = () => new Response("no query", { status: 400 });
	reply = invalid;
	expect((await share(real, "exa", 2000)).status).toBe(204);
	expect(sent.at(-1)?.method).toBe("POST");
	expect(await sent.at(-1)?.text()).toBe("{}");
	const off = await search();
	expect(off.status).toBe(401);
	expect(await off.text()).toInclude("pay for each call with credits");
	await allow("exa");
	sent = [];
	reply = costs(0.007, { note: `your key is ${real}` });
	const answer = await search();
	expect(answer.status).toBe(200);
	expect(await answer.text()).toInclude("your key is KEY_HIDDEN");
	expect(sent).toHaveLength(1);
	expect(sent[0]?.headers.get("x-api-key")).toBe(real);
	expect(await sent[0]?.text()).toBe('{"query":"heat pumps"}');
	expect(JSON.stringify([...(sent[0]?.headers ?? [])])).not.toInclude(token);
	expect(await cents()).toEqual([0.7, 999.3]);
	reply = costs(0.0301);
	await search();
	expect(await cents()).toEqual([3.71, 996.29]);
	const [shared] = (await lender.read()).shares;
	expect(shared).toMatchObject({ service: "exa", cap: 2000, used: 3.71 });
	const theirs = await borrower.read();
	expect(theirs.credits.entries).toMatchObject([
		{ what: "Exa calls", cents: -3.71 },
		{ what: "Top-up", cents: 1000 },
	]);
	expect(theirs.tokens[0].spent).toBe(3.71);
	expect(theirs.calls[0]).toMatchObject({ name: "Exa", status: 200 });
	const linked = sqlite
		.query("SELECT * FROM ledger WHERE micros < 0 AND lender IS NOT NULL")
		.all();
	expect(linked).toEqual([]);
});

test("nobody pays for a paid call that fails or doesn't say its cost", async () => {
	const { lender, share, allow, search, cents } = await sharing();
	reply = () => new Response("{}", { status: 400 });
	await share(real, "exa", 2000);
	await allow("exa");
	for (const status of [400, 404, 500]) {
		reply = () => new Response("{}", { status });
		expect((await search()).status).toBe(status);
	}
	expect(await cents()).toEqual([0, 1000]);
	const log = spyOn(console, "error").mockImplementation(() => {});
	reply = () => Response.json({ results: ["found"] });
	expect((await search()).status).toBe(200);
	expect(log).toHaveBeenCalledTimes(1);
	log.mockRestore();
	expect(await cents()).toEqual([0, 1000]);
	expect((await lender.read()).shares[0].refused).toBeNumber();
	reply = costs(0.007);
	expect((await search()).status).toBe(401);
	expect(sqlite.query("SELECT * FROM ledger WHERE held").all()).toEqual([]);
});

test("a key that ran out of money is skipped until later", async () => {
	const { lender, share, allow, search, cents } = await sharing();
	reply = () => new Response("{}", { status: 400 });
	await share(real, "exa", 2000);
	await allow("exa");
	reply = () => new Response("no credits", { status: 402 });
	expect((await search()).status).toBe(401);
	expect((await lender.read()).shares[0].refused).toBeNumber();
	reply = () => new Response("{}");
	expect(
		(await share("me@example.com:secret-1", "dataforseo", 500)).status,
	).toBe(204);
	expect(sent.at(-1)?.url).toBe(
		"https://api.dataforseo.com/v3/appendix/user_data",
	);
	reply = () => Response.json({ status_code: 40210, cost: 0 });
	await allow("dataforseo");
	const serp = "api.dataforseo.com/v3/serp/google/organic/live/advanced";
	expect((await search({}, serp)).status).toBe(401);
	expect(await cents()).toEqual([0, 1000]);
	sqlite.exec("UPDATE shares SET refused = refused - 3600001");
	reply = () => Response.json({ status_code: 20000, cost: 0.002 });
	expect((await search({}, serp)).status).toBe(200);
	expect(sent.at(-1)?.headers.get("authorization")).toBe(
		`Basic ${btoa("me@example.com:secret-1")}`,
	);
	expect(await cents()).toEqual([0.2, 999.8]);
});

test("spending stops at every limit, also when calls come at once", async () => {
	const { lender, borrower, share, allow, search, cents, id } = await sharing(
		1000,
		120,
	);
	reply = () => new Response("{}", { status: 400 });
	expect((await share(real, "exa")).status).toBe(400);
	expect((await share(real, "exa", 50)).status).toBe(400);
	await share(real, "exa", 200);
	await allow("exa");
	let open = () => {};
	const opened = new Promise<void>((resolve) => {
		open = resolve;
	});
	reply = () => opened.then(costs(0.3)) as unknown as Response;
	const calls = Array.from({ length: 5 }, () => search());
	await Bun.sleep(20);
	open();
	const first = await Promise.all(calls);
	const statuses = first.map(({ status }) => status).sort();
	reply = costs(0.3);
	expect(statuses).toEqual([200, 200, 402, 402, 402]);
	expect(await cents()).toEqual([60, 940]);
	const capped = await search();
	expect(capped.status).toBe(200);
	const over = await search();
	expect(over.status).toBe(402);
	expect(await over.text()).toInclude("monthly limit");
	await borrower.manage("PUT", `tokens/${id}`, {
		sealed: (await borrower.read()).tokens[0].sealed,
		cap: null,
	});
	expect((await search()).status).toBe(200);
	expect((await search()).status).toBe(200);
	expect(await cents()).toEqual([150, 850]);
	expect((await search()).status).toBe(200);
	expect((await search()).status).toBe(401);
	expect((await lender.read()).shares[0].used).toBe(180);
	expect((await lender.lend("exa", 500)).status).toBe(204);
	expect((await search()).status).toBe(200);
	sqlite.exec("DELETE FROM ledger WHERE id = 't'");
	const broke = await search();
	expect(broke.status).toBe(402);
	expect(await broke.text()).toInclude("at least $0.50 in credits");
});

test("one call can't cost more than what was set aside for it", async () => {
	const { lender, share, allow, search, cents } = await sharing(60);
	reply = () => new Response("{}", { status: 400 });
	await share(real, "exa", 100);
	await allow("exa");
	reply = costs(3.2);
	expect((await search()).status).toBe(200);
	expect(await cents()).toEqual([50, 10]);
	expect((await lender.read()).shares[0].used).toBe(50);
	expect((await search()).status).toBe(402);
	const deep = await search({ body: '{"urls":["a"],"subpages":10}' });
	expect(deep.status).toBe(400);
});

test("the cheapest key goes first, and never above what the caller agreed to", async () => {
	const { lender, borrower, share, allow, search, cents } = await sharing();
	const other = await start();
	reply = () => new Response("{}", { status: 400 });
	const serper = "google.serper.dev/search";
	for (const price of [undefined, 0, 50, 500_001, 1.5])
		expect((await share(real, "serper", 2000, price)).status).toBe(400);
	expect((await share(real, "serper", 2000, 9000)).status).toBe(204);
	await other.add("serper", "the-cheaper-key-1");
	expect((await other.lend("serper", 2000, 4000)).status).toBe(204);
	expect((await borrower.read()).offered).toEqual([
		{ service: "serper", price: 4000, keys: 2 },
	]);
	expect((await allow("serper")).status).toBe(400);
	await allow("serper", 5000);
	reply = () => Response.json({ organic: [], credits: 2 });
	sent = [];
	expect((await search({}, serper)).status).toBe(200);
	expect(sent.at(-1)?.headers.get("x-api-key")).toBe("the-cheaper-key-1");
	expect(await cents()).toEqual([0, 999.2]);
	expect((await other.read()).credits.cents).toBe(0.8);
	await other.manage("DELETE", "shares/serper");
	expect((await search({}, serper)).status).toBe(401);
	await allow("serper", 9000);
	expect((await search({}, serper)).status).toBe(200);
	expect(await cents()).toEqual([1.8, 997.4]);
	expect((await lender.read()).shares[0]).toMatchObject({ price: 9000 });
});

test("usage is read from the answer or its headers, and otherwise counts as one", async () => {
	const { share, allow, search, call, cents, token } = await sharing();
	reply = () => new Response("{}");
	await share(real, "companyenrich", 2000, 10_000);
	await share("another-key-12", "serpapi", 2000, 10_000);
	await allow("companyenrich", 10_000);
	await allow("serpapi", 10_000);
	const get = (path: string) => ask(`${front}/${path}`, bearer(token));
	const company = "api.companyenrich.com/v2/companies/enrich?domain=a.com";
	reply = () => new Response("{}", { headers: { "X-Credit-Cost": "3" } });
	expect((await get(company)).status).toBe(200);
	expect(await cents()).toEqual([3, 997]);
	reply = () => new Response("{}");
	expect((await get("serpapi.com/search?engine=google&q=a")).status).toBe(200);
	expect(await cents()).toEqual([4, 996]);
	reply = ({ url }) =>
		new Response("{}", { status: url.endsWith("/v2/me") ? 200 : 404 });
	expect((await get(company)).status).toBe(404);
	expect(await cents()).toEqual([4, 996]);
	expect((await get("serpapi.com/account")).status).toBe(403);
	expect((await search({}, "google.serper.dev/search")).status).toBe(401);
	expect((await call()).status).toBe(401);
});

test("an owner can ask less than the API's own dollar price, never more", async () => {
	const { lender, share, allow, search, cents } = await sharing();
	reply = () => new Response("{}", { status: 400 });
	expect((await share(real, "exa", 2000, 1_000_001)).status).toBe(400);
	expect((await share(real, "exa", 2000, 600_000)).status).toBe(204);
	expect((await allow("exa", 1_000_001)).status).toBe(400);
	await allow("exa", 500_000);
	reply = costs(0.1);
	expect((await search()).status).toBe(401);
	await allow("exa", 600_000);
	const answer = await search();
	expect(answer.headers.get("puffcheek-cost")).toBe("0.06");
	expect(await cents()).toEqual([6, 994]);
	expect((await lender.read()).shares[0]).toMatchObject({ price: 600_000 });
});

test("people can ask for a key before anyone lends one", async () => {
	const { lender, borrower, share, allow, search } = await sharing();
	const serper = "google.serper.dev/search";
	expect((await allow("serper", 7000)).status).toBe(204);
	const early = await search({}, serper);
	expect(early.status).toBe(401);
	expect(await early.text()).toInclude("no Serper key you can use right now");
	expect((await lender.read()).wanted).toEqual([
		{ service: "serper", most: 7000 },
	]);
	expect((await borrower.read()).wanted).toEqual([]);
	const broke = await start();
	await broke.manage("PUT", "borrows/serper", { most: 90_000 });
	expect((await lender.read()).wanted).toEqual([
		{ service: "serper", most: 7000 },
	]);
	reply = () => new Response("{}", { status: 400 });
	await share(real, "serper", 2000, 7000);
	reply = () => Response.json({ credits: 1 });
	expect((await search({}, serper)).status).toBe(200);
});

test("a key whose plan can't make a call, or that's busy, makes way for the next", async () => {
	const { lender, share, allow, search, cents } = await sharing();
	const other = await start();
	reply = () => new Response("{}", { status: 400 });
	await share("the-weak-key-1", "exa", 2000, 100_000);
	await other.add("exa", "the-strong-key");
	await other.lend("exa", 2000, 500_000);
	await allow("exa");
	const weak = (status: number) => (request: Request) =>
		request.headers.get("x-api-key") === "the-weak-key-1" && request.body
			? request
					.clone()
					.text()
					.then((body) =>
						body === "{}"
							? new Response("{}", { status: 400 })
							: new Response("upgrade your plan", { status }),
					)
			: costs(0.1)();
	reply = weak(403) as typeof reply;
	expect((await search()).status).toBe(200);
	expect(await cents()).toEqual([0, 995]);
	expect((await lender.read()).shares[0].refused).toBeNull();
	reply = weak(429) as typeof reply;
	expect((await search()).status).toBe(200);
	sent = [];
	expect((await search()).status).toBe(200);
	expect(sent).toHaveLength(1);
	expect((await lender.read()).shares[0].refused).toBeNull();
	sqlite.exec("UPDATE shares SET rests = rests - 62000");
	reply = costs(0.1);
	await search();
	expect(await cents()).toEqual([1, 984]);
});

test("someone else's key only makes the calls that are listed", async () => {
	const { share, allow, search } = await sharing();
	reply = () => new Response("{}");
	await share("me@example.com:secret-1", "dataforseo", 500);
	await share(real, "serper", 2000, 1000);
	reply = () => Response.json({ cost: 0.001, credits: 1 });
	await allow("dataforseo");
	await allow("serper", 1000);
	const tries = {
		"api.dataforseo.com/v3/serp/google/organic/live/advanced": 200,
		"api.dataforseo.com/v3/backlinks/summary/live": 200,
		"api.dataforseo.com/v3/serp/google/organic/task_post": 403,
		"api.dataforseo.com/v3/appendix/user_data": 403,
		"google.serper.dev/images": 200,
		"google.serper.dev/%2e%2e/account": 404,
		"google.serper.dev/a%2faccount": 403,
	};
	for (const [path, status] of Object.entries(tries))
		expect([path, (await search({}, path)).status]).toEqual([path, status]);
	for (const api of apis)
		if (api.lend) {
			const [example] = api.call.split("?");
			const calls = lentCalls(api).map((call) => call.split(" ")[1] ?? "");
			expect(calls.every((call) => /^[\w.*/-]+$/.test(call))).toBeTrue();
			const near = (call: string) =>
				example?.startsWith(call.split("*")[0] ?? "");
			expect(calls.some(near)).toBeTrue();
		}
});

test("checking a key never makes a call that costs its owner money", async () => {
	const { share } = await sharing();
	for (const { lend, body, id } of apis)
		if (lend) expect([id, Boolean(lend.check ?? body)]).toEqual([id, true]);
	reply = () => Response.json({ is_logged_in: false });
	expect((await share(real, "apollo", 2000, 1000)).status).toBe(400);
	reply = () => Response.json({ is_logged_in: true });
	expect((await share(real, "apollo", 2000, 1000)).status).toBe(204);
	expect(sent.at(-1)?.url).toBe("https://api.apollo.io/api/v1/auth/health");
	expect(sent.every(({ url }) => !url.includes("enrich"))).toBeTrue();
});

test("top-ups stop by themselves when too many payments are disputed", async () => {
	const { manage } = await start();
	paidUp();
	const topUp = async () =>
		(await manage("POST", "topups", { cents: 500 })).status;
	const { account } = sqlite.query("SELECT account FROM logins").get() as {
		account: string;
	};
	const write = (what: string, count: number, at = Date.now()) => {
		for (let index = 0; index < count; index++)
			sqlite.exec(
				`INSERT INTO ledger (id, account, micros, what, at) VALUES ('${what}${index}${at}', '${account}', 1, '${what}', ${at})`,
			);
	};
	reply = () =>
		Response.json({ id: crypto.randomUUID(), url: "https://stripe.com" });
	write("Top-up", 9);
	write("Dispute", 1);
	expect(await topUp()).toBe(503);
	write("Dispute undone", 1);
	expect(await topUp()).toBe(200);
	sqlite.exec("DELETE FROM ledger WHERE what = 'Dispute undone'");
	expect(await topUp()).toBe(503);
	sqlite.exec("UPDATE ledger SET at = 1");
	expect(await topUp()).toBe(200);
});

test("the owner's limit can't be reset by leaving, and a stuck hold comes back", async () => {
	const { lender, borrower, share, allow, search } = await sharing();
	reply = () => new Response("{}", { status: 400 });
	await share(real, "exa", 100);
	await allow("exa");
	reply = costs(0.4);
	expect((await search()).status).toBe(200);
	await borrower.manage("DELETE", "account");
	expect((await lender.read()).shares[0].used).toBe(40);
	await lender.manage("DELETE", "shares/exa");
	reply = () => new Response("{}", { status: 400 });
	await share(real, "exa", 100);
	expect((await lender.read()).shares[0].used).toBe(40);
	const { account } = sqlite.query("SELECT account FROM shares").get() as {
		account: string;
	};
	sqlite.exec(
		`INSERT INTO ledger (id, account, micros, what, at, lender, service, held) VALUES ('stuck', '${account}', -500000, 'x', 1, '${account}', 'exa', 1)`,
	);
	expect((await lender.read()).credits.cents).toBe(-10);
	await worker.scheduled(undefined, env);
	expect((await lender.read()).credits.cents).toBe(40);
});

test("a shared paid key only makes calls that say what they cost", async () => {
	const { share, allow, search, borrower } = await sharing();
	reply = () => new Response("{}", { status: 400 });
	await share(real, "exa", 2000);
	reply = () => new Response("{}");
	await share("me@example.com:secret-1", "dataforseo", 500);
	await allow("exa");
	await allow("dataforseo");
	sent = [];
	reply = costs(0.007, { cost: 0 });
	const refused = [
		[{}, "api.exa.ai/research/v1", 403],
		[{}, "api.dataforseo.com/v3/appendix/user_data", 403],
		[{}, "api.dataforseo.com/v3/serp/google/organic/task_post", 403],
		[{ method: "DELETE", body: undefined }, "api.exa.ai/search", 403],
		[{ body: '{"query":"a","stream":true}' }, "api.exa.ai/search", 400],
		[{ body: "query" }, "api.exa.ai/search", 400],
		[{ body: JSON.stringify("a".repeat(100_001)) }, "api.exa.ai/search", 413],
	] as const;
	for (const [more, path, status] of refused)
		expect((await search(more, path)).status).toBe(status);
	expect(sent).toEqual([]);
	await borrower.add("exa", "my-own-key-1234");
	expect((await search({}, "api.exa.ai/research/v1")).status).toBe(200);
	expect(sent.at(-1)?.headers.get("x-api-key")).toBe("my-own-key-1234");
});

test("free APIs are shared among people who share, without credits", async () => {
	const { lender, borrower, share, give, allow, call, cents } =
		await sharing(0);
	expect((await share()).status).toBe(204);
	const off = await call();
	expect(off.status).toBe(401);
	expect(await off.text()).toInclude("Or use someone else's there");
	await allow();
	const alone = await call();
	expect(alone.status).toBe(401);
	expect(await alone.text()).toInclude("let others use one of yours first");
	await give();
	sent = [];
	reply = () => new Response(`your key is ${real}`);
	const answer = await call();
	expect(answer.status).toBe(200);
	expect(await answer.text()).toBe("your key is KEY_HIDDEN");
	expect(sent).toHaveLength(1);
	expect(sent[0]?.url).toEndWith(`api_key=${encodeURIComponent(real)}`);
	reply = () => new Response("ok");
	expect((await call({ method: "POST" })).status).toBe(401);
	sqlite.exec("UPDATE borrowed SET calls = 499");
	expect((await call()).status).toBe(200);
	const enough = await call();
	expect(enough.status).toBe(429);
	expect(await enough.text()).toInclude("500 calls a day");
	sqlite.exec("UPDATE borrowed SET day = day - 1");
	expect((await call()).status).toBe(200);
	expect(await cents()).toEqual([0, 0]);
	expect((await lender.read()).shares[0]).toMatchObject({ cap: null, used: 0 });
	await borrower.manage("DELETE", "shares/eia");
	expect((await call()).status).toBe(401);
	sqlite.exec("UPDATE borrowed SET day = day - 3");
	await worker.scheduled(undefined, env);
	expect(sqlite.query("SELECT * FROM borrowed").all()).toEqual([]);
});

test("your own key comes first, and never your own shared key", async () => {
	const { lender, borrower, share, give, allow, call } = await sharing();
	await share();
	await give();
	await allow();
	await borrower.add("fred", "my-own-key-1234");
	expect((await call()).status).toBe(200);
	expect(sent.at(-1)?.url).toInclude("my-own-key-1234");
	expect((await borrower.read()).borrows).toEqual([]);
	await borrower.manage("DELETE", "keys/fred");
	expect((await call()).status).toBe(401);
	await allow();
	expect((await call()).status).toBe(200);
	expect(sent.at(-1)?.url).toInclude(encodeURIComponent(real));
	expect((await borrower.read()).offered).toEqual([
		{ service: "fred", price: 0, keys: 1 },
	]);
	expect((await lender.read()).offered).toEqual([
		{ service: "eia", price: 0, keys: 1 },
	]);
});

test("a shared key that stops working is skipped, and a busy one is kept", async () => {
	const { lender, share, give, allow, call } = await sharing();
	await give();
	await allow();
	reply = () => new Response("bad key", { status: 400 });
	const refused = await share();
	expect(refused.status).toBe(400);
	expect(await refused.text()).toInclude("doesn't accept that key");
	expect((await share(real, "github")).status).toBe(400);
	expect((await lender.read()).shares).toEqual([]);
	reply = () => new Response("ok");
	await share();
	reply = () => new Response("slow down", { status: 429 });
	expect((await call()).status).toBe(429);
	expect((await lender.read()).shares[0].refused).toBeNull();
	reply = () => new Response("bad key", { status: 400 });
	expect((await call()).status).toBe(401);
	expect((await lender.read()).shares[0].refused).toBeNumber();
	reply = () => new Response("ok");
	expect((await call()).status).toBe(401);
	await share();
	expect((await call()).status).toBe(200);
	await lender.manage("DELETE", "shares/fred");
	expect((await call()).status).toBe(401);
});

test("one key is shared once, however many accounts there are", async () => {
	const { lender, share } = await sharing();
	const other = await start();
	const again = async (key = real) => {
		await other.add("fred", key);
		return other.lend("fred");
	};
	expect((await share()).status).toBe(204);
	expect((await share()).status).toBe(204);
	const taken = await again();
	expect(taken.status).toBe(400);
	expect(await taken.text()).toInclude("already shares that key");
	expect((await again("another-key-1")).status).toBe(204);
	await lender.manage("DELETE", "shares/fred");
	expect((await again()).status).toBe(204);
});

test("others only ever use the key you have now", async () => {
	const { lender, share, give, allow, call } = await sharing();
	await share();
	await give();
	await allow();
	expect((await call()).status).toBe(200);
	await lender.add("fred", "my-newer-key-1");
	expect((await lender.read()).shares).toEqual([]);
	expect((await call()).status).toBe(401);
	expect((await lender.lend("fred")).status).toBe(204);
	expect((await call()).status).toBe(200);
	expect(sent.at(-1)?.url).toInclude("my-newer-key-1");
	await lender.manage("DELETE", "keys/fred");
	expect(
		sqlite.query("SELECT * FROM shares WHERE service = 'fred'").all(),
	).toEqual([]);
	const gone = await call();
	expect(gone.status).toBe(401);
	expect(await gone.text()).toInclude("There's no FRED key you can use");
	expect((await lender.lend("fred")).status).toBe(400);
});

test("someone else's key is only used for the APIs you chose", async () => {
	const { borrower, share, give, allow, call, search, cents } = await sharing();
	reply = () => new Response("{}", { status: 400 });
	await share(real, "exa", 2000);
	reply = () => new Response("ok");
	await share();
	await give();
	await allow();
	expect((await call()).status).toBe(200);
	reply = costs(0.007);
	expect((await search()).status).toBe(401);
	expect(await cents()).toEqual([0, 1000]);
	expect((await allow("github")).status).toBe(400);
	await borrower.manage("DELETE", "borrows/fred");
	expect((await call()).status).toBe(401);
});

test("only you can let others use your key", async () => {
	const { lender, borrower } = await sharing();
	await lender.add("fred");
	const { id, token } = await lender.hire();
	const { id: derived } = await readKey(token);
	const vault = pack(makeVault());
	for (const as of [id, derived, borrower.login])
		expect(
			(await lender.manage("PUT", "shares/fred", { vault }, as)).status,
		).toBeGreaterThan(399);
	const wrong = await lender.manage("PUT", "shares/fred", { vault });
	expect(wrong.status).toBe(400);
	expect((await lender.read()).shares).toEqual([]);
});

test("a key that was refused gets another try an hour later", async () => {
	const { lender, share, give, allow, call } = await sharing();
	await share();
	await give();
	await allow();
	reply = () => new Response("blocked", { status: 403 });
	expect((await call()).status).toBe(401);
	reply = () => new Response("ok");
	expect((await call()).status).toBe(401);
	expect((await lender.read()).shares[0].refused).toBeNumber();
	sqlite.exec("UPDATE shares SET refused = refused - 3600001");
	expect((await call()).status).toBe(200);
	expect((await lender.read()).shares[0].refused).toBeNull();
});

test("a caller can't change how a key is used or read it in pieces", async () => {
	const { share, give, allow, call, borrower } = await sharing();
	await share();
	await give();
	await allow();
	const extra = {
		Range: "bytes=0-9",
		"If-None-Match": "x",
		"X-Api-Key": "mine",
		"X-HTTP-Method-Override": "DELETE",
		Accept: "application/json",
	};
	const { token } = await borrower.hire();
	sent = [];
	await call({ headers: { Authorization: `Bearer ${token}`, ...extra } });
	const names = [...(sent[0]?.headers.keys() ?? [])];
	expect(names.sort()).toEqual(["accept", "accept-encoding", "user-agent"]);
	await borrower.add("fred");
	await call({ headers: { Authorization: `Bearer ${token}`, ...extra } });
	expect(sent[1]?.headers.has("range")).toBeFalse();
	expect(sent[1]?.headers.get("x-api-key")).toBe("mine");
});

test("a new shared key isn't blamed for the old one, and test keys aren't taken", async () => {
	const { lender, share, give, allow, call } = await sharing();
	expect((await share("DEMO_KEY", "api-data-gov")).status).toBe(400);
	await share();
	await give();
	await allow();
	reply = () => {
		sqlite.exec("UPDATE shares SET sealed = 'newer' WHERE service = 'fred'");
		return new Response("bad key", { status: 400 });
	};
	await call();
	expect((await lender.read()).shares[0].refused).toBeNull();
	expect((await call()).status).toBe(401);
});

test("a star and a note don't overwrite each other", async () => {
	const { manage, read, vault } = await start();
	const note = await sealText(vault, "note for fred", "monthly");
	await manage("PUT", "marks/fred", { note });
	await manage("PUT", "marks/fred", { star: true });
	expect((await read()).marks).toEqual([{ service: "fred", star: 1, note }]);
	await manage("PUT", "marks/fred", { note: null });
	expect((await read()).marks).toEqual([
		{ service: "fred", star: 1, note: null },
	]);
});

test("Try it follows an API's own redirects, and no others", async () => {
	const attempt = () => ask(`${site}/api/try/gleif`, { method: "POST" });
	reply = ({ url }) =>
		url.endsWith("/moved")
			? new Response("here")
			: new Response("", { status: 302, headers: { Location: "/moved" } });
	expect(await (await attempt()).text()).toBe("here");
	reply = () =>
		new Response("", {
			status: 302,
			headers: { Location: "https://evil.com/" },
		});
	sent = [];
	const answer = await attempt();
	expect(answer.status).toBe(302);
	expect(answer.headers.has("location")).toBeFalse();
	expect(sent).toHaveLength(1);
});

test("the database alone can't open a shared key, and without the secret nothing is shared", async () => {
	const { lender, share, allow, call } = await sharing();
	await share();
	await allow();
	const held = JSON.stringify(sqlite.query("SELECT * FROM shares").all());
	expect(held).toInclude("fred");
	expect(held).not.toInclude(real);
	const page = async (path: string) =>
		(await ask(site + path, { headers: { Accept: "text/html" } })).text();
	expect(await page("/")).not.toInclude("data-alone");
	env.SHARE_KEY = undefined;
	expect(await page("/")).toMatch(/<html[^>]* data-alone/);
	expect((await call()).status).toBe(401);
	expect((await lender.read()).shares).toBeNull();
	expect((await share()).status).toBe(400);
	await lender.manage("DELETE", "account");
	expect(sqlite.query("SELECT * FROM shares").all()).toEqual([]);
});

test("a button that loses its words on a phone keeps an icon and a name", async () => {
	for (const path of ["/", "/account"]) {
		const page = await (
			await ask(site + path, { headers: { Accept: "text/html" } })
		).text();
		const buttons = page.match(/<button[^>]*class="[^"]*tight.*?<\/button>/gs);
		for (const button of buttons ?? []) {
			expect(button).toInclude("<svg");
			expect(button).toMatch(/<i>\w+/);
		}
		expect(buttons?.length).toBeGreaterThan(0);
	}
});

test("agents get the guide, people get the site", async () => {
	const guide = await (await ask(`${site}/llms.txt`)).text();
	expect(guide.length).toBeLessThan(13_000);
	for (const { id, name, docs, call } of apis) {
		expect(guide).toInclude(`/${id}: ${name}. `);
		const manual = await (await ask(`${site}/${id}`)).text();
		expect(manual).toInclude(docs);
		expect(manual).toInclude(call.split("?")[0] ?? "");
		expect(manual).not.toInclude("$KEY");
	}
	expect(guide).not.toInclude("$KEY");
	expect(await (await ask(`${site}/`)).text()).toBe(guide);
	for (const path of [
		"/",
		"/login",
		"/new",
		"/account",
		"/security",
		"/terms",
	]) {
		const response = await ask(site + path, {
			headers: { Accept: "text/html" },
		});
		expect(response.status).toBe(200);
		expect(await response.text()).toStartWith("<!DOCTYPE html>");
	}
});

test("addresses that moved still lead somewhere", async () => {
	const lead = async (path: string) =>
		(await ask(site + path, { headers: { Accept: "text/html" } })).headers.get(
			"location",
		);
	expect(await lead("/how")).toBe(`${site}/security`);
	expect(await lead("/credits?paid")).toBe(`${site}/account?paid`);
	expect(await lead("/fred")).toBe(`${site}/#fred`);
});

test("a body that's far too big is refused", async () => {
	const { login } = await start();
	const sealed = "a".repeat(400_000);
	for (const path of ["api/keys/fred", "api/try/gleif"]) {
		const body = JSON.stringify({ sealed });
		const headers = {
			Authorization: `Bearer ${login}`,
			"Content-Length": String(body.length),
		};
		const method = path.includes("try") ? "POST" : "PUT";
		const { status } = await ask(`${site}/${path}`, { method, headers, body });
		expect(status).toBe(413);
	}
	expect(sent).toEqual([]);
});

test("a claim link hands a key over once, and the database can't open it", async () => {
	const { hire, manage } = await start();
	const { token, id } = await hire();
	const claim = makeKey("claim");
	const { id: hidden, lock } = await readKey(claim);
	const sealed = await sealClaim(lock, token);
	const offer = (as = manage) =>
		as("POST", "claims", { id: hidden, token: id, sealed });
	expect((await offer((await start()).manage)).status).toBe(400);
	expect((await offer()).status).toBe(201);
	const stored = JSON.stringify(sqlite.query("SELECT * FROM claims").all());
	expect(stored).not.toInclude(token);
	expect(stored).not.toInclude(claim.slice(-43));
	const link = `${front}/claim/${claim.slice(-43)}`;
	const looked = await ask(link);
	expect(looked.status).toBe(405);
	const said = await looked.text();
	expect(said).toInclude(`curl -fsS -X POST ${link} >> .env`);
	expect(said).not.toInclude("puffcheek_key_");
	const given = await ask(link, { method: "POST" });
	expect(await given.text()).toBe(`PUFFCHEEK_KEY=${token}\n`);
	expect(given.headers.get("cache-control")).toBe("no-store");
	expect((await ask(link, { method: "POST" })).status).toBe(410);
	await offer();
	sqlite.exec("UPDATE claims SET until = 1");
	expect((await ask(link, { method: "POST" })).status).toBe(410);
	await worker.scheduled(undefined, env);
	expect(sqlite.query("SELECT * FROM claims").all()).toEqual([]);
	await offer();
	await manage("DELETE", `tokens/${id}`);
	expect((await ask(link, { method: "POST" })).status).toBe(410);
});

test("a key can ask what it may do, and nothing about the account", async () => {
	const { share, borrower, allow, search } = await sharing();
	reply = () => new Response("{}", { status: 400 });
	await share(real, "exa", 2000);
	await allow("exa");
	await borrower.add("socrata");
	reply = costs(0.5);
	await search();
	const { token } = await borrower.hire(300, true);
	const about = async (key: string) =>
		(await ask(`${front}/key`, bearer(key))).json();
	expect(await about(token)).toEqual({
		apis_with_a_key: apis
			.filter((api) => ["socrata", "exa"].includes(holderOf(api)))
			.map(({ id }) => id),
		can_change_things: true,
		dollars_left: 3,
		settings: `${site}/account`,
	});
	sqlite.exec("UPDATE tokens SET cap = NULL");
	expect((await about(token)).dollars_left).toBe(9.5);
	for (const wrong of ["", borrower.key, makeKey("key")])
		expect((await ask(`${front}/key`, bearer(wrong))).status).toBe(401);
});

test("a key only changes things when its owner said so", async () => {
	const { add, hire, manage, read } = await start();
	const { token, id } = await hire();
	for (const service of ["github", "slack", "notion", "openai", "porkbun"])
		await add(service, "the-key-1:the-key-2");
	const attempt = (method: string, address: string) =>
		ask(`${front}/${address}`, {
			method,
			...bearer(token, { "X-HTTP-Method-Override": "DELETE" }),
		});
	const reading = [
		["GET", "api.github.com/user"],
		["GET", "slack.com/api/conversations.history?channel=a"],
		["POST", "api.notion.com/v1/search"],
		["POST", "api.porkbun.com/api/json/v3/dns/retrieve/a.com"],
		["POST", "api.openai.com/v1/responses"],
	] as const;
	const changing = [
		["POST", "api.github.com/gists"],
		["DELETE", "api.github.com/repos/a/b"],
		["GET", "slack.com/api/chat.postMessage?text=hi"],
		["POST", "api.notion.com/v1/pages"],
		["GET", "api.porkbun.com/api/json/v3/dns/delete/a.com/1"],
	] as const;
	for (const [method, address] of reading)
		expect([address, (await attempt(method, address)).status]).toEqual([
			address,
			200,
		]);
	expect(sent[0]?.headers.has("x-http-method-override")).toBeFalse();
	sent = [];
	for (const [method, address] of changing) {
		const refused = await attempt(method, address);
		expect([address, refused.status]).toEqual([address, 403]);
		expect(await refused.text()).toInclude("can only read from");
	}
	expect(sent).toEqual([]);
	const { sealed } = (await read()).tokens[0];
	await manage("PUT", `tokens/${id}`, { sealed, cap: null, changes: true });
	expect((await read()).tokens[0].changes).toBe(1);
	for (const [method, address] of changing)
		expect((await attempt(method, address)).status).toBe(200);
});

test("every button has an icon", async () => {
	for (const path of ["/", "/account", "/security", "/nothing-here"]) {
		const page = await (
			await ask(site + path, { headers: { Accept: "text/html" } })
		).text();
		const buttons = (html: string) =>
			html.match(/<(a|button)[^>]*class="button .*?<\/\1>/gs) ?? [];
		for (const button of buttons(page)) expect(button).toMatch(/<(svg|img)/);
		expect(buttons(page).length).toBeGreaterThan(8);
	}
});

test("the padlock says what GitHub found, and hides when that's old", async () => {
	const page = async () =>
		(await ask(site, { headers: { Accept: "text/html" } })).text();
	const github = (conclusion: string, at: number) => {
		reply = ({ url }) =>
			url.startsWith("https://api.github.com/")
				? Response.json({
						workflow_runs: [
							{ conclusion, updated_at: new Date(at).toISOString() },
						],
					})
				: new Response("ok");
		return worker.scheduled(undefined, env);
	};
	expect(await page()).not.toInclude('class="chip');
	await github("success", Date.now() - 12 * 60_000);
	env = { ...env };
	const good = await page();
	expect(good).toInclude("12 min ago. They match.");
	expect(good).toInclude('class="chip good"');
	await github("failure", Date.now() - 3 * 60 * 60_000);
	env = { ...env };
	const wrong = await page();
	expect(wrong).toInclude("3 hours ago. They didn't match");
	expect(wrong).toInclude("Not verified");
	expect(wrong).not.toInclude("chip good");
	await github("success", Date.now() - 25 * 60 * 60_000);
	env = { ...env };
	expect(await page()).not.toInclude('class="chip');
	reply = () => new Response("busy", { status: 403 });
	await worker.scheduled(undefined, env);
	expect(sqlite.query("SELECT count(*) AS n FROM checks").get()).toEqual({
		n: 1,
	});
});

test("calls, claims and key details have one address, and the site has another", async () => {
	const { hire, add } = await start();
	const { token } = await hire();
	await add("fred");
	expect((await ask(`${front}/`)).headers.get("content-type")).toInclude(
		"text/",
	);
	expect(await (await ask(`${front}/`)).text()).toStartWith("# Puffcheek");
	expect((await ask(`${front}/key`, bearer(token))).status).toBe(200);
	expect((await ask(`${site}/key`, bearer(token))).status).toBe(404);
	const claim = `/claim/${"a".repeat(43)}`;
	expect((await ask(front + claim, { method: "POST" })).status).toBe(410);
	expect((await ask(site + claim, { method: "POST" })).status).toBe(404);
	expect(front).toBe("https://api.puffcheek.com");
});
