---
title: "Comparing patrol reports"
description: "Fail a pull request when patrol finds a new warning in the proposed build."
---
Use the pull request's base commit as the reference when you want to keep existing [patrol](patrol.md) findings visible and block any new ones. Run the same ssqch CLI on both build folders so the comparison uses the same checks.

## Compare two build folders

Save this as `compare-patrol.mjs` in your project root. With ssqch installed locally, run `node compare-patrol.mjs dist-before dist`, passing the base build first. The optional third argument is the path to a JavaScript or TypeScript ssqch entry point. Read the full guide in the terminal with `ssqch docs "Comparing patrol reports" --all`.

```js
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";

const args = process.argv.slice(2);
if (args.length < 2 || args.length > 3 || args.some(arg => arg.length === 0)) {
	console.error("Usage: node compare-patrol.mjs <before> <after> [ssqch entry point]");
	process.exit(2);
}
const [before, after, cli = "node_modules/ssqch/bin/ssqch.js"] = args;

function display(value) {
	if (value !== "(site)" && !/[\s\p{Cc}\p{Cf}"\\]/u.test(value)) return value;
	return JSON.stringify(value).replace(/[\p{Cc}\p{Cf}\u2028\u2029]/gu, character =>
		`\\u{${character.codePointAt(0).toString(16)}}`);
}

function isNonemptyString(value) {
	return typeof value === "string" && value.length > 0;
}

function readFindings(folder) {
	try {
		const patrol = spawnSync(process.execPath, [
			resolve(cli), "patrol", resolve(folder), "--format", "json",
		], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
		if (patrol.error) throw patrol.error;
		if (patrol.signal) throw new Error(`terminated by ${patrol.signal}`);
		const detail = patrol.stderr.trim();
		if (patrol.status !== 0 && patrol.status !== 1) {
			throw new Error(detail ? `exit ${patrol.status}: ${detail}` : `exit ${patrol.status}`);
		}
		if (!patrol.stdout.trim()) throw new Error(detail || "expected a JSON report on stdout");

		const report = JSON.parse(patrol.stdout);
		if (report?.ok === false) throw new Error("patrol reported a failure");
		if (report?.schemaVersion !== 1 || !Array.isArray(report.warnings)) {
			throw new Error("expected schemaVersion 1 and a warnings array");
		}
		const findings = new Map();
		for (const warning of report.warnings) {
			if (!isNonemptyString(warning?.code) || !Array.isArray(warning.files) || !warning.files.every(isNonemptyString)) {
				throw new Error("expected each warning to have a nonempty code and an array of nonempty file names");
			}
			for (const file of warning.files.length ? warning.files : [null]) {
				const pair = [warning.code, file];
				findings.set(JSON.stringify(pair), pair);
			}
		}
		return findings;
	} catch (error) {
		console.error(`ssqch patrol for ${display(folder)} failed: ${display(error.message)}`);
		process.exit(2);
	}
}

function compareText(a, b) {
	if (a < b) return -1;
	if (a > b) return 1;
	return 0;
}

function printFindings(label, findings) {
	findings.sort(([codeA, fileA], [codeB, fileB]) =>
		compareText(codeA, codeB) || compareText(fileA ?? "", fileB ?? ""));
	console.log(`${label} (${findings.length})`);
	for (const [code, file] of findings) {
		console.log(`  ${display(code)} ${file === null ? "(site)" : display(file)}`);
	}
}

const oldFindings = readFindings(before);
const newFindings = readFindings(after);
const added = [];
const resolved = [];
const persistent = [];
for (const [key, pair] of newFindings) {
	(oldFindings.has(key) ? persistent : added).push(pair);
}
for (const [key, pair] of oldFindings) {
	if (!newFindings.has(key)) resolved.push(pair);
}

printFindings("New", added);
printFindings("Resolved", resolved);
printFindings("Persistent", persistent);
process.exitCode = added.length ? 1 : 0;
```

The script reads patrol's JSON at exit 0 (clear) or 1 (findings). It compares each `(code, file)` pair once and treats an empty `files` array as one site-wide finding. It uses every `files` value as reported, including absolute paths and broken link targets. Changes to messages or report counts have no effect. Leave off `--allow` so every finding is included. A file rename can resolve the old pair and add a new one, and repeating the same code on a file still counts as one finding.

Suppose the base build has a `no-description` finding on `oak/index.html` and has no sitemap. The proposed build adds Oak's description, adds `cedar/index.html` without a description, and still has no sitemap. Both builds have two findings, but the script exits with 1.

```text
New (1)
  no-description cedar/index.html
Resolved (1)
  no-description oak/index.html
Persistent (1)
  no-sitemap (site)
```

With no new findings, the script exits with 0 even if some persist. If either patrol fails or produces an unreadable or incompatible report, the script names the folder and exits with 2 before printing a comparison. Incorrect usage also exits with 2.

## Check each pull request in GitHub Actions

Commit the script at your project root and save this workflow as `.github/workflows/patrol.yml`. It assumes both revisions have an npm lockfile and an `npm run build` script that writes an untracked `dist/` directory, and that the proposed revision installs ssqch locally. If your build writes to `_site/` or another directory, pass that revision's actual output path in the comparison step. Each checkout builds in its own directory on the same Node version.

```yaml
name: Patrol
on: pull_request

permissions:
  contents: read

jobs:
  compare-patrol:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
        with:
          ref: ${{ github.event.pull_request.base.sha }}
          path: base
          persist-credentials: false
      - uses: actions/checkout@v7
        with:
          ref: ${{ github.sha }}
          path: proposed
          persist-credentials: false
      - uses: actions/setup-node@v6
        with:
          node-version: 24
          package-manager-cache: false
      - name: Build the pull request base
        working-directory: base
        run: |
          npm ci
          npm run build
      - name: Build the proposed merge
        working-directory: proposed
        run: |
          npm ci
          npm run build
      - name: Compare patrol reports
        working-directory: proposed
        run: node compare-patrol.mjs ../base/dist dist
```

The first checkout is the base commit recorded for this pull request. The second is GitHub's proposed merge commit, so the check runs on what would land on the base branch. The comparison reads both outputs with the CLI installed in `proposed`. This workflow runs pull request code with read-only repository access and needs no configured secrets. Require the `compare-patrol` check in your branch rules to block merges with new findings.
