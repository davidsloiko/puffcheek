import { closePopup, openPopup } from "./back.js";
import { all } from "./tools.js";

const touch = matchMedia("(pointer: coarse)");

for (const button of all(".info")) {
	const card = button.popoverTargetElement;
	let passing = false;
	button.onpointerenter = ({ pointerType }) => {
		if (pointerType !== "mouse" || card.matches(":popover-open")) return;
		passing = true;
		card.showPopover({ source: button });
	};
	button.onpointerleave = () => {
		if (passing) card.hidePopover();
		passing = false;
	};
	card.ontoggle = ({ newState }) => {
		if (newState === "closed") closePopup(card);
		else if (touch.matches)
			openPopup(card, () => {
				card.hidePopover();
				return true;
			});
	};
	button.onclick = (event) => {
		if (passing) event.preventDefault();
		passing = false;
	};
}

addEventListener(
	"keydown",
	(event) => {
		const card = document.querySelector("dialog .card:popover-open");
		if (event.key !== "Escape" || !card) return;
		event.preventDefault();
		card.hidePopover();
	},
	{ capture: true },
);
