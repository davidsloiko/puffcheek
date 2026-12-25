import { type Api, holderOf, holders, lentCalls } from "./apis.ts";
import { hold, mostPerCall } from "./billing.ts";
import { type Environment, problem } from "./environment.ts";
import { type Sent, send, tryKey } from "./send.ts";
import {
	countBorrow,
	freeLendersOf,
	freePerDay,
	type Lender,
	paidLendersOf,
	sharesWorking,
} from "./shares.ts";
import { name, site } from "./site.ts";

type Borrower = { id: string; account: string; most: number };

type Lend = NonNullable<Api["lend"]>;

type Lent = {
	refused?: Response;
	answer?: Awaited<ReturnType<typeof send>>;
};

const longest = 100_000;

const costHeader = `${name}-Cost`;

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

const allBusy = (api: Api) =>
	problem(429, `Everyone's ${api.name} keys are busy. Try again in a minute.`);

const borrowFree = async (env: Environment, borrower: Borrower, sent: Sent) => {
	const { api } = sent;
	if (!/^(GET|HEAD)$/.test(sent.method)) return undefined;
	const service = holderOf(api);
	const lenders = await freeLendersOf(env, service, borrower.account);
	if (!lenders.length) return undefined;
	if (!(await sharesWorking(env, borrower.account)))
		return {
			refused: problem(
				401,
				`To use someone else's ${api.name} key, let others use one of yours first, at ${site}/account. Or add your own at ${site}/#${api.id}.`,
			),
		};
	if (!(await countBorrow(env, borrower.account, service)))
		return {
			refused: problem(
				429,
				`Someone else's ${api.name} key is good for ${freePerDay} calls a day. Add your own at ${site}/#${api.id} to make more.`,
			),
		};
	const headers = plainHeaders(sent, [
		"accept",
		"accept-language",
		"user-agent",
	]);
	const [checked = api] = holders.find(({ id }) => id === service)?.users ?? [];
	let busy = false;
	for (const lender of lenders) {
		const key = await lender.key();
		if (!key) continue;
		const answer = await send({ ...sent, headers, body: null }, key);
		const { status } = answer.response;
		const full = status === 429;
		if (full || (await stoppedWorking(lender, checked, key, status))) {
			await answer.response.body?.cancel();
			if (full) busy = true;
			else await lender.refuse();
			continue;
		}
		if (answer.response.ok) await lender.accept();
		return { answer };
	}
	return busy ? { refused: allBusy(api) } : undefined;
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
	return Math.round((said ?? Number(ok)) * price);
};

const isLent = (api: Api, address: string) =>
	lentCalls(api).some((call) => {
		const parts = call
			.split("*")
			.map((part) => part.replace(/[.?/]/g, (sign) => `\\${sign}`));
		return new RegExp(`^${parts.join("[\\w/-]*")}$`).test(address);
	});

const unfit = ({ api, method, host, path }: Sent, body: string) => {
	if (!isLent(api, `${method} ${host}${path}`))
		return problem(
			403,
			`Someone else's ${api.name} key only works for ${lentCalls(api).join(", ")}. Add your own at ${site}/#${api.id}.`,
		);
	if (body.length > longest) return problem(413, "That's too big.");
	if (method === "GET") return undefined;
	try {
		const tasks = [JSON.parse(body)].flat();
		if (tasks.some((task) => task?.stream || task?.async || task?.subpages))
			return problem(
				400,
				"With someone else's key, you can't use stream, async or subpages, because the cost has to stay known and small.",
			);
	} catch {
		return problem(400, "Send the body as JSON.");
	}
	return undefined;
};

const borrowPaid = async (
	env: Environment,
	borrower: Borrower,
	sent: Sent,
	lend: Lend,
) => {
	const { api } = sent;
	const service = holderOf(api);
	const { account: own, most } = borrower;
	const lenders = await paidLendersOf(env, service, own, most);
	if (!lenders.length) return undefined;
	const body = await new Response(sent.body).text();
	const refused = unfit(sent, body);
	if (refused) return { refused };
	const headers = plainHeaders(sent, ["accept", "content-type", "user-agent"]);
	let busy = false;
	let last: Lent | undefined;
	for (const lender of lenders) {
		const key = await lender.key();
		if (!key) continue;
		const { account } = lender;
		const held = await hold(
			env,
			borrower,
			{ account, service },
			`${api.name} calls`,
		);
		if (held.refused) return { refused: held.refused };
		if (!held.settle) continue;
		const { response, ...rest } = await send(
			{ ...sent, headers, body: body || null },
			key,
		);
		const text = await response.text().catch(() => "");
		const { status, statusText } = response;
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
		const micros = costOf(lend, lender.price, response, text);
		if (micros === undefined) await held.release();
		else await held.settle(micros);
		if (response.ok && micros === undefined) {
			console.error(`${api.name} didn't say what a call cost.`);
			await lender.refuse();
		} else if (response.ok) await lender.accept();
		const told = new Headers(response.headers);
		told.set(
			costHeader,
			String(Math.min(micros ?? 0, mostPerCall) / 1_000_000),
		);
		const again = new Response(text || null, {
			status,
			statusText,
			headers: told,
		});
		last = { answer: { ...rest, response: again } };
		if (status !== 403) return last;
	}
	if (last) return last;
	return busy ? { refused: allBusy(api) } : undefined;
};

export const borrow = (
	env: Environment,
	borrower: Borrower,
	sent: Sent,
): Promise<Lent | undefined> =>
	sent.api.lend
		? borrowPaid(env, borrower, sent, sent.api.lend)
		: borrowFree(env, borrower, sent);

export const missingKey = (
	api: Api,
	{ asked, offered }: { asked: boolean; offered: boolean },
) => {
	const add = `Add your own at ${site}/#${api.id}, and this call will work.`;
	if (asked)
		return problem(
			401,
			`There's no ${api.name} key you can use right now. ${add}`,
		);
	const offer = api.lend
		? " Or use someone else's there, and pay for each call with credits."
		: " Or use someone else's there.";
	return problem(
		401,
		`${api.name} needs its own key. ${add}${offered ? offer : ""}`,
	);
};
