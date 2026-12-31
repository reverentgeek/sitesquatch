// Run the results renderer with the same three controls as the dialog. A failed search must
// reach the dialog's fallback, where the reader can still follow the reference link.
import { test } from "node:test";
import assert from "node:assert/strict";
import { showResults } from "../src/assets/search-results.js";

function list() {
	const status = { textContent: "" };
	let html = "";
	const items = { insertAdjacentHTML: (_where: string, text: string) => { html += text; } };
	let next: () => Promise<void>;
	const more = { hidden: true, addEventListener: (_event: string, fn: typeof next) => { next = fn; } };
	return {
		status, more, html: () => html, next: () => next(),
		querySelector: (name: string) => ({ p: status, ul: items, button: more })[name as "p" | "ul" | "button"],
	};
}

test("a search with no matches tells the reader how to try again", async () => {
	const view = list();
	await showResults(view, "bigfoots", async () => ({ results: [] }));
	assert.equal(view.status.textContent, "No pages match “bigfoots”. Try a shorter word.");
	assert.equal(view.html(), "");
	assert.equal(view.more.hidden, true);
});

test("a failed index or excerpt reaches the search fallback", async () => {
	const failed = async () => { throw new Error("offline"); };
	await assert.rejects(showResults(list(), "images", failed), /offline/);
	await assert.rejects(showResults(list(), "images", async () => ({ results: [{ data: failed }] })), /offline/);
});

test("search keeps section links and highlights, and loads five pages at a time", async () => {
	const view = list();
	const results = Array.from({ length: 6 }, (_, i) => ({
		data: async () => ({
			url: `/guide/${i}/`, meta: { title: "Using <img>" }, excerpt: "Resize a <mark>photo</mark>.",
			sub_results: [{ url: `/guide/${i}/#sizes`, title: "Widths", excerpt: "Choose sizes." }],
		}),
	}));
	await showResults(view, "photo", async () => ({ results }));
	assert.ok(view.html().includes("Using &#60;img&#62;"));
	assert.ok(view.html().includes("Resize a <mark>photo</mark>."));
	assert.ok(view.html().includes('href="/guide/4/#sizes"'));
	assert.ok(!view.html().includes("/guide/5/"));
	assert.equal(view.more.hidden, false);
	await view.next();
	assert.ok(view.html().includes('href="/guide/5/"'));
	assert.equal(view.more.hidden, true);
});
