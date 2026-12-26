import { copyFrom, showSecret, startDialog, sure } from "./dialogs.js";
import { complain, flash, resize, toast } from "./motion.js";
import { microsIn, short, tokenCaps, within } from "./prices.js";
import { api, change, mine, seal, unseal, vaultNow } from "./session.js";
import {
	at,
	brand,
	fail,
	keyVariable,
	reason,
	root,
	setLabel,
} from "./tools.js";
import { makeKey, readKey, sealClaim, sealVault } from "./vault.js";

const label = "agent key";

const opened = new Map();

export const readToken = async ({ sealed }) => {
	if (!opened.has(sealed)) opened.set(sealed, unseal(label, sealed));
	return JSON.parse(await opened.get(sealed));
};

export const keyCopied = `Key copied. Save it as ${keyVariable}.`;

const promptCopied = "Prompt copied. Paste it into your AI agent.";

const setup = `Set up ${brand} for me: ${location.origin}/llms.txt`;

const withKey = (claim) => `${setup}
My key, once, within an hour: ${root.dataset.front}/claim/${claim.slice(-43)}
Save it where I keep secrets. Don't print it.`;

export const copySetup = (button) => copyFrom(button, setup, promptCopied);

const dialog = at("naming");
const form = dialog.firstElementChild;
const { name: named, cap: capped, changes, who } = form.elements;
const save = form.querySelector(".choices .button");
const hint = at("fresh").querySelector(".hint");
let token;
let before;
let claim;
let offered;

const light = (id) => flash(document.querySelector(`[data-id="${id}"]`));

const offer = async () => {
	const { id, lock } = await readKey(claim);
	const sealed = await sealClaim(lock, before.key);
	await api("POST", "claims", { id, token: token.id, sealed });
};

const offerOnce = async () => {
	offered ??= offer();
	try {
		await offered;
	} catch (error) {
		offered = undefined;
		complain(`The link in that prompt won't work. ${reason(error)}`);
	}
};

const hand = () => {
	const isAgent = who.value === "agent";
	at("fresh").classList.toggle("prompt", isAgent);
	hint.textContent = isAgent
		? "Paste this into your agent. The link works once, so your key stays out of the chat."
		: `Save it as ${keyVariable} where your app runs.`;
	if (isAgent) showSecret(dialog, withKey(claim), promptCopied, 0);
	else showSecret(dialog, before.key, "Key copied");
};

for (const choice of who)
	choice.addEventListener("change", () => resize(dialog, hand));

const open = startDialog("naming", async () => {
	const name = named.value.trim();
	const cap = capped.value.trim() ? microsIn(capped.value) : null;
	const may = changes.checked;
	if (!name) throw fail("Give it a name");
	if (Number.isNaN(cap)) throw fail("That isn't an amount", 1);
	if (cap !== null && !within(cap, tokenCaps))
		throw fail(`Up to ${short(tokenCaps.most)}`, 1);
	const { id } = token;
	const same = cap === token.cap && may === Boolean(token.changes);
	if (name === before.name && same) return;
	const sealed = await seal(label, JSON.stringify({ ...before, name }));
	await api("PUT", `tokens/${id}`, { sealed, cap, changes: may });
	await change({
		tokens: mine.tokens.map((one) =>
			one.id === id ? { ...one, sealed, cap, changes: may } : one,
		),
	});
	light(id);
	toast(`${name} saved`);
});

export const editToken = (one, held, fresh = false) => {
	token = one;
	before = held;
	claim = makeKey("claim");
	offered = undefined;
	open();
	at("naming-title").textContent = fresh ? "Your new key" : "Edit key";
	at("fresh").hidden = !fresh;
	form.querySelector(".again").hidden = fresh;
	at("revoke").hidden = fresh;
	setLabel(save, fresh ? "Done" : "Save");
	save.classList.toggle("main", !fresh);
	save.classList.toggle("outline", fresh);
	named.value = held.name;
	capped.value = one.cap === null ? "" : short(one.cap).slice(1);
	changes.checked = Boolean(one.changes);
	if (!fresh) return named.select();
	who.value = "agent";
	hand();
	return offerOnce();
};

export const newToken = async () => {
	const names = await Promise.all(mine.tokens.map(readToken));
	let number = names.length + 1;
	while (names.some(({ name }) => name === `Key ${number}`)) number++;
	const held = { key: makeKey("key"), name: `Key ${number}` };
	const { id, lock } = await readKey(held.key);
	const sealed = await seal(label, JSON.stringify(held));
	const vault = await sealVault(lock, await vaultNow());
	await api("POST", "tokens", { id, vault, sealed, cap: null });
	const made = {
		id,
		sealed,
		cap: null,
		changes: false,
		added: Date.now(),
		used: null,
		spent: 0,
	};
	await change({ tokens: [made, ...mine.tokens] });
	light(id);
	await editToken(made, held, true);
};

at("brief").onclick = () => {
	void copyFrom(at("brief"), withKey(claim), promptCopied);
	void offerOnce();
};

at("revoke").onclick = () => {
	const { id } = token;
	const { name } = before;
	dialog.close();
	sure(
		`Revoke ${name}?`,
		"It stops working right away. You can't undo this.",
		"Revoke",
		async () => {
			await api("DELETE", `tokens/${id}`);
			await change({ tokens: mine.tokens.filter((one) => one.id !== id) });
			toast(`${name} doesn't work anymore`);
		},
	);
};
