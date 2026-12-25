import { type Api, exampleOf, holderOf } from "./apis.ts";
import { logo } from "./art.ts";
import { drawer, emblem, type emblems, glyph } from "./icons.ts";
import { email, name, repository, scripts, site, viaOf } from "./site.ts";

export const escaped = (text: string) =>
	text
		.replaceAll("&", "&amp;")
		.replaceAll("<", "&lt;")
		.replaceAll('"', "&quot;");

export const icon = (api: Api, eager = false) =>
	`<img class="icon" src="/logos/${api.id}.webp" alt="" width="192" height="192"${eager ? "" : ' loading="lazy"'}>`;

const to = (address: string) =>
	` href="${escaped(address)}"${/^http/.test(address) ? ' target="_blank" rel="noreferrer"' : ""}`;

export const link = (label: string, address: string, look = "", more = "") =>
	`<a class="${`link ${look}`.trim()}"${to(address)}${more}>${label}</a>`;

const word = (picture: string, label: string) =>
	`<span>${picture}<i>${label}</i></span>`;

export const button = (
	look: string,
	label: string,
	{ address = "", picture = "", more = "" } = {},
) => {
	const [tag, how] = address
		? ["a", to(address)]
		: ["button", ' type="button"'];
	return `<${tag} class="button shape ${look}"${how}${more}>${word(picture, label)}</${tag}>`;
};

const submit = (look: string, label: string, picture = "") =>
	`<button class="button shape ${look}">${word(picture, label)}</button>`;

export const info = (id: string, about: string, text: string) =>
	`<button type="button" class="tool info" popovertarget="about-${id}" aria-label="About ${about}">${glyph("info")}</button><div popover class="card shape" id="about-${id}">${text}</div>`;

const copying = (label: string) =>
	word(`<span class="swap">${glyph("copy")}${glyph("check")}</span>`, label);

export const copyButton = (look: string) =>
	`<button type="button" class="button shape copy ${look}">${copying("Copy")}</button>`;

export const setupButton = `<div class="split shape"><button type="button" class="copy" id="setup">${copying("Copy setup prompt")}</button><button type="button" popovertarget="setup-menu" aria-haspopup="menu" aria-label="More ways to set up">${glyph("down")}</button></div>
<div popover class="menu shape" id="setup-menu" role="menu"><button type="button" role="menuitem" id="setup-key">${glyph("key")}With a new key</button><a role="menuitem" href="/llms.txt">${glyph("book")}Open llms.txt</a></div>`;

export const toggle = (name: string, label: string, text: string) =>
	`<div class="turns"><label for="${name}">${label}</label>${info(name, label.toLowerCase(), text)}<span class="switch"><input type="checkbox" role="switch" id="${name}" name="${name}"></span></div>`;

const secret = `<div class="secret"><div class="key shape"><span></span></div>${copyButton("main wide")}</div>`;

export const empty = (
	title: string,
	about: string,
	next: string,
	level = "h2",
) =>
	`<div class="empty"><${level}>${title}</${level}><p>${about}</p>${next}</div>`;

export const labelled = (
	label: string,
	input: string,
	{ before = "", look = "", more = "" } = {},
) =>
	`<label class="${`labelled ${look}`.trim()}"${more}><span class="label"><b>${label}</b><span class="wrong" role="alert"></span></span><span class="field shape">${before}<input ${/autocomplete/.test(input) ? "" : 'autocomplete="off" '}autocapitalize="off" spellcheck="false" ${input}></span></label>`;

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
	{ look = "main", extra = "" } = {},
) =>
	`<dialog class="shape" id="${id}" aria-labelledby="${id}-title"><form>${title.startsWith("<") ? title : `<h2 id="${id}-title">${title}</h2>`}${inside}<div class="choices">${submit(`${look} wide`, go)}${extra}</div></form>${shut}</dialog>`;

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

export const panel = `<template id="panel"><div class="more" data-via="${viaOf(site).replace("https://", "")}/" hidden>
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
${button("main wide", "Use a passkey", { more: " data-passkey" })}
${remembered}
${labelled("Or your password", 'name="password" type="password" autocomplete="current-password" placeholder="Paste it here"')}
${submit("outline wide", "Log in")}
<p>New here? <button type="button" class="link" data-to="new">Create an account</button></p></form>
<form id="new" hidden><h2>Create an account</h2>
<p>You don't need a name or an email. Choose how to log in.</p>
${button("main wide", "Use a passkey", { more: " data-passkey" })}
${submit("outline wide", "Use a password")}
<p>Have an account? <button type="button" class="link" data-to="login">Log in</button></p></form>
<form id="keeping" hidden><h2>Save your password</h2>
<p>We can't show it again or reset it.</p>
${saving}
${submit("outline wide", "I saved it")}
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
		extra: button("outline wide", "Revoke", { more: ' id="revoke"' }),
	},
);

export const layout = ({
	title,
	about,
	here = "",
	body,
}: {
	title: string;
	about: string;
	here?: string;
	body: string;
}) => {
	const page = (path: string, label: string) =>
		link(label, path, "quiet", path === here ? ' aria-current="page"' : "");
	return `<!DOCTYPE html>
<html lang="en" data-session="out">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="only light">
<meta name="theme-color" content="#ffffff">
<meta name="description" content="${escaped(about)}">
<meta property="og:title" content="${escaped(title)}">
<meta property="og:description" content="${escaped(about)}">
<meta property="og:image" content="${site}/preview.png">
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
<a class="brand" href="/">${logo}<svg class="wordmark" viewBox="5.84 -71.36 456.27 90.22" aria-hidden="true"><path d="M13.36 18.86Q9.73 18.86 7.79 16.92Q5.84 14.97 5.84 11.25V-42.3Q5.84 -46.03 7.77 -47.97Q9.7 -49.92 13.23 -49.92Q16.85 -49.92 18.78 -47.97Q20.71 -46.03 20.71 -42.3V-35.51L19.61 -39.45Q21.08 -44.23 25.64 -47.18Q30.19 -50.12 36.14 -50.12Q42.51 -50.12 47.36 -47.02Q52.21 -43.92 54.93 -38.22Q57.64 -32.53 57.64 -24.56Q57.64 -16.7 54.93 -10.92Q52.21 -5.14 47.39 -2.04Q42.58 1.06 36.14 1.06Q30.32 1.06 25.82 -1.78Q21.31 -4.63 19.74 -9.15H20.94V11.25Q20.94 14.97 18.96 16.92Q16.98 18.86 13.36 18.86ZM31.58 -10.22Q34.81 -10.22 37.25 -11.79Q39.69 -13.35 41.06 -16.53Q42.44 -19.7 42.44 -24.56Q42.44 -31.9 39.43 -35.37Q36.42 -38.83 31.58 -38.83Q28.38 -38.83 25.92 -37.3Q23.47 -35.77 22.09 -32.61Q20.71 -29.46 20.71 -24.56Q20.71 -17.29 23.72 -13.76Q26.73 -10.22 31.58 -10.22ZM84.89 1.06Q78.66 1.06 74.6 -1.23Q70.54 -3.53 68.55 -8.14Q66.57 -12.75 66.57 -19.67V-42.3Q66.57 -46.1 68.52 -48.01Q70.46 -49.92 74.09 -49.92Q77.72 -49.92 79.69 -48.01Q81.67 -46.1 81.67 -42.3V-19.34Q81.67 -14.93 83.48 -12.77Q85.28 -10.62 89.19 -10.62Q93.5 -10.62 96.26 -13.66Q99.02 -16.7 99.02 -21.68V-42.3Q99.02 -46.1 100.97 -48.01Q102.91 -49.92 106.54 -49.92Q110.16 -49.92 112.14 -48.01Q114.12 -46.1 114.12 -42.3V-6.82Q114.12 0.86 106.77 0.86Q103.24 0.86 101.31 -1.12Q99.39 -3.1 99.39 -6.82V-13.54L100.88 -9.6Q98.72 -4.46 94.62 -1.7Q90.53 1.06 84.89 1.06ZM137.16 0.86Q133.54 0.86 131.56 -1.12Q129.58 -3.1 129.58 -6.82V-37.84H125.98Q123.18 -37.84 121.66 -39.31Q120.14 -40.78 120.14 -43.45Q120.14 -46.19 121.66 -47.62Q123.18 -49.06 125.98 -49.06H129.58Q129.58 -58.86 134.95 -64.2Q140.33 -69.54 150.72 -70.56L153.9 -70.86Q156.46 -71.13 158.01 -70.13Q159.55 -69.14 160.1 -67.54Q160.64 -65.94 160.32 -64.26Q160 -62.58 158.93 -61.36Q157.85 -60.13 156.13 -60L154.73 -59.9Q149.32 -59.5 147 -57.35Q144.68 -55.19 144.68 -50.84V-49.06H165.08Q165.08 -58.86 170.45 -64.2Q175.83 -69.54 186.22 -70.56L189.4 -70.86Q191.96 -71.13 193.51 -70.13Q195.05 -69.14 195.6 -67.54Q196.14 -65.94 195.82 -64.26Q195.5 -62.58 194.43 -61.36Q193.35 -60.13 191.63 -60L190.23 -59.9Q184.82 -59.5 182.5 -57.35Q180.18 -55.19 180.18 -50.84V-49.06H187.33Q190.17 -49.06 191.68 -47.62Q193.18 -46.19 193.18 -43.45Q193.18 -40.78 191.68 -39.31Q190.17 -37.84 187.33 -37.84H180.18V-6.82Q180.18 0.86 172.66 0.86Q169.04 0.86 167.06 -1.12Q165.08 -3.1 165.08 -6.82V-37.84H144.68V-6.82Q144.68 0.86 137.16 0.86ZM222.2 1.06Q214.21 1.06 208.28 -2.07Q202.34 -5.21 199.1 -11.02Q195.86 -16.84 195.86 -24.7Q195.86 -30.63 197.69 -35.33Q199.52 -40.03 202.97 -43.32Q206.43 -46.62 211.3 -48.37Q216.18 -50.12 222.2 -50.12Q225.31 -50.12 228.83 -49.38Q232.35 -48.63 235.75 -46.85Q237.73 -45.88 238.46 -44.26Q239.2 -42.64 238.97 -40.88Q238.75 -39.11 237.74 -37.75Q236.73 -36.39 235.12 -35.95Q233.52 -35.51 231.51 -36.5Q229.59 -37.55 227.55 -38.08Q225.52 -38.6 223.67 -38.6Q220.68 -38.6 218.4 -37.66Q216.12 -36.72 214.55 -34.96Q212.97 -33.2 212.15 -30.61Q211.32 -28.02 211.32 -24.63Q211.32 -18.01 214.55 -14.23Q217.77 -10.45 223.67 -10.45Q225.52 -10.45 227.52 -10.93Q229.52 -11.4 231.51 -12.48Q233.52 -13.48 235.09 -13.01Q236.66 -12.53 237.64 -11.17Q238.61 -9.81 238.77 -8.04Q238.92 -6.28 238.15 -4.66Q237.38 -3.04 235.47 -2.14Q232.14 -0.42 228.73 0.32Q225.31 1.06 222.2 1.06ZM253.66 0.86Q250.03 0.86 248.09 -1.12Q246.14 -3.1 246.14 -6.82V-63.75Q246.14 -67.47 248.09 -69.42Q250.03 -71.36 253.66 -71.36Q257.28 -71.36 259.26 -69.42Q261.24 -67.47 261.24 -63.75V-39.85H259.78Q262.07 -44.84 266.63 -47.48Q271.19 -50.12 276.96 -50.12Q282.86 -50.12 286.66 -47.87Q290.46 -45.63 292.36 -41.05Q294.26 -36.47 294.26 -29.46V-6.82Q294.26 -3.1 292.32 -1.12Q290.37 0.86 286.74 0.86Q283.12 0.86 281.14 -1.12Q279.16 -3.1 279.16 -6.82V-28.79Q279.16 -33.9 277.31 -36.17Q275.46 -38.44 271.68 -38.44Q266.93 -38.44 264.08 -35.43Q261.24 -32.42 261.24 -27.41V-6.82Q261.24 0.86 253.66 0.86ZM331.09 1.06Q322.44 1.06 316.18 -2.07Q309.91 -5.2 306.54 -10.95Q303.16 -16.69 303.16 -24.53Q303.16 -32.13 306.41 -37.86Q309.65 -43.59 315.36 -46.85Q321.06 -50.12 328.35 -50.12Q333.71 -50.12 338.01 -48.37Q342.32 -46.63 345.4 -43.36Q348.47 -40.1 350.08 -35.47Q351.7 -30.84 351.7 -25.08Q351.7 -23.19 350.51 -22.24Q349.32 -21.29 346.99 -21.29H315.61V-29.08H340.8L339.23 -27.71Q339.23 -31.84 338.04 -34.56Q336.84 -37.29 334.59 -38.7Q332.34 -40.12 329.01 -40.12Q325.34 -40.12 322.72 -38.42Q320.1 -36.72 318.72 -33.53Q317.34 -30.34 317.34 -25.78V-25.02Q317.34 -17.35 320.85 -13.79Q324.35 -10.22 331.41 -10.22Q333.83 -10.22 336.89 -10.81Q339.95 -11.4 342.69 -12.72Q345.04 -13.82 346.8 -13.44Q348.56 -13.05 349.55 -11.79Q350.55 -10.52 350.7 -8.8Q350.86 -7.09 349.97 -5.43Q349.08 -3.77 347.03 -2.7Q343.56 -0.79 339.3 0.14Q335.05 1.06 331.09 1.06ZM385.99 1.06Q377.34 1.06 371.08 -2.07Q364.81 -5.2 361.44 -10.95Q358.06 -16.69 358.06 -24.53Q358.06 -32.13 361.31 -37.86Q364.55 -43.59 370.26 -46.85Q375.96 -50.12 383.25 -50.12Q388.61 -50.12 392.91 -48.37Q397.22 -46.63 400.3 -43.36Q403.37 -40.1 404.98 -35.47Q406.6 -30.84 406.6 -25.08Q406.6 -23.19 405.41 -22.24Q404.22 -21.29 401.89 -21.29H370.51V-29.08H395.7L394.13 -27.71Q394.13 -31.84 392.94 -34.56Q391.74 -37.29 389.49 -38.7Q387.24 -40.12 383.91 -40.12Q380.24 -40.12 377.62 -38.42Q375 -36.72 373.62 -33.53Q372.24 -30.34 372.24 -25.78V-25.02Q372.24 -17.35 375.75 -13.79Q379.25 -10.22 386.31 -10.22Q388.73 -10.22 391.79 -10.81Q394.85 -11.4 397.59 -12.72Q399.94 -13.82 401.7 -13.44Q403.46 -13.05 404.45 -11.79Q405.45 -10.52 405.6 -8.8Q405.76 -7.09 404.87 -5.43Q403.98 -3.77 401.93 -2.7Q398.46 -0.79 394.2 0.14Q389.95 1.06 385.99 1.06ZM422.96 0.86Q419.33 0.86 417.39 -1.12Q415.44 -3.1 415.44 -6.82V-63.75Q415.44 -67.47 417.39 -69.42Q419.33 -71.36 422.96 -71.36Q426.58 -71.36 428.56 -69.42Q430.54 -67.47 430.54 -63.75V-28.76H430.74L445.17 -44.87Q447.39 -47.37 449.22 -48.65Q451.05 -49.92 454.18 -49.92Q457.32 -49.92 458.98 -48.33Q460.64 -46.75 460.69 -44.46Q460.74 -42.17 458.72 -39.86L443.39 -22.84V-28.54L460.36 -8.91Q462.34 -6.57 462.08 -4.29Q461.82 -2.01 460 -0.58Q458.17 0.86 455.36 0.86Q451.97 0.86 449.96 -0.41Q447.95 -1.68 445.76 -4.35L430.74 -21.17H430.54V-6.82Q430.54 0.86 422.96 0.86Z"/></svg><span class="unseen">${name}</span></a>
<nav aria-label="Main">${page("/how", "How it works")}${button("outline small out", "Log in", { address: "/login", picture: glyph("person"), more: ' data-enter="login"' })}${button("outline small in", "Account", { address: "/account", picture: glyph("person"), more: here === "/account" ? ' aria-current="page"' : "" })}</nav>
</header>
<main>
${body}
</main>
<footer><div class="column">
<nav aria-label="More">${page("/how", "How it works")}${link("Source", repository, "quiet")}${page("/terms", "Terms")}${link("Contact", `mailto:${email}`, "quiet")}</nav>
<div class="asking"><span>Is it safe? Ask an AI</span>${asking("https://claude.ai/new?q=", "claude", "Claude")}${asking("https://chatgpt.com/?q=", "chatgpt", "ChatGPT")}</div>
</div></footer>
${entry}
${naming}
${dialog("sure", "Sure?", "<p></p>", "Delete", { look: "red" })}
</body>
</html>
`;
};
