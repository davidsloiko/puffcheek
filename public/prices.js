export const cent = 10_000;

export const dollar = 100 * cent;

export const mostPerCall = 50 * cent;

export const freePerDay = 500;

export const topups = { least: 5 * dollar, most: 1000 * dollar };

export const tokenCaps = { least: 0, most: 1_000_000 * dollar };

export const shareCaps = { least: dollar, most: 10_000 * dollar };

const perUse = { least: cent / 100, most: mostPerCall };

export const prices = {
	free: { least: 0, most: 0 },
	dollar: { least: cent, most: dollar },
	credit: perUse,
	call: perUse,
};

export const within = (micros, { least, most }) =>
	Number.isInteger(micros) && micros >= least && micros <= most;

export const fee = "10% + $0.30";

export const feeOn = (micros) =>
	Math.round(micros / 10 / cent) * cent + 30 * cent;

export const money = (micros, digits = 2) =>
	(micros / dollar).toLocaleString("en-US", {
		style: "currency",
		currency: "USD",
		maximumFractionDigits: digits,
	});

export const fullCents = (micros) => money(Math.floor(micros / cent) * cent);

export const short = (micros) => money(micros, 6).replace(/\.00$/, "");

export const microsIn = (text, digits = 2) => {
	const plain = text.replace(/[$\s]/g, "");
	const number = /^[1-9]\d{0,2}(,\d{3})+(\.\d+)?$/.test(plain)
		? plain.replaceAll(",", "")
		: plain.replace(",", ".");
	const [, cut = ""] = number.split(".");
	return /^\d+(\.\d+)?$/.test(number) && cut.length <= digits
		? Math.round(Number(number) * dollar)
		: Number.NaN;
};
