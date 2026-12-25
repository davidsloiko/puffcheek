import { calm, goTo } from "./motion.js";
import { all, at, grow, root } from "./tools.js";

const place = at("apis");
const heightOf = (box) => box.getBoundingClientRect().height;

const fit = (within) => {
	for (const area of all("textarea", within)) grow(area);
};
addEventListener("resize", () => fit(document));

let floor = 0;

const setFloor = (height) => {
	floor = height;
	place.style.setProperty("--floor", `${height}px`);
};

const needed = () =>
	Math.ceil(heightOf(place) + scrollY + innerHeight - root.scrollHeight);

export const holdPage = () => setFloor(needed());

addEventListener(
	"scroll",
	() => {
		if (floor) setFloor(Math.max(0, Math.min(floor, needed())));
	},
	{ passive: true },
);

let moving;

const roll = (part, opening, far, skipped) => {
	const { top } = part.getBoundingClientRect();
	const seen = Math.min(far, Math.max(0, innerHeight - top));
	const [closed, open] = [far, far - seen].map((rest, opacity) => ({
		opacity,
		marginTop: `${-skipped}px`,
		marginBottom: `${-rest}px`,
		clipPath: `inset(${skipped}px -1rem ${rest}px)`,
	}));
	const run = part.animate(opening ? [closed, open] : [open, closed], {
		duration: 240,
		easing: "cubic-bezier(0.4, 0, 0.2, 1)",
		fill: "both",
	});
	const now = {
		part,
		opening,
		skipped,
		turn: () => {
			now.opening = !now.opening;
			if (!now.opening) holdPage();
			run.reverse();
		},
		end: () => {
			if (moving !== now) return;
			moving = undefined;
			part.hidden = !now.opening;
			run.cancel();
		},
	};
	moving = now;
	run.finished.then(now.end, () => {});
};

export const fold = (part, opening, { still, skipped = 0 } = {}) => {
	if (moving?.part === part && moving.opening === opening) return;
	if (moving?.part === part && !still && !moving.skipped) return moving.turn();
	moving?.end();
	const box = part.parentElement;
	const before = heightOf(box);
	if (opening) {
		part.hidden = false;
		fit(part);
	} else {
		if (skipped) goTo(scrollY - skipped);
		holdPage();
	}
	if (still || calm.matches) part.hidden = !opening;
	else
		roll(
			part,
			opening,
			opening ? heightOf(box) - before : heightOf(part) - skipped,
			skipped,
		);
};
