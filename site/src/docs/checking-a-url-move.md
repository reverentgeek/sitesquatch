---
title: "Checking a URL move"
description: "Follow redirects from an old build and check that bookmarks still land on the right section."
---
> [!NOTE]
> **Not released yet.** This ships with the next version of ssqch.

Compare the last published build with the one you plan to deploy when you move pages. A bookmark to `/trails/cedar/#water` can still break after every link on the site has been updated. `ssqch diff --check-redirects` follows the new build's `_redirects` rules and checks the landing page for the old IDs.

Read the full walkthrough and CI script in the terminal with `ssqch docs "Checking a URL move" --all`.

A URL can also stay in a build and start showing a different product. For a catalog with permanent IDs, [compare which record owns each URL](stable-urls.md#compare-which-record-owns-each-url).

## Follow a move through two redirects

Save the published output as `dist-before` and build the change into an empty `dist`. If both versions use ssqch, run `ssqch build --output dist-before` before editing and `ssqch build --output dist` afterward. If you're moving from another generator, use its output as `dist-before`.

To try the check on its own, make two empty folders named `dist-before` and `dist`, and save these three files in them. The old page is `dist-before/trails/cedar/index.html`.

```html
<h1>Cedar Trail</h1>
<h2 id="water">Water</h2>
```

The new page is `dist/guide/cedar/index.html`.

```html
<h1>Cedar Trail</h1>
<h2 id="water-sources">Water sources</h2>
```

The intermediate address was once shared too. Keep both hops in `dist/_redirects`, with a status on each rule.

```text
/trails/cedar/ /field-guide/cedar/ 301
/field-guide/cedar/ /guide/cedar/ 301
```

```sh
ssqch diff dist-before dist --check-redirects --only "**/*.html" --only "**/*.htm"
```

The redirect got us to Cedar Trail. We're still looking for water. The check follows `/trails/cedar/ → /field-guide/cedar/ → /guide/cedar/` and reports `missing-anchor` for `water`. Keep the old ID on the new heading so both the bare URL and the bookmarked section work. For the small example, replace the new page with this HTML. On a real site, make the change in the page's source or template and rebuild.

```html
<h1>Cedar Trail</h1>
<h2 id="water">Water sources</h2>
```

Run the same comparison again. The redirect now reports `ok`. Diff still exits with 1 because the builds differ. The two `--only` globs select HTML pages for comparison. The checker still reads `_redirects` and looks for destinations in the whole new build.

On a real site, you can send both old URLs directly to `/guide/cedar/` to save readers a hop. Check the two builds again after changing the rules.

## Make CI check every removed HTML page

Run the script below after CI has both builds. Supply the last deployed build (or a build of the revision you're comparing against) as the first folder and the proposed build as the second. Save this as `check-redirects.mjs` and run `node check-redirects.mjs dist-before dist` from the project root with ssqch installed locally. The optional third argument is the path to a different ssqch JavaScript or TypeScript CLI entry point.

```js
import { spawnSync } from "node:child_process";

const [before, after, cli = "node_modules/ssqch/bin/ssqch.js"] = process.argv.slice(2);
if (!before || !after) {
	console.error("Usage: node check-redirects.mjs <before> <after> [ssqch entry point]");
	process.exit(2);
}

const diff = spawnSync(process.execPath, [
	cli, "diff", before, after, "--check-redirects", "--format", "json",
	"--only", "**/*.html", "--only", "**/*.htm",
], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });

if (diff.status !== 0 && diff.status !== 1) {
	console.error(diff.error?.message || diff.stderr?.trim() || `ssqch diff failed (exit ${diff.status})`);
	process.exit(2);
}

let report;
try {
	report = JSON.parse(diff.stdout);
	if (!Array.isArray(report.removed) || !Array.isArray(report.redirectChecks)) {
		throw new Error("Expected removed and redirectChecks arrays");
	}
} catch (error) {
	console.error(`Could not read ssqch diff report: ${error.message}`);
	process.exit(2);
}

const checks = new Map(report.redirectChecks.map(check => [check.from, check]));
for (const url of report.removed) {
	const check = checks.get(url);
	if (!check) {
		console.error(`${url}: no matching redirect`);
		process.exitCode = 1;
	} else if (check.status !== "ok") {
		const details = [check.reason, check.missingIds?.join(", ")].filter(Boolean).join("; ");
		console.error(`${check.chain.join(" -> ")}: ${check.status}${details ? ` (${details})` : ""}`);
		process.exitCode = 1;
	}
}
```

Diff exit 0 means the selected files agree. Exit 1 means the builds differ, so the script reads the report in either case. Exit 2 means the comparison failed, and the script passes that failure to CI. The script exits with 1 if any removed HTML page lacks a matching rule or has a result other than `ok`. It exits with 0 when every removed HTML page passes, including when there are no removed pages.

For a page with no matching rule, review whether to restore it, add a redirect, or retire the address deliberately. Review `unverified` results on a deploy preview by opening the old URL, including any bookmark fragment. External destinations and host-specific rules can need that review because diff only reads local output. This script blocks either case until you resolve it or explicitly make an exception in your CI policy. The [redirect check reference](comparing-builds.md#--check-redirects) explains the other statuses.

The company-site example sends the old `/snacks/` addresses to `/provisions/` and uses a splat to carry each product's path across. [Host rules in the company-site example](https://github.com/reverentgeek/sitesquatch/blob/main/examples/sites/company-site/src/_redirects.jinja)
