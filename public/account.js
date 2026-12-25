import { editToken, keyCopied, newToken, readToken } from "./agents.js";
import { leaveTo } from "./back.js";
import { busy, copyFrom, showSecret, startDialog, sure } from "./dialogs.js";
import { feeOn, least, most } from "./fee.js";
import { flash, toast } from "./motion.js";
import { createPasskey } from "./passkey.js";
import {
	api,
	change,
	key,
	kindOf,
	load,
	logOut,
	mine,
	renew,
	vaultNow,
	watch,
} from "./session.js";
import {
	all,
	at,
	centsIn,
	checkKey,
	clock,
	copyOf,
	day,
	exact,
	fail,
	make,
	moment,
	money,
	reason,
	sentence,
	setLabel,
	short,
} from "./tools.js";
import { makeKey, readKey, sealVault } from "./vault.js";

const leastShared = 100;
const mostShared = 1000000;
const limits = `From ${short(leastShared)} to ${short(mostShared)}`;

const lineOf = (title, about, ...ends) => {
	const line = copyOf("line");
	line.querySelector("b").textContent = title;
	line.querySelector("small").textContent = about;
	line.append(...ends);
	return line;
};

const tokenLine = async (token) => {
	const { key: whole, name } = await readToken(token);
	const line = copyOf("token").querySelector("tr");
	const [used, spent] = all("td", line);
	const [copy, edit] = all("button", line);
	const [tail, brief] = all("small i", line);
	line.dataset.id = token.id;
	line.querySelector("b").textContent = name;
	used.textContent = token.used ? sentence(day(token.used)) : "Never";
	used.title = token.used ? moment(token.used) : "";
	spent.textContent =
		token.cap === null
			? exact(token.spent)
			: `${exact(token.spent)} of ${short(token.cap)}`;
	tail.textContent = `Ends in ${whole.slice(-4)}`;
	brief.textContent =
		token.cap !== null
			? spent.textContent
			: token.used
				? `Used ${day(token.used)}`
				: "Never used";
	copy.ariaLabel = `Copy ${name}`;
	edit.ariaLabel = `Edit ${name}`;
	copy.onclick = () => copyFrom(copy, whole, keyCopied);
	edit.onclick = () => editToken(token, { key: whole, name });
	return line;
};

const callLine = (names) => (call) => {
	const { service, name, token, status, at: when } = call;
	const picture = make("img", [], "icon");
	picture.src = `/logos/${service}.webp`;
	picture.alt = "";
	const worked = status < 400;
	const result = make(
		"span",
		worked ? "Worked" : `Error ${status}`,
		worked ? "good" : "bad",
	);
	const who = names.get(token) ?? "Revoked key";
	const line = lineOf(name, `${who}, ${day(when)} at ${clock(when)}`, result);
	line.prepend(picture);
	return line;
};

const drawTokens = async () => {
	const now = mine;
	const lines = await Promise.all(now.tokens.map(tokenLine));
	const named = await Promise.all(
		now.tokens.map(async (token) => [token.id, (await readToken(token)).name]),
	);
	if (now !== mine) return;
	at("token-list").replaceChildren(...lines);
	at("tokens").hidden = !lines.length;
	at("no-tokens").hidden = lines.length > 0;
	at("call-list").replaceChildren(...mine.calls.map(callLine(new Map(named))));
	at("calls").hidden = !mine.calls.length;
};

const drawCredits = () => {
	if (!mine.credits) return;
	const { cents, entries } = mine.credits;
	at("balance").textContent = money(Math.floor(cents));
	at("ledger").replaceChildren(
		...entries.map(({ what, cents, at: when }) =>
			lineOf(
				what,
				sentence(day(when)),
				make("b", `${cents > 0 ? "+" : ""}${exact(cents)}`),
			),
		),
	);
};

let limited;
const openLimit = startDialog("limiting", async () => {
	const { cap: amount } = at("limiting").firstElementChild.elements;
	const cap = centsIn(amount.value);
	if (!(cap >= leastShared && cap <= mostShared)) throw fail(limits, 0);
	const { service, name } = limited;
	await api("PUT", `shares/${service}`, { cap });
	await load();
	flash(document.querySelector(`[data-id="share ${service}"]`));
	toast(`${name} limit saved`);
});
const askLimit = (service, name, cap) => {
	limited = { service, name };
	openLimit();
	at("limiting-title").textContent = `Monthly limit for ${name}`;
	const { cap: amount } = at("limiting").firstElementChild.elements;
	amount.value = short(cap).slice(1);
	amount.select();
};

const drawShares = () => {
	if (!mine.shares) return;
	at("borrow").setAttribute("aria-checked", mine.borrows);
	at("share-list").replaceChildren(
		...mine.shares.map(({ service, name, refused, cap, used }) => {
			const spent =
				cap === null
					? "Free, so you can use other people's too"
					: `${exact(used)} of ${short(cap)} used this month`;
			const about = refused ? `${name} isn't accepting it right now` : spent;
			const [edit, remove] = all("button", copyOf("login-line"));
			edit.hidden = cap === null;
			setLabel(edit, "Limit");
			edit.querySelector("use").setAttribute("href", "#i-pencil");
			edit.ariaLabel = `Change the monthly limit for ${name}`;
			edit.onclick = () => askLimit(service, name, cap);
			remove.ariaLabel = `Stop sharing your ${name} key`;
			remove.onclick = () =>
				sure(
					`Stop sharing your ${name} key?`,
					"Other people can't use it anymore. You keep what you earned.",
					"Stop",
					async () => {
						await api("DELETE", `shares/${service}`);
						await change({
							shares: mine.shares.filter((one) => one.service !== service),
						});
						toast(`Your ${name} key isn't shared anymore`);
					},
				);
			const line = lineOf(name, about, edit, remove);
			line.dataset.id = `share ${service}`;
			return line;
		}),
	);
};

const addLogin = async (login) => {
	const { id, lock } = await readKey(login);
	const kind = kindOf(login);
	const vault = await sealVault(lock, await vaultNow());
	await api("POST", "logins", { login: id, kind, vault }).catch(
		async (error) => {
			const check = api("GET", "account", undefined, { login: id });
			await check.catch(() => {
				throw error;
			});
		},
	);
	const mineNow = kind === "password" && kindOf(key) === kind;
	await (mineNow ? renew(login) : load());
	flash(all(`[data-kind="${kind}"]`, at("logins")).at(-1));
	toast(kind === "passkey" ? "Passkey added" : "Password saved");
};

const addPasskey = (button) =>
	busy(button, async () => addLogin(await createPasskey()));

let made;
const openReplacing = startDialog("replacing", () => addLogin(made));
const askPassword = () => {
	const has = mine.logins.some(({ kind }) => kind === "password");
	openReplacing();
	at("old-password").textContent = has
		? "We can't show it again. Your old one stops working."
		: "We can't show it again or reset it.";
	made = makeKey("password");
	at("replacing").querySelector("[name=new-password]").value = made;
	showSecret(at("replacing"), made, "Password copied. Keep it safe.");
};

const loginLine = ({ id, kind, added, now }) => {
	const line = copyOf("login-line");
	const [set, remove] = all("button", line);
	const many = mine.logins.filter((login) => login.kind === kind).length > 1;
	const hour = many ? ` at ${clock(added)}` : "";
	const verb = added ? "Replace" : "Set up";
	line.dataset.id = id ?? kind;
	line.dataset.kind = kind;
	line.querySelector("b").textContent = sentence(kind);
	line.querySelector("small").textContent = added
		? `Added ${day(added)}${hour}${now ? ", in use now" : ""}`
		: "Not set up";
	set.hidden = kind === "passkey" && Boolean(added);
	setLabel(set, verb);
	if (!added) set.querySelector("use").setAttribute("href", "#i-plus");
	set.ariaLabel = `${verb} ${kind}`;
	set.onclick = kind === "passkey" ? () => addPasskey(set) : askPassword;
	remove.hidden = !added || Boolean(now);
	remove.ariaLabel = `Remove ${kind}${added ? ` added ${moment(added)}` : ""}`;
	remove.onclick = () =>
		sure(
			`Remove this ${kind}?`,
			kind === "passkey"
				? "You can't log in with it anymore. Delete it from your device too."
				: "You can't log in with it anymore.",
			"Remove",
			async () => {
				await api("DELETE", `logins/${id}`);
				await change({ logins: mine.logins.filter((one) => one.id !== id) });
				toast(`${sentence(kind)} removed`);
			},
		);
	return line;
};

const drawLogins = () => {
	const passkeys = mine.logins.filter(({ kind }) => kind === "passkey");
	const password = mine.logins.find(({ kind }) => kind === "password");
	const shown = [
		...(passkeys.length ? passkeys : [{ kind: "passkey" }]),
		password ?? { kind: "password" },
	];
	at("logins").replaceChildren(...shown.map(loginLine));
	at("add-passkey").hidden = !passkeys.length;
};

const startBuying = () => {
	const [amount] = all("input", at("buying"));
	const presets = all("[data-dollars]", at("buying"));
	const [credits, fee, total] = all("dd", at("buying"));
	const add = () => {
		const cents = centsIn(amount.value);
		const fine = cents >= least && cents <= most;
		credits.textContent = fine ? money(cents) : "–";
		fee.textContent = fine ? money(feeOn(cents)) : "–";
		total.textContent = fine ? money(cents + feeOn(cents)) : "–";
		for (const button of presets) {
			const same = Number(button.dataset.dollars) * 100 === cents;
			button.setAttribute("aria-pressed", same);
		}
	};
	amount.addEventListener("input", add);
	for (const button of presets)
		button.onclick = () => {
			amount.value = button.dataset.dollars;
			amount.dispatchEvent(new Event("input"));
		};
	const open = startDialog("buying", async () => {
		const cents = centsIn(amount.value);
		if (!(cents >= least && cents <= most))
			throw fail(`From ${short(least)} to ${short(most)}`);
		const { url } = await api("POST", "topups", { cents });
		leaveTo(url);
		await new Promise(() => {});
	});
	at("buy").onclick = () => {
		open();
		add();
		presets[0].focus();
	};
};

const startSharing = () => {
	const form = at("sharing").firstElementChild;
	const { service, key: first, second, cap, agree } = form.elements;
	const [, one, two, most] = all(".labelled", form);
	const chosen = () => service.selectedOptions[0];
	const fit = () => {
		const { pair, terms } = chosen().dataset;
		const names = pair?.split("|") ?? ["API key"];
		one.querySelector("b").textContent = names[0];
		two.querySelector("b").textContent = names[1] ?? "";
		two.hidden = !pair;
		most.hidden = !terms;
		at("sharing-terms").hidden = !terms;
		at("sharing-terms").textContent = terms ?? "";
		at("sharing-about").textContent = terms
			? "Each call earns you what it cost, in credits. Our server can open this key by itself, unlike your own API keys."
			: "Other people can read public data with it, and you can use theirs. Our server can open this key by itself, unlike your own API keys.";
	};
	const open = startDialog("sharing", async () => {
		const { pair, terms } = chosen().dataset;
		const given = [first, ...(pair ? [second] : [])].map(({ value }) =>
			value.trim(),
		);
		for (const [index, text] of given.entries()) checkKey(text, index + 1);
		const limit = terms ? centsIn(cap.value) : null;
		if (terms && !(limit >= leastShared && limit <= mostShared))
			throw fail(limits, 3);
		if (!agree.checked) throw fail("Tick the box first", 4);
		const { value: id, textContent: name } = chosen();
		const body = { key: given.join(":"), cap: limit };
		try {
			await api("PUT", `shares/${id}`, body);
		} catch (error) {
			throw error.status === 400 ? fail(error.message, 1) : error;
		}
		await load();
		flash(document.querySelector(`[data-id="share ${id}"]`));
		toast(`Your ${name} key is shared`);
	});
	service.onchange = fit;
	at("share").onclick = () => {
		open();
		fit();
	};
	at("borrow").onclick = () => {
		const put = async (on) => {
			await api("PUT", "borrows", { on });
			await change({ borrows: on });
			toast(on ? "You can use shared keys now" : "Shared keys are off");
		};
		if (mine.borrows) return busy(at("borrow"), () => put(false));
		const balance = money(Math.floor(mine.credits?.cents ?? 0));
		sure(
			"Use other people's keys?",
			`Paid APIs cost what the API charges, from your credits. You have ${balance}. For free APIs, share a key too. The key's owner may see your requests.`,
			"Turn on",
			() => put(true),
			{ harmless: true },
		);
	};
};

const paid = () => {
	if (location.search !== "?paid") return;
	history.replaceState(null, "", "/account");
	const last = mine.credits?.entries.find(({ what }) => what === "Top-up");
	const now = last && Date.now() - last.at < 600000;
	toast(
		now
			? `${money(last.cents)} added`
			: "Stripe is still confirming your payment",
	);
};

export const startAccount = () => {
	watch(async () => {
		await drawTokens();
		drawCredits();
		drawShares();
		drawLogins();
	});
	startBuying();
	startSharing();
	for (const button of all(".new-token"))
		button.onclick = () => busy(button, newToken);
	at("add-passkey").onclick = () => addPasskey(at("add-passkey"));
	at("leave").onclick = () => logOut("You're logged out");
	at("erase").onclick = () =>
		sure(
			"Delete your account?",
			mine.credits?.cents > 0
				? `This deletes your keys, your notes and ${money(mine.credits.cents)} in credits. You can't undo it.`
				: "This deletes your keys and notes. You can't undo it.",
			"Delete",
			async () => {
				await api("DELETE", "account");
				localStorage.removeItem("been");
				await logOut("Your account is deleted");
			},
		);
};

export const accountLoaded = paid;

export const accountFailed = (error, again) => {
	const failed = at("failed");
	failed.querySelector("p").textContent = reason(error);
	failed.hidden = false;
	at("account").hidden = true;
	failed.querySelector("button").onclick = (event) =>
		busy(event.currentTarget, async () => {
			await again();
			failed.hidden = true;
			at("account").hidden = false;
		});
};
