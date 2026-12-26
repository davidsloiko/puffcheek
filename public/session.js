import { leaveTo } from "./back.js";
import { steady, toastNext } from "./motion.js";
import { later, root } from "./tools.js";
import {
	makeVault,
	openText,
	openVault,
	readKey,
	sealText,
	sealVault,
} from "./vault.js";

const nothing = {
	vault: "",
	logins: [],
	tokens: [],
	keys: [],
	marks: [],
	calls: [],
	shares: null,
	borrows: [],
	offered: [],
	wanted: [],
	credits: null,
};

export let key = localStorage.getItem("key") ?? "";
export let mine = nothing;
export let known = false;

let parts = key ? readKey(key) : undefined;
const markOf = (login) => login.slice(-12);
try {
	const kept = JSON.parse(sessionStorage.getItem("mine"));
	const whole = Object.keys(nothing).every((part) => part in kept);
	if (key && whole && kept.of === markOf(key)) {
		mine = kept;
		known = true;
	}
} catch {}

const watchers = [];
export const watch = (draw) => watchers.push(draw);
export const draw = () => Promise.all(watchers.map((draw) => draw()));

const keep = () =>
	sessionStorage.setItem("mine", JSON.stringify({ ...mine, of: markOf(key) }));

export const change = (parts) => {
	mine = { ...mine, ...parts };
	if (known) keep();
	return draw();
};

const send = async (method, path, body, { login, last }) => {
	try {
		const id = login ?? (await parts).id;
		const response = await fetch(`/api/${path}`, {
			method,
			keepalive: Boolean(last),
			signal: AbortSignal.timeout(20000),
			headers: { Authorization: `Bearer ${id}` },
			body: body && JSON.stringify(body),
		});
		const text = await response.text();
		let answer;
		try {
			answer = text ? JSON.parse(text) : undefined;
		} catch {
			throw Object.assign(new Error(later), { status: response.status });
		}
		if (response.ok) return answer;
		throw Object.assign(new Error(answer?.error ?? later), {
			status: response.status,
		});
	} catch (error) {
		if (error.status) throw error;
		throw Object.assign(
			new Error(
				error.name === "TimeoutError"
					? "That took too long. Try again."
					: "You seem to be offline. Try again.",
			),
			{ status: 0 },
		);
	}
};

let writes = 0;
const writing = new Set();

export const api = (method, path, body, options = {}) => {
	const answer = send(method, path, body, options);
	if (method === "GET") return answer;
	writes++;
	const ended = answer.then(
		() => writing.delete(ended),
		() => writing.delete(ended),
	);
	writing.add(ended);
	return answer;
};

export const load = async () => {
	const asked = key;
	for (;;) {
		while (writing.size) await Promise.all(writing);
		const before = writes;
		let found;
		try {
			found = await api("GET", "account");
		} catch (error) {
			if (asked !== key) return;
			if (error.status !== 401) throw error;
			return logOut("You've been logged out");
		}
		if (asked !== key) return;
		if (before !== writes) continue;
		known = true;
		return change(found);
	}
};

const use = (login) => {
	key = login;
	parts = login ? readKey(login) : undefined;
	opened = undefined;
};

export const logIn = async (login) => {
	const { id } = await readKey(login);
	const found = await api("GET", "account", undefined, { login: id });
	localStorage.setItem("key", login);
	localStorage.setItem("been", "yes");
	use(login);
	known = true;
	await change(found);
	steady(() => {
		root.dataset.session = "in";
	});
};

export const signUp = async (login) => {
	const { id, lock } = await readKey(login);
	const vault = await sealVault(lock, makeVault());
	await api("POST", "account", { kind: kindOf(login), vault }, { login: id });
	await logIn(login);
};

export const logOut = (said) => {
	for (const one of ["key", "drafts"]) localStorage.removeItem(one);
	sessionStorage.removeItem("mine");
	use("");
	toastNext(said);
	leaveTo(location.pathname === "/account" ? "/" : location.pathname);
};

export const renew = (login) => {
	localStorage.setItem("key", login);
	use(login);
	return load();
};

export const kindOf = (login) =>
	login.includes("_passkey_") ? "passkey" : "password";

let opened;
export const vaultNow = async () => {
	if (!known) await load();
	if (opened?.from !== mine.vault)
		opened = {
			from: mine.vault,
			vault: await openVault((await parts).lock, mine.vault),
		};
	return opened.vault;
};

export const seal = async (label, text) =>
	sealText(await vaultNow(), label, text);

export const unseal = async (label, text) =>
	openText(await vaultNow(), label, text);

addEventListener("storage", ({ key: changed }) => {
	if (changed !== "key" && changed !== null) return;
	const now = localStorage.getItem("key") ?? "";
	if (now === key) return;
	if (now) location.reload();
	else void logOut("You've been logged out");
});

addEventListener("pageshow", ({ persisted }) => {
	if (persisted && (localStorage.getItem("key") ?? "") !== key)
		location.reload();
});

let seen = Date.now();
document.addEventListener("visibilitychange", () => {
	if (document.hidden) {
		seen = Date.now();
		return;
	}
	const busy = document.querySelector("dialog[open]");
	if (key && known && !busy && Date.now() - seen > 30000)
		load().catch(() => {});
});
