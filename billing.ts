import { type Environment, problem, rows, run } from "./environment.ts";
import { feeOn, least, most } from "./public/fee.js";
import { name, site } from "./site.ts";

const perCent = 10_000;

export const inCents = (micros = 0) => micros / perCent;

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
		FROM ledger WHERE at >= ?`,
		Date.now() - 90 * 86_400_000,
	);
	return recent ? recent.disputed * 10 > recent.paid : false;
};

export const startTopup = async (
	env: Environment,
	account: string,
	cents: unknown,
	origin: string,
) => {
	const amount = Number.isInteger(cents) ? Number(cents) : 0;
	if (!env.STRIPE_KEY || amount < least || amount > most)
		return problem(
			400,
			`Pick an amount from $${least / 100} to $${most / 100}.`,
		);
	if (await tooDisputed(env))
		return problem(503, "You can't add credits right now. Try again later.");
	const id = crypto.randomUUID();
	const line = (index: number, label: string, cents: number) => ({
		[`line_items[${index}][quantity]`]: "1",
		[`line_items[${index}][price_data][currency]`]: "usd",
		[`line_items[${index}][price_data][unit_amount]`]: String(cents),
		[`line_items[${index}][price_data][tax_behavior]`]: "exclusive",
		[`line_items[${index}][price_data][product_data][name]`]: label,
		[`line_items[${index}][price_data][product_data][tax_code]`]:
			"txcd_10000000",
	});
	const session = await stripe<Session>(env, "checkout/sessions", {
		mode: "payment",
		client_reference_id: id,
		expires_at: String(Math.floor(Date.now() / 1000) + 3600),
		success_url: `${origin}/account?paid`,
		cancel_url: `${origin}/account`,
		...line(0, `${name} credits`, amount),
		...line(1, "Fee, 10% + $0.30", feeOn(amount)),
	}).catch((error: Error) => {
		console.error(error.message);
		return undefined;
	});
	if (!session)
		return problem(502, "Stripe isn't answering. Try again in a minute.");
	await run(
		env,
		"INSERT INTO topups (id, account, cents, session, at) VALUES (?, ?, ?, ?, ?)",
		id,
		account,
		amount,
		session.id,
		Date.now(),
	);
	return Response.json({ url: session.url });
};

const enter = (
	env: Environment,
	id: string,
	account: string,
	micros: number,
	what: string,
	payment: string | null,
) =>
	env.DB.prepare(
		"INSERT INTO ledger (id, account, micros, what, at, payment) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING",
	).bind(id, account, micros, what, Date.now(), payment);

const settle = async (env: Environment, session: Session) => {
	const [topup] = await rows<{ account: string; cents: number }>(
		env,
		"SELECT account, cents FROM topups WHERE session = ?",
		session.id,
	);
	if (!topup) return;
	if (session.status === "expired")
		await run(
			env,
			"DELETE FROM topups WHERE session = ? AND payment IS NULL",
			session.id,
		);
	if (session.payment_status !== "paid") return;
	await env.DB.batch([
		env.DB.prepare(
			"UPDATE topups SET payment = ?, paid = ? WHERE session = ?",
		).bind(session.payment_intent, session.amount_total, session.id),
		enter(
			env,
			session.id,
			topup.account,
			topup.cents * perCent,
			"Top-up",
			session.payment_intent,
		),
	]);
};

const reverse = async (
	env: Environment,
	{ id, amount, payment_intent }: Reversal,
	what: "Refund" | "Dispute",
	undone: boolean,
) => {
	const [topup] = await rows<{
		account: string;
		cents: number;
		paid: number;
		left: number;
	}>(
		env,
		"SELECT account, cents, paid, (SELECT sum(micros) FROM ledger WHERE ledger.payment = topups.payment) AS left FROM topups WHERE payment = ?",
		payment_intent,
	);
	if (!topup) return false;
	const share = Math.round((topup.cents * amount) / topup.paid) * perCent;
	const micros = what === "Dispute" ? topup.left : Math.min(share, topup.left);
	await env.DB.batch([
		enter(env, id, topup.account, -micros, what, payment_intent),
		...(undone
			? [
					env.DB.prepare(
						"INSERT INTO ledger (id, account, micros, what, at, payment) SELECT id || ' undone', account, -micros, what || ' undone', ?, payment FROM ledger WHERE id = ? ON CONFLICT DO NOTHING",
					).bind(Date.now(), id),
				]
			: []),
	]);
	return true;
};

export const settlePending = async (env: Environment, account?: string) => {
	if (!env.STRIPE_KEY) return;
	const pending = await rows<{ session: string }>(
		env,
		"SELECT session FROM topups WHERE payment IS NULL AND account = coalesce(?, account) ORDER BY at LIMIT 40",
		account ?? null,
	);
	await Promise.allSettled(
		pending.map(async ({ session }) =>
			settle(env, await stripe<Session>(env, `checkout/sessions/${session}`)),
		),
	);
};

export const thisMonth = () => {
	const now = new Date();
	return Date.UTC(now.getUTCFullYear(), now.getUTCMonth());
};

export const mostPerCall = 50 * perCent;

export const lentThisMonth = `(SELECT coalesce(sum(abs(micros)), 0) FROM ledger WHERE lender = shares.account AND service = shares.service AND (account = shares.account OR held) AND at >= ?)`;

export const leftOf = async (
	env: Environment,
	token: { id: string; account: string },
) => {
	const [found] = await rows<{ balance: number; left: number | null }>(
		env,
		`SELECT (SELECT coalesce(sum(micros), 0) FROM ledger WHERE account = ?1) AS balance,
		cap * ${perCent} + (SELECT coalesce(sum(micros), 0) FROM ledger WHERE token = ?2 AND at >= ?3) AS left
		FROM tokens WHERE id = ?2`,
		token.account,
		token.id,
		thisMonth(),
	);
	return found ?? { balance: 0, left: 0 };
};

const refusal = async (
	env: Environment,
	token: { id: string; account: string },
	what: string,
) => {
	const { balance, left } = await leftOf(env, token);
	const most = `$${(mostPerCall / perCent / 100).toFixed(2)}`;
	if (balance < mostPerCall)
		return problem(
			402,
			`You need at least ${most} in credits for ${what}. You only pay what a call costs. Add credits at ${site}/account.`,
		);
	if (left !== null && left < mostPerCall)
		return problem(
			402,
			`This ${name} key has less than ${most} left of its monthly limit. Raise it at ${site}/account.`,
		);
	return undefined;
};

export const hold = async (
	env: Environment,
	token: { id: string; account: string },
	lender: { account: string; service: string },
	what: string,
) => {
	const entry = crypto.randomUUID();
	await run(
		env,
		`INSERT INTO ledger (id, account, token, micros, what, at, lender, service, held)
		SELECT ?1, ?2, ?3, -?4, ?5, ?6, ?7, ?8, 1 FROM shares
		WHERE shares.account = ?7 AND shares.service = ?8
		AND shares.cap * ${perCent} - ${lentThisMonth.replace("?)", "?9)")} >= ?4
		AND (SELECT coalesce(sum(micros), 0) FROM ledger WHERE account = ?2) >= ?4
		AND (SELECT coalesce(cap * ${perCent}, 1e15) FROM tokens WHERE id = ?3) + (
			SELECT coalesce(sum(micros), 0) FROM ledger WHERE token = ?3 AND at >= ?9
		) >= ?4`,
		entry,
		token.account,
		token.id,
		mostPerCall,
		what,
		Date.now(),
		lender.account,
		lender.service,
		thisMonth(),
	);
	const [held] = await rows(env, "SELECT 1 FROM ledger WHERE id = ?", entry);
	if (!held) return { refused: await refusal(env, token, what) };
	const release = () => run(env, "DELETE FROM ledger WHERE id = ?", entry);
	return {
		release,
		settle: (cost: number) => {
			const micros = Math.min(cost, mostPerCall);
			return micros
				? env.DB.batch([
						env.DB.prepare(
							"UPDATE ledger SET micros = ?, held = 0, lender = NULL, service = NULL WHERE id = ?",
						).bind(-micros, entry),
						env.DB.prepare(
							"INSERT INTO ledger (id, account, micros, what, at, lender, service) SELECT ?1, id, ?2, ?3, ?4, id, ?5 FROM accounts WHERE id = ?6",
						).bind(
							crypto.randomUUID(),
							micros,
							what,
							Date.now(),
							lender.service,
							lender.account,
						),
					])
				: release();
		},
	};
};

export const releaseHolds = (env: Environment) =>
	run(
		env,
		"DELETE FROM ledger WHERE held AND at < ?",
		Date.now() - 10 * 60 * 1000,
	);

export const creditsOf = async (env: Environment, account: string) => {
	if (!env.STRIPE_KEY) return null;
	const [[balance], entries] = await Promise.all([
		rows<{ micros: number; spent: number; earned: number }>(
			env,
			`SELECT coalesce(sum(micros), 0) AS micros,
			coalesce(-sum(micros) FILTER (WHERE payment IS NULL AND micros < 0 AND at >= ?1), 0) AS spent,
			coalesce(sum(micros) FILTER (WHERE payment IS NULL AND micros > 0 AND at >= ?1), 0) AS earned
			FROM ledger WHERE account = ?2`,
			thisMonth(),
			account,
		),
		rows<{ what: string; service: string | null; micros: number; at: number }>(
			env,
			"SELECT what, service, sum(micros) AS micros, max(at) AS at FROM ledger WHERE account = ? AND NOT held GROUP BY CASE WHEN payment IS NULL THEN what || (micros > 0) || ' ' || (at / 86400000) ELSE id END ORDER BY at DESC LIMIT 50",
			account,
		),
	]);
	return {
		cents: inCents(balance?.micros),
		spent: inCents(balance?.spent),
		earned: inCents(balance?.earned),
		entries: entries.map(({ what, service, micros, at }) => ({
			what,
			service,
			cents: inCents(micros),
			at,
		})),
	};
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
		const reversal = data.object as Reversal;
		await settlePending(env);
		known = await reverse(
			env,
			reversal,
			type.startsWith("refund.") ? "Refund" : "Dispute",
			["failed", "canceled", "won", "warning_closed"].includes(reversal.status),
		);
	}
	return Response.json({ known });
};
