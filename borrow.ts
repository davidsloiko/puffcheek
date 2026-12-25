import { type Api, holderOf, holders } from "./apis.ts";
import { hold } from "./billing.ts";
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
import { site } from "./site.ts";

type Borrower = { id: string; account: string };

const longest = 100_000;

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
	problem(
		429,
		`Every shared key for ${api.name} is busy. Try again in a minute.`,
	);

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
				`${api.name} needs its own key. Add one at ${site}/#${api.id}. Or share any API key at ${site}/account, and you can use other people's.`,
			),
		};
	if (!(await countBorrow(env, borrower.account, service)))
		return {
			refused: problem(
				429,
				`Shared ${api.name} keys are for up to ${freePerDay} calls a day. Add your own at ${site}/#${api.id} to make more.`,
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

const costIn = (paths: string[], text: string) => {
	try {
		const answer: unknown = JSON.parse(text);
		for (const path of paths) {
			const found = path
				.split(".")
				.reduce<unknown>(
					(part, step) => (part as Record<string, unknown>)?.[step],
					answer,
				);
			if (typeof found === "number" && found >= 0)
				return Math.round(found * 1_000_000);
		}
	} catch {}
	return undefined;
};

const unfit = (api: Api, address: string, body: string) => {
	if (!api.paid?.shared.test(address))
		return problem(
			403,
			`A shared ${api.name} key can't make this call. Add your own at ${site}/#${api.id}.`,
		);
	if (body.length > longest) return problem(413, "That's too big.");
	try {
		const tasks = [JSON.parse(body)].flat();
		if (tasks.some((task) => task?.stream || task?.async || task?.subpages))
			return problem(
				400,
				"Shared keys don't work with stream, async or subpages, because the cost has to stay known and small.",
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
	{ cost, refused: refusal }: NonNullable<Api["paid"]>,
) => {
	const { api, host, path, method } = sent;
	const service = holderOf(api);
	const lenders = await paidLendersOf(env, service, borrower.account);
	if (!lenders.length) return undefined;
	const body = await new Response(sent.body).text();
	const refused = unfit(api, `${method} ${host}${path}`, body);
	if (refused) return { refused };
	const headers = plainHeaders(sent, ["accept", "content-type", "user-agent"]);
	let busy = false;
	for (const lender of lenders) {
		const key = await lender.key();
		if (!key) continue;
		const { account } = lender;
		const what = `${api.name}, shared key`;
		const held = await hold(env, borrower, { account, service }, what);
		if (held.refused) return { refused: held.refused };
		if (!held.settle) continue;
		const { response, ...rest } = await send({ ...sent, headers, body }, key);
		const text = await response.text().catch(() => "");
		const { status, statusText } = response;
		const full = status === 429;
		const empty = status === 402 || refusal?.test(text);
		if (full || empty || (await stoppedWorking(lender, api, key, status))) {
			await held.release();
			if (full) busy = true;
			else await lender.refuse();
			continue;
		}
		const micros = costIn(cost, text);
		if (micros === undefined) await held.release();
		else await held.settle(micros);
		if (response.ok && micros === undefined) {
			console.error(`${api.name} didn't say what a call cost.`);
			await lender.refuse();
		} else if (response.ok) await lender.accept();
		const again = new Response(text || null, {
			status,
			statusText,
			headers: response.headers,
		});
		return { answer: { ...rest, response: again } };
	}
	return busy ? { refused: allBusy(api) } : undefined;
};

export const borrow = (env: Environment, borrower: Borrower, sent: Sent) =>
	sent.api.paid
		? borrowPaid(env, borrower, sent, sent.api.paid)
		: borrowFree(env, borrower, sent);

export const missingKey = (api: Api, offered: boolean) => {
	const offer = api.paid
		? ` Or turn on shared keys at ${site}/account, and pay what each call costs with credits.`
		: ` Or turn on shared keys at ${site}/account.`;
	return problem(
		401,
		`${api.name} needs its own key. Add one at ${site}/#${api.id}, and this call will work.${offered ? offer : ""}`,
	);
};
