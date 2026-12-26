import { readToken } from "./agents.js";
import { busy, copyFrom } from "./dialogs.js";
import { fold, holdPage } from "./fold.js";
import { give, makeOne, needsKey } from "./keys.js";
import { shake, toast } from "./motion.js";
import { dollar, money } from "./prices.js";
import { mine } from "./session.js";
import { brand, keyVariable, make, root } from "./tools.js";

const ours = CSS.highlights && new Highlight();
if (ours) CSS.highlights.set("ours", ours);

const startEditor = (sheet, front, original, body) => {
	const [address, extra] = ["address", "extra"].map((name) =>
		sheet.querySelector(`.${name}`),
	);
	const undo = sheet.querySelector(".undo");
	const typed = () => address.textContent.replace(/\s+/g, "");
	const call = () =>
		typed()
			.replace(front, "")
			.replace(/^https?:\/\//, "")
			.replace(front.replace(/^https?:\/\//, ""), "");
	let marked;
	const show = () => {
		undo.hidden = call() === original && extra.textContent === body;
		if (marked) ours.delete(marked);
		const text = address.firstChild;
		if (!ours || !text?.data?.startsWith(front)) return;
		marked = new Range();
		marked.setStart(text, 0);
		marked.setEnd(text, front.length);
		ours.add(marked);
	};
	const put = (text) => {
		address.textContent = front + text;
		show();
	};
	sheet.oninput = show;
	sheet.onclick = ({ target }) => {
		if (target === sheet) address.focus();
	};
	address.onkeydown = (event) => {
		if (event.key !== "Enter") return;
		event.preventDefault();
		address.closest("form").requestSubmit();
	};
	undo.onclick = () => {
		extra.textContent = body;
		put(original);
		address.focus();
	};
	extra.hidden = !body;
	extra.textContent = body;
	put(original);
	return {
		address,
		read: () => {
			put(call());
			return { call: call(), body: extra.textContent || undefined };
		},
	};
};

const curlOf = ({ accept, key: needs }, front, { call, body }) =>
	[
		`curl "${front}${call.replace(/["$`\\]/g, "\\$&")}"`,
		needs && `-H "Authorization: Bearer $${keyVariable}"`,
		accept && `-H "Accept: ${accept}"`,
		body &&
			`-H "Content-Type: application/json" -d '${body.replaceAll("'", "'\\''")}'`,
	]
		.filter(Boolean)
		.join(" \\\n  ");

const most = 2000000;

const readSome = async (response) => {
	const reader = response.body?.getReader();
	const parts = [];
	let size = 0;
	while (reader && size < most) {
		const { done, value } = await reader.read();
		if (done) break;
		parts.push(value);
		size += value.length;
	}
	void reader?.cancel();
	return { text: await new Blob(parts).text(), cut: size >= most };
};

const indented = (text) => {
	try {
		return JSON.stringify(JSON.parse(text), null, 2);
	} catch {
		return text.trim();
	}
};

const inPages = (text, size = 100) => {
	const lines = text.split("\n");
	const pages = [];
	for (let start = 0; start < lines.length; start += size) {
		const part = lines.slice(start, start + size);
		const page = make("div", part.join("\n"));
		page.style.containIntrinsicHeight = `auto ${part.length * 1.5}em`;
		pages.push(page);
	}
	return pages;
};

const startAnswer = (answer) => {
	const [head, text] = answer.children;
	const topOf = (box) => box.getBoundingClientRect().top;
	const turn = (opening) => {
		const skipped = opening ? 0 : Math.round(topOf(head) - topOf(answer) - 1);
		answer.classList.toggle("open", opening);
		head.setAttribute("aria-expanded", opening);
		fold(text, opening, { skipped });
	};
	head.onclick = () => turn(!answer.matches(".open"));

	return (said, shown) => {
		holdPage();
		head.firstElementChild.textContent = said;
		text.replaceChildren(...inPages(shown || "The answer was empty."));
		if (answer.hidden) {
			answer.classList.add("open");
			fold(answer, true);
		} else if (!answer.matches(".open")) turn(true);
	};
};

const send = async ({ id, dataset }, sent) => {
	const token = dataset.key && mine.tokens.at(-1);
	const headers = token
		? { Authorization: `Bearer ${(await readToken(token)).key}` }
		: {};
	try {
		const response = await fetch(`/api/try/${id}`, {
			method: "POST",
			signal: AbortSignal.timeout(20000),
			headers,
			body: JSON.stringify(sent),
		});
		const { text, cut } = await readSome(response);
		return { response, text: indented(text), cut };
	} catch ({ name }) {
		throw new Error(
			name === "TimeoutError"
				? `${dataset.name} took too long. Try again.`
				: "You seem to be offline. Try again.",
		);
	}
};

export const startCall = (item, panel) => {
	const { dataset } = item;
	const { name, call, docs, body = "" } = dataset;
	const front = `${root.dataset.front}/`;
	const find = (selector) => panel.querySelector(selector);
	const [form, answer, copy] = ["form", ".answer", ".copy"].map(find);
	const { address, read } = startEditor(find(".sheet"), front, call, body);
	const show = startAnswer(answer);

	const attempt = async () => {
		if (needsKey(item)) return give(dataset.holder, { item });
		if (dataset.key === "required" && !mine.tokens.length)
			return toast(`Make a ${brand} key first`, makeOne);
		const sent = read();
		if (!sent.call) {
			shake(address.closest(".sheet"));
			return address.focus();
		}
		const start = performance.now();
		const { response, text, cut } = await send(item, sent);
		const seconds = Math.max(0.1, (performance.now() - start) / 1000);
		const cost = Number(response.headers.get(`${brand}-Cost`));
		const paid = cost ? ` for ${money(cost * dollar, 6)}` : "";
		const said = response.ok
			? `${name} answered in ${seconds.toFixed(1)} s${paid}`
			: `${name} answered with error ${response.status}`;
		answer.classList.toggle("bad", !response.ok);
		show(cut ? `${said}. This is the first 2 MB` : said, text);
	};

	form.onsubmit = (event) => {
		event.preventDefault();
		void busy(find(".try"), attempt);
	};
	copy.ariaLabel = `Copy the ${name} call`;
	copy.onclick = () =>
		copyFrom(copy, curlOf(dataset, front, read()), "Call copied");
	find(".docs").href = docs;
	find(".docs").ariaLabel = `${name} docs`;
};
