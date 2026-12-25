const shown = new Map();
let going = false;

const held = () => Boolean(history.state?.popup);

const settle = () => {
	if (going) return;
	if (shown.size && !held())
		history.pushState({ ...history.state, popup: true }, "");
	if (shown.size || !held()) return;
	going = true;
	history.back();
};

export const openPopup = (popup, close) => {
	shown.set(popup, close);
	settle();
};

export const closePopup = (popup) => {
	shown.delete(popup);
	settle();
};

export const leaveTo = (address) => {
	going = true;
	location.replace(address);
};

addEventListener("popstate", () => {
	if (!going && !held()) {
		const [popup, close] = [...shown].at(-1) ?? [];
		if (close?.()) shown.delete(popup);
	}
	going = false;
	settle();
});

addEventListener("pageshow", ({ persisted }) => {
	if (persisted) going = false;
	settle();
});

const touch = matchMedia("(pointer: coarse)");

export const backCloses = (popover) =>
	popover.addEventListener("toggle", ({ newState }) => {
		if (newState === "closed") closePopup(popover);
		else if (touch.matches)
			openPopup(popover, () => {
				popover.hidePopover();
				return true;
			});
	});
