import { test } from "node:test";
import assert from "node:assert/strict";
import { labelCells } from "../lib/tables.ts";

const table = (heads: string[], cells: string[]) => `<table><thead><tr>${heads.map((h) => `<th>${h}</th>`).join("")}</tr></thead><tbody><tr>${cells.map((c) => `<td>${c}</td>`).join("")}</tr></tbody></table>`;

test("a three-column table's cells carry their column's heading", () => {
	const html = labelCells(table(["Snack", "<code>price</code> &amp; \"size\"", "What it does"], ["Pine Cone Crunch", "$4", "Crunches"]));
	assert.ok(html.includes("<td>Pine Cone Crunch</td><td data-label=\"price &amp; &quot;size&quot;\">$4</td><td>Crunches</td>"), html);
});

test("other tables, and text outside tables, stay as they are", () => {
	for (const html of [table(["Key", "What it does"], ["base", "x"]), table(["a", "b", "c", "d"], ["1", "2", "3", "4"]), "<p>&lt;td>No table here</p>"]) assert.equal(labelCells(html), html);
});
