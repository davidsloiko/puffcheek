import {
	type Environment,
	minute,
	problem,
	rows,
	run,
	sql,
} from "./environment.ts";
import { cent, fee, feeOn, money, topups, within } from "./public/prices.js";
import { name } from "./site.ts";

type Session = {
	id: string;
	url: string | null;
	status: "open" | "complete" | "expired";
	payment_status: string;
	payment_intent: string | null;
	amount_total: number;
};

type Reversal = {
	id: string;
	amount: number;
	payment_intent: string | null;
	status: string;
};

const stripe = async <T>(
	env: Environment,
	path: string,
	body?: Record<string, string>,
) => {
	const response = await fetch(`https://api.stripe.com/v1/${path}`, {
		method: body ? "POST" : "GET",
		headers: {
			Authorization: `Bearer ${env.STRIPE_KEY}`,
			"Stripe-Version": "2026-04-22.dahlia",
		},
		body: body && new URLSearchParams(body),
	});
	const answer = (await response.json()) as T & {
		error?: { message?: string };
	};
	if (!response.ok)
		throw new Error(
			`Stripe answered ${response.status} for ${path}: ${answer.error?.message}`,
		);
	return answer;
};

const tooDisputed = async (env: Environment) => {
	const [recent] = await rows<{ paid: number; disputed: number }>(
		env,
		`SELECT count(*) FILTER (WHERE what = 'Top-up') AS paid,
		count(*) FILTER (WHERE what = 'Dispute') - count(*) FILTER (WHERE what = 'Dispute undone') AS disputed
		FROM payments WHERE at >= ?`,
		Date.now() - 90 * 24 * 60 * minute,
	);
	return recent ? recent.disputed * 10 > recent.paid : false;
};

export const startTopup = async (
	env: Environment,
	account: string,
	micros: unknown,
	origin: string,
) => {
	const amount = Number(micros);
	if (!env.STRIPE_KEY || !within(micros, topups) || amount % cent)
		return problem(
			400,
			`Pick an amount from ${money(topups.least)} to ${money(topups.most)}.`,
		);
	if (await tooDisputed(env))
		return problem(503, "You can't add credits right now. Try again later.");
	const line = (index: number, label: string, micros: number) => ({
		[`line_items[${index}][quantity]`]: "1",
		[`line_items[${index}][price_data][currency]`]: "usd",
		[`line_items[${index}][price_data][unit_amount]`]: String(micros / cent),
		[`line_items[${index}][price_data][tax_behavior]`]: "exclusive",
		[`line_items[${index}][price_data][product_data][name]`]: label,
		[`line_items[${index}][price_data][product_data][tax_code]`]:
			"txcd_10000000",
	});
	const session = await stripe<Session>(env, "checkout/sessions", {
		mode: "payment",
		expires_at: String(Math.floor(Date.now() / 1000) + 3600),
		success_url: `${origin}/account?paid`,
		cancel_url: `${origin}/account`,
		...line(0, `${name} credits`, amount),
		...line(1, `Fee, ${fee}`, feeOn(amount)),
	}).catch((error: Error) => {
		console.error(error.message);
		return undefined;
	});
	if (!session)
		return problem(502, "Stripe isn't answering. Try again in a minute.");
	await run(
		env,
		"INSERT INTO topups (session, account, micros, at) VALUES (?, ?, ?, ?)",
		session.id,
		account,
		amount,
		Date.now(),
	);
	return Response.json({ url: session.url });
};

type Payment = {
	id: string;
	account: string;
	what: string;
	micros: number;
	payment: string;
};

const enter = (
	env: Environment,
	{ id, account, what, micros, payment }: Payment,
) => [
	sql(
		env,
		"UPDATE accounts SET micros = micros + ? WHERE id = ? AND NOT EXISTS (SELECT 1 FROM payments WHERE id = ?)",
		micros,
		account,
		id,
	),
	sql(
		env,
		"INSERT INTO payments (id, account, what, micros, payment, at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING",
		id,
		account,
		what,
		micros,
		payment,
		Date.now(),
	),
];

const settle = async (env: Environment, session: Session) => {
	const { id, status, payment_status, payment_intent: payment } = session;
	if (status === "expired")
		await run(
			env,
			"DELETE FROM topups WHERE session = ? AND payment IS NULL",
			id,
		);
	if (payment_status !== "paid" || !payment) return false;
	const [topup] = await rows<{ account: string; micros: number }>(
		env,
		"SELECT account, micros FROM topups WHERE session = ?",
		id,
	);
	if (!topup) return false;
	await env.DB.batch([
		sql(
			env,
			"UPDATE topups SET payment = ?, paid = ? WHERE session = ?",
			payment,
			session.amount_total,
			id,
		),
		...enter(env, { ...topup, id, what: "Top-up", payment }),
	]);
	return true;
};

const reverse = async (
	env: Environment,
	{ id, amount, payment_intent: payment, status }: Reversal,
	what: "Refund" | "Dispute",
) => {
	const [topup] = await rows<{
		account: string;
		micros: number;
		paid: number;
		left: number;
		taken: number | null;
	}>(
		env,
		`SELECT account, micros, paid,
		(SELECT sum(micros) FROM payments WHERE payment = ?1) AS left,
		(SELECT -micros FROM payments WHERE id = ?2) AS taken
		FROM topups WHERE payment = ?1`,
		payment,
		id,
	);
	if (!topup || !payment) return false;
	const { account, left } = topup;
	const share = Math.round((topup.micros * amount) / topup.paid / cent) * cent;
	const taken =
		topup.taken ?? (what === "Dispute" ? left : Math.min(share, left));
	const undone = ["failed", "canceled", "won", "warning_closed"];
	await env.DB.batch([
		...enter(env, { id, account, what, micros: 0 - taken, payment }),
		...(undone.includes(status)
			? enter(env, {
					id: `${id} undone`,
					account,
					what: `${what} undone`,
					micros: taken,
					payment,
				})
			: []),
	]);
	return true;
};

export const settleWaiting = async (env: Environment, sessions: string[]) => {
	const settled = await Promise.allSettled(
		sessions.map(async (session) =>
			settle(env, await stripe<Session>(env, `checkout/sessions/${session}`)),
		),
	);
	return settled.some((one) => one.status === "fulfilled" && one.value);
};

export const settleAll = async (env: Environment) => {
	if (!env.STRIPE_KEY) return;
	const waiting = await rows<{ session: string }>(
		env,
		"SELECT session FROM topups WHERE payment IS NULL ORDER BY at LIMIT 40",
	);
	await settleWaiting(
		env,
		waiting.map(({ session }) => session),
	);
};

const signed = async (secret: string, header: string, body: string) => {
	const values = (name: string) =>
		header
			.split(",")
			.map((part) => part.split("="))
			.flatMap(([key, value]) => (key === name && value ? [value] : []));
	const [time = ""] = values("t");
	if (!(Math.abs(Date.now() / 1000 - Number(time)) < 300)) return false;
	const key = await crypto.subtle.importKey(
		"raw",
		new TextEncoder().encode(secret),
		{ name: "HMAC", hash: "SHA-256" },
		false,
		["verify"],
	);
	const checks = values("v1")
		.filter((value) => /^[\da-f]{64}$/.test(value))
		.map((value) =>
			crypto.subtle.verify(
				"HMAC",
				key,
				Uint8Array.from(value.match(/../g) ?? [], (pair) =>
					Number.parseInt(pair, 16),
				),
				new TextEncoder().encode(`${time}.${body}`),
			),
		);
	return (await Promise.all(checks)).includes(true);
};

export const hearStripe = async (request: Request, env: Environment) => {
	const body = await request.text();
	const header = request.headers.get("stripe-signature") ?? "";
	if (
		!env.STRIPE_WEBHOOK_SECRET ||
		!(await signed(env.STRIPE_WEBHOOK_SECRET, header, body))
	)
		return problem(400, "That isn't signed by Stripe.");
	const { type, data } = JSON.parse(body) as {
		type: string;
		data: { object: unknown };
	};
	let known = true;
	if (type.startsWith("checkout.session."))
		await settle(env, data.object as Session);
	else if (/^refund\.|^charge\.dispute\./.test(type)) {
		await settleAll(env);
		known = await reverse(
			env,
			data.object as Reversal,
			type.startsWith("refund.") ? "Refund" : "Dispute",
		);
	}
	return Response.json({ known });
};
