import { expect, spyOn, test } from "bun:test";
import { readdirSync } from "node:fs";
import { apis } from "./apis.ts";
import { cheek } from "./cheek.ts";
import { scripts, site } from "./site.ts";
import {
	ask,
	bearer,
	front,
	here,
	pageAt,
	series,
	start,
	startOver,
	tick,
	world,
} from "./testing.ts";

startOver();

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

test("Try it makes an API's own example call, and nothing else", async () => {
	const attempt = (id: string, more = {}) =>
		ask(`${site}/api/try/${id}`, { method: "POST", ...more });
	const first = await attempt("gleif");
	expect(first.headers.get("content-type")).toStartWith("text/plain");
	expect(await first.text()).toBe("ok");
	expect(world.sent.map(({ url }) => new URL(url).host)).toEqual([
		"api.gleif.org",
	]);
	expect((await attempt("fred")).status).toBe(401);
	expect((await attempt("gleif/more")).status).toBe(401);
	expect((await attempt("gleif", { body: "null" })).status).toBe(200);
	world.sent.pop();
	expect((await ask(`${site}/api/try/gleif`)).status).toBe(401);
	expect(world.sent.length).toBe(1);
	const { add, hire } = await start();
	await add("fred");
	const { token } = await hire();
	const response = await attempt("fred", bearer(token));
	expect(response.status).toBe(200);
	expect(world.sent[1]?.url).toInclude(`series_id=GDP`);
	expect(world.sent[1]?.url).toInclude("api_key=");
	expect(world.sent[1]?.url).not.toInclude(token);
	const custom = (call: string, more = {}) =>
		attempt("fred", { ...bearer(token, more), body: JSON.stringify({ call }) });
	expect((await custom("api.stlouisfed.org/fred/releases?a=1")).status).toBe(
		200,
	);
	expect(world.sent[2]?.url).toStartWith(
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
	expect(world.sent).toHaveLength(3);
	const { calls } = await (await start()).read();
	expect(calls).toEqual([]);
});

test("Try it follows an API's own redirects, and no others", async () => {
	const attempt = () => ask(`${site}/api/try/gleif`, { method: "POST" });
	world.reply = ({ url }) =>
		url.endsWith("/moved")
			? new Response("here")
			: new Response("", { status: 302, headers: { Location: "/moved" } });
	expect(await (await attempt()).text()).toBe("here");
	world.reply = () =>
		new Response("", {
			status: 302,
			headers: { Location: "https://evil.com/" },
		});
	world.sent = [];
	const answer = await attempt();
	expect(answer.status).toBe(302);
	expect(answer.headers.has("location")).toBeFalse();
	expect(world.sent).toHaveLength(1);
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

test("an API's page opens it in the list", async () => {
	const seen = await ask(`${site}/fred`, { headers: { Accept: "text/html" } });
	expect(seen.headers.get("location")).toBe(`${site}/#fred`);
});

test("the cheek holds different APIs on each load, and each one is in the list", async () => {
	const held = (html: string) =>
		[...html.matchAll(/<a href="#([\w-]+)" tabindex="-1"/g)].map(
			([, id]) => id,
		);
	const page = await pageAt("/");
	expect(held(page)).toHaveLength(15);
	for (const id of held(page))
		expect(page).toInclude(`<li class="api shape" id="${id}"`);
	expect(held(await pageAt("/"))).not.toEqual(held(page));
	for (let load = 0; load < 100; load++)
		expect(new Set(held(cheek())).size).toBe(15);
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
		world.reply = ({ url }) =>
			url.startsWith("https://api.github.com/")
				? Response.json({
						workflow_runs: [
							{ conclusion, updated_at: new Date(at).toISOString() },
						],
					})
				: new Response("ok");
		return tick();
	};
	expect(await page()).not.toInclude('class="chip');
	await github("success", Date.now() - 12 * 60_000);
	world.env = { ...world.env };
	const good = await page();
	expect(good).toInclude("12 min ago. They match.");
	expect(good).toInclude('class="chip good"');
	await github("failure", Date.now() - 3 * 60 * 60_000);
	world.env = { ...world.env };
	const wrong = await page();
	expect(wrong).toInclude("3 hours ago. They didn't match");
	expect(wrong).toInclude("Not verified");
	expect(wrong).not.toInclude("chip good");
	await github("success", Date.now() - 25 * 60 * 60_000);
	world.env = { ...world.env };
	expect(await page()).not.toInclude('class="chip');
	world.reply = () => new Response("busy", { status: 403 });
	await tick();
	expect(world.sqlite.query("SELECT count(*) AS n FROM checks").get()).toEqual({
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

test("a copy sends people to itself, and never says it was checked", async () => {
	const copy = "https://keys.example.org";
	const missing = await ask(`${copy}/api.stlouisfed.org/fred/series`);
	expect(await missing.text()).toInclude(`Make one at ${copy}/account`);
	const { hire } = await start();
	const { token } = await hire();
	const about = await ask(`${copy}/key`, bearer(token));
	expect((await about.json()).settings).toBe(`${copy}/account`);
	world.sqlite.exec(`INSERT INTO checks VALUES (1, 1, ${Date.now()})`);
	expect(await pageAt("/")).toInclude('class="chip good"');
	const page = await pageAt("/", copy);
	expect(page).not.toInclude('class="chip');
	expect(page).toInclude(`data-front="${copy}"`);
	expect(await pageAt("/security")).toInclude("GitHub compares it");
	expect(await pageAt("/security", copy)).not.toInclude("GitHub compares it");
});

test("when the database is down, pages still open and calls say so", async () => {
	const { hire } = await start();
	const { token } = await hire();
	const down = () => {
		throw new Error("D1_ERROR");
	};
	world.env = { ...world.env, DB: { prepare: down, batch: down } };
	const log = spyOn(console, "error").mockImplementation(() => {});
	expect(await pageAt("/")).toEndWith("</html>\n");
	const answer = await ask(`${front}/api.gleif.org/`, bearer(token));
	expect(answer.status).toBe(500);
	expect(await answer.json()).toEqual({
		error: "Something broke on our side. Try again.",
	});
	log.mockRestore();
});

test("one job that fails doesn't stop the others", async () => {
	const { hire } = await start();
	const { token } = await hire();
	await ask(`${front}/api.gleif.org/`, bearer(token));
	world.sqlite.exec("UPDATE calls SET at = 1");
	world.reply = () => {
		throw new Error("GitHub is down");
	};
	expect(tick()).rejects.toThrow("GitHub is down");
	await Bun.sleep(1);
	expect(world.sqlite.query("SELECT * FROM calls").all()).toEqual([]);
});

test("one home connection counts as one caller", async () => {
	const keys: string[] = [];
	world.env.LIMIT.limit = async ({ key }) => {
		keys.push(key);
		return { success: false };
	};
	for (const address of [
		"192.0.2.1",
		"2001:db8:1:2:aaaa::1",
		"2001:db8:1:2:bbbb:1:2:3",
		"2001:db8::9",
	]) {
		const headers = { "CF-Connecting-IP": address };
		const answer = await ask(`${front}/api.gleif.org/`, { headers });
		expect(answer.status).toBe(429);
	}
	expect(keys).toEqual([
		"192.0.2.1",
		"2001:db8:1:2",
		"2001:db8:1:2",
		"2001:db8",
	]);
});

test("every script is allowed to run, and every one is there", () => {
	const there = readdirSync(here("public")).filter((file) =>
		file.endsWith(".js"),
	);
	expect([...scripts].sort()).toEqual(there.sort());
});
