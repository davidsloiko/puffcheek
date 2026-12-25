import { glyph, make } from "./tools.js";

export const calm = matchMedia("(prefers-reduced-motion: reduce)");

const letters =
	"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-";
const settling = new WeakMap();

export const settle = (
	element,
	text,
	time = 700,
	put = (shown) => {
		element.textContent = shown;
	},
) => {
	const turn = {};
	settling.set(element, turn);
	if (calm.matches || !time) {
		put(text);
		return Promise.resolve();
	}
	const start = performance.now();
	return new Promise((done) => {
		const frame = (now) => {
			if (settling.get(element) !== turn) return done();
			const part = Math.min(1, Math.max(0, now - start) / time);
			const ready = Math.floor((1 - (1 - part) ** 2) * text.length);
			let shown = text.slice(0, ready);
			for (let index = ready; index < text.length; index++)
				shown += letters[Math.floor(Math.random() * letters.length)];
			put(shown);
			if (part < 1) requestAnimationFrame(frame);
			else done();
		};
		frame(start);
	});
};

const easing = "cubic-bezier(0.4, 0, 0.2, 1)";

export const resize = (box, change) => {
	const before = box.offsetHeight;
	change();
	const after = box.offsetHeight;
	if (!before || before === after || calm.matches) return;
	const height = [before, after].map((size) => `${size}px`);
	box.animate(
		{ height, overflow: ["clip", "clip"] },
		{ duration: 240, easing },
	);
};

const waiting = new WeakMap();

const showFor = (element, name, time) => {
	if (!element) return;
	clearTimeout(waiting.get(element));
	element.classList.add(name);
	waiting.set(
		element,
		setTimeout(() => element.classList.remove(name), time),
	);
};

export const copied = (element) => showFor(element, "done", 2000);

export const flash = (element) => showFor(element, "fresh", 1200);

export const shake = (element) => {
	if (calm.matches) return;
	element.animate(
		[0, -5, 4, -3, 2, 0].map((x) => ({ transform: `translateX(${x}px)` })),
		{ duration: 320, easing: "ease-out" },
	);
};

export const goTo = (top) => scrollTo({ top, behavior: "instant" });

export const steady = (change) => {
	const anchor = [
		...document.querySelectorAll(".hero, .api:not([hidden]), .page > *"),
	].find((one) => one.getBoundingClientRect().bottom > 0);
	const before = anchor?.getBoundingClientRect().top ?? 0;
	change();
	const moved = (anchor?.getBoundingClientRect().top ?? 0) - before;
	if (moved) goTo(scrollY + moved);
};

let bar;
let hiding;

const show = (text, { action, bad = false } = {}) => {
	if (!bar) {
		bar = make("div", [], "toast shape");
		bar.popover = "manual";
		bar.setAttribute("role", "status");
		document.body.append(bar);
	}
	const open = bar.matches(":popover-open");
	const up = open && bar.classList.contains("up");
	if (!open || document.querySelector("dialog[open]")) {
		if (open) bar.hidePopover();
		bar.showPopover({ source: document.activeElement });
	}
	const sign = make("i", glyph(bad ? "alert" : "check"), "sign");
	bar.classList.toggle("wrong-one", bad);
	bar.replaceChildren(sign, make("span", text));
	if (action) {
		const button = make("button", action.label, "link");
		button.type = "button";
		button.onclick = () => {
			bar.classList.remove("up");
			action.run();
		};
		bar.append(button);
	}
	bar.getBoundingClientRect();
	bar.classList.add("up");
	if (up && !calm.matches)
		bar.animate({ scale: [0.97, 1] }, { duration: 160, easing: "ease-out" });
	const time = action ? 20000 : 2400 + text.length * 40;
	const hide = () => {
		if (bar.matches(":hover, :focus-within")) hiding = setTimeout(hide, 2000);
		else bar.classList.remove("up");
	};
	clearTimeout(hiding);
	hiding = setTimeout(hide, time);
};

export const toast = (text, action) => show(text, { action });

export const complain = (text, action) => show(text, { action, bad: true });

export const toastNext = (text) => sessionStorage.setItem("toast", text);

export const toastWaiting = () => {
	const waited = sessionStorage.getItem("toast");
	sessionStorage.removeItem("toast");
	if (waited) toast(waited);
};
