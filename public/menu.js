import { backCloses } from "./back.js";
import { all } from "./tools.js";

for (const menu of all(".menu")) {
	const items = all("[role=menuitem]", menu);
	backCloses(menu);
	menu.addEventListener("toggle", ({ newState }) => {
		const open = newState === "open";
		const { bottom } = menu.getBoundingClientRect();
		menu.classList.toggle("above", open && bottom > innerHeight);
		if (open) items[0].focus({ focusVisible: false, preventScroll: true });
	});
	menu.onclick = ({ target }) => {
		if (target.closest("[role=menuitem]")) menu.hidePopover();
	};
	menu.onkeydown = (event) => {
		const at = items.indexOf(document.activeElement);
		const next = {
			ArrowDown: (at + 1) % items.length,
			ArrowUp: (at - 1 + items.length) % items.length,
			Home: 0,
			End: items.length - 1,
		}[event.key];
		if (event.key === "Tab") menu.hidePopover();
		if (next === undefined) return;
		event.preventDefault();
		items[next].focus();
	};
}
