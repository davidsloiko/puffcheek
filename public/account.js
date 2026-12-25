import { editToken, keyCopied, newToken, readToken } from "./agents.js";
import { leaveTo } from "./back.js";
import { busy, copyFrom, showSecret, startDialog, sure } from "./dialogs.js";
import { feeOn, least, most } from "./fee.js";
import { give, holderOf } from "./keys.js";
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
	clock,
	copyOf,
	day,
	exact,
	fail,
	fine,
	glyph,
	make,
	moment,
	money,
	reason,
	sentence,
	setLabel,
	short,
} from "./tools.js";
import { makeKey, readKey, sealVault } from "./vault.js";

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
	edit.onclick = () => busy(edit, () => editToken(token, { key: whole, name }));
	return line;
};

const pictured = (picture, ...parts) => {
	const line = lineOf(...parts);
	line.prepend(picture);
	return line;
};

const logoOf = (id) => {
	const picture = make("img", [], "icon");
	picture.src = `/logos/${id}.webp`;
	picture.alt = "";
	return picture;
};

const callLine = (names, { service, name, token, status, micros, at: when }) =>
	pictured(
		logoOf(service),
		name,
		`${names.get(token) ?? "Revoked key"}, ${day(when)} at ${clock(when)}`,
		status < 400
			? make(
					"span",
					micros ? `-${fine(micros)}` : "Worked",
					micros ? "" : "good",
				)
			: make("span", `Error ${status}`, "bad"),
	);

const moneyLine = ({ what, service, cents, at: when }) =>
	pictured(
		service ? logoOf(holderOf(service).icon) : glyph("Money"),
		service ? `${holderOf(service).name}, used by others` : what,
		sentence(day(when)),
		make(
			"span",
			`${cents > 0 ? "+" : ""}${exact(cents)}`,
			cents > 0 ? "good" : "",
		),
	);

const drawActivity = (names) => {
	const entries = mine.credits?.entries ?? [];
	const lines = [
		...mine.calls.map((call) => [call.at, callLine(names, call)]),
		...entries
			.filter(({ cents, what }) => cents > 0 || !what.endsWith(" calls"))
			.map((entry) => [entry.at, moneyLine(entry)]),
	]
		.sort(([one], [two]) => two - one)
		.slice(0, 12);
	at("activity-list").replaceChildren(...lines.map(([, line]) => line));
	at("activity").hidden = !lines.length;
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
	drawActivity(new Map(named));
};

const drawCredits = () => {
	if (!mine.credits) return;
	const { cents, spent, earned } = mine.credits;
	at("balance").textContent = money(Math.floor(cents));
	at("spent").textContent = exact(spent);
	at("earned").textContent = exact(earned);
};

const aboutKey = (id) => {
	const share = mine.shares?.find(({ service }) => service === id);
	if (!mine.keys.some(({ service }) => service === id)) {
		const [offer, own] = [mine.offered, mine.borrows].map((list) =>
			list.find(({ service }) => service === id),
		);
		if (!offer) return "Waiting for someone's key";
		return offer.price > own.most
			? "Waiting for a lower price"
			: "Someone else's";
	}
	if (!share) return "Only you use it";
	if (share.refused) return "Not working right now";
	return share.cap === null
		? "Others can use it"
		: `Others spent ${exact(share.used)} of ${short(share.cap)}`;
};

const keyLine = (service) => {
	const holder = holderOf(service);
	const line = copyOf("key-line");
	const edit = line.querySelector("button");
	line.dataset.id = `key ${service}`;
	line.querySelector("img").src = `/logos/${holder.icon}.webp`;
	line.querySelector("b").textContent = holder.name;
	line.querySelector("small").textContent = aboutKey(service);
	edit.ariaLabel = `Edit your ${holder.name} key`;
	edit.onclick = () => give(service);
	return line;
};

const drawKeyList = () => {
	const held = [...mine.keys, ...mine.borrows].map(({ service }) => service);
	at("key-list").replaceChildren(...held.map(keyLine));
	at("no-keys").hidden = held.length > 0;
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
	setLabel(set, verb, added ? "replace" : "plus");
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
	const form = at("buying").firstElementChild;
	const { other, amount } = form.elements;
	const [credits, fee, total] = all("dd", form);
	const add = () => {
		const cents = centsIn(other.value);
		const fits = cents >= least && cents <= most;
		credits.textContent = fits ? money(cents) : "–";
		fee.textContent = fits ? money(feeOn(cents)) : "–";
		total.textContent = fits ? money(cents + feeOn(cents)) : "–";
		for (const choice of amount)
			choice.checked = Number(choice.value) * 100 === cents;
	};
	other.addEventListener("input", add);
	for (const choice of amount)
		choice.addEventListener("change", () => {
			other.value = choice.value;
			other.dispatchEvent(new Event("input", { bubbles: true }));
		});
	const open = startDialog("buying", async () => {
		const cents = centsIn(other.value);
		if (!(cents >= least && cents <= most))
			throw fail(`From ${short(least)} to ${short(most)}`);
		const { url } = await api("POST", "topups", { cents });
		leaveTo(url);
		await new Promise(() => {});
	});
	at("buy").onclick = () => {
		open();
		add();
		amount[0].focus();
	};
};

const paid = () => {
	if (location.search === "?add") {
		history.replaceState(null, "", "/account");
		at("buy").click();
	}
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
		drawKeyList();
		drawLogins();
	});
	startBuying();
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
