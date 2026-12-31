// Pagefind supplies the matches and excerpts. Reading them directly lets us distinguish
// an empty result from an index or a matching page that couldn't load.
const escape = (s) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

// Pagefind already escapes angle brackets in the excerpt. Only its highlights are markup.
function link({ url, title, excerpt }) {
	if (!/^\/(?!\/)/.test(url)) throw new Error("Expected a local search result");
	const text = excerpt.replace(/<(?!\/?mark>)/g, "&lt;");
	return `<a href="${escape(url)}">${escape(title)}</a><p>${text}</p>`;
}

function page(data) {
	const sections = data.sub_results.filter((s) => s.url !== data.url);
	const first = data.sub_results.find((s) => s.url === data.url);
	const main = link({ url: data.url, title: data.meta.title, excerpt: first?.excerpt ?? data.excerpt });
	const group = (rows) => rows.length ? `<ul>${rows.map((s) => `<li>${link(s)}</li>`).join("")}</ul>` : "";
	const extra = sections.slice(3);
	const rest = extra.length ? `<details><summary>Show ${extra.length} more ${extra.length === 1 ? "section" : "sections"}</summary>${group(extra)}</details>` : "";
	return `<li>${main}${group(sections.slice(0, 3))}${rest}</li>`;
}

// The dialog times out the first search. Each press of "Show more results" needs its own timer.
async function loadMore(request) {
	let timer;
	try {
		return await Promise.race([request, new Promise((_, reject) => { timer = setTimeout(reject, 10000); })]);
	} finally {
		clearTimeout(timer);
	}
}

async function search(term) {
	const index = await import("/pagefind/pagefind.js");
	await index.options({ excerptLength: 12 });
	return index.search(term);
}

export async function showResults(list, term, find = search) {
	list.innerHTML = `<p role="status">Searching for “${escape(term)}”…</p><ul></ul><button class="button quiet compact" hidden>Show more results</button>`;
	const status = list.querySelector("p");
	const items = list.querySelector("ul");
	const more = list.querySelector("button");
	const { results } = await find(term);
	const count = results.length;
	if (!count) {
		status.textContent = `No pages match “${term}”. Try a shorter word.`;
		return;
	}
	let shown = 0;
	const next = async () => {
		const batch = results.slice(shown, shown + 5);
		const request = Promise.all(batch.map((result) => result.data()));
		const pages = await (shown ? loadMore(request) : request);
		items.insertAdjacentHTML("beforeend", pages.map(page).join(""));
		if (shown && list.isConnected) items.children[shown].querySelector("a").focus();
		shown += pages.length;
		status.textContent = `${count} ${count === 1 ? "result" : "results"} for “${term}”`;
		more.textContent = "Show more results";
		more.hidden = shown === count;
	};
	await next();
	more.addEventListener("click", async () => {
		more.disabled = true;
		try {
			await next();
		} catch {
			status.textContent = "More results couldn't load.";
			more.textContent = "Try again";
		} finally {
			more.disabled = false;
		}
	});
}
