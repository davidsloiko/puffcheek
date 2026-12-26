import type { Api } from "./apis.ts";
import { exampleOf, within } from "./catalog.ts";
import {
	type Context,
	type Environment,
	problem,
	readJson,
} from "./environment.ts";
import { call } from "./proxy.ts";

const fits = (part: unknown): part is string =>
	typeof part === "string" && part.length < 9000;

export const attempt = async (
	api: Api,
	request: Request,
	origin: string,
	env: Environment,
	context: Context,
) => {
	const given = await readJson(request);
	const address = given.call ?? exampleOf(api);
	const body = api.body ? (given.body ?? api.body) : null;
	const asked = fits(address) ? URL.parse(`${origin}/${address}`) : null;
	if (
		!asked ||
		!within(api.hosts, asked.pathname.slice(1)) ||
		!(body === null || fits(body))
	)
		return problem(400, `That isn't an address of ${api.name}.`);
	const headers = new Headers({ Accept: api.accept ?? "application/json" });
	const key = request.headers.get("authorization");
	if (key) headers.set("Authorization", key);
	if (body) headers.set("Content-Type", "application/json");
	const method = body ? "POST" : "GET";
	let answer = await call(
		new Request(asked, { method, headers, body }),
		asked,
		env,
		context,
	);
	headers.delete("Content-Type");
	for (let hops = 0; hops < 3; hops++) {
		const next = URL.parse(answer.headers.get("location") ?? "");
		if (next?.origin !== origin) break;
		await answer.body?.cancel();
		answer = await call(new Request(next, { headers }), next, env, context);
	}
	answer.headers.delete("location");
	answer.headers.set("Content-Type", "text/plain; charset=utf-8");
	return answer;
};
