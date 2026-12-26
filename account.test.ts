import { expect, test } from "bun:test";
import { apis } from "./apis.ts";
import { holderOf } from "./catalog.ts";
import { minute } from "./environment.ts";
import { dollar } from "./public/prices.js";
import {
	makeKey,
	makeVault,
	openText,
	readKey,
	sealClaim,
	sealText,
} from "./public/vault.js";
import { site } from "./site.ts";
import {
	ask,
	bearer,
	costs,
	front,
	real,
	series,
	sharing,
	start,
	startOver,
	tick,
	world,
} from "./testing.ts";

startOver();

const month = 30 * 24 * 60 * minute;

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
	const [stored] = world.sqlite.query("SELECT sealed FROM keys").all() as {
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
			world.sqlite.query(`SELECT * FROM ${table}`).all(),
		),
	);
	expect(held).toInclude('"service":"fred"');
	for (const secret of [real, key, login, token])
		expect(held).not.toInclude(secret);
	const { login: stored } = world.sqlite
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
		expect(world.sqlite.query(`SELECT * FROM ${table}`).all()).toEqual([]);
});

test("calls are forgotten after 30 days", async () => {
	const { hire } = await start();
	const { token } = await hire();
	await ask(`${front}/api.gleif.org/`, bearer(token));
	await ask(`${front}/api.fdic.gov/banks/`, bearer(token));
	world.sqlite
		.query("UPDATE calls SET at = ? WHERE service = 'gleif'")
		.run(Date.now() - month - 1);
	await tick();
	expect(world.sqlite.query("SELECT service FROM calls").all()).toEqual([
		{ service: "fdic" },
	]);
});

test("a key remembers when it was last used, also after its calls are forgotten", async () => {
	const { hire, read } = await start();
	const { token } = await hire();
	expect((await read()).tokens[0].used).toBeNull();
	await ask(`${front}/api.gleif.org/`, bearer(token));
	world.sqlite.query("UPDATE calls SET at = at - ?").run(month + minute);
	await tick();
	expect(await read()).toMatchObject({
		calls: [],
		tokens: [{ used: expect.any(Number) }],
	});
});

test("an account loads in one trip to the database, and a call needs one before it's sent", async () => {
	const { lender, borrower } = await sharing();
	await borrower.add("fred");
	const { token } = await borrower.hire();
	world.trips = 0;
	await lender.read();
	expect(world.trips).toBe(1);
	world.reply = () => {
		expect(world.trips).toBe(2);
		return new Response("ok");
	};
	expect((await ask(series, bearer(token))).status).toBe(200);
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
	expect(world.sent).toEqual([]);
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
	const stored = JSON.stringify(
		world.sqlite.query("SELECT * FROM claims").all(),
	);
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
	world.sqlite.exec("UPDATE claims SET until = 1");
	expect((await ask(link, { method: "POST" })).status).toBe(410);
	await tick();
	expect(world.sqlite.query("SELECT * FROM claims").all()).toEqual([]);
	await offer();
	await manage("DELETE", `tokens/${id}`);
	expect((await ask(link, { method: "POST" })).status).toBe(410);
});

test("a key can ask what it may do, and nothing about the account", async () => {
	const { share, borrower, allow, search } = await sharing();
	world.reply = () => new Response("{}", { status: 400 });
	await share(real, "exa", 20 * dollar);
	await allow("exa");
	await borrower.add("socrata");
	world.reply = costs(0.5);
	await search();
	const { token } = await borrower.hire(3 * dollar, true);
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
	world.sqlite.exec("UPDATE tokens SET cap = NULL");
	expect((await about(token)).dollars_left).toBe(9.5);
	for (const wrong of ["", borrower.key, makeKey("key")])
		expect((await ask(`${front}/key`, bearer(wrong))).status).toBe(401);
});
