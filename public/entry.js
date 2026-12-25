import { newToken } from "./agents.js";
import { leaveTo } from "./back.js";
import { busy, showSecret, startForm, startSheet } from "./dialogs.js";
import { resize, toast } from "./motion.js";
import { createPasskey, readPasskey } from "./passkey.js";
import { key, logIn, signUp } from "./session.js";
import { all, at, brand, fail } from "./tools.js";
import { keyShape, loginShape, makeKey } from "./vault.js";

const dialog = at("entry");
const forms = all("form", dialog);
let then;
let made;

const pick = (id) => {
	for (const form of forms) form.hidden = form.id !== id;
	dialog.ariaLabel = at(id).querySelector("h2").textContent;
};

const show = (id) => {
	resize(dialog, () => pick(id));
	if (id !== "keeping") return dialog.focus();
	made = makeKey("password");
	at(id).querySelector("[name=new-password]").value = made;
	showSecret(at(id), made, "Password copied. Keep it safe.");
};

export const enter = (id, after) => {
	then = after;
	clear();
	pick(id ?? (localStorage.getItem("been") ? "login" : "new"));
	open();
	dialog.focus();
};

const goOn = async (said, next) => {
	try {
		await next?.();
	} finally {
		dialog.close();
	}
	toast(said);
};

const inside = () => goOn("You're logged in", then);

const begun = () => goOn("Your account is ready", then ?? newToken);

const clear = startForm(at("login"), async () => {
	const given = at("login").elements.password.value.trim();
	if (!given) throw fail("Paste it first");
	if (keyShape.test(given)) throw fail(`That's a ${brand} key`);
	if (given.match(loginShape)?.[0] !== given)
		throw fail("That isn't a whole password");
	try {
		await logIn(given);
	} catch (error) {
		throw error.status === 401 ? fail("No account has that one") : error;
	}
	await inside();
});
const open = startSheet(dialog, clear);
startForm(at("new"), () => show("keeping"));
startForm(at("keeping"), async () => {
	await signUp(made);
	await begun();
});

const [old, fresh] = all("[data-passkey]", dialog);
old.onclick = () =>
	busy(old, async () => {
		const { login, forget } = await readPasskey();
		try {
			await logIn(login);
		} catch (error) {
			if (error.status !== 401) throw error;
			await forget();
			throw new Error("No account uses that passkey");
		}
		await inside();
	});
fresh.onclick = () =>
	busy(fresh, async () => {
		await signUp(await createPasskey());
		await begun();
	});
for (const button of all("[data-to]", dialog))
	button.onclick = () => show(button.dataset.to);

document.addEventListener("click", (event) => {
	const button = event.target.closest("[data-enter]");
	if (!button || event.metaKey || event.ctrlKey || event.shiftKey) return;
	event.preventDefault();
	enter(button.dataset.enter);
});

export const arriveAtDoor = (pick) => {
	const mode = location.pathname.slice(1);
	if (mode !== "login" && mode !== "new") return;
	const next = new URLSearchParams(location.search).get("next") ?? "";
	history.replaceState(null, "", "/");
	const after =
		next === "account" ? () => leaveTo("/account") : next && (() => pick(next));
	if (key) return after ? after() : undefined;
	enter(mode, after || undefined);
};
