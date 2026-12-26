import type { Api, Lend } from "./apis.ts";
import { fits, holderFor, holderOf, lentCalls } from "./catalog.ts";
import {
	type Borrower as Account,
	hold,
	type Left,
	leftFor,
} from "./credits.ts";
import { type Environment, problem, rows } from "./environment.ts";
import { freePerDay, money, mostPerCall } from "./public/prices.js";
import { type Sent, send, tryKey } from "./send.ts";
import {
	countBorrow,
	freeLendersOf,
	isLending,
	type Lender,
	paidLendersOf,
} from "./shares.ts";
import { name } from "./site.ts";

type Borrower = Account & { most: number };

type Refused = { refused: Response };

type Lent =
	| Refused
	| {
			refused?: undefined;
			answer: Awaited<ReturnType<typeof send>>;
			micros: number;
	  };

const longest = 100_000;

export const costHeader = `${name}-Cost`;

const refuse = (status: number, error: string): Refused => ({
	refused: problem(status, error),
});

const allBusy = (api: Api) =>
	refuse(429, `Everyone's ${api.name} keys are busy. Try again in a minute.`);

const plainHeaders = (sent: Sent, names: string[]) => {
	const headers = new Headers();
	for (const header of names) {
		const value = sent.headers.get(header);
		if (value) headers.set(header, value);
	}
	return headers;
};

const stoppedWorking = async (
	lender: Lender,
	api: Api,
	key: string,
	status: number,
) => {
	if (status < 400 || status === 429 || status >= 500) return false;
	if (!(await lender.dueForCheck())) return false;
	const { ok, busy } = await tryKey(api, key);
	return !ok && !busy;
};

const borrowFree = async (
	env: Environment,
	{ account }: Borrower,
	sent: Sent,
	home: string,
): Promise<Lent | undefined> => {
	const { api } = sent;
	if (!/^(GET|HEAD)$/.test(sent.method)) return undefined;
	const service = holderOf(api);
	const lenders = await freeLendersOf(env, service, account);
	if (!lenders.length) return undefined;
	if (!(await isLending(env, account)))
		return refuse(
			401,
			`To use someone else's ${api.name} key, let others use one of yours first, at ${home}/account. Or add your own at ${home}/#${api.id}.`,
		);
	if (!(await countBorrow(env, account, service)))
		return refuse(
			429,
			`Someone else's ${api.name} key is good for ${freePerDay} calls a day. Add your own at ${home}/#${api.id} to make more.`,
		);
	const headers = plainHeaders(sent, [
		"accept",
		"accept-language",
		"user-agent",
	]);
	const checked = holderFor(service)?.first ?? api;
	let busy = false;
	for (const lender of lenders) {
		const key = await lender.key();
		if (!key) continue;
		const answer = await send({ ...sent, headers, body: null }, key);
		const { ok, status, body } = answer.response;
		const full = status === 429;
		if (full || (await stoppedWorking(lender, checked, key, status))) {
			await body?.cancel();
			if (full) busy = true;
			else await lender.refuse();
			continue;
		}
		if (ok) await lender.accept();
		return { answer, micros: 0 };
	}
	return busy ? allBusy(api) : undefined;
};

const numberAt = (path: string, headers: Headers, answer: unknown) => {
	if (path.startsWith("header:")) return headers.get(path.slice(7));
	return path
		.split(".")
		.reduce<unknown>(
			(part, step) => (part as Record<string, unknown>)?.[step],
			answer,
		);
};

const costOf = (
	{ reads = [], unit }: Lend,
	price: number,
	{ headers, ok }: Response,
	text: string,
) => {
	let answer: unknown;
	try {
		answer = JSON.parse(text);
	} catch {}
	const [said] = reads
		.map((path) => numberAt(path, headers, answer) ?? undefined)
		.filter((found) => found !== undefined)
		.map(Number)
		.filter((found) => found >= 0);
	if (said === undefined && unit === "dollar") return undefined;
	return Math.min(mostPerCall, Math.round((said ?? Number(ok)) * price));
};

const unfit = (
	{ api, method, host, path }: Sent,
	body: string,
	home: string,
) => {
	if (!fits(lentCalls(api), `${method} ${host}${path}`))
		return refuse(
			403,
			`Someone else's ${api.name} key only works for ${lentCalls(api).join(", ")}. Add your own at ${home}/#${api.id}.`,
		);
	if (body.length > longest) return refuse(413, "That's too big.");
	if (method === "GET") return undefined;
	try {
		const tasks = [JSON.parse(body)].flat();
		if (tasks.some((task) => task?.stream || task?.async || task?.subpages))
			return refuse(
				400,
				"With someone else's key, you can't use stream, async or subpages, because the cost has to stay known and small.",
			);
	} catch {
		return refuse(400, "Send the body as JSON.");
	}
	return undefined;
};

const tooPoor = async (
	env: Environment,
	{ id }: Borrower,
	{ api }: Sent,
	home: string,
) => {
	const [left] = await rows<Left>(env, leftFor, id);
	const most = money(mostPerCall);
	if (!left || left.balance < mostPerCall)
		return refuse(
			402,
			`You need at least ${most} in credits for ${api.name} calls. You only pay what a call costs. Add credits at ${home}/account.`,
		);
	if (left.allowed !== null && left.allowed < mostPerCall)
		return refuse(
			402,
			`This ${name} key has less than ${most} left of its monthly limit. Raise it at ${home}/account.`,
		);
	return undefined;
};

const borrowPaid = async (
	env: Environment,
	borrower: Borrower,
	sent: Sent,
	home: string,
	lend: Lend,
): Promise<Lent | undefined> => {
	const { api } = sent;
	const service = holderOf(api);
	const { account, most } = borrower;
	const lenders = await paidLendersOf(env, service, account, most);
	if (!lenders.length) return undefined;
	const body = await new Response(sent.body).text();
	const wrong = unfit(sent, body, home);
	if (wrong) return wrong;
	const headers = plainHeaders(sent, ["accept", "content-type", "user-agent"]);
	let busy = false;
	let last: Lent | undefined;
	for (const lender of lenders) {
		const key = await lender.key();
		if (!key) continue;
		const held = await hold(env, borrower, lender.account, service);
		if (!held) {
			const poor = await tooPoor(env, borrower, sent, home);
			if (poor) return last ?? poor;
			continue;
		}
		const { response, ...rest } = await send(
			{ ...sent, headers, body: body || null },
			key,
		);
		const text = await response.text().catch(() => "");
		const { ok, status, statusText } = response;
		const full = status === 429;
		const empty = status === 402 || lend.refused?.test(text);
		if (full || empty || (await stoppedWorking(lender, api, key, status))) {
			await held.release();
			if (full) {
				busy = true;
				await lender.rest();
			} else await lender.refuse();
			continue;
		}
		const cost = costOf(lend, lender.price, response, text);
		const micros = cost ?? 0;
		await held.settle(micros);
		if (ok && cost === undefined) {
			console.error(`${api.name} didn't say what a call cost.`);
			await lender.refuse();
		} else if (ok) await lender.accept();
		const told = new Headers(response.headers);
		told.set(costHeader, String(micros / 1_000_000));
		const again = new Response(text || null, {
			status,
			statusText,
			headers: told,
		});
		last = { answer: { ...rest, response: again }, micros };
		if (status !== 403) return last;
	}
	return last ?? (busy ? allBusy(api) : undefined);
};

export const borrow = (
	env: Environment,
	borrower: Borrower,
	sent: Sent,
	home: string,
) =>
	sent.api.lend
		? borrowPaid(env, borrower, sent, home, sent.api.lend)
		: borrowFree(env, borrower, sent, home);
