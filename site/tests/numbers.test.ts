// The docs back every number on the landing page. The benchmarks come from
// src/_data/benchmarks.js, whose `backedBy` phrases have to be in the docs word for word; the
// rest of the page's claims are listed here with the docs' words for each. When the docs'
// numbers change, this fails until the page says the same.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import benchmarks from "../src/_data/benchmarks.js";
import latest from "../src/_data/latest.js";
import { docsText } from "../../packages/ssqch/src/commands/docs.ts";

const repo = new URL("../../", import.meta.url);
// The docs as `ssqch docs` reads them: each page a `## <title>` section.
const readme = docsText();
const page = readFileSync(new URL("../src/index.jinja", import.meta.url), "utf8");

function section(heading: string) {
	const start = readme.indexOf(`\n## ${heading}\n`);
	assert.notEqual(start, -1, `the docs have no "${heading}" page`);
	const end = readme.indexOf("\n## ", start + 1);
	return readme.slice(start, end === -1 ? undefined : end);
}

test("each mileage board's figure and its conditions are in the docs' Benchmarks", () => {
	const text = section("Benchmarks");
	for (const board of benchmarks.boards) {
		assert.ok(board.says.length > 0);
		for (const phrase of board.backedBy) assert.ok(text.includes(phrase), `Benchmarks doesn't say "${phrase}" (for the ${board.figure} board)`);
		assert.ok(board.backedBy.some((phrase) => phrase.includes(board.figure)), `no backedBy phrase for ${board.figure} has the figure itself`);
	}
	for (const phrase of benchmarks.conditionsBackedBy) assert.ok(text.includes(phrase), `Benchmarks doesn't say "${phrase}"`);
});

test("the fast build summary uses the time on the 10,000-page board", () => {
	const board = benchmarks.boards.find((item) => item.says.includes("10,000 synthetic pages"));
	assert.ok(board);
	assert.equal(benchmarks.buildTime, board.figure.replace(" ", ""));
	assert.ok(page.includes("10,000 pages in {{ benchmarks.buildTime }} on one thread."));
});

test("the Node version the page asks for is the package's and the docs'", () => {
	assert.match(latest.node, /^\d+(\.\d+)?$/);
	assert.ok(readme.includes(`[Node.js](https://nodejs.org) ${latest.node} or newer`), `Install doesn't ask for Node.js ${latest.node}`);
});

// [what the landing page says, what the docs say]
const claims: [string, string, string][] = [
	["Has the stump moved? Comparing two builds", "No differences: 148 pages and 4,730 other files are the same.", "No differences: 148 pages and 4,730 other files are the same."],
	["Content schemas", "`hero.src` is \"cedar.jpg\", but there's no such file next to the page (looked for src/posts/cedar.jpg) (schema `posts`)", "`hero.src` is \"cedar.jpg\", but there's no such file next to the page (looked for src/posts/cedar.jpg) (schema `posts`)"],
	["Field guide: build your first site", "seven posts with tag pages and a feed", "seven posts, a page for each tag, a tag index, an Atom feed"],
];

test("the page's other claims are the docs'", () => {
	for (const [heading, onPage, inReadme] of claims) {
		assert.ok(page.includes(onPage), `the landing page no longer says "${onPage}": update this test`);
		assert.ok(section(heading).includes(inReadme), `the docs' "${heading}" doesn't say "${inReadme}"`);
	}
});

test("the AGENTS.md that ssqch init writes is about 1 KB", () => {
	const dir = mkdtempSync(path.join(tmpdir(), "ssqch-site-"));
	try {
		const bin = process.env.SSQCH_BIN ?? fileURLToPath(new URL("packages/ssqch/bin/ssqch.ts", repo));
		const [command, args] = bin.endsWith(".ts") ? [process.execPath, [bin]] : [bin, []];
		const run = spawnSync(command, [...args, "init", "camp", "--quiet"], { cwd: dir, encoding: "utf8" });
		assert.equal(run.status, 0, run.stderr);
		const size = statSync(path.join(dir, "camp", "AGENTS.md")).size;
		assert.ok(size >= 500 && size < 1536, `AGENTS.md is ${size} bytes; the landing page says 1 KB`);
		assert.ok(page.includes("<code>AGENTS.md</code> of about 1 KB"));
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

// The field guide asks a reader to make one edit and look for it in all three places.
test("changing the starter post's title updates the home page, sightings list, and feed", () => {
	const dir = mkdtempSync(path.join(tmpdir(), "ssqch-title-"));
	try {
		const bin = fileURLToPath(new URL("packages/ssqch/bin/ssqch.ts", repo));
		const run = (command: string) => {
			const result = spawnSync(process.execPath, [bin, command, "--quiet"], { cwd: dir, encoding: "utf8" });
			assert.equal(result.status, 0, result.stderr);
		};
		run("init");
		const file = path.join(dir, "src/posts/i-know-what-i-saw.md");
		const post = readFileSync(file, "utf8");
		assert.match(post, /^title: I Know What I Saw$/m);
		writeFileSync(file, post.replace("title: I Know What I Saw", "title: I Know What I Probably Saw"));
		run("build");
		for (const output of ["index.html", "tags/sightings/index.html", "feed.xml"]) {
			assert.ok(readFileSync(path.join(dir, "dist", output), "utf8").includes("I Know What I Probably Saw"), output);
		}
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

function withStarter(check: (dir: string, run: (status: number, ...args: string[]) => string) => void) {
	const dir = mkdtempSync(path.join(tmpdir(), "ssqch-starter-"));
	try {
		const bin = fileURLToPath(new URL("packages/ssqch/bin/ssqch.ts", repo));
		const run = (status: number, ...args: string[]) => {
			const result = spawnSync(process.execPath, [bin, ...args], { cwd: dir, encoding: "utf8" });
			assert.equal(result.status, status, result.stdout + result.stderr);
			return result.stdout;
		};
		run(0, "init", "--quiet");
		run(0, "build", "--output", "before");
		check(dir, run);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
}

test("the agent's footer edit reaches the 404 page and leaves the feed alone", () => {
	withStarter((dir, run) => {
		const layout = path.join(dir, "src/_includes/layout.jinja");
		const line = "Follow the Cedar Trail.";
		writeFileSync(layout, readFileSync(layout, "utf8").replace("<footer>", "<footer>" + line));
		assert.ok(JSON.parse(run(0, "build", "--format", "json")).ok);
		const diff = JSON.parse(run(1, "diff", "before", "dist", "--format", "json"));
		assert.ok(page.includes("on " + diff.summary.changed + " pages, including the 404 page"));
		assert.ok(readFileSync(path.join(dir, "dist/404.html"), "utf8").includes(line));
		assert.deepEqual(readFileSync(path.join(dir, "before/feed.xml")), readFileSync(path.join(dir, "dist/feed.xml")));
	});
});

test("the starter passes its link checks even when a rename breaks a bookmark", () => {
	withStarter((dir, run) => {
		const old = "/posts/i-know-what-i-saw/";
		const post = path.join(dir, "src/posts/i-know-what-i-probably-saw.md");
		renameSync(path.join(dir, "src/posts/i-know-what-i-saw.md"), post);
		const text = readFileSync(post, "utf8").replace("title: I Know What I Saw", "title: I Know What I Probably Saw");
		writeFileSync(post, text);
		const build = run(0, "build", "--output", "after");
		const count = /Links\s+(\d+) checked, 0 broken/.exec(build);
		assert.ok(count, build);
		assert.ok(page.includes(count[1] + " links passed."));
		const diff = run(1, "diff", "before", "after");
		assert.ok(diff.includes("- " + old + "\n"), diff);
		assert.match(diff, /feed entries removed/);

		const fix = "permalink: " + old;
		assert.ok(page.includes(fix));
		writeFileSync(post, text.replace(/^---/, "---\n" + fix));
		run(0, "build", "--output", "fixed");
		const fixed = run(1, "diff", "before", "fixed");
		assert.match(fixed, /0 removed/);
		assert.doesNotMatch(fixed, /feed entries removed/);
		assert.match(readFileSync(path.join(dir, "fixed", old, "index.html"), "utf8"), /I Know What I Probably Saw/);
	});
});
