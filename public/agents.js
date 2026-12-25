import { copyFrom, showSecret, startDialog, sure } from "./dialogs.js";
import { flash, toast } from "./motion.js";
import { api, change, mine, seal, unseal, vaultNow } from "./session.js";
import {
	all,
	at,
	centsIn,
	fail,
	keyVariable,
	setLabel,
	short,
} from "./tools.js";
import { makeKey, readKey, sealVault } from "./vault.js";

const label = "agent key";

export const readToken = async ({ sealed }) =>
	JSON.parse(await unseal(label, sealed));

export const keyCopied = `Key copied. Save it as ${keyVariable}.`;

const dialog = at("naming");
const [named, capped] = all(".labelled input", dialog);
const save = dialog.querySelector(".choices .button");
let token;
let before;

const light = (id) => flash(document.querySelector(`[data-id="${id}"]`));

const open = startDialog("naming", async () => {
	const name = named.value.trim();
	const cap = capped.value.trim() ? centsIn(capped.value) : null;
	if (!name) throw fail("Give it a name");
	if (cap !== null && !(cap >= 0)) throw fail("That isn't an amount", 1);
	if (cap > 100000000) throw fail("Up to $1,000,000", 1);
	const { id } = token;
	if (name === before.name && cap === token.cap) return;
	const sealed = await seal(label, JSON.stringify({ ...before, name }));
	await api("PUT", `tokens/${id}`, { sealed, cap });
	await change({
		tokens: mine.tokens.map((one) =>
			one.id === id ? { ...one, sealed, cap } : one,
		),
	});
	light(id);
	toast(`${name} saved`);
});

export const editToken = (one, held, fresh = false) => {
	token = one;
	before = held;
	open();
	at("naming-title").textContent = fresh ? "Your new key" : "Edit key";
	at("fresh").hidden = !fresh;
	at("revoke").hidden = fresh;
	setLabel(save, fresh ? "Done" : "Save");
	save.classList.toggle("main", !fresh);
	save.classList.toggle("outline", fresh);
	named.value = held.name;
	capped.value = one.cap === null ? "" : short(one.cap).slice(1);
	if (fresh) showSecret(dialog, held.key, "Key copied");
	else named.select();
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
		added: Date.now(),
		used: null,
		spent: 0,
	};
	await change({ tokens: [made, ...mine.tokens] });
	editToken(made, held, true);
	light(id);
};

const note = `Read ${location.origin}/llms.txt to see which APIs you can call and how. My key is in the environment variable ${keyVariable}.`;

at("brief").onclick = () => copyFrom(at("brief"), note, "Instructions copied");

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
