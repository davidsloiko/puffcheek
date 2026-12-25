import { copySetup, newToken } from "./agents.js";
import { startCall } from "./calls.js";
import { busy } from "./dialogs.js";
import { enter } from "./entry.js";
import { fold } from "./fold.js";
import { drawKeys, give, likelyFor, looksLikeKey, needsKey } from "./keys.js";
import { drawMarks, noteOf, star, startMarks } from "./marks.js";
import { calm, complain, goTo } from "./motion.js";
import { key, known, watch } from "./session.js";
import { all, at, copyOf, ours } from "./tools.js";

const list = at("list");
const items = all(".api", list);

let filled = false;
const draw = async () => {
	drawKeys(items);
	await drawMarks(items);
	if (!known || filled) return;
	filled = true;
	update();
};

const panelOf = (item) => {
	const panel = copyOf("panel");
	item.append(panel);
	startMarks(item, panel);
	startCall(item, panel);
	return panel;
};

const open = (item, wanted = !item.matches(".open"), still = false) => {
	if (wanted === item.matches(".open")) return;
	item.querySelector(".cover").setAttribute("aria-expanded", wanted);
	const panel = item.querySelector(".more") ?? panelOf(item);
	item.classList.toggle("open", wanted);
	fold(panel, wanted, { still });
};

const field = at("search");
const choice = at("choice");
const views = document.querySelector(".views");
const pill = views.querySelector(".pill");
const buttons = all("button", views);
const place = at("apis");
const none = at("none");
const words = new Map(
	items.map((item) => {
		const name = item.dataset.name.toLowerCase();
		return [item, { name, about: `${name} ${item.dataset.find}` }];
	}),
);
let view = "all";
let held = "";
let ranked = false;
let cameFrom;

const arrange = (shown, sorted, said = "") => {
	const visible = new Set(shown);
	for (const item of items) item.hidden = !visible.has(item);
	at("said").textContent = said;
	at("said").hidden = !said;
	if (sorted) list.append(...shown);
	else if (ranked) list.append(...items);
	ranked = sorted;
};

const matching = (text) => {
	const wanted = text.toLowerCase().split(/\s+/).filter(Boolean);
	const score = (item) => {
		const { name, about } = words.get(item);
		const note = noteOf(item.id).toLowerCase();
		let total = 0;
		for (const word of wanted) {
			if (name.startsWith(word)) total += 60;
			else if (name.includes(word)) total += 40;
			else if (note.includes(word)) total += 20;
			else if (about.includes(` ${word}`)) total += 10;
			else if (about.includes(word)) total += 2;
			else return 0;
		}
		return total;
	};
	return items
		.map((item) => [score(item), item])
		.filter(([total]) => total)
		.sort(([one], [two]) => two - one)
		.map(([, item]) => item);
};

const taking = () => {
	const likely = likelyFor(held);
	const rank = ({ id }) =>
		likely.includes(id) ? likely.indexOf(id) : likely.length;
	return items
		.filter(({ dataset }) => dataset.holder)
		.sort((one, two) => rank(one) - rank(two));
};

const markView = (still = false) => {
	const now =
		field.value.trim() || held
			? undefined
			: buttons.find(({ dataset }) => dataset.view === view);
	for (const button of buttons)
		button.setAttribute("aria-pressed", button === now);
	choice.value = view;
	if (still || !pill.classList.contains("on")) pill.style.transition = "none";
	pill.classList.toggle("on", Boolean(now));
	if (now) pill.style.translate = `0 ${now.offsetTop}px`;
	pill.getBoundingClientRect();
	pill.style.transition = "";
};

const inView = {
	all: () => true,
	stars: (item) => item.matches(".has-star"),
	keys: (item) => item.matches(".has"),
};

const nothing = (id) => {
	none.replaceChildren(copyOf(`empty-${id}`));
	none.hidden = false;
	return none;
};

const update = () => {
	const text = field.value.trim();
	const busyNow = Boolean(text || held);
	none.hidden = true;
	list.classList.toggle("choosing", Boolean(held));
	field.hidden = Boolean(held);
	at("held").hidden = !held;
	at("held").textContent = `Ends in ${held.slice(-4)}`;
	at("clear").hidden = !(field.value || held);
	choice.parentElement.hidden = busyNow;
	if (held) arrange(taking(), true, "Which API is it for?");
	else if (text) {
		const found = matching(text);
		arrange(found, true);
		if (!found.length) {
			const cut = text.length > 40 ? `${text.slice(0, 40)}…` : text;
			const said = nothing("search");
			said.querySelector("h2").textContent = `No results for “${cut}”`;
			said.querySelector("a").href += encodeURIComponent(text);
		}
	} else {
		const fits = inView[view] ?? (({ dataset }) => dataset.category === view);
		const shown = items.filter(fits);
		arrange(shown, false);
		if (!shown.length) nothing(view);
	}
	markView();
};

const topOfList = () => {
	const phone = getComputedStyle(choice.parentElement).display !== "none";
	const { top } = place.getBoundingClientRect();
	return Math.round(top + scrollY) + (phone ? 0 : 4);
};

const toTop = () => {
	const top = topOfList();
	if (scrollY > top) goTo(top);
};

const go = (wanted) => {
	const same = wanted === view && !field.value && !held;
	view = wanted;
	held = "";
	field.value = "";
	cameFrom = undefined;
	if (same) return;
	update();
	toTop();
};

const hold = (text) => {
	cameFrom ??= scrollY;
	held = text;
	field.value = "";
	update();
	toTop();
};

const clearSearch = () => {
	held = "";
	field.value = "";
	update();
	if (cameFrom !== undefined) goTo(cameFrom);
	cameFrom = undefined;
};

const reveal = (item, smooth = false) => {
	if (item.hidden) go("all");
	open(item, true, true);
	item.scrollIntoView({
		behavior: smooth && !calm.matches ? "smooth" : "instant",
		block: smooth ? "start" : "center",
	});
	item.querySelector(".cover").focus({ preventScroll: true });
};

export const pick = (id) => {
	const item = items.find((one) => one.id === id);
	if (!item) return;
	reveal(item);
	if (key && needsKey(item)) give(item.dataset.holder, { item });
};

const step = (from, by) => {
	const covers = all(".api:not([hidden]) .cover", list);
	const next = covers[covers.indexOf(from) + by];
	if (next) next.focus();
	else if (by < 0) field.focus();
};

field.oninput = () => {
	const text = field.value.trim();
	const problem = ours(text);
	if (problem) {
		field.value = "";
		complain(`${problem}. Paste a key from an API here.`);
	} else if (looksLikeKey(text) && !matching(text).length) return hold(text);
	if (!field.value) return clearSearch();
	cameFrom ??= scrollY;
	update();
	toTop();
};
at("clear").onclick = () => {
	clearSearch();
	field.focus({ preventScroll: true });
};
views.onclick = ({ target }) => {
	const button = target.closest("button");
	if (button) go(button.dataset.view);
};
choice.onchange = () => go(choice.value);
none.onclick = ({ target }) => {
	if (target.closest("[data-all]")) go("all");
};
list.onpointerdown = ({ target }) => {
	const item = target.closest(".cover")?.closest(".api");
	if (item && !item.querySelector(".more")) panelOf(item);
};
list.onclick = (event) => {
	const item = event.target.closest(".api");
	if (!item) return;
	if (event.target.closest(".star")) return star(item);
	if (event.target.closest(".give"))
		return give(item.dataset.holder, {
			item,
			already: () => open(item, true),
		});
	if (!event.target.closest(".cover")) return;
	if (event.metaKey || event.ctrlKey) return;
	event.preventDefault();
	if (!held) return open(item);
	give(item.dataset.holder, {
		item,
		held,
		after: () => {
			cameFrom = undefined;
			clearSearch();
			reveal(item);
		},
	});
};
at("setup").onclick = () => copySetup(at("setup"));
at("setup-key").onclick = () =>
	key ? busy(at("setup"), newToken) : enter(undefined, newToken);
document.querySelector(".hero [href='#apis']").onclick = (event) => {
	event.preventDefault();
	scrollTo({
		top: topOfList(),
		behavior: calm.matches ? "instant" : "smooth",
	});
};
for (const tile of all(".wall a"))
	tile.onclick = (event) => {
		event.preventDefault();
		reveal(at(tile.hash.slice(1)), true);
	};
addEventListener("keydown", (event) => {
	const { target } = event;
	if (event.metaKey || event.ctrlKey || event.altKey) return;
	if (document.querySelector("dialog[open]")) return;
	if (event.key === "/" && !target.closest("input, textarea, select")) {
		event.preventDefault();
		field.focus();
		field.select();
	} else if (event.key === "Escape" && (target === field || held)) {
		clearSearch();
		field.focus({ preventScroll: true });
	} else if (event.key === "Enter" && target === field) {
		const [first] = all(".api:not([hidden])", list);
		if (first && field.value) open(first);
	} else if (event.key === "ArrowDown" && target === field) {
		event.preventDefault();
		step(undefined, 1);
	} else if (/^Arrow(Up|Down)$/.test(event.key) && target.matches(".cover")) {
		event.preventDefault();
		step(target, event.key === "ArrowDown" ? 1 : -1);
	}
});

const arrive = () => {
	const id = location.hash.slice(1);
	if (!items.some((item) => item.id === id)) return false;
	history.replaceState(null, "", location.pathname);
	pick(id);
	return true;
};
addEventListener("hashchange", arrive);

export const stateNow = () => {
	const open = items.filter((item) => item.matches(".open"));
	const text = field.value;
	if (view === "all" && !text && !open.length) return undefined;
	return { view, text, open: open.map(({ id }) => id) };
};

const restore = ({ view: was, text, open: opened }) => {
	const offered = buttons.find(({ dataset }) => dataset.view === was);
	view = offered && (key || !offered.matches(".in")) ? was : "all";
	field.value = text;
	update();
	for (const item of items)
		if (opened.includes(item.id)) open(item, true, true);
};

const loadLogos = ([{ isIntersecting }], observer) => {
	if (!isIntersecting) return;
	observer.disconnect();
	for (const logo of all('[loading="lazy"]', list)) {
		logo.fetchPriority = "low";
		logo.loading = "eager";
	}
};

export const startList = () => {
	watch(draw);
	new IntersectionObserver(loadLogos).observe(list);
	new ResizeObserver(() => markView(true)).observe(views);
};

export const arriveAtList = (state) => {
	if (arrive()) return true;
	if (state?.view) restore(state);
	else markView(true);
	return false;
};
