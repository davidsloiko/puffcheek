import { complain, copied, toast } from "./motion.js";
import { api, change, key, known, mine, seal, unseal } from "./session.js";
import { grow, reason } from "./tools.js";

const notes = new Map();
const parts = new Map();

export const noteOf = (id) => notes.get(id) ?? "";

const drafts = new Map(
	Object.entries(JSON.parse(localStorage.getItem("drafts") ?? "{}")),
);
const draft = (id, text) => {
	if (!key) return;
	if (text === undefined) drafts.delete(id);
	else drafts.set(id, text);
	localStorage.setItem("drafts", JSON.stringify(Object.fromEntries(drafts)));
};

let last = Promise.resolve();
const save = (id, next) => {
	last = last
		.catch(() => {})
		.then(async () => {
			const part = await next();
			await api("PUT", `marks/${id}`, part, { last: true });
			const now = mine.marks.find(({ service }) => service === id);
			const others = mine.marks.filter(({ service }) => service !== id);
			const mark = { service: id, star: false, note: null, ...now, ...part };
			await change({ marks: [...others, mark] });
		});
	return last;
};

const saveNote = async (id, text) => {
	if (!key || text === noteOf(id)) return draft(id);
	const before = noteOf(id);
	notes.set(id, text);
	const { area, saved } = parts.get(id) ?? {};
	try {
		await save(id, async () => ({
			note: text ? await seal(`note for ${id}`, text) : null,
		}));
		if ((area?.value.trim() ?? text) === text) draft(id);
		copied(saved);
	} catch (error) {
		notes.set(id, before);
		complain(`Your note isn't saved. ${reason(error)}`);
	}
};

const showStar = (item, on) => {
	item.classList.toggle("has-star", on);
	const button = item.querySelector(".star");
	button.setAttribute("aria-pressed", on);
	button.title = on ? "Remove from favorites" : "Add to favorites";
};

export const star = async (item) => {
	const on = !item.matches(".has-star");
	showStar(item, on);
	try {
		await save(item.id, () => ({ star: on }));
		const { name } = item.dataset;
		toast(`${name} ${on ? "added to" : "removed from"} favorites`);
	} catch (error) {
		showStar(item, !on);
		complain(reason(error));
	}
};

export const startMarks = (item, panel) => {
	const { id, dataset } = item;
	const area = panel.querySelector(".notes textarea");
	parts.set(id, { area, saved: panel.querySelector(".saved") });

	let waiting;
	const finish = () => {
		clearTimeout(waiting);
		if (key) void saveNote(id, area.value.trim());
	};
	area.readOnly = !known;
	area.ariaLabel = `Your note on ${dataset.name}`;
	area.value = drafts.get(id) ?? noteOf(id);
	area.oninput = () => {
		grow(area);
		draft(id, area.value);
		clearTimeout(waiting);
		waiting = setTimeout(finish, 900);
	};
	area.onblur = finish;
};

export const drawMarks = async (items) => {
	const { marks } = mine;
	const texts = await Promise.all(
		marks.map(async ({ service, note }) => [
			service,
			note ? await unseal(`note for ${service}`, note) : "",
		]),
	);
	if (marks !== mine.marks) return;
	notes.clear();
	for (const [id, text] of texts) notes.set(id, text);
	const starred = new Set(
		marks.filter(({ star }) => star).map(({ service }) => service),
	);
	for (const item of items) {
		const text = noteOf(item.id);
		item.classList.toggle("has-note", Boolean(text));
		showStar(item, starred.has(item.id));
		const { area } = parts.get(item.id) ?? {};
		if (!area) continue;
		area.readOnly = !known;
		if (document.activeElement === area || drafts.has(item.id)) continue;
		area.value = text;
		grow(area);
	}
	if (!key) return;
	for (const [id, text] of drafts)
		if (document.activeElement !== parts.get(id)?.area)
			void saveNote(id, text.trim());
};
