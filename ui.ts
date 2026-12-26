import type { Api } from "./apis.ts";
import { wordmark } from "./art.ts";
import { exampleOf, holderOf } from "./catalog.ts";
import { drawer, emblem, type emblems, glyph } from "./icons.ts";
import { email, frontOf, name, repository, scripts, site } from "./site.ts";

export type Place = { home: string; free: boolean; alone: boolean };

export const isOurs = ({ home }: Place) => home === site;

export const checkSpot = "<!--check-->";

export const escaped = (text: string) =>
	text
		.replaceAll("&", "&amp;")
		.replaceAll("<", "&lt;")
		.replaceAll('"', "&quot;");

const icon = (api: Api, eager = false) =>
	`<img class="icon" src="/logos/${api.id}.webp" alt="" width="128" height="128"${eager ? "" : ' loading="lazy"'}>`;

const to = (address: string) =>
	` href="${escaped(address)}"${/^http/.test(address) ? ' target="_blank" rel="noreferrer"' : ""}`;

export const link = (label: string, address: string, look = "", more = "") =>
	`<a class="${`link ${look}`.trim()}"${to(address)}${more}>${label}</a>`;

const word = (picture: string, label: string) =>
	`<span>${picture}<i>${label}</i></span>`;

export const button = (
	look: string,
	label: string,
	{
		picture,
		address = "",
		more = "",
	}: { picture: string; address?: string; more?: string },
) => {
	const [tag, how] = address
		? ["a", to(address)]
		: ["button", ' type="button"'];
	return `<${tag} class="button shape ${look}"${how}${more}>${word(picture, label)}</${tag}>`;
};

const submit = (look: string, label: string, picture: string) =>
	`<button class="button shape ${look}">${word(picture, label)}</button>`;

export const info = (id: string, about: string, text: string) =>
	`<button type="button" class="tool info" popovertarget="about-${id}" aria-label="About ${about}">${glyph("info")}</button><div popover class="card shape" id="about-${id}">${text}</div>`;

const copying = (label: string) =>
	word(`<span class="swap">${glyph("copy")}${glyph("check")}</span>`, label);

export const copyButton = (look: string) =>
	`<button type="button" class="button shape copy ${look}">${copying("Copy")}</button>`;

export const setupButton = `<div class="split outline shape"><button type="button" class="copy" id="setup">${copying("Copy setup prompt")}</button><button type="button" popovertarget="setup-menu" aria-haspopup="menu" aria-label="More ways to set up">${glyph("down")}</button></div>
<div popover class="menu shape" id="setup-menu" role="menu"><button type="button" role="menuitem" id="setup-key">${glyph("key")}With a new key</button><a role="menuitem" href="/llms.txt">${glyph("book")}Open llms.txt</a></div>`;

export const toggle = (name: string, label: string, text: string) =>
	`<div class="turns"><label for="${name}">${label}</label>${info(name, label.toLowerCase(), text)}<span class="switch"><input type="checkbox" role="switch" id="${name}" name="${name}"></span></div>`;

const secret = `<div class="secret"><div class="key shape"><span></span></div>${copyButton("main wide")}</div>`;

export const empty = (title: string, about: string, next: string) =>
	`<div class="empty"><h2>${title}</h2><p>${about}</p>${next}</div>`;

export const labelled = (
	label: string,
	input: string,
	{ before = "", look = "", more = "" } = {},
) =>
	`<label class="${`labelled ${look}`.trim()}"${more}><span class="label"><b>${label}</b><span class="wrong" role="alert"></span></span><span class="field shape">${before}<input ${/autocomplete/.test(input) ? "" : 'autocomplete="off" '}autocapitalize="off" spellcheck="false" ${input}></span></label>`;

export const checkChip = (matches: boolean, when: string) =>
	`<button type="button" class="chip${matches ? " good" : ""}" popovertarget="check-card" aria-label="${matches ? "Verified" : "Not verified"}">${glyph(matches ? "lock" : "alert")}<span>${matches ? "Verified" : "Not verified"}</span></button><div popover class="pop shape" id="check-card"><p>GitHub compared this site with its public code ${when}. ${matches ? "They match." : "They didn't match, or the check broke."}</p>${link("See the check", `${repository}/actions/workflows/live.yml`)}</div>`;

export const segments = (
	name: string,
	about: string,
	options: [value: string, label: string][],
	more = "",
) =>
	`<div class="segments shape" role="radiogroup" aria-label="${about}"${more}>${options.map(([value, label]) => `<label><input type="radio" name="${name}" value="${value}"><span>${label}</span></label>`).join("")}</div>`;

const shut = `<button type="button" class="tool shut" aria-label="Close" title="Close">${glyph("close")}</button>`;

export const dialog = (
	id: string,
	title: string,
	inside: string,
	go: string,
	{
		picture = glyph("check"),
		look = "main",
		extra = "",
	}: { picture?: string; look?: string; extra?: string } = {},
) =>
	`<dialog class="shape" id="${id}" aria-labelledby="${id}-title"><form>${title.startsWith("<") ? title : `<h2 id="${id}-title">${title}</h2>`}${inside}<div class="choices">${submit(`${look} wide`, go, picture)}${extra}</div></form>${shut}</dialog>`;

export const row = (api: Api, eager: boolean) => {
	const find = [api.about, api.category, ...api.ask, ...api.hosts]
		.join(" ")
		.toLowerCase();
	const data = {
		name: api.name,
		category: api.category,
		find,
		docs: api.docs,
		call: exampleOf(api),
		accept: api.accept,
		body: api.body,
		...(api.key && { key: api.key, holder: holderOf(api) }),
	};
	const about = Object.entries(data)
		.filter(([, value]) => value)
		.map(([name, value]) => ` data-${name}="${escaped(value ?? "")}"`)
		.join("");
	return `<li class="api shape" id="${api.id}"${about}>
<div class="row"><a class="cover" href="#${api.id}" aria-label="${escaped(api.name)}" aria-expanded="false"></a>${icon(api, eager)}<div class="words"><b>${escaped(api.name)}</b><i class="noted">${glyph("note")}</i><button type="button" class="star in" aria-label="Favorite ${escaped(api.name)}" aria-pressed="false">${glyph("star")}</button><small>${escaped(api.about)}</small></div>${api.key ? button("outline small tight give", "Add key", { picture: glyph("key"), more: ` aria-label="Add key for ${escaped(api.name)}"` }) : ""}<i class="turn">${glyph("down")}</i></div>
</li>`;
};

export const panel = `<template id="panel"><div class="more" hidden>
<label class="notes in"><textarea rows="1" maxlength="5000" placeholder="Add a note"></textarea><span class="saved" role="status">${glyph("check")}Saved</span></label>
<form class="calling">
<div class="sheet shape">
<div class="address" contenteditable="plaintext-only" role="textbox" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="go" aria-label="Address"></div>
<div class="extra" contenteditable="plaintext-only" role="textbox" aria-multiline="true" autocapitalize="off" autocorrect="off" spellcheck="false" aria-label="Body"></div>
<button type="button" class="tool undo" aria-label="Undo your changes" title="Undo your changes" hidden>${glyph("undo")}</button>
</div>
<div class="acts">${submit("main small try", "Try it", glyph("play"))}${copyButton("outline small")}${button("outline small docs", "Docs", { address: "https://", picture: glyph("book") })}</div>
</form>
<div class="answer shape" hidden><button type="button" class="head" aria-expanded="true"><span role="status"></span><i class="turn">${glyph("down")}</i></button><pre></pre></div>
</div></template>`;

const review = `Should I trust this with my API keys? ${repository}`;

const asking = (address: string, look: keyof typeof emblems, label: string) =>
	button("outline small", label, {
		address: `${address}${encodeURIComponent(review)}`,
		picture: emblem(look),
	});

const remembered = `<input class="unseen" type="text" name="username" autocomplete="username" value="${name}" tabindex="-1" aria-hidden="true">`;

export const saving = `${remembered}
<input class="unseen" name="new-password" type="password" autocomplete="new-password" tabindex="-1" aria-hidden="true">
${secret}`;

const entry = `<dialog class="shape" id="entry" aria-label="Log in" tabindex="-1">
<form id="login"><h2>Log in</h2>
${button("main wide", "Use a passkey", { picture: glyph("finger"), more: " data-passkey" })}
${remembered}
${labelled("Or your password", 'name="password" type="password" autocomplete="current-password" placeholder="Paste it here"')}
${submit("outline wide", "Log in", glyph("lock"))}
<p>New here? <button type="button" class="link" data-to="new">Create an account</button></p></form>
<form id="new" hidden><h2>Create an account</h2>
<p>You don't need a name or an email. Choose how to log in.</p>
${button("main wide", "Use a passkey", { picture: glyph("finger"), more: " data-passkey" })}
${submit("outline wide", "Use a password", glyph("lock"))}
<p>Have an account? <button type="button" class="link" data-to="login">Log in</button></p></form>
<form id="keeping" hidden><h2>Save your password</h2>
<p>We can't show it again or reset it.</p>
${saving}
${submit("outline wide", "I saved it", glyph("check"))}
<p>Changed your mind? <button type="button" class="link" data-to="new">Go back</button></p></form>
${shut}
</dialog>`;

const naming = dialog(
	"naming",
	"",
	`<div id="fresh">${segments("who", "Who it's for", [
		["agent", "For an AI agent"],
		["app", "For an app"],
	])}
<p class="hint"></p>
${secret}</div>
<p class="again">Using an AI agent? <button type="button" class="link" id="brief">Copy a setup prompt</button></p>
<div class="pair">${labelled("Name", 'type="text" name="name" maxlength="40"')}${labelled("Monthly limit", 'type="text" name="cap" inputmode="decimal" placeholder="None"', { before: "<span>$</span>", look: "money" })}</div>
${toggle("changes", "Can change things", "Off, this key can only read from your own accounts, like Stripe or GitHub. On, it can also send, edit and delete there. A key can never spend beyond its limit, add credits, or change this account.")}`,
	"Save",
	{
		extra: button("outline wide", "Revoke", {
			picture: glyph("trash"),
			more: ' id="revoke"',
		}),
	},
);

export const layout = (
	place: Place,
	{
		title,
		about,
		here = "",
		body,
	}: { title: string; about: string; here?: string; body: string },
) => {
	const { home, free, alone } = place;
	const page = (path: string, label: string) =>
		link(label, path, "quiet", path === here ? ' aria-current="page"' : "");
	return `<!DOCTYPE html>
<html lang="en" data-session="out" data-front="${frontOf(home)}"${free ? " data-free" : ""}${alone ? " data-alone" : ""}>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="only light">
<meta name="theme-color" content="#ffffff">
<meta name="description" content="${escaped(about)}">
<meta property="og:title" content="${escaped(title)}">
<meta property="og:description" content="${escaped(about)}">
<meta property="og:image" content="${home}/preview.png">
<meta name="twitter:card" content="summary_large_image">
<title>${escaped(title)}</title>
<link rel="icon" href="/icon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/touch.png">
<link rel="alternate" href="/llms.txt" type="text/markdown" title="For AI agents">
<link rel="preload" href="/figtree.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="/geist-mono.woff2" as="font" type="font/woff2" crossorigin>
${scripts
	.filter((script) => script !== "head.js" && script !== "app.js")
	.map((script) => `<link rel="modulepreload" href="/${script}">`)
	.join("\n")}
<link rel="stylesheet" href="/style.css">
<script src="/head.js"></script>
<script type="module" src="/app.js"></script>
</head>
<body>
${drawer}
<header class="column">
<a class="brand" href="/"><img class="mark" src="/icon.svg" alt="" width="44" height="44">${wordmark}<span class="unseen">${name}</span></a>
<nav aria-label="Main">${isOurs(place) ? checkSpot : ""}${button("outline small out", "Log in", { address: "/login", picture: glyph("person"), more: ' data-enter="login"' })}${button("outline small in", "Account", { address: "/account", picture: glyph("person"), more: here === "/account" ? ' aria-current="page"' : "" })}</nav>
</header>
<main>
${body}
</main>
<footer><div class="column">
<nav aria-label="More">${link("Source", repository, "quiet")}${page("/security", "Security")}${page("/terms", "Terms")}${link("Contact", `mailto:${email}`, "quiet")}</nav>
<div class="asking"><span>Is it safe? Ask an AI</span>${asking("https://claude.ai/new?q=", "claude", "Claude")}${asking("https://chatgpt.com/?q=", "chatgpt", "ChatGPT")}</div>
</div></footer>
${entry}
${naming}
${dialog("sure", "Sure?", "<p></p>", "Delete", { look: "red", picture: glyph("trash") })}
</body>
</html>
`;
};
