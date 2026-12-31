import { test } from "node:test";
import assert from "node:assert/strict";
import { answer, sections } from "./docs.ts";

test("a line that's only an image is left out of a section, and the same line in a code block isn't", () => {
	const readme = [
		"# Camp",
		"",
		"<img align=\"right\" src=\"docs/assets/stickers/tent.svg\" alt=\"\" width=\"96\">",
		"<p align=\"center\"><img src=\"docs/assets/stickers/sitesquatch.svg\" alt=\"SiteSquatch\" width=\"160\"></p>",
		"Pitch the tent before dark.",
		"",
		"```html",
		"<img src=\"/pine.png\" alt=\"A pine\">",
		"```",
		"An `<img>` in a sentence stays.",
	].join("\n");
	const [camp] = sections(readme);
	assert.equal(camp.title, "Camp");
	assert.equal(camp.body, "Pitch the tent before dark.\n\n```html\n<img src=\"/pine.png\" alt=\"A pine\">\n```\nAn `<img>` in a sentence stays.");
});

test("a code heading answers that exact name before a heading on the same topic", () => {
	const grammar = { name: "ssqch", about: "", version: "", globals: [], commands: [] };
	const all = sections("## Date\n\nThe `date` filter in Liquid.\n\n## Templates\n\n### `date`\n\nThe page's date comes from its data.\n", new Set());
	assert.deepEqual(answer(grammar, all, [], "date"), { query: "date", names: [], section: 2, passages: [], also: [0] });
});

test("a function's signature and example beat repeated calls in a migration note", () => {
	const grammar = { name: "ssqch", about: "", version: "", globals: [], commands: [] };
	const known = [{ name: "mapPlugin", kind: "module export", module: "ssqch/map", summary: "Draws a map." }];
	const definition = "`mapPlugin(options)` draws a map.\n\n```js\nmapPlugin({ trail: \"Cedar\" });\n```";
	const note = "`mapPlugin({ cedar: true })` is now `mapPlugin({ trail: \"Cedar\" })`.";
	const all = sections(`## Old maps\n\n${note}\n\n## Maps\n\n${definition}\n`, new Set());
	const result = answer(grammar, all, known, "mapPlugin");
	assert.equal(result?.section, 1);
	assert.deepEqual(result.passages, [definition]);
	assert.deepEqual(result.also, [0]);
	assert.deepEqual(answer(grammar, all, known, "mapPlugin()"), { ...result, query: "mapPlugin()" });
});
