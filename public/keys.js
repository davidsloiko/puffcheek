import { newToken } from "./agents.js";
import { busy, startDialog, sure } from "./dialogs.js";
import { enter } from "./entry.js";
import { complain, flash, resize, settle, toast } from "./motion.js";
import {
	dollar,
	freePerDay,
	fullCents,
	microsIn,
	money,
	mostPerCall,
	prices,
	shareCaps,
	short,
	within,
} from "./prices.js";
import { api, change, key, load, mine, seal, vaultNow } from "./session.js";
import {
	all,
	at,
	brand,
	checkKey,
	day,
	fail,
	reason,
	setLabel,
} from "./tools.js";
import { keyLabel, pack, partOf } from "./vault.js";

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

export const holderOf = (id) =>
	at("holders").content.querySelector(`[data-id="${id}"]`).dataset;
const find = (list, id) => list?.find(({ service }) => service === id);
const without = (list, id) => list?.filter(({ service }) => service !== id);
const isReady = (id) => Boolean(find(mine.keys, id) ?? find(mine.borrows, id));
const isLending = () => mine.shares?.some(({ refused }) => !refused);

export const makeOne = {
	label: "Make one",
	run: () => newToken().catch((error) => complain(reason(error))),
};

const units = { dollar: "$1 of use", credit: "credit", call: "call" };

const dialog = at("giving");
const form = dialog.firstElementChild;
const part = (selector) => form.querySelector(selector);
const { one, two, lend, price, cap, agree, most, whose } = form.elements;
const boxOf = (input) => input.closest(".labelled");
const fields = all(".labelled", form);
const [save, remove] = all(".choices button", form);
let asked;
let then;
let lit;

const amountIn = (input, range, digits) => {
	const micros = microsIn(input.value, digits);
	if (within(micros, range)) return micros;
	const { least, most } = range;
	throw fail(`${short(least)} to ${short(most)}`, fields.indexOf(boxOf(input)));
};

const priceIn = (input, priced) =>
	priced === "free" ? 0 : amountIn(input, prices[priced], 6);

const showMine = ({ id, name, priced }) => {
	const share = find(mine.shares, id);
	const offer = find(mine.offered, id);
	const want = find(mine.wanted, id);
	const isFree = priced === "free";
	part(".get").hidden = Boolean(find(mine.keys, id));
	part(".lending").hidden = !priced || !mine.shares;
	part(".lent").hidden = !lend.checked;
	part(".pair").hidden = isFree;
	boxOf(price).querySelector("b").textContent = `Price per ${units[priced]}`;
	const going = [
		offer && `Others ask ${money(offer.price, 6)}.`,
		want && `People pay up to ${money(want.most, 6)}.`,
	].filter(Boolean);
	part(".going").hidden = isFree || !going.length;
	part(".going").textContent = going.join(" ");
	boxOf(agree).hidden = Boolean(share);
	part(".agree .tick + span").textContent =
		`This key is mine. If ${name} blocks it, that's my risk.`;
};

const showTheirs = ({ id, priced, calls }) => {
	const offer = find(mine.offered, id);
	const funds = mine.credits?.micros ?? 0;
	const isFree = priced === "free";
	const price = isLending()
		? "It's free."
		: "It's free, if you let others use one of your keys too.";
	part(".deal").textContent = [
		!offer && "Nobody lends one yet. Your calls work as soon as someone does.",
		isFree
			? price
			: offer &&
				`${offer.keys === 1 ? "One person lends" : `${offer.keys} people lend`} one. The lowest price is ${money(offer.price, 6)}.`,
		"The key's owner may see your requests.",
	]
		.filter(Boolean)
		.join(" ");
	at("about-borrow").textContent = [
		isFree
			? `You can make ${freePerDay} calls a day.`
			: `You pay for what a call uses, and at most ${money(mostPerCall)} for one. Failed calls are free, unless the API charges for them. The cheapest key is used first.`,
		`It works for: ${calls}.`,
	].join(" ");
	boxOf(most).hidden = isFree;
	boxOf(most).querySelector("b").textContent =
		`Most you pay per ${units[priced]}`;
	boxOf(most).nextElementSibling.hidden = isFree;
	part(".funds").textContent = fullCents(funds);
	part(".theirs .link").hidden = funds >= mostPerCall;
};

const show = () => {
	const { id, name, priced, required, covers, risk } = asked;
	const own = find(mine.keys, id);
	const borrowed = find(mine.borrows, id);
	const theirs = whose.value === "theirs";
	const about = [
		covers && `Works for ${covers} APIs.`,
		!required && "Optional, for a higher limit.",
		risk,
	].filter(Boolean);
	at("giving-title").textContent = theirs
		? `${name} key`
		: `${own ? "Your" : "Add your"} ${name} key`;
	part(".risk").hidden = theirs;
	part(".risk").textContent = about.join(" ") || "Your browser encrypts it.";
	part(".segments").hidden = Boolean(own) || !priced || !mine.shares;
	part(".mine").hidden = theirs;
	part(".theirs").hidden = !theirs;
	showMine(asked);
	showTheirs(asked);
	setLabel(save, theirs && !borrowed ? "Use it" : "Save");
	save.hidden = Boolean(theirs && borrowed && priced === "free");
	setLabel(
		remove,
		theirs ? "Stop using it" : "Remove",
		theirs ? "close" : "trash",
	);
	remove.hidden = !(theirs ? borrowed : own);
};

const borrow = async ({ id, name, priced }) => {
	const before = find(mine.borrows, id);
	const top = priceIn(most, priced);
	if (priced === "free" && !isLending())
		throw new Error("Let others use one of your keys first");
	await api("PUT", `borrows/${id}`, { most: top });
	await change({
		borrows: [...without(mine.borrows, id), { service: id, most: top }],
	});
	if (before) return `${name} price saved`;
	return find(mine.offered, id)
		? `You can use someone else's ${name} key now`
		: `You're waiting for someone's ${name} key`;
};

const putKey = async (id, used, given) => {
	const sealed = await seal(keyLabel(id), given.join(":"));
	const scrambled = used.map((input, index) => {
		input.type = "text";
		return settle(input, sealed.slice(index * 9, 60), 560, (shown) => {
			input.value = shown;
		});
	});
	await Promise.all([api("PUT", `keys/${id}`, { sealed }), ...scrambled]);
	await change({
		keys: [...without(mine.keys, id), { service: id, added: Date.now() }],
		shares: without(mine.shares, id) ?? null,
		borrows: without(mine.borrows, id),
	});
};

const putShare = async (id, terms) => {
	const part = pack(await partOf(await vaultNow(), keyLabel(id)));
	await api("PUT", `shares/${id}`, { part, ...terms }).catch((error) => {
		throw error.status === 400 ? fail(error.message) : error;
	});
	await load();
};

const termsNow = (priced) => ({
	cap: priced === "free" ? null : amountIn(cap, shareCaps),
	price: priceIn(price, priced),
});

const keep = async ({ id, name, pair, covers, priced }) => {
	const used = pair ? [one, two] : [one];
	const given = used.map(({ value }) => value.trim());
	const share = find(mine.shares, id);
	const typed = !find(mine.keys, id) || given.some(Boolean);
	if (typed) given.forEach(checkKey);
	const terms = lend.checked ? termsNow(priced) : undefined;
	if (terms && !share && !agree.checked)
		throw fail("Tick the box first", fields.indexOf(boxOf(agree)));
	const isSame = (now) =>
		now && !now.refused && now.cap === terms.cap && now.price === terms.price;
	try {
		if (typed) await putKey(id, used, given);
		const now = find(mine.shares, id);
		if (terms && !isSame(now)) await putShare(id, terms);
		else if (!terms && now) {
			await api("DELETE", `shares/${id}`);
			await change({ shares: without(mine.shares, id) });
		}
	} catch (error) {
		for (const [index, input] of used.entries()) {
			input.type = "password";
			input.value = given[index];
		}
		throw error;
	}
	if (typed && terms) return `${name} key added, and others can use it`;
	if (typed)
		return `${name} key added${covers ? `. It works for ${covers} APIs` : ""}`;
	if (terms && !share) return `Others can use your ${name} key now`;
	if (share && !terms) return `Only you can use your ${name} key now`;
	return terms && !isSame(share) ? `${name} key saved` : undefined;
};

const open = startDialog("giving", async () => {
	const after = then;
	const said = await (whose.value === "theirs" ? borrow(asked) : keep(asked));
	after?.();
	flash(lit ?? document.querySelector(`[data-id="key ${asked.id}"]`));
	if (!said) return;
	if (mine.tokens.length) toast(said);
	else toast(`${said}. You need a ${brand} key too.`, makeOne);
});

remove.onclick = () => {
	const { id, name, required } = asked;
	if (whose.value === "theirs")
		return busy(remove, async () => {
			await api("DELETE", `borrows/${id}`);
			await change({ borrows: without(mine.borrows, id) });
			dialog.close();
			toast(`You stopped using someone else's ${name} key`);
		});
	dialog.close();
	sure(
		`Remove your ${name} key?`,
		[
			required
				? "Calls that need it stop working."
				: "Calls get a lower limit.",
			find(mine.shares, id) && "Others can't use it anymore.",
		]
			.filter(Boolean)
			.join(" "),
		"Remove",
		async () => {
			await api("DELETE", `keys/${id}`);
			await change({
				keys: without(mine.keys, id),
				shares: without(mine.shares, id) ?? null,
			});
			toast(`${name} key removed`);
		},
	);
};

for (const input of [lend, ...whose])
	input.addEventListener("change", () => resize(dialog, show));

export const needsKey = (item) =>
	item.dataset.key === "required" && !item.matches(".has");

export const give = (id, { item, held = "", after, already } = {}) => {
	if (!key)
		return enter(undefined, () =>
			held || !isReady(id) ? give(id, { item, held, after }) : already?.(),
		);
	asked = holderOf(id);
	then = after;
	lit = item;
	const { name, icon, get, pair, priced } = asked;
	const own = find(mine.keys, id);
	const share = find(mine.shares, id);
	const borrowed = find(mine.borrows, id);
	const names = pair?.split("|") ?? ["API key"];
	const plain = (micros) => short(micros).slice(1);
	open();
	whose.value = borrowed && !held ? "theirs" : "mine";
	part(".icon").src = item?.querySelector(".icon").src ?? `/logos/${icon}.webp`;
	boxOf(one).querySelector("b").textContent = names[0];
	boxOf(two).querySelector("b").textContent = names[1] ?? "";
	boxOf(two).hidden = !pair;
	part(".get a").href = get;
	part(".get a").textContent = `Get one from ${name}`;
	const [start, ...rest] = pair ? held.split(":") : [held];
	for (const [input, value] of [
		[one, start],
		[two, rest.join(":")],
	]) {
		input.type = "password";
		input.value = value;
	}
	one.placeholder = own
		? `Added ${day(own.added)}. Paste a new one`
		: "Paste it here";
	lend.checked = Boolean(share);
	const usual = priced === "dollar" ? dollar : undefined;
	const low = find(mine.offered, id)?.price;
	const ask = share?.price ?? low ?? find(mine.wanted, id)?.most ?? usual;
	const pay = borrowed?.most ?? low ?? usual;
	if (ask) price.value = plain(ask);
	if (pay) most.value = plain(pay);
	if (share?.cap) cap.value = plain(share.cap);
	show();
};

export const drawKeys = (items) => {
	for (const item of items) {
		const { holder, name } = item.dataset;
		if (!holder) continue;
		const ready = isReady(holder);
		item.classList.toggle("has", ready);
		const label = ready ? "Edit key" : "Add key";
		for (const button of all(".give", item)) {
			setLabel(button, label);
			button.ariaLabel = `${label} for ${name}`;
		}
	}
};
