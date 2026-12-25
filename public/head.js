const root = document.documentElement;
const key = localStorage.getItem("key") ?? "";
const { pathname, hash } = location;
root.dataset.session = key ? "in" : "out";
if (pathname === "/account" && !key) location.replace("/login?next=account");

history.scrollRestoration = "manual";
const waitsForApp =
	pathname === "/account" || (pathname === "/" && hash) || history.state;
const ready = ["Figtree", "Geist Mono"].map((name) =>
	document.fonts.load(`1em "${name}"`),
);
if (waitsForApp)
	ready.push(
		new Promise((done) => addEventListener("ready", done, { once: true })),
	);
const longest = new Promise((done) =>
	setTimeout(done, waitsForApp ? 10000 : 1500),
);
const show = () => delete root.dataset.loading;
root.dataset.loading = "";
Promise.race([Promise.all(ready), longest]).then(show, show);
