import { expect, spyOn, test } from "bun:test";
import { apis } from "./apis.ts";
import { lentCalls } from "./catalog.ts";
import { cent, dollar, mostPerCall } from "./public/prices.js";
import {
	keyLabel,
	makeVault,
	openPart,
	openText,
	pack,
	partOf,
	readKey,
	sealText,
} from "./public/vault.js";
import { site } from "./site.ts";
import type { World } from "./testing.ts";
import {
	ask,
	bearer,
	costs,
	front,
	paidUp,
	real,
	sharing,
	start,
	startOver,
	tick,
	world,
} from "./testing.ts";

startOver();

test("a paid call on a shared key costs what the API says it cost", async () => {
	const { lender, borrower, share, allow, search, cents, token } =
		await sharing();
	const invalid = () => new Response("no query", { status: 400 });
	world.reply = invalid;
	expect((await share(real, "exa", 20 * dollar)).status).toBe(204);
	expect(world.sent.at(-1)?.method).toBe("POST");
	expect(await world.sent.at(-1)?.text()).toBe("{}");
	const off = await search();
	expect(off.status).toBe(401);
	expect(await off.text()).toInclude("pay for each call with credits");
	await allow("exa");
	world.sent = [];
	world.reply = costs(0.007, { note: `your key is ${real}` });
	const answer = await search();
	expect(answer.status).toBe(200);
	expect(await answer.text()).toInclude("your key is KEY_HIDDEN");
	expect(world.sent).toHaveLength(1);
	expect(world.sent[0]?.headers.get("x-api-key")).toBe(real);
	expect(await world.sent[0]?.text()).toBe('{"query":"heat pumps"}');
	expect(JSON.stringify([...(world.sent[0]?.headers ?? [])])).not.toInclude(
		token,
	);
	expect(await cents()).toEqual([0.7, 999.3]);
	world.reply = costs(0.0301);
	await search();
	expect(await cents()).toEqual([3.71, 996.29]);
	const [shared] = (await lender.read()).shares;
	expect(shared).toMatchObject({
		service: "exa",
		cap: 20 * dollar,
		used: 37_100,
	});
	const theirs = await borrower.read();
	expect(theirs.credits).toMatchObject({
		spent: 37_100,
		earned: 0,
		entries: [],
	});
	expect((await lender.read()).credits).toMatchObject({
		spent: 0,
		earned: 37_100,
		entries: [{ service: "exa", micros: 37_100 }],
	});
	expect(theirs.tokens[0].spent).toBe(37_100);
	expect(theirs.calls[0]).toMatchObject({ name: "Exa", status: 200 });
	expect(world.sqlite.query("SELECT * FROM holds").all()).toEqual([]);
});

test("nobody pays for a paid call that fails or doesn't say its cost", async () => {
	const { lender, share, allow, search, cents } = await sharing();
	world.reply = () => new Response("{}", { status: 400 });
	await share(real, "exa", 20 * dollar);
	await allow("exa");
	for (const status of [400, 404, 500]) {
		world.reply = () => new Response("{}", { status });
		expect((await search()).status).toBe(status);
	}
	expect(await cents()).toEqual([0, 1000]);
	const log = spyOn(console, "error").mockImplementation(() => {});
	world.reply = () => Response.json({ results: ["found"] });
	expect((await search()).status).toBe(200);
	expect(log).toHaveBeenCalledTimes(1);
	log.mockRestore();
	expect(await cents()).toEqual([0, 1000]);
	expect((await lender.read()).shares[0].refused).toBeNumber();
	world.reply = costs(0.007);
	expect((await search()).status).toBe(401);
	expect(world.sqlite.query("SELECT * FROM holds").all()).toEqual([]);
});

test("a key that ran out of money is skipped until later", async () => {
	const { lender, share, allow, search, cents } = await sharing();
	world.reply = () => new Response("{}", { status: 400 });
	await share(real, "exa", 20 * dollar);
	await allow("exa");
	world.reply = () => new Response("no credits", { status: 402 });
	expect((await search()).status).toBe(401);
	expect((await lender.read()).shares[0].refused).toBeNumber();
	world.reply = () => new Response("{}");
	expect(
		(await share("me@example.com:secret-1", "dataforseo", 5 * dollar)).status,
	).toBe(204);
	expect(world.sent.at(-1)?.url).toBe(
		"https://api.dataforseo.com/v3/appendix/user_data",
	);
	world.reply = () => Response.json({ status_code: 40210, cost: 0 });
	await allow("dataforseo");
	const serp = "api.dataforseo.com/v3/serp/google/organic/live/advanced";
	expect((await search({}, serp)).status).toBe(401);
	expect(await cents()).toEqual([0, 1000]);
	world.sqlite.exec("UPDATE shares SET refused = refused - 3600001");
	world.reply = () => Response.json({ status_code: 20000, cost: 0.002 });
	expect((await search({}, serp)).status).toBe(200);
	expect(world.sent.at(-1)?.headers.get("authorization")).toBe(
		`Basic ${btoa("me@example.com:secret-1")}`,
	);
	expect(await cents()).toEqual([0.2, 999.8]);
});

test("spending stops at every limit, also when calls come at once", async () => {
	const { lender, borrower, share, allow, search, cents, id } = await sharing(
		1000,
		120 * cent,
	);
	world.reply = () => new Response("{}", { status: 400 });
	expect((await share(real, "exa")).status).toBe(400);
	expect((await share(real, "exa", 50 * cent)).status).toBe(400);
	await share(real, "exa", 2 * dollar);
	await allow("exa");
	let open = () => {};
	const opened = new Promise<void>((resolve) => {
		open = resolve;
	});
	world.reply = () => opened.then(costs(0.3));
	const calls = Array.from({ length: 5 }, () => search());
	await Bun.sleep(20);
	open();
	const first = await Promise.all(calls);
	const statuses = first.map(({ status }) => status).sort();
	world.reply = costs(0.3);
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
	expect((await lender.read()).shares[0].used).toBe(180 * cent);
	expect((await lender.lend("exa", 5 * dollar)).status).toBe(204);
	expect((await search()).status).toBe(200);
	world.sqlite.exec("UPDATE accounts SET micros = 0");
	const broke = await search();
	expect(broke.status).toBe(402);
	expect(await broke.text()).toInclude("at least $0.50 in credits");
});

test("one call can't cost more than what was set aside for it", async () => {
	const { lender, share, allow, search, cents } = await sharing(60);
	world.reply = () => new Response("{}", { status: 400 });
	await share(real, "exa", dollar);
	await allow("exa");
	world.reply = costs(3.2);
	expect((await search()).status).toBe(200);
	expect(await cents()).toEqual([50, 10]);
	expect((await lender.read()).shares[0].used).toBe(50 * cent);
	expect((await search()).status).toBe(402);
	const deep = await search({ body: '{"urls":["a"],"subpages":10}' });
	expect(deep.status).toBe(400);
});

test("the cheapest key goes first, and never above what the caller agreed to", async () => {
	const { lender, borrower, share, allow, search, cents } = await sharing();
	const other = await start();
	world.reply = () => new Response("{}", { status: 400 });
	const serper = "google.serper.dev/search";
	for (const price of [undefined, 0, 50, 500_001, 1.5])
		expect((await share(real, "serper", 20 * dollar, price)).status).toBe(400);
	expect((await share(real, "serper", 20 * dollar, 9000)).status).toBe(204);
	await other.add("serper", "the-cheaper-key-1");
	expect((await other.lend("serper", 20 * dollar, 4000)).status).toBe(204);
	expect((await borrower.read()).offered).toEqual([
		{ service: "serper", price: 4000, keys: 2 },
	]);
	expect((await allow("serper")).status).toBe(400);
	await allow("serper", 5000);
	world.reply = () => Response.json({ organic: [], credits: 2 });
	world.sent = [];
	expect((await search({}, serper)).status).toBe(200);
	expect(world.sent.at(-1)?.headers.get("x-api-key")).toBe("the-cheaper-key-1");
	expect(await cents()).toEqual([0, 999.2]);
	expect((await other.read()).credits.micros).toBe(8000);
	await other.manage("DELETE", "shares/serper");
	expect((await search({}, serper)).status).toBe(401);
	await allow("serper", 9000);
	expect((await search({}, serper)).status).toBe(200);
	expect(await cents()).toEqual([1.8, 997.4]);
	expect((await lender.read()).shares[0]).toMatchObject({ price: 9000 });
});

test("usage is read from the answer or its headers, and otherwise counts as one", async () => {
	const { share, allow, search, call, cents, token } = await sharing();
	world.reply = () => new Response("{}");
	await share(real, "companyenrich", 20 * dollar, 10_000);
	await share("another-key-12", "serpapi", 20 * dollar, 10_000);
	await allow("companyenrich", 10_000);
	await allow("serpapi", 10_000);
	const get = (path: string) => ask(`${front}/${path}`, bearer(token));
	const company = "api.companyenrich.com/v2/companies/enrich?domain=a.com";
	world.reply = () => new Response("{}", { headers: { "X-Credit-Cost": "3" } });
	expect((await get(company)).status).toBe(200);
	expect(await cents()).toEqual([3, 997]);
	world.reply = () => new Response("{}");
	expect((await get("serpapi.com/search?engine=google&q=a")).status).toBe(200);
	expect(await cents()).toEqual([4, 996]);
	world.reply = ({ url }) =>
		new Response("{}", { status: url.endsWith("/v2/me") ? 200 : 404 });
	expect((await get(company)).status).toBe(404);
	expect(await cents()).toEqual([4, 996]);
	expect((await get("serpapi.com/account")).status).toBe(403);
	expect((await search({}, "google.serper.dev/search")).status).toBe(401);
	expect((await call()).status).toBe(401);
});

test("an owner can ask less than the API's own dollar price, never more", async () => {
	const { lender, share, allow, search, cents } = await sharing();
	world.reply = () => new Response("{}", { status: 400 });
	expect((await share(real, "exa", 20 * dollar, 1_000_001)).status).toBe(400);
	expect((await share(real, "exa", 20 * dollar, 600_000)).status).toBe(204);
	expect((await allow("exa", 1_000_001)).status).toBe(400);
	await allow("exa", 500_000);
	world.reply = costs(0.1);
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
	world.reply = () => new Response("{}", { status: 400 });
	await share(real, "serper", 20 * dollar, 7000);
	world.reply = () => Response.json({ credits: 1 });
	expect((await search({}, serper)).status).toBe(200);
});

test("a key whose plan can't make a call, or that's busy, makes way for the next", async () => {
	const { lender, share, allow, search, cents } = await sharing();
	const other = await start();
	world.reply = () => new Response("{}", { status: 400 });
	await share("the-weak-key-1", "exa", 20 * dollar, 100_000);
	await other.add("exa", "the-strong-key");
	await other.lend("exa", 20 * dollar, 500_000);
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
	world.reply = weak(403) as World["reply"];
	expect((await search()).status).toBe(200);
	expect(await cents()).toEqual([0, 995]);
	expect((await lender.read()).shares[0].refused).toBeNull();
	world.reply = weak(429) as World["reply"];
	expect((await search()).status).toBe(200);
	world.sent = [];
	expect((await search()).status).toBe(200);
	expect(world.sent).toHaveLength(1);
	expect((await lender.read()).shares[0].refused).toBeNull();
	world.sqlite.exec("UPDATE shares SET rests = rests - 62000");
	world.reply = costs(0.1);
	await search();
	expect(await cents()).toEqual([1, 984]);
});

test("someone else's key only makes the calls that are listed", async () => {
	const { share, allow, search } = await sharing();
	world.reply = () => new Response("{}");
	await share("me@example.com:secret-1", "dataforseo", 5 * dollar);
	await share(real, "serper", 20 * dollar, 1000);
	world.reply = () => Response.json({ cost: 0.001, credits: 1 });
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
	world.reply = () => Response.json({ is_logged_in: false });
	expect((await share(real, "apollo", 20 * dollar, 1000)).status).toBe(400);
	world.reply = () => Response.json({ is_logged_in: true });
	expect((await share(real, "apollo", 20 * dollar, 1000)).status).toBe(204);
	expect(world.sent.at(-1)?.url).toBe(
		"https://api.apollo.io/api/v1/auth/health",
	);
	expect(world.sent.every(({ url }) => !url.includes("enrich"))).toBeTrue();
});

test("the owner's limit can't be reset by leaving", async () => {
	const { lender, borrower, share, allow, search } = await sharing();
	world.reply = () => new Response("{}", { status: 400 });
	await share(real, "exa", dollar);
	await allow("exa");
	world.reply = costs(0.4);
	expect((await search()).status).toBe(200);
	await borrower.manage("DELETE", "account");
	expect((await lender.read()).shares[0].used).toBe(40 * cent);
	await lender.manage("DELETE", "shares/exa");
	world.reply = () => new Response("{}", { status: 400 });
	await share(real, "exa", dollar);
	expect((await lender.read()).shares[0].used).toBe(40 * cent);
});

test("credits set aside for a call that never ended come back", async () => {
	const { lender, borrower, share, allow, search, cents } = await sharing(60);
	world.reply = () => new Response("{}", { status: 400 });
	await share(real, "exa", dollar);
	await allow("exa");
	world.sqlite
		.query("INSERT INTO holds VALUES ('stuck', ?, 'a', ?, 'exa', ?, 1)")
		.run(borrower.account, lender.account, mostPerCall);
	world.reply = costs(0.1);
	expect((await search()).status).toBe(402);
	expect(await cents()).toEqual([0, 60]);
	await tick();
	expect((await search()).status).toBe(200);
	expect(await cents()).toEqual([10, 50]);
});

test("a call that outlasts what was set aside still moves the same amount", async () => {
	const { share, allow, search, cents } = await sharing();
	world.reply = () => new Response("{}", { status: 400 });
	await share(real, "exa", 20 * dollar);
	await allow("exa");
	world.reply = () => {
		world.sqlite.exec("DELETE FROM holds");
		return costs(0.3)();
	};
	expect((await search()).status).toBe(200);
	expect(await cents()).toEqual([30, 970]);
});

test("lending a key hands over what opens that key, and no other", async () => {
	const { vault, add, lend } = await start();
	paidUp();
	world.env.SHARE_KEY = "s".repeat(43);
	world.reply = () => new Response("ok");
	await add("fred");
	const other = await sealText(vault, keyLabel("jina"), "jina-key-1234");
	const part = await partOf(vault, keyLabel("fred"));
	expect((await lend("fred")).status).toBe(204);
	expect(openPart(part, keyLabel("jina"), other)).rejects.toThrow();
	expect(openText(part, keyLabel("jina"), other)).rejects.toThrow();
	expect(await openText(vault, keyLabel("jina"), other)).toBe("jina-key-1234");
});

test("a shared paid key only makes calls that say what they cost", async () => {
	const { share, allow, search, borrower } = await sharing();
	world.reply = () => new Response("{}", { status: 400 });
	await share(real, "exa", 20 * dollar);
	world.reply = () => new Response("{}");
	await share("me@example.com:secret-1", "dataforseo", 5 * dollar);
	await allow("exa");
	await allow("dataforseo");
	world.sent = [];
	world.reply = costs(0.007, { cost: 0 });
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
	expect(world.sent).toEqual([]);
	await borrower.add("exa", "my-own-key-1234");
	expect((await search({}, "api.exa.ai/research/v1")).status).toBe(200);
	expect(world.sent.at(-1)?.headers.get("x-api-key")).toBe("my-own-key-1234");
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
	world.sent = [];
	world.reply = () => new Response(`your key is ${real}`);
	const answer = await call();
	expect(answer.status).toBe(200);
	expect(await answer.text()).toBe("your key is KEY_HIDDEN");
	expect(world.sent).toHaveLength(1);
	expect(world.sent[0]?.url).toEndWith(`api_key=${encodeURIComponent(real)}`);
	world.reply = () => new Response("ok");
	expect((await call({ method: "POST" })).status).toBe(401);
	world.sqlite.exec("UPDATE borrowed SET calls = 499");
	expect((await call()).status).toBe(200);
	const enough = await call();
	expect(enough.status).toBe(429);
	expect(await enough.text()).toInclude("500 calls a day");
	world.sqlite.exec("UPDATE borrowed SET day = day - 86400000");
	expect((await call()).status).toBe(200);
	expect(await cents()).toEqual([0, 0]);
	expect((await lender.read()).shares[0]).toMatchObject({ cap: null, used: 0 });
	await borrower.manage("DELETE", "shares/eia");
	expect((await call()).status).toBe(401);
	world.sqlite.exec("UPDATE borrowed SET day = day - 86400000");
	await tick();
	expect(world.sqlite.query("SELECT * FROM borrowed").all()).toEqual([]);
});

test("your own key comes first, and never your own shared key", async () => {
	const { lender, borrower, share, give, allow, call } = await sharing();
	await share();
	await give();
	await allow();
	await borrower.add("fred", "my-own-key-1234");
	expect((await call()).status).toBe(200);
	expect(world.sent.at(-1)?.url).toInclude("my-own-key-1234");
	expect((await borrower.read()).borrows).toEqual([]);
	await borrower.manage("DELETE", "keys/fred");
	expect((await call()).status).toBe(401);
	await allow();
	expect((await call()).status).toBe(200);
	expect(world.sent.at(-1)?.url).toInclude(encodeURIComponent(real));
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
	world.reply = () => new Response("bad key", { status: 400 });
	const refused = await share();
	expect(refused.status).toBe(400);
	expect(await refused.text()).toInclude("doesn't accept that key");
	expect((await share(real, "github")).status).toBe(400);
	expect((await lender.read()).shares).toEqual([]);
	world.reply = () => new Response("ok");
	await share();
	world.reply = () => new Response("slow down", { status: 429 });
	expect((await call()).status).toBe(429);
	expect((await lender.read()).shares[0].refused).toBeNull();
	world.reply = () => new Response("bad key", { status: 400 });
	expect((await call()).status).toBe(401);
	expect((await lender.read()).shares[0].refused).toBeNumber();
	world.reply = () => new Response("ok");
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
	expect(world.sent.at(-1)?.url).toInclude("my-newer-key-1");
	await lender.manage("DELETE", "keys/fred");
	expect(
		world.sqlite.query("SELECT * FROM shares WHERE service = 'fred'").all(),
	).toEqual([]);
	const gone = await call();
	expect(gone.status).toBe(401);
	expect(await gone.text()).toInclude("There's no FRED key you can use");
	expect((await lender.lend("fred")).status).toBe(400);
});

test("someone else's key is only used for the APIs you chose", async () => {
	const { borrower, share, give, allow, call, search, cents } = await sharing();
	world.reply = () => new Response("{}", { status: 400 });
	await share(real, "exa", 20 * dollar);
	world.reply = () => new Response("ok");
	await share();
	await give();
	await allow();
	expect((await call()).status).toBe(200);
	world.reply = costs(0.007);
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
	const part = pack(makeVault());
	for (const as of [id, derived, borrower.login])
		expect(
			(await lender.manage("PUT", "shares/fred", { part, price: 0 }, as))
				.status,
		).toBeGreaterThan(399);
	const wrong = await lender.manage("PUT", "shares/fred", { part, price: 0 });
	expect(wrong.status).toBe(400);
	expect((await lender.read()).shares).toEqual([]);
});

test("a key that was refused gets another try an hour later", async () => {
	const { lender, share, give, allow, call } = await sharing();
	await share();
	await give();
	await allow();
	world.reply = () => new Response("blocked", { status: 403 });
	expect((await call()).status).toBe(401);
	world.reply = () => new Response("ok");
	expect((await call()).status).toBe(401);
	expect((await lender.read()).shares[0].refused).toBeNumber();
	world.sqlite.exec("UPDATE shares SET refused = refused - 3600001");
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
	world.sent = [];
	await call({ headers: { Authorization: `Bearer ${token}`, ...extra } });
	const names = [...(world.sent[0]?.headers.keys() ?? [])];
	expect(names.sort()).toEqual(["accept", "accept-encoding", "user-agent"]);
	await borrower.add("fred");
	await call({ headers: { Authorization: `Bearer ${token}`, ...extra } });
	expect(world.sent[1]?.headers.has("range")).toBeFalse();
	expect(world.sent[1]?.headers.get("x-api-key")).toBe("mine");
});

test("a new shared key isn't blamed for the old one, and test keys aren't taken", async () => {
	const { lender, share, give, allow, call } = await sharing();
	expect((await share("DEMO_KEY", "api-data-gov")).status).toBe(400);
	await share();
	await give();
	await allow();
	world.reply = () => {
		world.sqlite.exec(
			"UPDATE shares SET sealed = 'newer' WHERE service = 'fred'",
		);
		return new Response("bad key", { status: 400 });
	};
	await call();
	expect((await lender.read()).shares[0].refused).toBeNull();
	expect((await call()).status).toBe(401);
});

test("the database alone can't open a shared key, and without the secret nothing is shared", async () => {
	const { lender, share, allow, call } = await sharing();
	await share();
	await allow();
	const held = JSON.stringify(world.sqlite.query("SELECT * FROM shares").all());
	expect(held).toInclude("fred");
	expect(held).not.toInclude(real);
	const page = async (path: string) =>
		(await ask(site + path, { headers: { Accept: "text/html" } })).text();
	expect(await page("/")).not.toInclude("data-alone");
	world.env.SHARE_KEY = undefined;
	expect(await page("/")).toMatch(/<html[^>]* data-alone/);
	expect((await call()).status).toBe(401);
	expect((await lender.read()).shares).toBeNull();
	expect((await share()).status).toBe(400);
	await lender.manage("DELETE", "account");
	expect(world.sqlite.query("SELECT * FROM shares").all()).toEqual([]);
});
