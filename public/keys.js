import { newToken } from "./agents.js";
import { startDialog, sure } from "./dialogs.js";
import { enter } from "./entry.js";
import { complain, flash, settle, toast } from "./motion.js";
import { api, change, key, mine, seal } from "./session.js";
import { all, at, brand, checkKey, day, reason, setLabel } from "./tools.js";

const shapes = [
	[/^(github_pat_|gh[opsu]_)/, ["github"]],
	[/^hf_/, ["hugging-face"]],
	[/^AIza/, ["gemini", "youtube"]],
	[/^jina_/, ["jina"]],
	[/^censys_/, ["censys"]],
	[/^pk1_/, ["porkbun"]],
	[/^SAM-/, ["sam-gov"]],
	[
		/^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i,
		["companies-house", "nvd", "bea", "urlscan", "trade-gov"],
	],
	[/^[\da-f]{32}$/i, ["fred", "bls", "trade-gov"]],
	[/^[\da-f]{40}$/i, ["courtlistener", "census"]],
	[/^[A-Za-z\d]{40}$/, ["eia", "openfda", "openfec"]],
];

export const looksLikeKey = (text) =>
	/^[\w.:+/=-]{20,}$/.test(text) &&
	/\d/.test(text) &&
	/[a-z]/i.test(text) &&
	!/:\/\/|\.(com|org|gov|eu|io|net)\b/.test(text);

export const likelyFor = (text) =>
	shapes.filter(([shape]) => shape.test(text)).flatMap(([, ids]) => ids);

const dialog = at("giving");
const [first, second] = all(".labelled", dialog);
const inputs = all("input", dialog);
let asked;
let then;

export const makeOne = {
	label: "Make one",
	run: () => newToken().catch((error) => complain(reason(error))),
};

const open = startDialog("giving", async () => {
	const item = asked;
	const after = then;
	const { holder, pair, covers, from } = item.dataset;
	const used = pair ? inputs : inputs.slice(0, 1);
	const given = used.map(({ value }) => value.trim());
	given.forEach(checkKey);
	const sealed = await seal(`key for ${holder}`, given.join(":"));
	const scrambled = used.map((input, index) => {
		input.type = "text";
		return settle(input, sealed.slice(index * 9, 60), 560, (shown) => {
			input.value = shown;
		});
	});
	try {
		await Promise.all([api("PUT", `keys/${holder}`, { sealed }), ...scrambled]);
	} catch (error) {
		for (const [index, input] of used.entries()) {
			input.type = "password";
			input.value = given[index];
		}
		throw error;
	}
	const others = mine.keys.filter(({ service }) => service !== holder);
	await change({ keys: [...others, { service: holder, added: Date.now() }] });
	after?.();
	flash(item);
	const added = `${from} key added`;
	if (!mine.tokens.length)
		toast(`${added}. You need a ${brand} key too.`, makeOne);
	else
		toast(
			Number(covers) > 1 ? `${added}. It works for ${covers} APIs.` : added,
		);
});

at("ungive").onclick = () => {
	const { holder, from, name, key: needs } = asked.dataset;
	dialog.close();
	sure(
		`Remove your ${from} key?`,
		needs === "optional"
			? `${name} still works, with a lower limit.`
			: `${name} won't work without it.`,
		"Remove",
		async () => {
			await api("DELETE", `keys/${holder}`);
			await change({
				keys: mine.keys.filter(({ service }) => service !== holder),
			});
			toast(`${from} key removed`);
		},
	);
};

export const needsKey = (item) =>
	item.dataset.key === "required" && !item.matches(".has");

export const give = (item, { held = "", after, already } = {}) => {
	if (!key)
		return enter(undefined, () =>
			held || !item.matches(".has") ? give(item, { held, after }) : already?.(),
		);
	asked = item;
	then = after;
	const { from, get, pair, covers, holder, key: needs } = item.dataset;
	const has = mine.keys.find(({ service }) => service === holder);
	const names = pair?.split("|") ?? ["API key"];
	const [picture, copy] = [item, dialog].map((one) =>
		one.querySelector(".icon"),
	);
	open();
	at("giving-title").textContent = has
		? `Your ${from} key`
		: `Add your ${from} key`;
	dialog.querySelector(".about p").textContent =
		needs === "optional"
			? "Optional, for a higher limit"
			: Number(covers) > 1
				? `It works for ${covers} APIs`
				: "Your browser encrypts it";
	copy.src = picture.src;
	first.querySelector("b").textContent = names[0];
	at("getting").href = get;
	at("getting").textContent = `Get one from ${from}`;
	second.hidden = !pair;
	second.querySelector("b").textContent = names[1] ?? "";
	at("ungive").hidden = !has;
	const [one, ...two] = pair ? held.split(":") : [held];
	for (const [index, value] of [one, two.join(":")].entries()) {
		inputs[index].type = "password";
		inputs[index].value = value;
	}
	inputs[0].placeholder = has
		? `Added ${day(has.added)}. Paste a new one`
		: "Paste it here";
};

export const drawKeys = (items) => {
	const held = new Set(mine.keys.map(({ service }) => service));
	for (const item of items) {
		const { holder, name } = item.dataset;
		if (!holder) continue;
		item.classList.toggle("has", held.has(holder));
		const label = held.has(holder) ? "Edit key" : "Add key";
		for (const button of all(".give", item)) {
			setLabel(button, label);
			button.ariaLabel = `${label} for ${name}`;
		}
	}
};
