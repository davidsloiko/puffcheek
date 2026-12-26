import { manage } from "./account.ts";
import { claimKey, describeKey } from "./agents.ts";
import { cheekSpot } from "./art.ts";
import { attempt } from "./attempt.ts";
import { forgetOld } from "./calls.ts";
import { apiCalled } from "./catalog.ts";
import { ago, askGitHub, lastCheck } from "./checks.ts";
import { cheek } from "./cheek.ts";
import { releaseHolds } from "./credits.ts";
import { type Context, type Environment, problem } from "./environment.ts";
import { guide, manual } from "./guide.ts";
import {
	accountPage,
	homePage,
	missingPage,
	securityPage,
	termsPage,
} from "./pages.ts";
import { call } from "./proxy.ts";
import { canShare } from "./shares.ts";
import { frontOf, homeOf, scripts, site } from "./site.ts";
import { hearStripe, settleAll } from "./stripe.ts";
import { checkChip, checkSpot, type Place } from "./ui.ts";

const mostBody = 300_000;

const pages: Record<string, (place: Place) => string> = {
	missing: missingPage,
	"/": homePage,
	"/login": homePage,
	"/new": homePage,
	"/account": accountPage,
	"/security": securityPage,
	"/terms": termsPage,
};

const drawn = new Map<string, string>();

const draw = (path: string, place: Place) => {
	const id = JSON.stringify([path, place]);
	const html = drawn.get(id) ?? (pages[path] ?? missingPage)(place);
	drawn.set(id, html);
	return html;
};

const show = (
	path: string,
	origin: string,
	env: Environment,
	context: Context,
) => {
	const place = {
		home: origin,
		free: !env.STRIPE_KEY,
		alone: !canShare(env),
	};
	const [before, after] = draw(path, place)
		.replace(cheekSpot, cheek)
		.split(checkSpot);
	const body = new ReadableStream<Uint8Array>({
		async start(out) {
			const send = (text = "") => out.enqueue(new TextEncoder().encode(text));
			send(before);
			if (after) {
				const check = await lastCheck(env, context);
				if (check) send(checkChip(Boolean(check.matches), ago(check.at)));
				send(after);
			}
			out.close();
		},
	});
	return new Response(body, {
		status: path === "missing" ? 404 : 200,
		headers: {
			Vary: "Accept",
			"Content-Type": "text/html; charset=utf-8",
			"Content-Security-Policy": `default-src 'none'; style-src ${origin}/style.css; script-src ${scripts.map((script) => `${origin}/${script}`).join(" ")}; connect-src ${origin}/api/; font-src ${origin}/figtree.woff2 ${origin}/geist-mono.woff2; img-src ${origin}/icon.svg ${origin}/touch.png ${origin}/logos/; form-action 'none'; base-uri 'none'; frame-ancestors 'none'`,
			"Referrer-Policy": "no-referrer",
			"Strict-Transport-Security": "max-age=63072000",
			"X-Content-Type-Options": "nosniff",
		},
	});
};

const write = (text: string, agent = true) =>
	new Response(text, {
		headers: {
			"Content-Type": `text/${agent ? "markdown" : "plain"}; charset=utf-8`,
			Vary: "Accept",
		},
	});

const canonical = (url: URL) => {
	const bare = url.hostname.replace(/^www\./, "");
	const plain = url.protocol === "http:" && url.hostname !== "localhost";
	if (bare === url.hostname && !plain) return undefined;
	const next = new URL(url);
	next.protocol = "https:";
	next.hostname = bare;
	return next;
};

const callerOf = (request: Request) => {
	const address = request.headers.get("cf-connecting-ip") ?? "local";
	return address.includes(":")
		? (address.split("::")[0] ?? "").split(":").slice(0, 4).join(":")
		: address;
};

const tooBig = ({ body, headers }: Request) =>
	body && !(Number(headers.get("content-length") ?? Infinity) <= mostBody);

const answer = async (request: Request, env: Environment, context: Context) => {
	const url = new URL(request.url);
	const protocol = request.headers.get("x-forwarded-proto");
	if (protocol) url.protocol = protocol;
	const isFront = url.hostname === new URL(frontOf(site)).hostname;
	const proper = canonical(url);
	if (proper)
		return isFront
			? problem(403, "Use https:// so your key isn't sent in the open.")
			: Response.redirect(proper.href, 308);

	const { origin, pathname } = url;
	const front = frontOf(origin);
	const limited = async (next: () => Promise<Response>) => {
		const { success } = await env.LIMIT.limit({ key: callerOf(request) });
		return success
			? next()
			: problem(429, "Too many calls. Wait a minute and try again.");
	};
	if (isFront && pathname === "/") return write(guide(homeOf(origin)));
	if (front === origin) {
		const [, secret] = pathname.match(/^\/claim\/([\w-]{43})$/) ?? [];
		if (secret) return limited(() => claimKey(request, env, secret, origin));
		if (pathname === "/key")
			return limited(() => describeKey(request, env, origin));
	}
	if (isFront) return limited(() => call(request, url, env, context));

	const accept = request.headers.get("accept") ?? "";
	const agent = !accept.includes("html") || accept.includes("markdown");
	if (pathname === "/llms.txt" || (agent && pathname === "/"))
		return write(guide(origin), agent);
	if (Object.hasOwn(pages, pathname))
		return show(pathname, origin, env, context);

	if (pathname.startsWith("/api/")) {
		if (tooBig(request)) return problem(413, "That's too big.");
		if (pathname === "/api/stripe")
			return limited(() => hearStripe(request, env));
		const [, wanted = ""] = pathname.match(/^\/api\/try\/([\w-]+)$/) ?? [];
		const tried =
			request.method === "POST" &&
			request.headers.get("sec-fetch-site") !== "cross-site" &&
			apiCalled(wanted);
		return limited(() =>
			tried
				? attempt(tried, request, origin, env, context)
				: manage(request, url, env),
		);
	}
	const api = apiCalled(pathname.slice(1));
	if (api)
		return agent
			? write(manual(api, origin))
			: Response.redirect(`${origin}/#${api.id}`, 302);
	if (/^\/[^./]*$/.test(pathname)) return show("missing", origin, env, context);
	return front === origin
		? limited(() => call(request, url, env, context))
		: problem(404, `Calls go through ${front}${pathname}`);
};

export default {
	fetch: (request: Request, env: Environment, context: Context) =>
		answer(request, env, context).catch((error: unknown) => {
			console.error(error);
			return problem(500, "Something broke on our side. Try again.");
		}),
	async scheduled(_: unknown, env: Environment) {
		const tasks = [forgetOld, releaseHolds, settleAll, askGitHub];
		const ended = await Promise.allSettled(tasks.map((task) => task(env)));
		const broken = ended.find(({ status }) => status === "rejected");
		if (broken) throw (broken as PromiseRejectedResult).reason;
	},
};
