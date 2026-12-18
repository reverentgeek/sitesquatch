import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { BIN, project, ssqch, write } from "../lib/ssqch.js";

test("the URL move walkthrough catches a lost bookmark and checks CI outcomes", () => {
	const docs = ssqch(["docs", "Checking a URL move", "--all"]);
	assert.equal(docs.code, 0, docs.log);
	assert.match(docs.stdout, /^## Checking a URL move$/m);
	const fences = [...docs.stdout.matchAll(/^```(\w+)\r?\n([\s\S]*?)^```\r?$/gm)];
	const blocks = (language) => fences.filter(match => match[1] === language).map(match => match[2]);
	const [oldPage, movedPage, repairedPage] = blocks("html");
	const [redirects] = blocks("text");
	const [command] = blocks("sh");
	const [script] = blocks("js");
	assert.ok(oldPage && movedPage && repairedPage && redirects && command && script, "the walkthrough supplies both builds, a repair, and the commands");

	const landing = "dist/guide/cedar/index.html";
	const cwd = project({
		"dist-before/trails/cedar/index.html": oldPage,
		"dist-before/map.pdf": "an old asset outside the HTML comparison",
		[landing]: movedPage,
		"dist/_redirects": redirects,
		"check-redirects.mjs": script,
	}, "redirect guide");
	const [, ...args] = command.trim().match(/"[^"]*"|\S+/g).map(arg => arg.replace(/^"|"$/g, ""));
	const checkMove = () => ssqch(args, { cwd });
	const checkCi = (before = "dist-before", after = "dist") => {
		const result = spawnSync(process.execPath, ["check-redirects.mjs", before, after, BIN], { cwd, encoding: "utf8", timeout: 120_000 });
		if (result.error) throw result.error;
		return result;
	};

	const broken = checkMove();
	assert.equal(broken.code, 1, broken.log);
	assert.match(broken.stdout, /\/trails\/cedar\/ -> \/field-guide\/cedar\/ -> \/guide\/cedar\/ \(missing-anchor.*Missing IDs: water/);
	const brokenCi = checkCi();
	assert.equal(brokenCi.status, 1, brokenCi.stderr);
	assert.match(brokenCi.stderr, /missing-anchor.*water/);

	write(cwd, { [landing]: repairedPage });
	const repaired = checkMove();
	assert.equal(repaired.code, 1, repaired.log);
	assert.match(repaired.stdout, /\/trails\/cedar\/ -> \/field-guide\/cedar\/ -> \/guide\/cedar\/ \(ok\)/);
	const repairedCi = checkCi();
	assert.equal(repairedCi.status, 0, repairedCi.stderr);
	const unchangedCi = checkCi("dist", "dist");
	assert.equal(unchangedCi.status, 0, unchangedCi.stderr);

	write(cwd, {
		"dist-before/retired.htm": "<p>No redirect was added.</p>",
		"dist-before/remote/index.html": "<p>Moved off site.</p>",
		"dist/_redirects": `${redirects.trimEnd()}\n/remote/ https://example.org/remote/ 301\n`,
	});
	const review = checkCi();
	assert.equal(review.status, 1, review.stderr);
	assert.match(review.stderr, /\/retired\.htm: no matching redirect/);
	assert.match(review.stderr, /\/remote\/ -> https:\/\/example\.org\/remote\/: unverified/);
	assert.doesNotMatch(review.stderr, /map\.pdf/);

	const error = checkCi("dist-missing");
	assert.equal(error.status, 2, error.stderr);
	assert.match(error.stderr, /dist-missing/);
});
