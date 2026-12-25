import { complain, goTo, toastWaiting } from "./motion.js";
import { draw, key, known, load } from "./session.js";
import "./entry.js";
import "./info.js";
import "./menu.js";
import { arriveAtDoor } from "./entry.js";
import { all, at, reason, root } from "./tools.js";

for (const picks of all(".picks")) {
	const shows = all("dl", picks.closest(".flow"));
	const buttons = all("button", picks);
	for (const [place, button] of buttons.entries())
		button.onclick = () => {
			for (const [index, one] of buttons.entries()) {
				one.setAttribute("aria-pressed", index === place);
				shows[index].classList.toggle("away", index !== place);
				shows[index].inert = index !== place;
			}
		};
}

visualViewport?.addEventListener("resize", () => {
	const { height, scale } = visualViewport;
	const covered = scale > 1 ? 0 : Math.max(0, innerHeight - Math.round(height));
	root.style.setProperty("--covered", `${covered}px`);
});

const list = at("list") && (await import("./list.js"));
const account = at("account") && (await import("./account.js"));
list?.startList();
account?.startAccount();

for (const type of ["pointerdown", "keydown"])
	addEventListener(
		type,
		() => root.toggleAttribute("data-pointer", type === "pointerdown"),
		{ capture: true, passive: true },
	);

let was = history.state;

const remember = () => {
	const popup = history.state?.popup;
	const state = { top: Math.round(scrollY), ...list?.stateNow(), popup };
	const next = state.top || state.view || popup ? state : null;
	if (JSON.stringify(next) !== JSON.stringify(history.state))
		history.replaceState(next, "");
};
let waiting;
for (const type of ["scroll", "click", "input", "popstate"])
	addEventListener(
		type,
		({ target }) => {
			clearTimeout(waiting);
			waiting = setTimeout(remember, 350);
			if (type === "click" && target.closest("a")) remember();
		},
		{ capture: true, passive: true },
	);

const restore = () => {
	if (!list?.arriveAtList(was) && was?.top) goTo(was.top);
	was = undefined;
};

const start = async () => {
	const before = key;
	const cached = known;
	const loading = key ? load() : undefined;
	loading?.catch(() => {});
	try {
		if (cached) await draw();
		else if (account) await loading;
	} catch (error) {
		if (cached) await loading.catch(() => {});
		else
			account?.accountFailed(error, async () => {
				await load();
				account.accountLoaded();
			});
	}
	if (before && !key) return;
	restore();
	dispatchEvent(new Event("ready"));
	arriveAtDoor(list?.pick);
	toastWaiting();
	try {
		await loading;
		if (known) account?.accountLoaded();
	} catch (error) {
		if (!account || cached)
			complain(reason(error), { label: "Try again", run: start });
	}
	for (const image of all('img[loading="lazy"]')) image.loading = "eager";
};
void start();
