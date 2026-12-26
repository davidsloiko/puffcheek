import { expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { apis } from "./apis.ts";
import { exampleOf, holders, onlyReads, queryOf } from "./catalog.ts";
import { cent, dollar, feeOn, microsIn, short } from "./public/prices.js";
import { here } from "./testing.ts";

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

test("a key that only reads can make every example call", () => {
	for (const api of apis) {
		const call = `${api.body ? "POST" : "GET"} ${exampleOf(api).split("?")[0]}`;
		expect([api.id, onlyReads(api, call, api.body)]).toEqual([api.id, true]);
	}
});

test("amounts are read the way people write them", () => {
	const amounts = {
		"1,000": 1000,
		"$1,234.50": 1234.5,
		"12,5": 12.5,
		"0,50": 0.5,
		"7": 7,
		" $ 10 ": 10,
	};
	for (const [text, dollars] of Object.entries(amounts))
		expect([text, microsIn(text)]).toEqual([text, dollars * dollar]);
	for (const text of ["", "1.005", "1,00,0", "-1", "1e3", "ten"])
		expect([text, microsIn(text)]).toEqual([text, Number.NaN]);
	expect(microsIn("0.0001", 6)).toBe(100);
	expect(microsIn("0,001", 6)).toBe(1000);
	for (const micros of [100, cent, dollar, 1000 * dollar, 1_234_567_000])
		expect(microsIn(short(micros), 6)).toBe(micros);
	expect(feeOn(25 * dollar)).toBe(280 * cent);
});
