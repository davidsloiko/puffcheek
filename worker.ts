import { manage } from "./account.ts";
import { claimKey, describeKey } from "./agents.ts";
import { type Api, apis, exampleOf } from "./apis.ts";
import { hearStripe, releaseHolds, settlePending } from "./billing.ts";
import { forgetCalls } from "./calls.ts";
import { ago, askGitHub, lastCheck } from "./checks.ts";
import {
	type Context,
	type Environment,
	problem,
	readJson,
} from "./environment.ts";
import { guide, manual } from "./guide.ts";
import {
	accountPage,
	homePage,
	missingPage,
	securityPage,
	termsPage,
} from "./pages.ts";
import { call, within } from "./proxy.ts";
import { canShare } from "./shares.ts";
import { frontOf, scripts, site } from "./site.ts";
import { checkChip } from "./ui.ts";

const page = (html: string, origin: string, status = 200) =>
	new Response(html, {
		status,
		headers: {
			Vary: "Accept",
			"Content-Type": "text/html; charset=utf-8",
			"Content-Security-Policy": `default-src 'none'; style-src ${origin}/style.css; script-src ${scripts.map((script) => `${origin}/${script}`).join(" ")}; connect-src ${origin}/api/; font-src ${origin}/figtree.woff2 ${origin}/geist-mono.woff2; img-src ${origin}/icon.svg ${origin}/touch.png ${origin}/logos/; form-action 'none'; base-uri 'none'; frame-ancestors 'none'`,
			"Referrer-Policy": "no-referrer",
			"Strict-Transport-Security": "max-age=63072000",
			"X-Content-Type-Options": "nosniff",
		},
	});

const attempt = async (
	api: Api,
	request: Request,
	origin: string,
	env: Environment,
	context: Context,
) => {
	const given = await readJson(request);
	const address = given.call ?? exampleOf(api);
	const body = api.body && (given.body ?? api.body);
	const fits = (part: unknown) =>
		typeof part === "string" && part.length < 9000;
	const asked = fits(address) ? URL.parse(`${origin}/${address}`) : null;
	if (
		!asked ||
		(body && !fits(body)) ||
		!within(api.hosts, asked.pathname.slice(1))
	)
		return problem(400, `That isn't an address of ${api.name}.`);
	const headers = new Headers({ Accept: api.accept ?? "application/json" });
	const key = request.headers.get("authorization");
	if (key) headers.set("Authorization", key);
	if (body) headers.set("Content-Type", "application/json");
	const method = body ? "POST" : "GET";
	let answer = await call(
		new Request(asked, { method, headers, body: body ? String(body) : null }),
		asked,
		env,
		context,
	);
	for (let hops = 0; hops < 3; hops++) {
		const next = URL.parse(answer.headers.get("location") ?? "");
		if (next?.origin !== origin) break;
		await answer.body?.cancel();
		headers.delete("Content-Type");
		answer = await call(new Request(next, { headers }), next, env, context);
	}
	answer.headers.delete("location");
	answer.headers.set("Content-Type", "text/plain; charset=utf-8");
	return answer;
};

const mostBody = 300_000;

const fitted = async (html: string, env: Environment, origin: string) => {
	const check = await lastCheck(env);
	return html
		.replace(
			"<html",
			`<html data-front="${frontOf(origin)}"${env.STRIPE_KEY ? "" : " data-free"}${canShare(env) ? "" : " data-alone"}`,
		)
		.replace("<!--front-->", frontOf(origin))
		.replace(
			"<!--check-->",
			check ? checkChip(Boolean(check.matches), ago(check.at)) : "",
		);
};

const pages: Record<string, () => string> = {
	"/": homePage,
	"/login": homePage,
	"/new": homePage,
	"/account": accountPage,
	"/security": securityPage,
	"/terms": termsPage,
};

const moved: Record<string, string> = {
	"/keys": "/account",
	"/credits": "/account",
	"/how": "/security",
};

const textFor = (text: string, agent: boolean) =>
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

const tryIt = (request: Request, pathname: string) =>
	request.method === "POST" &&
	request.headers.get("sec-fetch-site") !== "cross-site" &&
	apis.find(({ id }) => pathname === `/api/try/${id}`);

export default {
	async fetch(request: Request, env: Environment, context: Context) {
		const url = new URL(request.url);
		const protocol = request.headers.get("x-forwarded-proto");
		if (protocol) url.protocol = protocol;
		const front = url.hostname === new URL(frontOf(site)).hostname;
		const proper = canonical(url);
		if (proper)
			return front
				? problem(403, "Use https:// so your key isn't sent in the open.")
				: Response.redirect(proper.href, 308);

		const { origin, pathname } = url;
		const limited = async (answer: () => Promise<Response>) => {
			const { success } = await env.LIMIT.limit({
				key: request.headers.get("cf-connecting-ip") ?? "local",
			});
			return success
				? answer()
				: problem(429, "Too many calls. Wait a minute and try again.");
		};
		if (front && pathname === "/") return textFor(guide(site), true);
		if (front || frontOf(origin) === origin) {
			const [, secret] = pathname.match(/^\/claim\/([\w-]{43})$/) ?? [];
			if (secret) return limited(() => claimKey(request, env, secret, origin));
			if (pathname === "/key") return limited(() => describeKey(request, env));
		}
		if (front) return limited(() => call(request, url, env, context));

		const accept = request.headers.get("accept") ?? "";
		const agent = !accept.includes("html") || accept.includes("markdown");
		if (pathname === "/llms.txt" || (agent && pathname === "/"))
			return textFor(guide(origin), agent);
		const show = Object.hasOwn(pages, pathname) && pages[pathname];
		if (show) return page(await fitted(show(), env, origin), origin);

		const size = Number(request.headers.get("content-length") ?? 0);
		if (pathname.startsWith("/api/") && size > mostBody)
			return problem(413, "That's too big.");
		if (pathname === "/api/stripe")
			return limited(() => hearStripe(request, env));
		const tried = tryIt(request, pathname);
		if (tried)
			return limited(() => attempt(tried, request, origin, env, context));
		if (pathname.startsWith("/api/"))
			return limited(() => manage(request, url, env));

		const now = Object.hasOwn(moved, pathname) && moved[pathname];
		if (now) return Response.redirect(origin + now + url.search, 302);
		const asked = apis.find(({ id }) => pathname === `/${id}`);
		if (asked && agent) return textFor(manual(asked, origin), agent);
		if (asked) return Response.redirect(`${origin}/#${pathname.slice(1)}`, 302);
		if (/^\/[^./]*$/.test(pathname))
			return page(await fitted(missingPage(), env, origin), origin, 404);
		return frontOf(origin) === origin
			? limited(() => call(request, url, env, context))
			: problem(404, `Calls go through ${frontOf(origin)}${pathname}`);
	},
	async scheduled(_: unknown, env: Environment) {
		await forgetCalls(env);
		await releaseHolds(env);
		await settlePending(env);
		await askGitHub(env);
	},
};
