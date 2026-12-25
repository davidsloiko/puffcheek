import { readFileSync } from "node:fs";
import { frontOf, scripts, site } from "./site.ts";

const host = new URL(site).host;
const token = process.env.CLOUDFLARE_READ_TOKEN;
if (!token) throw new Error("CLOUDFLARE_READ_TOKEN is missing.");

const cloudflare = async (path: string) => {
	const response = await fetch(`https://api.cloudflare.com/client/v4/${path}`, {
		headers: { Authorization: `Bearer ${token}` },
	});
	if (!response.ok)
		throw new Error(`Cloudflare answered ${response.status} for ${path}.`);
	return response;
};

const result = async <T>(path: string) =>
	((await (await cloudflare(path)).json()) as { result: T }).result;

const hash = (text: string) =>
	new Bun.CryptoHasher("sha256").update(text).digest("hex");

const compare = (name: string, live: string, here: string) => {
	const same = live === here;
	console.log(`${same ? "same     " : "DIFFERENT"} ${name}`);
	console.log(`          live ${hash(live)}`);
	console.log(`          here ${hash(here)}`);
	return same;
};

const [zone] = await result<{ account: { id: string } }[]>(
	`zones?name=${host}`,
);
if (!zone) throw new Error(`This token can't see ${host}.`);
const workers = `accounts/${zone.account.id}/workers`;
const workerAt = async (hostname: string) => {
	const [domain] = await result<{ service: string }[]>(
		`${workers}/domains?hostname=${hostname}`,
	);
	if (!domain) throw new Error(`No Worker answers for ${hostname}.`);
	return domain.service;
};
const service = await workerAt(host);
const front = new URL(frontOf(site)).host;
if ((await workerAt(front)) !== service)
	throw new Error(`${front} is answered by another Worker.`);
const { deployments } = await result<{
	deployments: {
		created_on: string;
		versions: { version_id: string; percentage: number }[];
	}[];
}>(`${workers}/scripts/${service}/deployments`);
const [deployment] = deployments;
const [version, ...others] = deployment?.versions ?? [];
if (!version || others.length)
	throw new Error("More than one version is running.");
console.log(
	`${host} and ${front} are answered by the Worker ${service}, version ${version.version_id}, deployed ${deployment?.created_on}.\n`,
);

const running = await (
	await cloudflare(`${workers}/scripts/${service}/content/v2`)
).formData();
const modules: { text: () => Promise<string> }[] = [];
for (const part of running.values())
	if (typeof part !== "string") modules.push(part);
if (modules.length !== 1)
	throw new Error(`The Worker has ${modules.length} modules, not one.`);
const checks = [
	compare(
		"worker.js, the server",
		(await modules[0]?.text()) ?? "",
		readFileSync("out/worker.js", "utf8"),
	),
];
for (const name of [...scripts, "style.css"])
	checks.push(
		compare(
			`${name}, in your browser`,
			await (await fetch(`${site}/${name}`)).text(),
			readFileSync(`public/${name}`, "utf8"),
		),
	);
if (checks.includes(false)) process.exit(1);
