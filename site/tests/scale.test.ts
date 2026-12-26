// The site's sizes come from short lists: the type styles, the spacing steps and the corner radii in
// src/styles/site.scss. Without a check they drift: the stylesheet once had 39 font sizes, and
// nobody chose most of them. A new size is a decision, so it's added here as well.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (name: string) => readFileSync(new URL(`../src/styles/${name}`, import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const site = read("site.scss");
const rules = `${site.slice(site.indexOf("* { box-sizing"))}\n${read("field-report.scss")}`;

/** In rem. 1.35 is the wordmark's. */
const SIZES = [0.8125, 0.875, 0.9375, 1.0625, 1.1875, 1.35, 1.625, 1.75, 2, 2.5, 2.875, 3.25];

test("every font size is one of the type styles'", () => {
	const off = new Set<string>();
	for (const [, value] of rules.matchAll(/font(?:-size)?: ([^;}]+)/g)) {
		// The line height, after the slash, isn't a size.
		for (const [, size] of value.replace(/\/\s*[\d.]+/g, "").matchAll(/([\d.]+)rem/g)) if (!SIZES.includes(Number(size))) off.add(value);
	}
	assert.deepEqual([...off], []);
});

test("every corner is square, round or one of the radii", () => {
	const off = [...rules.matchAll(/border-radius: ([^;}]+)/g)].map((m) => m[1]).filter((value) => !value.split(" ").every((part) => /^(0|50%|var\(--radius-(sm|md|lg)\))$/.test(part)));
	assert.deepEqual(off, []);
});

test("every gap is one of the spacing steps", () => {
	// Shapes drawn in CSS, whose sizes are the drawing's: the arrow signs, the photograph and the trail.
	const drawn = /^\s*(\.sign|\.exhibit|\.stop|\.brand|\.tag|html) ?/;
	const off = rules.split("\n").filter((line) => !drawn.test(line)).flatMap((line) => [...line.matchAll(/\b(?:padding|margin|gap)[a-z-]*: ([^;}]+)/g)].map((m) => m[1])).filter((value) => /(?<!-)\b[\d.]+rem/.test(value));
	assert.deepEqual(off, []);
});
