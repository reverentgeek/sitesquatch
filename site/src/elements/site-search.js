// Keep the link to the reference without JavaScript. With it, the field works as soon as the
// dialog opens, even while the list of names and Pagefind are still on their way.
const escape = (s) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const inline = (s) => escape(s).replace(/`([^`]+)`/g, "<code>$1</code>");
const key = (s) => s.trim().toLowerCase().replace(/\(\)$/, "");

customElements.define("site-search", class extends HTMLElement {
	connectedCallback() {
		const dialog = document.createElement("dialog");
		dialog.className = "search-dialog";
		dialog.setAttribute("aria-label", "Search the site");
		dialog.innerHTML = `<form method="dialog"><button class="close"><span class="icon icon-close"></span>Close</button></form>
			<div id="search-box">
				<div class="search-field"><i class="icon icon-search"></i>
					<input aria-label="Search the site" placeholder="Search" autocomplete="off" enterkeyhint="search" autofocus>
					<button hidden>Clear</button>
				</div>
				<div class="search-exact" aria-live="polite"></div>
				<div class="search-results"></div>
			</div>`;
		const button = Object.assign(document.createElement("button"), { type: "button", className: "search-link" });
		button.setAttribute("aria-label", "Search the site");
		button.setAttribute("aria-haspopup", "dialog");
		button.innerHTML = `<i class="icon icon-search"></i><span>Search</span><kbd>/</kbd>`;
		this.replaceChildren(button, dialog);

		const input = dialog.querySelector("input");
		const clear = dialog.querySelector(".search-field button");
		const exact = dialog.querySelector(".search-exact");
		const results = dialog.querySelector(".search-results");
		let names, timer;
		const match = () => {
			const typed = key(input.value);
			const found = !typed || !names ? [] : names.filter((n) => key(n.name) === typed || key(n.name) === `ssqch ${typed}`);
			exact.innerHTML = found.map((n) => `<a href="${escape(n.url)}"><code>${escape(n.name)}</code> <span>${escape(n.group)}</span><p>${inline(n.summary)}</p><b>${escape(n.page)}</b></a>`).join("");
		};
		const update = () => {
			clear.hidden = !input.value;
			match();
			clearTimeout(timer);
			// A late answer to the last query can only update its own, detached list.
			results.replaceChildren();
			const term = input.value.trim();
			if (!term) return;
			const list = document.createElement("div");
			results.append(list);
			timer = setTimeout(async () => {
				list.textContent = "Loading search…";
				const failed = () => {
					if (list.isConnected) results.innerHTML = `<p role="status">Search couldn't load. <a href="/docs/reference/">Browse the command and option reference.</a></p>`;
				};
				const deadline = setTimeout(failed, 10000);
				try {
					const { showResults } = await import("/assets/search-results.js");
					if (list.isConnected) await showResults(list, term);
				} catch {
					failed();
				} finally {
					clearTimeout(deadline);
				}
			}, 200);
		};
		input.addEventListener("input", update);
		clear.addEventListener("click", () => {
			input.value = "";
			update();
			input.focus();
		});
		const open = () => {
			dialog.showModal();
			input.focus();
			if (names) return;
			names = [];
			fetch("/docs/names.json").then((r) => r.json()).then((data) => {
				names = data;
				match();
			}).catch(() => { names = undefined; });
		};
		button.addEventListener("click", open);
		dialog.addEventListener("click", (event) => event.target === dialog && dialog.close());
		document.addEventListener("keydown", (event) => {
			if (event.key !== "/" || dialog.open || event.target.closest("input, textarea, select, [contenteditable]")) return;
			event.preventDefault();
			open();
		});
	}
});
