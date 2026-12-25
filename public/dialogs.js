import { closePopup, openPopup } from "./back.js";
import { complain, copied, settle, shake, toast } from "./motion.js";
import { all, at, make, reason, setLabel } from "./tools.js";

const copyText = async (text) => {
	try {
		await navigator.clipboard.writeText(text);
	} catch {
		const area = make("textarea", text, "unseen");
		(document.querySelector("dialog[open]") ?? document.body).append(area);
		area.select();
		const worked = document.execCommand("copy");
		area.remove();
		if (!worked) throw new Error("Your browser didn't let us copy that");
	}
};

export const copyFrom = async (button, text, said) => {
	try {
		await copyText(text);
		copied(button);
		toast(said);
	} catch (error) {
		complain(reason(error));
	}
};

export const showSecret = (within, text, said, time = 900) => {
	const button = within.querySelector(".copy");
	void settle(within.querySelector(".key span"), text, time);
	button.onclick = () => copyFrom(button, text, said);
	button.focus();
};

const gone = (dialog) =>
	Promise.allSettled(dialog.getAnimations().map(({ finished }) => finished));

export const busy = async (button, run) => {
	if (button.disabled) return;
	button.disabled = true;
	const slow = setTimeout(() => button.setAttribute("aria-busy", true), 160);
	try {
		await run();
	} catch (error) {
		complain(reason(error));
	} finally {
		clearTimeout(slow);
		const dialog = button.closest("dialog");
		if (dialog && !dialog.open) await gone(dialog);
		button.removeAttribute("aria-busy");
		button.disabled = false;
	}
};

export const startForm = (form, run) => {
	const go = form.querySelector(".button:not([type=button])");
	const fields = all(".labelled", form);
	const say = (field, text) => {
		field.classList.toggle("bad", Boolean(text));
		field.querySelector(".wrong").textContent = text;
	};
	for (const field of fields)
		field.addEventListener("input", () => say(field, ""));
	form.onsubmit = (event) => {
		event.preventDefault();
		void busy(go, async () => {
			try {
				await run();
			} catch (error) {
				const field = fields[error.field];
				if (!field) throw error;
				say(field, error.message);
				shake(field.querySelector(".field, .tick"));
				field.querySelector("input, select").focus();
			}
		});
	};
	return () => {
		form.reset();
		for (const field of fields) say(field, "");
	};
};

const firstSeen = (found) => found.find((one) => one?.checkVisibility());

const keyboardIsUp = () =>
	visualViewport.scale <= 1 && innerHeight - visualViewport.height > 120;

export const startSheet = (dialog, clear) => {
	let opener;
	let since;
	let before;
	const typed = () =>
		all("input:not(.unseen), select", dialog)
			.map(({ value, checked }) => `${value} ${checked}`)
			.join("\n");
	const working = () => dialog.querySelector("button:disabled");
	const shut = () => {
		if (!working()) dialog.close();
	};
	const back = () => {
		if (working()) return false;
		if (keyboardIsUp()) {
			document.activeElement.blur();
			return false;
		}
		dialog.close();
		return true;
	};
	const hold = (event) => {
		if (event.ctrlKey || event.touches?.length > 1) return;
		const form = event.target.closest("form");
		if (!form || form.scrollHeight <= form.clientHeight) event.preventDefault();
	};
	for (const move of ["wheel", "touchmove"])
		dialog.addEventListener(move, hold, { passive: false });
	dialog.oncancel = (event) => {
		if (event.target !== dialog) return;
		event.preventDefault();
		back();
	};
	let pressed = false;
	const onToast = ({ clientX: x, clientY: y }) => {
		const bar = document.querySelector(".toast.up")?.getBoundingClientRect();
		return (
			bar && x > bar.left && x < bar.right && y > bar.top && y < bar.bottom
		);
	};
	dialog.onmousedown = (event) => {
		const late = performance.now() - since > 300;
		pressed = event.target === dialog && late && !onToast(event);
	};
	dialog.onclick = ({ target }) => {
		if (target !== dialog || !pressed) return;
		if (typed() === before) shut();
		else shake(firstSeen(all("form", dialog)));
	};
	dialog.addEventListener("close", () => {
		closePopup(dialog);
		void gone(dialog).then(() => {
			if (!dialog.open) clear();
		});
		if (opener.checkVisibility()) return opener.focus({ preventScroll: true });
		const line = opener.closest("[data-id]");
		const now =
			line && document.querySelector(`[data-id="${line.dataset.id}"]`);
		firstSeen([
			now && all("button", now)[all("button", line).indexOf(opener)],
			...all(".new-token, #add-passkey, header .in"),
		])?.focus({ preventScroll: true });
	});
	dialog.querySelector(".shut").onclick = shut;
	return () => {
		opener =
			document.querySelector("button:disabled") ?? document.activeElement;
		dialog.showModal();
		openPopup(dialog, back);
		since = performance.now();
		setTimeout(() => {
			before = typed();
		});
	};
};

export const startDialog = (id, run) => {
	const dialog = at(id);
	const form = dialog.firstElementChild;
	const clear = startForm(form, async () => {
		await run();
		dialog.close();
	});
	const open = startSheet(dialog, clear);
	return () => {
		clear();
		open();
		firstSeen(all("input:not(.unseen)", form))?.focus();
	};
};

let surely;
const openSure = startDialog("sure", () => surely());

export const sure = (title, text, label, run, { harmless = false } = {}) => {
	const dialog = at("sure");
	surely = run;
	dialog.querySelector("h2").textContent = title;
	dialog.querySelector("p").textContent = text;
	const go = dialog.querySelector(".choices .button");
	setLabel(go, label);
	go.classList.toggle("red", !harmless);
	go.classList.toggle("main", harmless);
	openSure();
	dialog.querySelector(".shut").focus();
};
