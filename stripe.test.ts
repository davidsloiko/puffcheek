import { expect, test } from "bun:test";
import { cent, dollar } from "./public/prices.js";
import { site } from "./site.ts";
import {
	ask,
	costs,
	paidUp,
	real,
	sharing,
	start,
	startOver,
	tick,
	world,
} from "./testing.ts";

startOver();

test("a top-up counts once, and only when it's paid", async () => {
	const { manage, read } = await start();
	const { session, pay, hear } = paidUp();
	const cents = async () => (await read()).credits.micros / cent;
	expect(
		await (await manage("POST", "topups", { micros: 25 * dollar })).json(),
	).toEqual({
		url: session.url,
	});
	const asked = new URLSearchParams(await world.sent[0]?.text());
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
	await manage("POST", "topups", { micros: 10 * dollar });
	pay();
	await tick();
	expect((await read()).credits.micros).toBe(10 * dollar);
});

test("refunds and disputes take credits back, and undone ones return them", async () => {
	const { manage, read } = await start();
	const { session, pay, hear } = paidUp();
	const cents = async () => (await read()).credits.micros / cent;
	await manage("POST", "topups", { micros: 25 * dollar });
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
	await manage("POST", "topups", { micros: 1234 * cent });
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
	expect((await read()).credits.micros).toBe(0);
});

test("only Stripe can say that something was paid", async () => {
	const { manage, read } = await start();
	const { session, hear } = paidUp();
	await manage("POST", "topups", { micros: 10 * dollar });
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
	expect((await read()).credits.micros).toBe(0);
	const wrong = [499 * cent, 100_001 * cent, 500.5 * cent, "10000000", null];
	for (const micros of wrong)
		expect((await manage("POST", "topups", { micros })).status).toBe(400);
	world.env.STRIPE_KEY = undefined;
	expect((await read()).credits).toBeNull();
});

test("top-ups stop by themselves when too many payments are disputed", async () => {
	const { account, manage } = await start();
	paidUp();
	const topUp = async () =>
		(await manage("POST", "topups", { micros: 5 * dollar })).status;
	const write = (what: string, count: number, at = Date.now()) => {
		for (let index = 0; index < count; index++)
			world.sqlite.exec(
				`INSERT INTO payments (id, account, micros, what, payment, at) VALUES ('${what}${index}${at}', '${account}', 1, '${what}', 'pi', ${at})`,
			);
	};
	world.reply = () =>
		Response.json({ id: crypto.randomUUID(), url: "https://stripe.com" });
	write("Top-up", 9);
	write("Dispute", 1);
	expect(await topUp()).toBe(503);
	write("Dispute undone", 1);
	expect(await topUp()).toBe(200);
	world.sqlite.exec("DELETE FROM payments WHERE what = 'Dispute undone'");
	expect(await topUp()).toBe(503);
	world.sqlite.exec("UPDATE payments SET at = 1");
	expect(await topUp()).toBe(200);
});

test("credits are only ever moved, never made or lost", async () => {
	const { lender, borrower, share, allow, search } = await sharing(0);
	world.reply = () => new Response("{}", { status: 400 });
	await share(real, "exa", 20 * dollar);
	await allow("exa");
	const { session, pay, hear } = paidUp();
	await borrower.manage("POST", "topups", { micros: 25 * dollar });
	pay();
	const total = () =>
		world.sqlite
			.query(
				"SELECT (SELECT sum(micros) FROM accounts) AS held, (SELECT sum(micros) FROM payments) AS paid",
			)
			.get();
	await Promise.all([
		hear("checkout.session.completed", session),
		hear("checkout.session.completed", session),
		borrower.read(),
		tick(),
	]);
	expect(total()).toEqual({ held: 25 * dollar, paid: 25 * dollar });
	world.reply = costs(0.123456);
	await Promise.all(Array.from({ length: 9 }, () => search()));
	expect((await lender.read()).credits.micros).toBe(9 * 123_456);
	expect(total()).toEqual({ held: 25 * dollar, paid: 25 * dollar });
	const refund = { id: "re_1", amount: 1000, payment_intent: "pi_1" };
	await hear("refund.created", { ...refund, status: "pending" });
	await hear("refund.failed", { ...refund, status: "failed" });
	expect(total()).toEqual({ held: 25 * dollar, paid: 25 * dollar });
});
