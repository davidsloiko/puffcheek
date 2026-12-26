import { type Api, apis, categories, risks } from "./apis.ts";
import { costHeader } from "./borrow.ts";
import { apiCalled, exampleOf, lentCalls } from "./catalog.ts";
import { frontOf, keyVariable, name } from "./site.ts";

const signs = (api: Api) =>
	[
		api.key === "required" && "key",
		api.risk === "costs" && "$",
		api.risk === "changes" && "!",
	]
		.filter(Boolean)
		.join(", ");

const line = (api: Api) => {
	const marks = signs(api);
	return `- /${api.id}: ${api.name}. ${api.about}${marks && ` (${marks})`}`;
};

const curl = (api: Api, origin: string) =>
	[
		`curl "${frontOf(origin)}/${exampleOf(api)}"`,
		api.key && `-H "Authorization: Bearer $${keyVariable}"`,
		api.accept && `-H "Accept: ${api.accept}"`,
		api.body && `-H "Content-Type: application/json" -d '${api.body}'`,
	]
		.filter(Boolean)
		.join(" \\\n  ");

export const guide = (origin: string) => `# ${name}

One address and one key for ${apis.length} APIs. The answers are each API's own, unchanged.

## Make a call

Write the call as the API's own docs say, with two changes:

1. Put ${frontOf(origin)}/ in front of the host, in place of https://.
2. Send the ${name} key as "Authorization: Bearer", in place of the API's key.

${curl(apiCalled("fred") as Api, origin)}

Each API below has a page with its docs, hosts and a call that works, such as ${origin}/fred. Errors say what's wrong and where the user can fix it. The ${costHeader} header says what a call cost in dollars, if someone else's key was used.

## Set up the key

- Look for ${keyVariable} in the environment, or wherever the user keeps secrets.
- If the user gave you a claim link, this saves the key without showing it. It works once. Pick the file they use for secrets:

curl -fsS -X POST "LINK" >> .env

- ${frontOf(origin)}/key says which APIs it has a key for, what it may do, and what it can still spend. Send the key as "Authorization: Bearer".
- Without a key, use the APIs that aren't marked "key", or send the user to ${origin}/new.
- Never print the key, and never ask the user to paste a key to you. They add API keys at ${origin} themselves.

## Ask first

- $ costs the user money.
- ! can change things in the user's own account. Sending, editing or deleting only works if the user allowed it for this key.

## APIs

${categories
	.map(
		(category) => `### ${category}

${apis
	.filter((api) => api.category === category)
	.map(line)
	.join("\n")}`,
	)
	.join("\n\n")}
`;

export const manual = (api: Api, origin: string) => {
	const facts = [
		`Docs: ${api.docs}`,
		`Hosts: ${api.hosts.join(", ")}`,
		api.key === "required" &&
			`Key: needed. The user adds it at ${origin}/#${api.id}`,
		api.key === "optional" &&
			`Key: optional, for a higher limit. The user adds it at ${origin}/#${api.id}`,
		api.risk && risks[api.risk](api.name),
		api.lend &&
			`With someone else's key, only these calls work: ${lentCalls(api).join(", ")}`,
		api.note,
	].filter(Boolean);
	return `# ${api.name}

${api.about}.

${facts.map((fact) => `- ${fact}`).join("\n")}

${curl(api, origin)}
`;
};
