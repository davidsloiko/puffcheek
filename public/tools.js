import { keyShape, loginShape } from "./vault.js";

export const root = document.documentElement;
export const at = (id) => document.getElementById(id);
export const all = (selector, within = document) => [
	...within.querySelectorAll(selector),
];
export const brand = document.querySelector(".brand").textContent;
export const keyVariable = `${brand.toUpperCase()}_KEY`;
export const copyOf = (id) => at(id).content.firstElementChild.cloneNode(true);

export const make = (tag, content = [], name = "") => {
	const element = document.createElement(tag);
	if (name) element.className = name;
	element.append(...[content].flat());
	return element;
};

export const glyph = (id) => {
	const [picture, use] = ["svg", "use"].map((tag) =>
		document.createElementNS("http://www.w3.org/2000/svg", tag),
	);
	picture.setAttribute("class", "glyph");
	picture.setAttribute("aria-hidden", "true");
	use.setAttribute("href", `#i-${id}`);
	picture.append(use);
	return picture;
};

export const grow = (area) => {
	if (CSS.supports("field-sizing: content")) return;
	area.style.height = "auto";
	area.style.height = `${area.scrollHeight}px`;
};

export const setLabel = (button, text, picture) => {
	button.querySelector("i").textContent = text;
	if (picture)
		button.querySelector("use").setAttribute("href", `#i-${picture}`);
};

export const later = "That didn't work. Try again.";

export const reason = (error) =>
	error.constructor === Error ? error.message : later;

export const fail = (message, field = 0) =>
	Object.assign(new Error(message), { field });

export const ours = (text) => {
	if (loginShape.test(text)) return `That's your ${brand} password`;
	if (keyShape.test(text)) return `That's a ${brand} key`;
	return undefined;
};

export const checkKey = (text, field) => {
	if (!text) throw fail("Paste your key first", field);
	if (!/^[\x21-\x7e]{8,1000}$/.test(text))
		throw fail("That doesn't look like a key", field);
	const problem = ours(text);
	if (problem) throw fail(problem, field);
};

export const sentence = (text) => text[0].toUpperCase() + text.slice(1);

const date = (time) => new Date(time).toLocaleDateString("en-GB");

export const day = (time) =>
	({
		[date(Date.now())]: "today",
		[date(Date.now() - 86400000)]: "yesterday",
	})[date(time)] ?? date(time);

export const clock = (time) =>
	new Date(time).toLocaleTimeString("en-GB", {
		hour: "2-digit",
		minute: "2-digit",
	});

export const moment = (time) => `${date(time)}, ${clock(time)}`;

export const money = (cents) =>
	(cents / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });

export const exact = (cents) =>
	(cents / 100).toLocaleString("en-US", {
		style: "currency",
		currency: "USD",
		maximumFractionDigits: 4,
	});

export const fine = (micros = 0) =>
	(micros / 1000000).toLocaleString("en-US", {
		style: "currency",
		currency: "USD",
		maximumFractionDigits: 6,
	});

export const short = (cents) => money(cents).replace(".00", "");

export const centsIn = (text) => {
	const plain = text.replace(/[$\s]/g, "");
	const number = /^\d{1,3}(,\d{3})+(\.\d{1,2})?$/.test(plain)
		? plain.replaceAll(",", "")
		: plain.replace(/,(?=\d{1,2}$)/, ".");
	return /^\d+(\.\d{1,2})?$/.test(number)
		? Math.round(Number(number) * 100)
		: Number.NaN;
};
