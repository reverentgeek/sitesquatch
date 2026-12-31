import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import type { TestContext } from "node:test";
import type { Trace } from "./trace.ts";
import { traceOutput } from "./trace-output.ts";

function fixture(t: TestContext, built: Record<string, string>) {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), "ssqch-trace-output-"));
	t.after(() => fs.rmSync(root, { force: true, recursive: true }));
	for (const [file, content] of Object.entries(built)) {
		const dest = path.join(root, "dist", file);
		fs.mkdirSync(path.dirname(dest), { recursive: true });
		fs.writeFileSync(dest, content);
	}
	return { root, output: "dist", base: "/preview" };
}

const traced: Trace = {
	inputPath: "src/cedar.md",
	url: "/cedar/",
	outputPath: "dist/cedar/index.html",
	engines: [],
	layouts: [],
	date: "2026-01-01T00:00:00Z",
	dateFrom: "",
	lastModified: undefined,
	collections: [],
	fields: [],
	deepMerge: true,
};

test("trace output resolves HTML links and records navigation referrers", (t) => {
	const config = fixture(t, {
		"cedar/index.html": '<a href="/preview/cedar/">Self</a>',
		"index.html": '<nav><a href="https://TRAILS.EXAMPLE:443/preview/cedar/?x=1&amp;y=2#note">Cedar</a></nav><a href="/preview/cedar">Again</a>',
		"posts/intro.htm": '<a href="../c%65dar/index.html#tracks">Cedar</a>',
		"base.html": '<a href="cedar/">Cedar</a><base href="/preview/">',
		"base-foreign.html": '<base href="https://foreign.example"><a href="/preview/cedar/">Wrong site</a>',
		"not-a-link.html": '<!-- <nav><a href="cedar/">Comment</a></nav> --><script>const example = \'<nav><a href="cedar/">Code</a></nav>\';</script><template><a href="cedar/">Template</a></template>',
		"outside.html": '<a href="/cedar/">Out of base</a><a href="https://foreign.test/preview/cedar/">External</a>',
	});
	const site = { url: "https://trails.example" };
	const report = traceOutput(config, { ...traced, fields: [{ name: "site", value: site, from: "", setBy: [], joined: 0 }] });
	assert.equal(report.pagePresent, true);
	assert.deepEqual(report.linkedFrom, ["base.html", "index.html", "posts/intro.htm"]);
	assert.deepEqual(report.navigationFrom, ["index.html"]);
});

test("trace output reads an absolute feed entry from a feed with its own address", (t) => {
	const config = fixture(t, {
		"trail.atom": '<feed><link rel="self" href="https://trails.example/preview/trail.atom"/><entry><link href="https://trails.example/preview/cedar/"/></entry></feed>',
		"foreign.xml": "<rss><channel><item><link>https://foreign.example/preview/cedar/</link></item></channel></rss>",
	});
	const report = traceOutput(config, traced);
	assert.equal(report.pagePresent, false);
	assert.deepEqual(report.feeds, ["trail.atom"]);
});

test("trace output uses the llms plugin address to identify the site's absolute links", (t) => {
	const config = fixture(t, {
		"cedar/index.html": "<h1>Cedar</h1>",
		"cedar/index.md": "# Cedar\n",
		"llms.txt": "# Trails\n\n- [Cedar](https://trails.example/preview/cedar/index.md)\n",
		"other/llms.txt": "# Other\n\n- [Cedar](https://foreign.example/preview/cedar/index.md)\n",
		"llms-full.txt": "# Trails\n\n---\nurl: https://trails.example/preview/cedar/\n---\n\n# Cedar\n",
		"index.md": "[Cedar](https://trails.example/preview/cedar/index.md)\n",
	});
	const report = traceOutput({ ...config, llmsAddress: "https://trails.example" }, traced);
	assert.deepEqual(report.llmsLists, ["llms.txt"]);
	assert.deepEqual(report.markdownLinkedFrom, ["index.md"]);
	assert.equal(report.llmsFullCopy, true);
});

test("trace output rejects absolute links when its origin is unknown and skips linked directories", (t) => {
	const config = fixture(t, {
		"local/index.html": '<a href="../cedar/">Cedar</a>',
		"external.html": '<a href="https://ssqch.invalid/preview/cedar/">External</a><a href="//ssqch.invalid/preview/cedar/">External</a>',
	});
	fs.symlinkSync(path.join(config.root, "dist/local"), path.join(config.root, "dist/linked"), "junction");
	const report = traceOutput(config, traced);
	assert.equal(report.pagePresent, false);
	assert.deepEqual(report.linkedFrom, ["local/index.html"]);
});
