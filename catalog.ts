import { type Api, apis } from "./apis.ts";

export const within = (hosts: string[], address: string) =>
	hosts.some((host) =>
		address.startsWith(host.includes("/") ? host : `${host}/`),
	);

const byId = new Map(apis.map((api) => [api.id, api]));

const byHost = Map.groupBy(
	apis.flatMap((api) =>
		[...new Set(api.hosts.map((host) => host.split("/")[0]))].map((host) => ({
			api,
			host,
		})),
	),
	({ host }) => host,
);

export const apiCalled = (id: string) => byId.get(id);

export const apiAt = (host: string, path: string) =>
	byHost.get(host)?.find(({ api }) => within(api.hosts, host + path))?.api;

export const holderOf = (api: Api) => api.holder ?? api.id;

export const queryOf = (api: Api) => api.call.match(/[?&]([^=&]+)=\$KEY/)?.[1];

export const exampleOf = (api: Api) => {
	const [path = "", query = ""] = api.call.split("?");
	const kept = query
		.split("&")
		.filter((part) => part && !part.includes("$KEY"));
	return kept.length ? `${path}?${kept.join("&")}` : path;
};

export const lentCalls = (api: Api) =>
	api.lend?.calls ?? [`${api.body ? "POST" : "GET"} ${api.call.split("?")[0]}`];

const sharedNames: Record<string, string> = {
	"api-data-gov": "api.data.gov",
	socrata: "Socrata",
};

const free = [
	"companies-house",
	"fred",
	"census",
	"api-data-gov",
	"uspto",
	"eia",
];

export const holders = [
	...Map.groupBy(
		apis.filter(({ key }) => key),
		holderOf,
	),
].map(([id, users]) => {
	const [first] = users as [Api, ...Api[]];
	return {
		id,
		users,
		first,
		name: sharedNames[id] ?? first.name,
		getKey: first.getKey ?? first.docs,
		pair: first.pair,
		risk: first.risk,
		priced:
			first.lend?.unit ?? (free.includes(id) ? ("free" as const) : undefined),
		required: users.some(({ key }) => key === "required"),
	};
});

export type Holder = (typeof holders)[number];

const holdersById = new Map(holders.map((holder) => [holder.id, holder]));

export const holderFor = (service: string) => holdersById.get(service);

export const fits = (calls: string[], address: string) =>
	calls.some((call) => {
		const parts = call
			.split("*")
			.map((part) => part.replace(/[.?/]/g, (sign) => `\\${sign}`));
		return new RegExp(`^${parts.join("[\\w/.-]*")}$`).test(address);
	});

const onlyQueries = (body: string) => {
	try {
		return [JSON.parse(body)]
			.flat()
			.every(
				({ query }) =>
					typeof query === "string" && !/mutation|subscription/i.test(query),
			);
	} catch {
		return false;
	}
};

export const onlyReads = (api: Api, address: string, body = "") => {
	if (api.risk !== "changes") return true;
	if (api.graphql) return onlyQueries(body);
	return api.reads ? fits(api.reads, address) : /^(GET|HEAD) /.test(address);
};
