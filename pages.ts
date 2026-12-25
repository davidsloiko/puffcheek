import {
	type Api,
	apis,
	categories,
	exampleOf,
	type Holder,
	holders,
	lentCalls,
	queryOf,
	risks,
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
	segments,
} from "./ui.ts";

const find = (ids: string[]) =>
	ids.flatMap((id) => apis.find((api) => api.id === id) ?? []);

const famous = find([
	"github",
	"stripe",
	"openai",
	"anthropic",
	"slack",
	"notion",
	"cloudflare",
	"youtube",
	"gemini",
	"hugging-face",
	"firefox-addons",
	"microsoft-partners",
	"vs-code",
	"wordpress-org",
	"brave-search",
	"hubspot",
	"airtable",
	"openstreetmap",
	"y-combinator",
	"ticketmaster",
	"porkbun",
	"mistral",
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

const open = apis.filter(({ key }) => key !== "required").length;

const wall = () =>
	shuffled([...shuffled(famous).slice(0, 9), ...shuffled(others).slice(0, 9)])
		.map(
			(api) =>
				`<a href="#${api.id}" aria-label="${api.name}" tabindex="-1">${icon(api, true)}</a>`,
		)
		.join("");

const first = [
	"github",
	"stripe",
	"openai",
	"fred",
	"exa",
	"companies-house",
	"sec",
	"openfda",
	"openstreetmap",
	"notion",
	"wikidata",
	"weather",
];

const hero = () => `<section class="hero">
<div class="wall">${wall()}</div>
<h1>${apis.length} APIs.<br>One key.</h1>
<p>${open} work right away. For the rest, add your own API keys. They stay encrypted.</p>
<div class="actions">${button("main out", "Get a key", { address: "/new", picture: glyph("key"), more: ' data-enter="new"' })}${button("main in", "See the APIs", { address: "#apis", picture: glyph("all") })}${button("outline", "For AI agents", { address: "/llms.txt", picture: glyph("AI") })}</div>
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

const about = (holder: Holder) => {
	const { id, name, users, getKey, pair, required, risk, priced } = holder;
	const data = {
		id,
		name,
		icon: users[0]?.id,
		get: getKey,
		pair: pair?.join("|"),
		covers: users.length > 1 ? String(users.length) : "",
		required: required ? "yes" : "",
		priced,
		calls: users.flatMap(lentCalls).join(", "),
		risk: risk && risks[risk](name),
	};
	return `<i${Object.entries(data)
		.filter(([, value]) => value)
		.map(([name, value]) => ` data-${name}="${escaped(value ?? "")}"`)
		.join("")}></i>`;
};

const amount = (label: string, name: string, value = "") =>
	labelled(
		label,
		`type="text" name="${name}" inputmode="decimal" value="${value}"`,
		{ before: "<span>$</span>" },
	);

const giving = `${dialog(
	"giving",
	'<div class="about"><img class="icon" alt="" width="192" height="192"><h2 id="giving-title"></h2></div>',
	`<p class="risk"></p>
${segments(
	"whose",
	"Whose key",
	[
		["mine", "My own"],
		["theirs", "Someone else's"],
	],
	" hidden",
)}
<div class="mine">
${labelled("API key", 'type="password" name="one" placeholder="Paste it here"')}
${labelled("Secret", 'type="password" name="two" placeholder="Paste it here"', { more: " hidden" })}
<p class="hint get">No key yet? <a class="link" target="_blank" rel="noreferrer"></a></p>
<div class="lending shared">
<div class="turns"><label for="lend">Let others use it</label>${info("lend", "letting others use your key", "Other people's calls go through your key and use up your plan. They never see the key. You earn credits for what they use, up to $0.50 a call, and calls stop at your limit. The cheapest key is used first. Not sure what to ask? Divide what you pay by the credits you get. Our server can open this key by itself, so it also works while you're away.")}<span class="switch"><input type="checkbox" role="switch" id="lend" name="lend"></span></div>
<div class="lent" hidden>
<div class="pair">${amount("Price", "price")}${amount("Monthly limit", "cap", "10")}</div>
<p class="hint going"></p>
<label class="labelled agree"><span class="tick shape"><input type="checkbox" name="agree">${glyph("check")}</span><span></span><span class="wrong unseen" role="alert"></span></label>
</div>
</div>
</div>
<div class="theirs">
<div class="turns"><b>How it works</b>${info("borrow", "using someone else's key", "")}</div>
<p class="hint deal"></p>
${amount("Most you pay", "most")}
<p class="hint">You have <b class="funds"></b> in credits. <a class="link" href="/account?add">Add credits</a></p>
</div>`,
	"Save",
	{ extra: button("outline wide", "Remove", { more: ' id="ungive" hidden' }) },
)}
<template id="holders">${holders.map(about).join("")}</template>`;

export const homePage = () =>
	layout({
		title: `${name}: ${apis.length} APIs, one key`,
		about: `One key for ${apis.length} APIs. ${open} work right away. Your own API keys stay encrypted. Open source.`,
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
	`${segments(
		"amount",
		"Amount",
		[5, 10, 25, 50].map((dollars) => [String(dollars), `$${dollars}`]),
	)}
${amount("Or another amount", "other", "5")}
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

export const accountPage = () =>
	layout({
		title: `Account - ${name}`,
		about: "Your keys, your credits and how you log in.",
		here: "/account",
		body: `<div class="door in" id="failed" hidden>${empty("Your account didn't load", " ", button("main", "Try again"))}</div>
<div class="column page in" id="account">
<div class="top"><h1>Account</h1>${button("outline small", "Log out", { picture: glyph("leave"), more: ' id="leave"' })}</div>
<section id="tokens">
<div class="top"><h2>${name} keys</h2>${info("tokens", `${name} keys`, "Each key works with every API here. Use a separate one for each app or AI agent, so you can revoke it without affecting the others.")}${button("main small new-token", "New key", { picture: glyph("plus") })}</div>
<table class="table">
<thead><tr><th>Name</th><th>Last used</th><th class="money">Spent this month</th><th></th></tr></thead>
<tbody id="token-list"></tbody>
</table>
</section>
<div id="no-tokens" hidden>${empty("Create your first key", "It works with every API here.", button("main new-token", "Create a key", { picture: glyph("plus") }))}</div>
<section>
<div class="top"><h2>API keys</h2>${info("keys", "API keys", `Keys from other companies, like Stripe or Exa. They stay encrypted. Only your calls use them, unless you let others use one.`)}${button("outline small", "Add a key", { address: "/#apis", picture: glyph("plus") })}</div>
<ul class="lines" id="key-list"></ul>
<p id="no-keys">None yet. ${open} APIs work without one.</p>
</section>
<section id="calls" hidden>
<div class="top"><h2>Latest calls</h2>${info("calls", "latest calls", "We keep this list for 30 days. We don't store your requests or the answers. Calls that cost credits also appear under Credits.")}</div>
<ul class="lines tight-lines" id="call-list"></ul>
</section>
<section class="money">
<div class="top"><h2>Credits</h2>${info("credits", "credits", "Credits pay for calls with someone else's key. Calls with your own API keys cost no credits. When others use your key, you earn credits.")}${button("outline small", "Add credits", { picture: glyph("plus"), more: ' id="buy"' })}</div>
<p class="balance" id="balance"></p>
<ul class="lines" id="ledger"></ul>
</section>
<section>
<div class="top"><h2>Ways to log in</h2>${info("logins", "ways to log in", "Set up both, so you can still log in if you lose one. We can't reset them for you.")}${button("outline small", "New passkey", { picture: glyph("plus"), more: ' id="add-passkey"' })}</div>
<ul class="lines" id="logins"></ul>
</section>
<section class="top"><h2>Delete account</h2>${button("outline small", "Delete", { picture: glyph("trash"), more: ' id="erase"' })}</section>
<template id="token"><table><tbody><tr class="shape"><th scope="row"><b></b><small><i></i><i class="tail"></i></small></th><td></td><td class="money"></td><td>${copyButton("outline small tight")}${button("outline small tight", "Edit", { picture: glyph("pencil") })}</td></tr></tbody></table></template>
<template id="line"><li class="shape"><span><b></b><small></small></span></li></template>
<template id="key-line"><li class="shape"><img class="icon" alt="" width="192" height="192"><span><b></b><small></small></span>${button("outline small tight", "Edit", { picture: glyph("pencil") })}</li></template>
<template id="login-line"><li class="shape"><span><b></b><small></small></span>${button("outline small", "Replace", { picture: glyph("replace") })}${button("outline small", "Remove", { picture: glyph("trash") })}</li></template>
${buying}
${replacing}
${giving}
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
			name: "Us, for keys others can use",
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
			name: "Calls with someone else's key",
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
<section><h2>What we do</h2><p>We send your calls to other companies' APIs and add your keys. Each company's own terms apply too.</p></section>
<section><h2>What you pay</h2><p>$1 of credits pays for $1 of calls. When you add credits, you also pay a fee of <span class="whole">10% + $0.30</span>, and VAT if it applies. Stripe sells you the credits and sends the receipt.</p></section>
<section class="shared"><h2>If you use someone else's key</h2><p>You pay the price that the owner or the API asks, up to $0.50 a call. Those credits go to the owner, who may see your requests. Some APIs are free, up to ${freePerDay} calls a day.</p></section>
<section><h2>Refunds</h2><p>Write to ${link(email, `mailto:${email}`)} within 14 days, and include your Stripe receipt. We refund the credits you haven't used, and their share of the fee.</p></section>
<section class="shared"><h2>If others can use your key</h2><p>Do this only with your own key, and only if you're allowed to. The company can block your key, and that risk is yours. Calls stop at your monthly limit. You earn credits, up to $0.50 a call. We can't pay them out.</p></section>
<section class="shared"><h2>If a key shouldn't be here</h2><p>Write to ${link(email, `mailto:${email}`)} and say which API it's for. We can stop others from using any key, at any time.</p></section>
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
