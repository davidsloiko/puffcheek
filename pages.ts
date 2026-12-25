import {
	type Api,
	apis,
	categories,
	exampleOf,
	type Holder,
	holders,
	lentCalls,
	risks,
} from "./apis.ts";
import { headline, lost } from "./art.ts";
import { glyph } from "./icons.ts";
import { freePerDay } from "./shares.ts";
import { compared, email, name, repository } from "./site.ts";
import {
	button,
	copyButton,
	dialog,
	empty,
	escaped,
	info,
	labelled,
	layout,
	link,
	panel,
	row,
	saving,
	segments,
	setupButton,
	toggle,
} from "./ui.ts";

const find = (ids: string[]) =>
	ids.flatMap((id) => apis.find((api) => api.id === id) ?? []);

const open = apis.filter(({ key }) => key !== "required").length;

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

const hero = `<section class="hero">
<h1><span class="unseen">${apis.length} APIs. One key.</span>${headline(apis.length)}</h1>
<div class="column pitch"><p>${open} work right away. For the rest, add your own API keys. They stay encrypted.</p>
<div class="actions">${button("main", "See the APIs", { address: "#apis", picture: glyph("all") })}${setupButton}</div></div>
</section>`;

const sample = find(["stripe"]).map(exampleOf).join("");

const point = (title: string, about: string) =>
	`<div><h2>${title}</h2><p>${about}</p></div>`;

const intro = `<div class="column panels out">
<p class="address"><b><!--front-->/</b><wbr>${sample}</p>
${point("Just follow their docs", "Copy a call from any API's docs, then put our address in front of it.")}
${point("Your keys stay put", "Your agent carries our key. Yours stay encrypted with us.")}
${point("Spare credits can earn", "Let others use a key at your price, or use theirs without a plan.")}
</div>`;

const all = button("outline", "See all APIs", {
	picture: glyph("all"),
	more: " data-all",
});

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
<template id="empty-search">${empty("", "Try another word, or ask us to add it.", button("outline", "Suggest an API", { address: `${repository}/issues/new?title=Add+an+API:+`, picture: glyph("plus") }))}</template>`;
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
	'<div class="about"><img class="icon" alt="" width="128" height="128"><h2 id="giving-title"></h2></div>',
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
${toggle("lend", "Let others use it", "Other people's calls go through your key and use up your plan. They never see the key. You earn credits for what they use, up to $0.50 a call, and calls stop at your limit. The cheapest key is used first. Not sure what to ask? Divide what you pay by the credits you get. Our server can open this key by itself, so it also works while you're away.")}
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
	{
		extra: button("outline wide", "Remove", {
			picture: glyph("trash"),
			more: ' id="ungive" hidden',
		}),
	},
)}
<template id="holders">${holders.map(about).join("")}</template>`;

export const homePage = () =>
	layout({
		title: `${name}: ${apis.length} APIs, one key`,
		about: `One key for ${apis.length} APIs. ${open} work right away. Your own API keys stay encrypted. Open source.`,
		here: "/",
		body: `${hero}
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
	{ picture: glyph("card") },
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
		body: `<div class="door in" id="failed" hidden>${empty("Your account didn't load", " ", button("main", "Try again", { picture: glyph("replace") }))}</div>
<div class="column page in" id="account">
<div class="top"><h1>Account</h1>${button("outline small", "Log out", { picture: glyph("leave"), more: ' id="leave"' })}</div>
<section class="sums money"><dl>
<div><dt>Credits${info("credits", "credits", "Credits pay for calls with someone else's key. Your own API keys never use them. When others use a key of yours, you earn credits.")}</dt><dd id="balance"></dd></div>
<div><dt>Spent this month</dt><dd id="spent"></dd></div>
<div class="shared"><dt>Earned this month</dt><dd id="earned"></dd></div>
</dl>${button("outline small", "Add credits", { picture: glyph("plus"), more: ' id="buy"' })}</section>
<section id="tokens">
<div class="top"><h2>${name} keys</h2>${info("tokens", `${name} keys`, "Each one works with every API here. Give each app or agent its own, so you can revoke one and keep the rest.")}${button("main small new-token", "New key", { picture: glyph("plus") })}</div>
<table class="table">
<thead><tr><th>Name</th><th>Last used</th><th class="money">Spent this month</th><th></th></tr></thead>
<tbody id="token-list"></tbody>
</table>
</section>
<section id="no-tokens" hidden>${empty("Make your first key", "One key for your agent or app. It works with every API here.", button("main new-token", "New key", { picture: glyph("plus") }))}</section>
<section>
<div class="top"><h2>API keys</h2>${info("keys", "API keys", "Keys from other companies, like Stripe or Exa. They stay encrypted, and only your calls use them, unless you let others use one.")}${button("outline small", "Add a key", { address: "/#apis", picture: glyph("plus") })}</div>
<ul class="lines" id="key-list"></ul>
<p id="no-keys">None yet. ${open} APIs work without one.</p>
</section>
<section id="activity" hidden>
<div class="top"><h2>Activity</h2>${info("activity", "activity", "We keep calls here for 30 days, but never what you asked or what the API answered.")}</div>
<ul class="lines" id="activity-list"></ul>
</section>
<section>
<div class="top"><h2>Logging in</h2>${info("logins", "logging in", "Set up both, so you can still log in if you lose one. We can't reset them for you.")}${button("outline small", "New passkey", { picture: glyph("plus"), more: ' id="add-passkey"' })}</div>
<ul class="lines" id="logins"></ul>
<ul class="lines"><li class="shape"><span><b>Delete account</b><small>Your keys, notes and credits go with it.</small></span>${button("outline small", "Delete", { picture: glyph("trash"), more: ' id="erase"' })}</li></ul>
</section>
<template id="token"><table><tbody><tr class="shape"><th scope="row"><b></b><small><i></i><i class="tail"></i></small></th><td></td><td class="money"></td><td>${copyButton("outline small tight")}${button("outline small tight", "Edit", { picture: glyph("pencil") })}</td></tr></tbody></table></template>
<template id="line"><li class="shape"><span><b></b><small></small></span></li></template>
<template id="key-line"><li class="shape"><img class="icon" alt="" width="128" height="128"><span><b></b><small></small></span>${button("outline small tight", "Edit", { picture: glyph("pencil") })}</li></template>
<template id="login-line"><li class="shape"><span><b></b><small></small></span>${button("outline small", "Replace", { picture: glyph("replace") })}${button("outline small", "Remove", { picture: glyph("trash") })}</li></template>
${buying}
${replacing}
${giving}
</div>`,
	});

const points: [title: string, text: string, look?: string][] = [
	[
		"Your agents never see them",
		`They get a ${name} key instead. You can revoke it at any time.`,
	],
	[
		"We open a key only for your call",
		"Our server needs the real one for a moment, to send it to that API.",
	],
	[
		"Keys you lend are different",
		"Our server can open those by itself, because you aren't there to do it.",
		"shared",
	],
	[
		"Keep a second way to log in",
		"We can't reset your login, so set up both a passkey and a password.",
	],
];

export const securityPage = () =>
	layout({
		title: `Security - ${name}`,
		about: "What happens to your API keys, and how to check it.",
		here: "/security",
		body: `<article class="column page">
<div class="lead"><h1>Security</h1><p>Your browser encrypts each API key before sending it. A copy of our database can't open it. That takes your login, or one of your ${name} keys.</p></div>
<dl class="points">${points.map(([title, text, look = ""]) => `<div${look && ` class="${look}"`}><dt>${title}</dt><dd>${text}</dd></div>`).join("")}</dl>
<section class="proof" id="check"><h2>Check it yourself</h2><p>The code is public.${compared ? " After every release, GitHub compares it with what runs here." : ""}</p><div>${compared ? button("outline small", "Latest check", { address: `${repository}/actions/workflows/live.yml`, picture: glyph("check") }) : ""}${button("outline small", "Deploy your own", { address: `https://deploy.workers.cloudflare.com/?url=${repository}`, picture: '<img class="logo" src="/logos/cloudflare.webp" alt="">' })}${button("outline small", "Report a problem", { address: `${repository}/security/advisories/new`, picture: glyph("pencil") })}</div></section>
</article>`,
	});

const terms: [title: string, text: string, look?: string][] = [
	[
		"Calls",
		"We pass your calls on and add your keys. Each API's own terms apply too.",
	],
	[
		"Credits",
		'$1 of credits pays for $1 of calls. Adding credits costs <span class="whole">10% + $0.30</span>, plus VAT if it applies. Stripe is the seller.',
		"money",
	],
	[
		"Refunds",
		`Write to ${link(email, `mailto:${email}`)} within 14 days, with your receipt. You get back what you haven't used, and its share of the fee.`,
		"money",
	],
	[
		"Someone else's key",
		`You pay at most the price you agreed to, and at most $0.50 a call. The owner may see your requests. Free APIs stop at ${freePerDay} calls a day.`,
		"shared",
	],
	[
		"Your key, used by others",
		"Only do this if you're allowed to. If the company blocks your key, that's your risk. You earn credits, which we can't pay out.",
		"shared",
	],
	[
		"Taking a key down",
		`Write to ${link(email, `mailto:${email}`)}. We can stop others from using any key, at any time.`,
		"shared",
	],
	[
		"Your data",
		"For 30 days we keep which APIs you called and when, never what you asked or got back. If you add credits, Stripe shows us your name and email. We and Cloudflare, our host, use IP addresses to stop abuse.",
	],
	["No guarantees", "This site can go down, and APIs change."],
];

export const termsPage = () =>
	layout({
		title: `Terms - ${name}`,
		about: "What you pay for, and how to get it back.",
		here: "/terms",
		body: `<article class="column page">
<h1>Terms</h1>
<dl class="terms">${terms.map(([title, text, look = ""]) => `<div${look && ` class="${look}"`}><dt>${title}</dt><dd>${text}</dd></div>`).join("")}</dl>
</article>`,
	});

export const missingPage = () =>
	layout({
		title: `Not found - ${name}`,
		about: "This page doesn't exist.",
		body: `<div class="door">${lost()}${empty("Page not found", "The address may have a typo.", button("main", "See all APIs", { address: "/#apis", picture: glyph("all") }), "h1")}</div>`,
	});
