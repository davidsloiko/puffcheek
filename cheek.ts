import { apiCalled } from "./catalog.ts";
import { escaped } from "./ui.ts";

const colorful = [
	"airtable",
	"anthropic",
	"apollo",
	"atlassian",
	"brave-search",
	"cloudflare",
	"coingecko",
	"crunchbase",
	"deepgram",
	"deepseek",
	"firecrawl",
	"firefox-addons",
	"gemini",
	"google-dns",
	"hubspot",
	"hugging-face",
	"hunter",
	"jina",
	"majestic",
	"microsoft-partners",
	"mistral",
	"open-food-facts",
	"openstreetmap",
	"podcast-index",
	"porkbun",
	"replicate",
	"salesforce-appexchange",
	"slack",
	"stripe",
	"ticketmaster",
	"vs-code",
	"y-combinator",
	"youtube",
];

const black = [
	"elevenlabs",
	"github",
	"internet-archive",
	"linear",
	"notion",
	"openai",
	"perplexity",
	"vercel",
	"wordpress-org",
	"x",
];

const places: [x: number, y: number, turn: number][] = [
	[1332, 484, -7],
	[1208, 507, 5],
	[1448, 526, -4],
	[1289, 602, 7],
	[1021, 614, -6],
	[1146, 615, 4],
	[1458, 649, 6],
	[1226, 712, -5],
	[1351, 713, 7],
	[1462, 773, -4],
	[1231, 836, 5],
	[1356, 837, -7],
	[1172, 946, 6],
	[1297, 946, -5],
	[1462, 946, 4],
];

const shuffled = <T>(list: T[]) =>
	list
		.map((one) => [Math.random(), one] as const)
		.sort(([one], [two]) => one - two)
		.map(([, one]) => one);

export const cheek = () => {
	const dark = shuffled(black).slice(0, 4);
	const bright = shuffled(colorful).slice(0, places.length - dark.length);
	const apis = shuffled([...dark, ...bright]).flatMap(
		(id) => apiCalled(id) ?? [],
	);
	return places
		.slice(0, apis.length)
		.map(([x, y, turn], index) => {
			const { id = "", name = "" } = apis[index] ?? {};
			return `<a href="#${id}" tabindex="-1" transform="rotate(${turn} ${x} ${y})"><title>${escaped(name)}</title><circle cx="${x}" cy="${y}" r="54" fill="transparent"/><image href="/logos/${id}.webp" x="${x - 40}" y="${y - 40}" width="80" height="80"/></a>`;
		})
		.join("");
};
