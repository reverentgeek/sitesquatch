// Every page of the site has one share card, so a pasted link shows a title, a description and a
// picture. The example sites under /examples/ are built by their own layouts and aren't the site's pages.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { SITE } from "../lib/docs.ts";

const dist = path.join(SITE, "dist");
const built = existsSync(path.join(dist, "index.html"));

function* htmlFiles(dir: string): Generator<string> {
	for (const entry of readdirSync(dir, { withFileTypes: true })) {
		const file = path.join(dir, entry.name);
		if (entry.isDirectory()) {
			if (file === path.join(dist, "examples") || file === path.join(dist, "pagefind")) continue;
			yield* htmlFiles(file);
		} else if (entry.name.endsWith(".html")) yield file;
	}
}

/** The content of each <meta> with this property or name. */
const metas = (html: string, key: string) =>
	[...html.matchAll(/<meta\s+(?:property|name)="([^"]+)"\s+content="([^"]*)"/g)].filter((m) => m[1] === key).map((m) => m[2]);

test("each page that isn't noindex has one share card, with a picture that exists", { skip: !built }, () => {
	let checked = 0;
	for (const file of htmlFiles(dist)) {
		const html = readFileSync(file, "utf8");
		if (html.includes('<meta name="robots" content="noindex">')) continue;
		const page = path.relative(dist, file);
		checked++;
		const images = metas(html, "og:image");
		assert.equal(images.length, 1, `${page}: ${images.length} og:image tags`);
		assert.ok(images[0].startsWith("https://"), `${page}: og:image isn't absolute`);
		const local = new URL(images[0]).pathname;
		assert.ok(existsSync(path.join(dist, local)), `${page}: ${local} isn't in dist`);
		for (const key of ["og:image:alt", "og:title", "og:description", "og:type", "twitter:card"]) {
			const found = metas(html, key);
			assert.equal(found.length, 1, `${page}: ${found.length} ${key} tags`);
			assert.ok(found[0], `${page}: ${key} is empty`);
		}
		assert.match(metas(html, "og:url")[0] ?? "", /^https:\/\/sitesquatch\.dev\//, `${page}: og:url isn't absolute`);
		assert.equal(metas(html, "twitter:card")[0], "summary_large_image", page);
	}
	assert.ok(checked > 50, `only ${checked} pages checked`);
});
