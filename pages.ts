import {
	type Api,
	apis,
	categories,
	exampleOf,
	holders,
	queryOf,
} from "./apis.ts";
import { glyph } from "./icons.ts";
import { freePerDay } from "./shares.ts";
import { compared, email, name, repository, site, viaOf } from "./site.ts";
import {
	button,
	copyButton,
	dialog,
	empty,
	escaped,
	icon,
	info,
	labelled,
	layout,
	link,
	panel,
	row,
	saving,
} from "./ui.ts";

const find = (ids: string[]) =>
	ids.flatMap((id) => apis.find((api) => api.id === id) ?? []);

const famous = find([
	"github",
	"youtube",
	"firefox-addons",
	"hugging-face",
	"gemini",
	"microsoft-partners",
	"vs-code",
	"wordpress-org",
	"atlassian",
	"internet-archive",
	"openstreetmap",
	"google-dns",
	"y-combinator",
	"ticketmaster",
	"salesforce-appexchange",
	"porkbun",
]);

const others = find([
	"fred",
	"companies-house",
	"podcast-index",
	"noaa-climate",
	"wikidata",
	"open-food-facts",
	"sec",
	"nyc-open-data",
	"gleif",
	"annuaire-entreprises",
	"world-bank",
	"bls",
	"cfpb",
	"usaspending",
	"sam-gov",
	"ted",
	"socrata",
	"federal-register",
	"openfda",
	"dailymed",
	"findtreatment",
	"crossref",
	"orcid",
	"endoflife",
	"urlscan",
	"cert-spotter",
	"weather",
	"arcgis",
	"jina",
	"jobsireland",
]);

const shuffled = <T>(list: T[]) =>
	list
		.map((one) => [Math.random(), one] as const)
		.sort(([one], [two]) => one - two)
		.map(([, one]) => one);

const wall = () =>
	shuffled([...shuffled(famous).slice(0, 9), ...shuffled(others).slice(0, 9)])
		.map(
			(api) =>
				`<a href="#${api.id}" aria-label="${api.name}" tabindex="-1">${icon(api, true)}</a>`,
		)
		.join("");

const first = [
	"fred",
	"companies-house",
	"openfda",
	"github",
	"sec",
	"openstreetmap",
	"clinicaltrials",
	"wikidata",
	"weather",
	"internet-archive",
];

const hero = () => `<section class="hero">
<div class="wall">${wall()}</div>
<h1>${apis.length} APIs.<br>One key.</h1>
<p>Most work right away. For the rest, add your own API keys. They stay encrypted.</p>
<div class="actions">${button("main out", "Get a key", { address: "/new", more: ' data-enter="new"' })}${button("main in", "See the APIs", { address: "#apis" })}${button("outline", "For AI agents", { address: "/llms.txt" })}</div>
</section>`;

const via = viaOf(site).replace("https://", "");

const shortOf = (api: Api) => exampleOf(api).split("&")[0] ?? "";

const breakable = (address: string) =>
	address
		.split(/(?<=[/?&])/)
		.map(escaped)
		.join("<wbr>");

const addedTo = (api: Api) => {
	const query = queryOf(api);
	return query
		? `${shortOf(api).includes("?") ? "&" : "?"}${query}=••••••••`
		: ` ${api.header?.replace(/\$KEY:?/, "••••••••")}`;
};

const picks = find([
	"fred",
	"github",
	"ticketmaster",
	"noaa-climate",
	"hugging-face",
]);

const flow = (title: string, about: string) => `<div class="flow">
<div>${title}<p>${about}</p>
<div class="picks" role="group" aria-label="Example">${picks.map((api, place) => `<button type="button" class="shape" aria-label="${api.name}" title="${api.name}" aria-pressed="${!place}">${icon(api, true)}</button>`).join("")}</div>
</div>
<div class="shows box shape">${picks.map((api, place) => `<dl${place ? ' class="away" inert' : ""}><dt>You call</dt><dd><code><em>${via}/</em><wbr>${breakable(shortOf(api))}</code></dd><dt>${api.name} gets</dt><dd><code>${breakable(shortOf(api))}<wbr><em>${escaped(addedTo(api))}</em></code></dd></dl>`).join("")}</div>
</div>`;

const intro = `<section class="column out">${flow("<h2>Call every API the same way</h2>", "Put our address in front of the API's. We add the API key to your request and return the answer.")}</section>
<section class="column safe out">
<div><h2>Your API keys are encrypted</h2><p>Your browser encrypts them before they're sent. We decrypt one only while a request needs it.</p>${link("How it works", "/how")}</div>
<div><h2>The code is open source</h2><p>After every release, GitHub checks that this site runs the published code.</p>${link("See the checks", "/how#check")}</div>
</section>`;

const all = button("outline", "See all APIs", { more: " data-all" });

const own = (id: string) => (id === "stars" || id === "keys" ? "in" : "");

const directory = () => {
	const place = ({ id }: Api) =>
		first.includes(id) ? first.indexOf(id) : first.length;
	const views = [
		["all", "All"],
		["stars", "Favorites"],
		["keys", "Keys added"],
		...categories.map((category) => [category, category]),
	] as [string, string][];
	const sorted = [...apis].sort((one, two) => place(one) - place(two));
	const picture = (id: string) => glyph(id === "keys" ? "key" : id);
	return `<section class="directory column" id="apis">
<div class="side">
<div class="field shape">${glyph("search")}<input id="search" type="search" aria-label="Search APIs, or paste a key" placeholder="Search or paste a key" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="go"><span id="held" hidden></span><button type="button" class="tool" id="clear" aria-label="Clear" hidden>${glyph("close")}</button><label class="choice"><select id="choice" aria-label="Show">${views.map(([id, label]) => `<option value="${id}" class="${own(id)}">${label}</option>`).join("")}</select>${glyph("down")}</label></div>
<nav class="views" aria-label="Show"><i class="pill shape"></i>${views.map(([id, label]) => `<button type="button" data-view="${id}"${id === "keys" ? ' data-last="in"' : id === "all" ? ' data-last="out"' : ""} aria-pressed="${id === "all"}" class="${`shape ${own(id)}`.trim()}">${picture(id)}${label}</button>`).join("")}</nav>
</div>
<div>
<p id="said" hidden></p>
<ul id="list">
${sorted.map((api, index) => row(api, index < 12)).join("\n")}
</ul>
<div id="none" hidden></div>
</div>
</section>
<template id="empty-stars">${empty("No favorites yet", "Star an API to keep it here.", all)}</template>
<template id="empty-keys">${empty("No API keys yet", "The API keys you add appear here.", all)}</template>
<template id="empty-search">${empty("", "Try another word, or ask us to add it.", button("outline", "Suggest an API", { address: `${repository}/issues/new?title=Add+an+API:+` }))}</template>`;
};

const giving = dialog(
	"giving",
	'<div class="about"><img class="icon" alt="" width="192" height="192"><div><h2 id="giving-title"></h2><p></p></div></div>',
	`${labelled("API key", 'type="password" name="one" placeholder="Paste it here"')}${labelled("Secret", 'type="password" name="two" placeholder="Paste it here"', { more: " hidden" })}<p class="hint">No key yet? <a class="link" target="_blank" rel="noreferrer" id="getting"></a></p>`,
	"Save",
	{
		extra: button("outline bad wide", "Remove", {
			more: ' id="ungive" hidden',
		}),
	},
);

export const homePage = () =>
	layout({
		title: `${name}: ${apis.length} APIs, one key`,
		about: `One key for ${apis.length} APIs. Most work right away, and your own API keys stay encrypted. Open source.`,
		here: "/",
		body: `${hero()}
${intro}
${directory()}
${giving}
${panel}`,
	});

const buying = dialog(
	"buying",
	"Add credits",
	`<div class="amounts" role="group" aria-label="Amount">${[5, 10, 25, 50].map((dollars) => button("outline small", `$${dollars}`, { more: ` data-dollars="${dollars}" aria-pressed="false"` })).join("")}</div>
${labelled("Or another amount", 'type="text" name="amount" inputmode="decimal" value="5"', { before: "<span>$</span>" })}
<dl class="sum"><div><dt>Credits</dt><dd></dd></div><div><dt>Fee, 10% + $0.30</dt><dd></dd></div><div><dt>Total before VAT</dt><dd></dd></div></dl>`,
	"Continue to Stripe",
);

const replacing = dialog(
	"replacing",
	"Save your password",
	`<p id="old-password"></p>
${saving}`,
	"I saved it",
	{ look: "outline" },
);

const sharable = (title: string, isPaid: boolean) =>
	`<optgroup label="${title}">${holders
		.filter(({ canShare, paid }) => canShare && Boolean(paid) === isPaid)
		.map(
			({ id, name, pair, paid }) =>
				`<option value="${id}"${paid ? ` data-terms="${paid.terms}"` : ""}${pair ? ` data-pair="${pair.join("|")}"` : ""}>${name}</option>`,
		)
		.join("")}</optgroup>`;

const limit = labelled(
	"Monthly limit",
	'type="text" name="cap" inputmode="decimal" value="10"',
	{ before: "<span>$</span>" },
);

const sharing = dialog(
	"sharing",
	"Share an API key",
	`<p id="sharing-about"></p>
<label class="labelled"><span class="label"><b>API</b><span class="wrong" role="alert"></span></span><span class="field shape"><select name="service">${sharable("Paid", true)}${sharable("Free", false)}</select>${glyph("down")}</span></label>
${labelled("API key", 'type="password" name="key" placeholder="Paste it here"')}
${labelled("Password", 'type="password" name="second" placeholder="Paste it here"')}
${limit}
<p class="hint" id="sharing-terms"></p>
<label class="labelled agree"><span class="tick shape"><input type="checkbox" name="agree">${glyph("check")}</span><span>This key is mine, and I'm allowed to share it. I'm responsible for that.</span><span class="wrong unseen" role="alert"></span></label>`,
	"Share",
);

const limiting = dialog(
	"limiting",
	"Monthly limit",
	`<p>The most that other people can spend with your key in a month.</p>
${limit}`,
	"Save",
);

export const accountPage = () =>
	layout({
		title: `Account - ${name}`,
		about: "Your keys, your credits and how you log in.",
		here: "/account",
		body: `<div class="door in" id="failed" hidden>${empty("Your account didn't load", " ", button("main", "Try again"))}</div>
<div class="column page in" id="account">
<div class="top"><h1>Account</h1>${button("outline small", "Log out", { more: ' id="leave"' })}</div>
<section id="tokens">
<div class="top"><h2>${name} keys</h2>${info("tokens", `${name} keys`, "Each key works with every API here. Use a separate one for each app or AI agent, so you can revoke it without affecting the others.")}${button("main small new-token", "New key")}</div>
<table class="table">
<thead><tr><th>Name</th><th>Last used</th><th class="money">Spent this month</th><th></th></tr></thead>
<tbody id="token-list"></tbody>
</table>
</section>
<div id="no-tokens" hidden>${empty("Create your first key", "It works with every API here.", button("main new-token", "Create a key"))}</div>
<section id="calls" hidden>
<div class="top"><h2>Latest calls</h2>${info("calls", "latest calls", "We keep this list for 30 days. We don't store your requests or the answers. Calls that cost credits also appear under Credits.")}</div>
<ul class="lines tight-lines" id="call-list"></ul>
</section>
<section class="money">
<div class="top"><h2>Credits</h2>${info("credits", "credits", "Credits pay for calls to paid APIs with someone's shared key. We don't charge for calls with your own API keys.")}${button("outline small", "Add credits", { more: ' id="buy"' })}</div>
<p class="balance" id="balance"></p>
<ul class="lines" id="ledger"></ul>
</section>
<section class="shared">
<div class="top"><h2>Shared keys</h2>${info("shares", "shared keys", "Other people can make calls with an API key you share. They never see the key. If the API is paid, you earn what each call costs, in credits.")}${button("outline small", "Share a key", { more: ' id="share"' })}</div>
<ul class="lines"><li class="shape"><span><b>Use other people's keys</b><small>For APIs you have no key for. Paid ones cost credits. For free ones, share a key too.</small></span><button type="button" class="switch" id="borrow" role="switch" aria-checked="false" aria-label="Use other people's keys"></button></li></ul>
<ul class="lines" id="share-list"></ul>
</section>
<section>
<div class="top"><h2>Ways to log in</h2>${info("logins", "ways to log in", "Set up both, so you can still log in if you lose one. We can't reset them for you.")}${button("outline small", "New passkey", { more: ' id="add-passkey"' })}</div>
<ul class="lines" id="logins"></ul>
</section>
<section class="top"><h2>Delete account</h2>${button("outline small bad", "Delete", { more: ' id="erase"' })}</section>
<template id="token"><table><tbody><tr class="shape"><th scope="row"><b></b><small><i></i><i class="tail"></i></small></th><td></td><td class="money"></td><td>${copyButton("outline small tight")}${button("outline small tight", "Edit", { picture: glyph("pencil") })}</td></tr></tbody></table></template>
<template id="line"><li class="shape"><span><b></b><small></small></span></li></template>
<template id="login-line"><li class="shape"><span><b></b><small></small></span>${button("outline small", "Replace", { picture: glyph("replace") })}${button("outline small bad", "Remove", { picture: glyph("trash") })}</li></template>
${buying}
${replacing}
${sharing}
${limiting}
</div>`,
	});

const code = (path: string) =>
	link(path.replace("public/", ""), `${repository}/blob/main/${path}`);

const outside = (label: string, address: string) =>
	button("outline small", label, { address });

const facts = (
	title: string,
	about: string,
	list: { name: string; about: string; end?: string; look?: string }[],
	id = "",
) => `<section class="facts"${id && ` id="${id}"`}>
<div><h2>${title}</h2><p>${about}</p></div>
<ul class="lines">${list.map(({ name, about, end = "", look = "" }) => `<li class="${`shape ${look}`.trim()}"><span><b>${name}</b><small>${about}</small></span>${end}</li>`).join("")}</ul>
</section>`;

const no = '<span class="good">No</span>';

export const howPage = () =>
	layout({
		title: `How it works - ${name}`,
		about: "How a call works, and what happens to your API keys.",
		here: "/how",
		body: `<article class="column page">
${flow("<h1>How it works</h1>", "You send a request to an API through us. We add your API key to it, and return what the API answers.")}
${facts(
	"Who can see your API keys",
	"Your browser encrypts them before they're sent to us.",
	[
		{
			name: "Your apps and AI agents",
			about: `They use a ${name} key instead.`,
			end: no,
		},
		{
			name: "Someone with a copy of our database",
			about:
				"The keys in it are encrypted, and it doesn't hold what decrypts them.",
			end: no,
		},
		{
			name: "Us",
			about: "Our server decrypts a key while a request needs it.",
			end: "<span>During a call</span>",
		},
		{
			name: "The API",
			about: "It receives its own key. No other API does.",
			end: "<span>Yes</span>",
		},
		{
			name: "Us, for keys you share",
			about: "You aren't there to decrypt them, so our server can.",
			end: "<span>Yes</span>",
			look: "shared",
		},
	],
)}
${facts(
	"Check it yourself",
	"You don't have to take our word for it.",
	[
		{
			name: "Read the code",
			about: "It's public, and it doesn't depend on any packages.",
			end: outside("Source", repository),
		},
		...(compared
			? [
					{
						name: "Compare it with this site",
						about: "GitHub does that after every release.",
						end: outside("Results", `${repository}/actions/workflows/live.yml`),
					},
				]
			: []),
		{
			name: "Run it yourself",
			about: "Deploy a copy to your own Cloudflare account.",
			end: outside(
				"Deploy",
				`https://deploy.workers.cloudflare.com/?url=${repository}`,
			),
		},
		{
			name: "Report a vulnerability",
			about: "Please report it privately, so we can fix it first.",
			end: outside("Report", `${repository}/security/advisories/new`),
		},
	],
	"check",
)}
${facts("What we store", "We don't ask for your name or email.", [
	{
		name: "Encrypted",
		about: `Your API keys, ${name} keys and notes.`,
	},
	{
		name: "Not encrypted",
		about:
			"Your favorites, limits and payments. For 30 days, which APIs you called, when, and whether it worked.",
	},
	{
		name: "Not stored",
		about: "Your requests and the answers.",
	},
	{
		name: "Payments",
		about: "Stripe stores your name and email, and we can see them there.",
		look: "money",
	},
	{
		name: "IP addresses",
		about: "We and Cloudflare, our host, use them to prevent abuse.",
	},
])}
${facts(
	"Known risks",
	"No system is perfect. These are the limits of this one.",
	[
		{
			name: `A leaked ${name} key`,
			about:
				"Anyone who has it can make calls until you revoke it. Use a separate key for each app.",
		},
		{
			name: "API keys with broad access",
			about: `A ${name} key can do whatever the API key can. Use API keys with few permissions.`,
		},
		{
			name: "APIs that repeat your key",
			about: "We remove the key from answers, but only in its usual forms.",
		},
		{
			name: "Calls with a shared key",
			about:
				"The key's owner may see your request in their account with the API.",
			look: "shared",
		},
		{
			name: "Changes to our code",
			about:
				"Whoever runs a server can change it. The checks above make that hard to hide.",
		},
		{
			name: "Losing your login",
			about: "We can't restore access. Set up both a passkey and a password.",
		},
	],
)}
<section class="facts">
<div><h2>The encryption</h2></div>
<p>Your browser creates a random vault key and encrypts each API key with it, using AES-256-GCM. The vault key is itself encrypted with your passkey or password, and with each ${name} key. When you make a call, your ${name} key decrypts the vault key, and the vault key decrypts the API key. The code is in ${code("public/vault.js")} and ${code("proxy.ts")}.</p>
</section>
</article>`,
	});

export const termsPage = () =>
	layout({
		title: `Terms - ${name}`,
		about: "What you pay for, and how to get it back.",
		here: "/terms",
		body: `<article class="column page">
<h1>Terms</h1>
<div class="terms">
<section><h2>What we do</h2><p>We send your calls to other companies' APIs and add your keys. What you may do with an API is between you and that company.</p></section>
<section><h2>What you pay</h2><p>$1 of credits pays for $1 of calls. When you add credits, you also pay a fee of <span class="whole">10% + $0.30</span>, and VAT if it applies. Stripe sells you the credits and sends the receipt.</p></section>
<section class="shared"><h2>If you use a shared key</h2><p>For a paid API, you pay what the API says the call cost, up to $0.50 a call, and nothing if it doesn't say. That goes to the key's owner. Free APIs cost nothing, up to ${freePerDay} calls a day each. The owner may see your requests in their account with the API.</p></section>
<section><h2>Refunds</h2><p>Write to ${link(email, `mailto:${email}`)} within 14 days, and include your Stripe receipt. We refund the credits you haven't used, and their share of the fee.</p></section>
<section class="shared"><h2>If you share a key</h2><p>You say that the key is yours and that you're allowed to share it. You're responsible for that, and for what the company behind the API does about it. Other people can't spend more than your monthly limit. You earn what each call cost, up to $0.50 a call. That's in credits, and we can't pay them out.</p></section>
<section class="shared"><h2>If a key shouldn't be shared</h2><p>Write to ${link(email, `mailto:${email}`)} and say which API it's for. We can remove any shared key, at any time.</p></section>
<section><h2>No guarantees</h2><p>This site can go down, and APIs change. You use it as it is.</p></section>
</div>
</article>`,
	});

export const missingPage = () =>
	layout({
		title: `Not found - ${name}`,
		about: "This page doesn't exist.",
		body: `<div class="door">${empty("Page not found", "This page doesn't exist.", button("main", "Go to the home page", { address: "/" }), "h1")}</div>`,
	});
