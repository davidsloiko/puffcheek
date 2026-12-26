import { expect, spyOn, test } from "bun:test";
import { apis } from "./apis.ts";
import { holderOf } from "./catalog.ts";
import { site } from "./site.ts";
import {
	ask,
	bearer,
	front,
	real,
	series,
	start,
	startOver,
	world,
} from "./testing.ts";

startOver();

test("the real key goes where the API reads it, and nothing else changes", async () => {
	const { add, hire } = await start();
	const { token } = await hire();
	await add("fred");
	await add("companies-house");
	await add("courtlistener");
	await ask(`${series}&tags=a;b%20c&x[]=1`, bearer(token));
	expect(world.sent[0]?.url).toBe(
		`https://api.stlouisfed.org/fred/series?series_id=GDP&tags=a;b%20c&x[]=1&api_key=${encodeURIComponent(real)}`,
	);
	expect(world.sent[0]?.headers.has("authorization")).toBeFalse();
	const house = "api.company-information.service.gov.uk/company/1";
	await ask(`${front}/${house}`, bearer(token));
	expect(world.sent[1]?.headers.get("authorization")).toBe(
		`Basic ${btoa(`${real}:`)}`,
	);
	await ask(`${front}/www.courtlistener.com/api/rest/v4/`, bearer(token));
	expect(world.sent[2]?.headers.get("authorization")).toBe(`Token ${real}`);
});

test("an agent key works in the place the API's docs name, too", async () => {
	const { add, hire } = await start();
	const { token } = await hire();
	await add("fred");
	await add("companies-house");
	await ask(`${series}&api_key=${token}`);
	expect(world.sent[0]?.url).toBe(
		`https://api.stlouisfed.org/fred/series?series_id=GDP&api_key=${encodeURIComponent(real)}`,
	);
	await ask(`${front}/api.company-information.service.gov.uk/company/1`, {
		headers: { Authorization: `Basic ${btoa(`${token}:`)}` },
	});
	expect(world.sent[1]?.headers.get("authorization")).toBe(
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
	expect(world.sent).toEqual([]);
	const body = JSON.stringify({ files: { a: { content: token } } });
	for (const type of ["application/json", "APPLICATION/JSON", "text/plain"])
		await ask(`${front}/api.github.com/gists`, {
			method: "POST",
			...bearer(token, { "Content-Type": type }),
			body,
		});
	expect(world.sent).toHaveLength(3);
	for (const request of world.sent) expect(await request.text()).toBe(body);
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

test("a stored key opens only for the API it was sealed for", async () => {
	const { add, hire } = await start();
	const { token } = await hire();
	await add("fred");
	world.sqlite.query("UPDATE keys SET service = 'jina'").run();
	const log = spyOn(console, "error").mockImplementation(() => {});
	const answer = await ask(`${front}/r.jina.ai/https://a.com`, bearer(token));
	expect(answer.status).toBe(500);
	expect(await answer.text()).not.toInclude(real);
	expect(log).toHaveBeenCalledTimes(1);
	log.mockRestore();
	expect(world.sent).toEqual([]);
});

test("an API that needs no key works without one, and gets none", async () => {
	expect(
		(await ask(`${front}/api.gleif.org/api/v1/lei-records?a=1`)).status,
	).toBe(200);
	expect(world.sent[0]?.url).toBe(
		"https://api.gleif.org/api/v1/lei-records?a=1",
	);
	const { add, hire } = await start();
	const { token } = await hire();
	await ask(`${front}/api.gleif.org/`, bearer(token));
	expect(world.sent[1]?.headers.has("authorization")).toBeFalse();
	await add("census");
	await ask(`${front}/geocoding.geo.census.gov/geocoder/`, bearer(token));
	expect(world.sent[2]?.url).toBe("https://geocoding.geo.census.gov/geocoder/");
	expect(world.sqlite.query("SELECT count(*) AS n FROM calls").get()).toEqual({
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
	expect(world.sent).toEqual([]);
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
	expect(world.sent).toHaveLength(1);
});

test("redirects aren't followed, and come back through us without the key", async () => {
	const { add, hire } = await start();
	const { token } = await hire();
	await add("fred");
	const location = async (to: string) => {
		world.reply = () =>
			new Response(null, { status: 302, headers: { location: to } });
		return (await ask(series, bearer(token))).headers.get("location");
	};
	expect(await location(`/v2?a=1&api_key=${encodeURIComponent(real)}`)).toBe(
		`${front}/api.stlouisfed.org/v2?a=1&api_key=${token}`,
	);
	expect(
		await location(`https://elsewhere.com/?k=${encodeURIComponent(real)}`),
	).toBe("https://elsewhere.com/?k=KEY_HIDDEN");
	expect(world.sent.every(({ redirect }) => redirect === "manual")).toBeTrue();
});

test("both keys of an API that has two are filled in, and hidden again", async () => {
	const { add, hire } = await start();
	const { token } = await hire();
	await add("porkbun", "pk1_first:sk1_second:part");
	world.reply = () => new Response("saw pk1_first and sk1_second:part");
	const response = await ask(
		`${front}/api.porkbun.com/api/json/v3/ping`,
		bearer(token),
	);
	expect(world.sent[0]?.headers.get("x-api-key")).toBe("pk1_first");
	expect(world.sent[0]?.headers.get("x-secret-api-key")).toBe(
		"sk1_second:part",
	);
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
	const headers = world.sent[0]?.headers;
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
		expect(world.sent.at(-1)?.url).toInclude(encodeURIComponent(real));
	}
	expect((await ask(series, bearer(token))).status).toBe(401);
});

test("an answer can't act as part of our site", async () => {
	world.reply = () =>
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
	expect(world.sent).toHaveLength(2);
});

test("who's calling isn't passed on, and a tool's default name is replaced", async () => {
	const seen = async (headers: Record<string, string>) => {
		await ask(`${front}/api.gleif.org/`, { headers });
		return Object.fromEntries(world.sent.at(-1)?.headers ?? []);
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
	expect(world.sent[0]?.headers.has("x-http-method-override")).toBeFalse();
	world.sent = [];
	for (const [method, address] of changing) {
		const refused = await attempt(method, address);
		expect([address, refused.status]).toEqual([address, 403]);
		expect(await refused.text()).toInclude("can only read from");
	}
	expect(world.sent).toEqual([]);
	const { sealed } = (await read()).tokens[0];
	await manage("PUT", `tokens/${id}`, { sealed, cap: null, changes: true });
	expect((await read()).tokens[0].changes).toBe(1);
	for (const [method, address] of changing)
		expect((await attempt(method, address)).status).toBe(200);
});

test("a broken address in an answer doesn't break the answer", async () => {
	world.reply = () =>
		new Response("moved", { status: 302, headers: { location: "https://" } });
	const answer = await ask(`${front}/api.gleif.org/`);
	expect(answer.status).toBe(302);
	expect(await answer.text()).toBe("moved");
});

test("a WebSocket is refused with a reason", async () => {
	const headers = { Upgrade: "websocket" };
	const answer = await ask(`${front}/api.gleif.org/`, { headers });
	expect(answer.status).toBe(501);
	expect(world.sent).toEqual([]);
});

test("a key that only reads can ask Linear, but not change it", async () => {
	const { add, hire } = await start();
	const { token } = await hire();
	const { token: trusted } = await hire(undefined, true);
	await add("linear");
	const attempt = (body: string, key = token, search = "") =>
		ask(`${front}/api.linear.app/graphql${search}`, {
			method: "POST",
			body,
			...bearer(key),
		});
	const asking = '{"query":"{ viewer { id name } }"}';
	expect((await attempt(asking)).status).toBe(200);
	expect(await world.sent[0]?.text()).toBe(asking);
	const changing =
		'{"query":"\\u006dutation { issueDelete(id: 1) { success } }"}';
	for (const body of [
		changing,
		`[${asking},${changing}]`,
		'{"extensions":{"persistedQuery":{}}}',
		"mutation { a }",
		"",
	])
		expect((await attempt(body)).status).toBe(403);
	expect((await attempt(asking, token, "?query=mutation")).status).toBe(403);
	expect(world.sent).toHaveLength(1);
	expect((await attempt(changing, trusted)).status).toBe(200);
});
