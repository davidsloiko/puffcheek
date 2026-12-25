import { type Api, apis, categories, exampleOf } from "./apis.ts";
import { keyVariable, name, viaOf } from "./site.ts";

const needs = { optional: " (key optional)", required: " (needs key)" };

const risks = { costs: " (costs money)", changes: " (can change things)" };

const about = (api: Api) => {
	const example = exampleOf(api);
	const [host] = example.split("/");
	const others = api.hosts.filter((other) => other.split("/")[0] !== host);
	return [
		`- ${api.name}${api.key ? needs[api.key] : ""}${api.risk ? risks[api.risk] : ""}: ${api.about}. Docs: ${api.docs}`,
		`  ${api.body ? "POST" : "GET"} ${example}${api.body ? ` ${api.body}` : ""}${api.accept ? ` (Accept: ${api.accept})` : ""}`,
		...(others.length ? [`  Also: ${others.join(", ")}`] : []),
		...(api.note ? [`  ${api.note}`] : []),
	].join("\n");
};

export const guide = (origin: string) => `# ${name}

${apis.length} APIs behind one address. Follow each API's own docs, with two changes:

1. Put ${viaOf(origin)}/ in front of the host, in place of https://.
2. Leave out the API's own key. Send the user's ${name} key instead, as "Authorization: Bearer".

For example:

curl -H "Authorization: Bearer $${keyVariable}" "${viaOf(origin)}/api.stlouisfed.org/fred/series?series_id=GDP&file_type=json"

The answer is the API's own, unchanged.

APIs that aren't marked "needs key" work without any key, so start with those right away.

## The key

Look for a ${name} key in the ${keyVariable} environment variable, or wherever you keep secrets. It starts with "puffcheek_key_". If there isn't one and a call needs it, ask the user to make one at ${origin}/account and save it there.

The user adds their own API keys at ${origin}. Those stay hidden from you, and are filled in on the way through. Never ask the user to paste one to you, or anything that starts with "puffcheek_password_". If a call needs something from them, or their credits or a limit ran out, the error says what and where.

APIs marked "costs money" charge the user for calls. Ask before you make many of these.

APIs marked "can change things" act on the user's own accounts. Ask before any call that sends, edits, buys or deletes something.

## The APIs

Under each is a call that works, without the address in front.

${categories
	.map(
		(category) => `### ${category}

${apis
	.filter((api) => api.category === category)
	.map(about)
	.join("\n")}`,
	)
	.join("\n\n")}
`;
