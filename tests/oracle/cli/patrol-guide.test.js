import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { BIN, project, ssqch, write } from "../lib/ssqch.js";

test("the patrol walkthrough detects new findings even when warning totals match", () => {
	const docs = ssqch(["docs", "comparing-patrol-reports", "--all"]);
	assert.equal(docs.code, 0, docs.log);
	assert.match(docs.stdout, /^## Comparing patrol reports\r?$/m);
	const scripts = [...docs.stdout.matchAll(/^```js\r?\n([\s\S]*?)^```\r?$/gm)];
	assert.equal(scripts.length, 1, "the walkthrough supplies the comparator to copy");

	const page = "<!doctype html><html><head><title>Trails</title><meta name=\"description\" content=\"Trail notes\"></head><body><main><h1>Trails</h1></main></body></html>";
	const noHeading = page.replace("<h1>Trails</h1>", "<p>Trails</p>");
	const files = { "compare-patrol.mjs": scripts[0][1] };
	for (const dir of ["dist-before", "dist"]) {
		files[`${dir}/404.html`] = page.replace("<h1>Trails</h1>", "<h1>Lost the trail</h1>");
		files[`${dir}/robots.txt`] = "User-agent: *\nAllow: /\n";
		files[`${dir}/sitemap.xml`] = '<?xml version="1.0"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"></urlset>';
		files[`${dir}/trail notes/old/index.html`] = noHeading;
	}
	files["dist-before/cedar/index.html"] = noHeading;
	files["dist-before/ridge/index.html"] = page;
	files["dist/cedar/index.html"] = page;
	files["dist/ridge/index.html"] = noHeading;
	const cwd = project(files, "patrol guide");
	const run = (...args) => {
		const result = spawnSync(process.execPath, ["compare-patrol.mjs", ...args], { cwd, encoding: "utf8", timeout: 120_000 });
		if (result.error) throw result.error;
		return result;
	};
	const summary = (result, status, lines) => {
		assert.equal(result.status, status, result.stderr);
		assert.deepEqual(result.stdout.trimEnd().split(/\r?\n/), lines);
	};
	const fails = (result, message) => {
		assert.equal(result.status, 2, result.stdout + result.stderr);
		assert.equal(result.stdout, "");
		assert.match(result.stderr, message);
	};

	summary(run("dist-before", "dist", BIN), 1, [
		"New (1)", "  no-h1 ridge/index.html",
		"Resolved (1)", "  no-h1 cedar/index.html",
		"Persistent (2)", '  no-h1 "trail notes/old/index.html"', "  no-llms (site)",
	]);
	summary(run("dist", "dist", BIN), 0, [
		"New (0)", "Resolved (0)",
		"Persistent (3)", "  no-h1 ridge/index.html", '  no-h1 "trail notes/old/index.html"', "  no-llms (site)",
	]);
	write(cwd, {
		"dist/llms.txt": "# Trails\n",
		"dist/ridge/index.html": page,
		"dist/trail notes/old/index.html": page,
	});
	summary(run("dist-before", "dist", BIN), 0, [
		"New (0)",
		"Resolved (3)", "  no-h1 cedar/index.html", '  no-h1 "trail notes/old/index.html"', "  no-llms (site)",
		"Persistent (0)",
	]);
	summary(run("dist", "dist-before", BIN), 1, [
		"New (3)", "  no-h1 cedar/index.html", '  no-h1 "trail notes/old/index.html"', "  no-llms (site)",
		"Resolved (0)", "Persistent (0)",
	]);
	fails(run("missing-before", "dist", BIN), /ssqch patrol for missing-before failed:/);
	fails(run("dist-before", "missing-after", BIN), /ssqch patrol for missing-after failed:/);
	fails(run("dist-before"), /Usage: node compare-patrol\.mjs/);

	// Exercise failures the real CLI cannot produce with this fixture, and ensure a
	// changed message or duplicate entry does not turn an old pair into a new one.
	const warning = { code: "no-h1", message: "Missing heading", files: ["cedar/index.html"] };
	const report = (warnings) => ({ schemaVersion: 1, output: "dist", pages: 1, copies: 0, signs: {}, warnings });
	const good = report([warning]);
	const mock = {
		baseline: { status: 1, stdout: JSON.stringify(good) },
		duplicates: { status: 1, stdout: JSON.stringify(report([warning, { ...warning, message: "Different wording", files: ["cedar/index.html", "cedar/index.html"] }])) },
		malformed: { status: 1, stdout: "{" },
		"wrong-version": { status: 1, stdout: JSON.stringify({ ...good, schemaVersion: 2 }) },
		"invalid-finding": { status: 1, stdout: JSON.stringify(report([{ ...warning, files: "cedar/index.html" }])) },
		"failed-command": { status: 2, stdout: JSON.stringify(good) },
		"failed-report": { status: 1, stdout: JSON.stringify({ ...good, ok: false }) },
	};
	write(cwd, { "patrol-fixture.mjs": `
import assert from "node:assert/strict";
import path from "node:path";
const [command, folder, ...flags] = process.argv.slice(2);
assert.equal(command, "patrol");
assert.deepEqual(flags, ["--format", "json"]);
const { stdout, status } = ${JSON.stringify(mock)}[path.basename(folder)];
process.stdout.write(stdout);
process.exitCode = status;
` });
	const fixture = path.join(cwd, "patrol-fixture.mjs");
	summary(run("baseline", "duplicates", fixture), 0, [
		"New (0)", "Resolved (0)", "Persistent (1)", "  no-h1 cedar/index.html",
	]);
	fails(run("baseline", "malformed", fixture), /ssqch patrol for malformed failed:.*JSON/);
	fails(run("baseline", "wrong-version", fixture), /ssqch patrol for wrong-version failed:.*schemaVersion/);
	fails(run("baseline", "invalid-finding", fixture), /ssqch patrol for invalid-finding failed:.*file names/);
	fails(run("baseline", "failed-command", fixture), /ssqch patrol for failed-command failed:.*exit 2/);
	fails(run("baseline", "failed-report", fixture), /ssqch patrol for failed-report failed:.*patrol reported a failure/);
});
