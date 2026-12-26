export const name = "Puffcheek";

export const keyVariable = `${name.toUpperCase()}_KEY`;

export const site = "https://puffcheek.com";

export const email = "david@sloiko.com";

export const repository = "https://github.com/davidsloiko/puffcheek";

export const frontOf = (origin: string) =>
	origin === site ? site.replace("://", "://api.") : origin;

export const homeOf = (origin: string) =>
	origin === frontOf(site) ? site : origin;

export const scripts = [
	"head.js",
	"app.js",
	"tools.js",
	"back.js",
	"motion.js",
	"fold.js",
	"info.js",
	"menu.js",
	"session.js",
	"dialogs.js",
	"agents.js",
	"entry.js",
	"list.js",
	"marks.js",
	"keys.js",
	"calls.js",
	"account.js",
	"vault.js",
	"passkey.js",
	"prices.js",
];
