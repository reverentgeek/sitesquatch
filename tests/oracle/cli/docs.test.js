// From crates/ssqch/tests/cli.rs.
//
// `ssqch docs` keeps up with `ssqch capabilities`: every command, config option and module export
// it lists has a line on the card and an answer by name, and so does every word in the table of
// other generators' words, with its hint's `More: ssqch docs ...` answered too.
//
// The Rust test walks `sitesquatch::equivalents::TABLE` and `OTHER_CONFIGS` directly. Here the
// generators come from `ssqch docs --from nope`'s list, and each generator's words from
// `ssqch docs --from <generator>`, the same table as ssqch prints it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { ssqch, ssqchAsync, pool, expectedVersion } from "../lib/ssqch.js";

// Several generators point to the same answer. All these tests read the same docs, so
// workers can share a lookup even while ssqch is still running. Keep each argument intact.
const lookups = new Map();
function docs(...args) {
	const key = JSON.stringify(args);
	if (!lookups.has(key)) lookups.set(key, ssqchAsync(["docs", ...args]));
	return lookups.get(key);
}

const parse = (args, r) => {
	let result;
	try { result = JSON.parse(r.stdout); } catch (e) { throw new Error(`${JSON.stringify(args)}: ${e.message}: ${r.stdout}${r.stderr}`); }
	assert.equal(result.schemaVersion, 1, JSON.stringify(args));
	return result;
};
const json = async (...args) => parse(args, await docs("--format", "json", ...args));
const text = async (...args) => (await docs(...args)).stdout;

test("offline_help_and_docs_explain_what_uses_saved_responses", async () => {
	// DELIBERATE (0.22): this flag controls ssqch's fetch, which fails without a saved response.
	const description = "Use saved responses for ssqch's `fetch()`. A request without a saved response fails.";
	for (const result of [ssqch(["help", "build"]), await docs("--", "--offline")]) {
		assert.ok(result.ok && result.stdout.includes(description), result.log);
	}
});

test("docs_explain_static_sites_before_the_first_build", async () => {
	const answer = await docs("what is a static site generator");
	assert.ok(answer.ok && answer.stdout.includes("finished web pages") && answer.stdout.includes("host sends"), answer.log);
});

// Ask about independent names up to four at a time. In series this took 706 of the oracle's
// 1,000 seconds on Windows with Node 22.18 (2026-12-10).
test("docs_answer_for_every_name", async () => {
	const caps = JSON.parse(ssqch(["capabilities", "--format", "json"]).stdout);
	const names = (value, key) => value.map((v) => (v !== null && typeof v === "object" ? v[key] : undefined) ?? v);

	// The card has everything capabilities lists, each with a line.
	const card = await json();
	assert.equal(card.version, expectedVersion());
	assert.deepEqual(names(card.commands, "name").sort(), names(caps.commands, "name").sort());
	assert.deepEqual(names(card.configOptions, "name"), names(caps.configOptions, "name"));
	for (const module of caps.modules) {
		const onCard = card.modules.find((m) => m.name === module.name);
		assert.ok(onCard, `the card lacks ${module.name}`);
		assert.deepEqual(names(onCard.exports, "name").sort(), names(module.exports, "name").sort(), module.name);
	}
	for (const key of ["commands", "configOptions", "templateFunctions"]) {
		for (const row of card[key]) {
			assert.ok(row.summary.length > 0, `${key} ${row.name} has no description`);
		}
	}
	for (const module of card.modules) {
		for (const row of module.exports) {
			assert.ok(row.summary.length > 0, `${module.name} ${row.name} has no description in ssqch.d.ts`);
		}
	}

	// Each name has an answer: a command its --help, the rest a part of the docs that writes it as code.
	await pool(names(card.commands, "name"), async (command) => {
		const a = await json(command);
		assert.ok(typeof a.help === "string" && a.help.includes(`Usage: ssqch ${command}`), `${command}: ${JSON.stringify(a)}`);
	});
	const documented = [...names(card.configOptions, "name"), ...names(card.templateFunctions, "name")];
	for (const module of card.modules) documented.push(...names(module.exports, "name"));
	await pool(documented, async (name) => {
		const a = await json(name);
		assert.ok(a.found === true && Array.isArray(a.names) && a.names.length > 0, `${name}: ${JSON.stringify(a)}`);
		assert.ok(typeof a.section?.text === "string" && a.section.text.includes(`\`${name}`), `the docs don't document \`${name}\`: ${JSON.stringify(a)}`);
	});

	// The schema and helper answers include how to use them, beyond the names on the card.
	for (const [name, phrases] of [
		// DELIBERATE: a function's definition answers before examples that only mention it.
		["imagePlugin", ["`imagePlugin(options)`", 'import { imagePlugin } from "ssqch/image"', "widths: [400, 800, 1600]"]],
		["redirectsPlugin", ["`redirectsPlugin(options)`", "aliases", "hostFile"]],
		["robotsPlugin", ["`robotsPlugin(options)`", "training: false", "User-agent: GPTBot"]],
		["atomId", ["absolute URI", "feedId", "outings.xml"]],
		["ics", ["DTSTART", "timeZone"]],
		["podcast", ["enclosure", "dateToRfc822"]],
		["permalink", ["front matter", "permalink: /posts/i-know-what-i-saw/", "ssqch trace src/posts/i-know-what-i-probably-saw.md", "permalink: false"]],
		["schemas", ["catalog.products"]],
		["data schemas", ["catalog.products"]],
		["dataSource", ["dataSource", "file", "line"]],
		["dataError", ["dataError", "file", "line"]],
		["locales", ['["en", "es", "pt-BR"]', "without regard to case", "order of `page.translations`"]],
		["page.lang", ["top-level `lang`", "first source folder", "src/es/senderos.md"]],
		["page.translations", ["{ lang, url }", "including the current page", "final permalinks"]],
		["LocalizedPage", ['import type { LocalizedPage } from "ssqch"', "lang?: string", "translations?: readonly { readonly lang: string, readonly url: string }[]", "Both are absent without `locales`", "empty `translations` list"]],
		["translationKey", ["top-level string", "one published HTML page per language", '`translation` warning']],
		["Why a source file was skipped", ["ssqch trace src/guides/pine.md --env development", "status `1`", "`passthrough`", "`templateFormats`", "`skipped.reason`", "`skipped.pattern`", "`skipped.format`"]],
	]) {
		const answer = await json(name);
		assert.equal(answer.found, true, JSON.stringify(answer));
		for (const phrase of phrases) assert.ok(answer.section?.text?.includes(phrase), JSON.stringify(answer));
	}
	assert.deepEqual((await json("imagePlugin()")).section, (await json("imagePlugin")).section);
	const ids = await json("your own heading ids");
	assert.equal(ids.trailhead?.generator, "vitepress", JSON.stringify(ids));
	for (const phrase of ["`markdown.anchor.slugify`", "`leftDelimiter`", "Only `vuePlugin()` can read that config", "markdown: { headingIds: slugify }"]) assert.ok(ids.trailhead.text.includes(phrase), JSON.stringify(ids));
	const head = await json("what vitepresshead writes");
	assert.equal(head.trailhead?.generator, "vitepress", JSON.stringify(head));
	for (const phrase of ["`titleTemplate`", "`transformPageData()`", "`appearance`", "`lang` and `dir` on `<html>`"]) assert.ok(head.trailhead.text.includes(phrase), JSON.stringify(head));
	const redirects = await json("--", "--check-redirects");
	assert.equal(redirects.found, true, JSON.stringify(redirects));
	for (const phrase of ["ssqch diff dist-before dist --check-redirects", "`--text`", "`missing-anchor`", "`unverified`", "`redirectChecks`"]) {
		assert.ok(redirects.section?.text?.includes(phrase), JSON.stringify(redirects));
	}
	const inOutput = await json("--", "--in-output");
	assert.equal(inOutput.found, true, JSON.stringify(inOutput));
	for (const phrase of ["ssqch trace /guides/pine/ --in-output --format json", "`beforeBuild`", "status `2`", "`pagePresent`", "`navigationFrom`", "`sitemaps`", "`feeds`", "`llmsLists`", "`markdownLinkedFrom`", "`llmsFullCopy`", "`unknown`"]) {
		assert.ok(inOutput.section?.text?.includes(phrase), JSON.stringify(inOutput));
	}
	const inOutputAll = await json("--all", "--", "--in-output");
	assert.ok(inOutputAll.text?.includes("A post with `sitemap: false` and `llms: false`") && inOutputAll.text.includes("the docs starter's sidebar"), JSON.stringify(inOutputAll));

	const guides = [
		["Find a missing page", ["the-stump-has-moved.md --env production", "--env development", "trace src/contact.jinja", "trace /posts/the-stump-has-moved/ --in-output", "trace /docs/guides/trail-cameras/ --in-output", "src/_data/nav.yml"]],
		["Validating a catalog", ["src/_data/catalog.yml", "DataSchemas", "pagination:", "dataSource(", "dataError("]],
		["Checking a URL move", ["--check-redirects", "missing-anchor", "check-redirects.mjs", "redirectChecks"]],
		["Comparing patrol reports", ["compare-patrol.mjs", "dist-before", "--format", "(site)", "github.event.pull_request.base.sha", "working-directory: base", "working-directory: proposed", "run: node compare-patrol.mjs ../base/dist dist"]],
		["Checking the docs sidebar", ["src/_data/nav.yml", "/docs/guides/search/", "sidebar: false"]],
		["Browser code", ["ssqch types --schemas-only", "PUBLIC_TRAIL_UNIT", "200!", "build-service-worker.js", "Content-Security-Policy-Report-Only"]],
		["Use fetched data in offline builds", ["src/_data/issue.js", "response.url", "--offline", "credentials, a query or a fragment"]],
		["TypeScript", ["ssqch types --schemas-only", "ssqch-schemas.d.ts", "Node globals"]],
		["Environment variables", ["PUBLIC_TRAIL_UNIT", "trailUnit | escape", "private environment variables"]],
		["Service workers", ["build-service-worker.js", "dirs.output", "serve --built"]],
	];
	for (const [title, phrases] of guides) {
		const answer = await json(title, "--all");
		assert.equal(answer.found, true, JSON.stringify(answer));
		assert.equal(answer.section?.title, title, JSON.stringify(answer));
		for (const phrase of phrases) assert.ok(answer.text?.includes(phrase), `${title}: missing ${phrase}`);
	}
	const offlineFetch = await json("offline-fetch", "--all");
	assert.equal(offlineFetch.section?.title, "Use fetched data in offline builds", JSON.stringify(offlineFetch));
	assert.ok(offlineFetch.text?.includes('fetch(url, { cache: "1h" })'), JSON.stringify(offlineFetch));

	// DELIBERATE: a passthrough conflict stops the build. Show how to fix it
	// and where a folder lands, even when another page mentions copying CSS.
	const copies = (await json("passthrough")).section.text;
	assert.ok(copies.includes('`{ "src/public": "." }`') && copies.includes("`conflict`") && copies.includes("`permalink`"), copies);

	// These names also occur in logs, filters and examples. The first answer defines the front matter key.
	const frontMatter = new Map([
		["draft", ["`draft: true`", "production builds", "`computed.draft`"]],
		["aliases", ["`aliases: [/snacks/moss-mix/]`", "`redirectsPlugin()`", "`_redirects`"]],
		["nav", ["`pagesTree(collections.docs)`", "`parent`", "`key`", "`order`"]],
		["render", ["`render: [edge, md]`", "`render: false`", "order they run"]],
		["date", ["`page.date`", "`dateFallback: \"git\"`", "`2026-11-22T09:30:00Z`"]],
	]);
	// Two keys, one section.
	for (const name of ["publishDate", "expiryDate"]) {
		const { section } = await json(name);
		assert.equal(section?.title, "`publishDate` and `expiryDate`");
		for (const part of ["`nextChange`", "`timeZone`", "Build on a schedule", "`leaveNoTrace`"]) assert.ok(section.text.includes(part), part);
	}
	const assertFrontMatter = (name, answer) => {
		assert.equal(answer.section?.title, `\`${name}\``, JSON.stringify(answer));
		for (const phrase of frontMatter.get(name)) assert.ok(answer.section.text.includes(phrase), answer.section.text);
	};
	await pool([...frontMatter.keys()], async (name) => assertFrontMatter(name, await json(name)));

	// Another generator's word says ssqch's, and its hint's `More:` answers.
	const generators = /There are: (.*)$/m.exec((await docs("--from", "nope")).log)?.[1].split(", ");
	assert.ok(generators && generators.length >= 5, "no list of generators");
	const words = [];
	for (const generator of generators) {
		const { ok, stdout } = await docs("--from", generator);
		assert.ok(ok, `${generator}: ${stdout}`);
		assert.ok(stdout.toLowerCase().startsWith(`${generator}'s words`), `${generator}: ${stdout}`);
		for (const line of stdout.split("\n")) {
			if (line.startsWith("The trailhead (")) break;
			if (!/^  \S/.test(line)) continue;
			const word = line.trim().split(/\s{2,}/)[0].replace(/ \(works\)$/, "");
			// The table prints a word that ends a family (`eleventy.*`) with its star; the row itself is `eleventy.`.
			words.push([word, word.replace(/\*$/, "")]);
		}
	}
	await pool(words, async ([word, row]) => {
		const a = await json("--", row);
		// A word that's ssqch's too, as something else (`watch`, a command elsewhere, is a config option), answers as ssqch's.
		assert.ok(a.equivalent?.word === row || (Array.isArray(a.names) && a.names.length > 0), `${word}: ${JSON.stringify(a)}`);
		const more = a.equivalent?.more;
		if (typeof more !== "string") return;
		if (more.startsWith("ssqch docs ")) {
			const query = more.slice("ssqch docs ".length).replace(/^"+|"+$/g, "");
			const answer = await json("--", query);
			assert.ok(typeof answer.help === "string" || typeof answer.section?.text === "string", `${word}: More: ${more} has no answer: ${JSON.stringify(answer)}`);
			if (frontMatter.has(query)) assertFrontMatter(query, answer);
		} else {
			assert.ok(more.endsWith("--help"), `${word}: More: ${more} is neither \`ssqch docs\` nor --help`);
		}
	});
	assert.ok(words.length > 20, `only ${words.length} words`);

	// As text.
	let r = await docs("pathPrefix");
	assert.ok(r.ok && r.log.startsWith("`pathPrefix` (Eleventy) works in ssqch too. In ssqch it's `base`") && r.log.includes("| `base` |"), r.log);
	r = await docs("baseURL");
	assert.ok(r.ok && r.log.startsWith("`baseURL` (Hugo) isn't ssqch's word."), r.log);
	r = await docs("content", "schemas");
	assert.ok(r.ok && r.log.startsWith("## Content schemas\n"), r.log);
	// DELIBERATE: the schema guide has two direct lookups for common authoring questions.
	for (const heading of ["Checking a page schema", "Field types"]) {
		const answer = await docs(heading);
		assert.ok(answer.ok && answer.log.includes(`### ${heading}\n`), answer.log);
	}
	// A paragraph's bold label answers its words; a sub-option it defines, its name.
	await pool([["your", "own", "languages"], ["languages"], ["custom", "syntax", "highlighter"]], async (query) => {
		const r = await docs(...query);
		assert.ok(r.ok && r.log.includes("**Your own languages:**"), `${JSON.stringify(query)}: ${r.log}`);
	});
	// New features answer with their whole explanation, not only a line.
	await pool([[["files"], "**Files as data:**"], [["files"], "{ dimensions: true }` adds `width`"], [["dates", "that", "changed"], "**Dates that changed:**"], [["release", "age"], "under `minimumReleaseAgeExclude` in `pnpm-workspace.yaml`"], [["javascript", "properties", "and", "methods"], "`.length` counts a list's items"], [["your", "own", "markdown"], "**Your own Markdown:**"], [["setLibrary"], "give it to `engines` as `md`"], [["caching", "an", "engine"], "With `cache: true`, an engine keeps"], [["markdown-it", "habits"], "so `node.js` stays text"], [["another", "highlighter's", "classes"], "`classes: \"prism\"` gives every token Prism's names"], [["tags"], "**A page for each tag,**"], [["serve.ignore"], "`serve.ignore` lists the files only a watcher reads"], [["watchIgnores"], "In ssqch it's `serve.ignore`"], [["tag", "pages"], "pagination over `collections` itself"], [["cloudflare"], "wrangler.jsonc"], [["Workers", "Builds"], "Workers Builds"], [["a", "move,", "step", "by", "step"], "baseline"], [["a", "feed", "for", "a", "blog"], "writes `dist/feed.xml`, an Atom feed"], [["on", "your", "phone"], "On your network: http://"], [["stopped", "making", "progress"], "something that never finished"], [["a", "jinja", "layout,", "worked", "through"], "The rows above, in one site"], [["a", "sidebar", "from", "front", "matter"], "`pagesTree` builds the sidebar"], [["photo", "album"], "A page for each album"], [["your", "own", "highlighter,", "step", "by", "step"], "highlighters/trail-log.js"], [["what", "a", "hook", "and", "a", "transform", "get"], "**The hooks' order:**"], [["equal", "dates"], "**Equal dates:**"], [["multilingual"], "`multilingual` example"], [["SSQCH_INCREMENTAL"], "**What a rebuild renders:**"], [["what", "a", "rebuild", "renders"], "renders every page on every rebuild"], [["afterBuild"], "`{ run, reads: \"output\" }`"], [["reads", "output"], "`{ run, reads: \"output\" }`"], [["page.updated"], "the first commit after `ssqch init` doesn't make every post"], [["date", "without", "a", "schema"], "ssqch checks a page's `date` itself, on every page"], [["a", "post's", "updated", "line"], "{% set changed = updated or page.updated %}"], [["a", "page", "that", "looks", "out", "of", "date"], "Serve again with every page rendered on every rebuild: `SSQCH_INCREMENTAL=0 ssqch serve`"], [["Images", "from", "eleventy-img"], "An animated GIF"], [["Keeping", "markdown-it"], "md.disable(\"code\")"], [["sharpAvifOptions"], "avifQuality"], [["sindresorhus"], "decamelize: false"], [["redirects.json", "and", "robots.txt"], "jekyll-redirect-from's redirects.json"], [["Image", "quality"], "which Hugo 0.163 deprecated for one per format"], [["Helpers", "that", "read", "the", "page"], "otherHelper.call(this"], [["A", "filter", "that", "needs", "the", "page"], "pageRelative: function"], [["pycon"], "pycon: \"python\""], [["MDX", "codemod"], "const CONTAINERS = {"], [["Beyond", "the", "pages"], "process.loadEnvFile"], [["extra_syntaxes_and_themes"], "Your `.sublime-syntax` files load as they are"], [["--from", "zola"], "only dates changed (2025 -> 2026)"], [["--from", "astro"], "webpQuality: 80"], [["titles", "repeat"], "### A page per item when titles repeat"], [["avifSpeed"], "becomes `avifEffort: 2`"], [["quality", "numbers", "from", "0.7"], "| 60 | `48` | `72` |"], [["AVIF", "effort", "costs"], "`4` takes 4 to 5 times as long"], [["ssqch's", "cache"], "- **ssqch's cache:**"]], async ([query, want]) => {
		const r = await docs(...query);
		assert.ok(r.ok && r.log.includes(want), `${JSON.stringify(query)}: ${r.log}`);
	});
	// Added in 0.14 (Squatch Snacks, D1): a plain word counts more where it's written as code, so
	// `picture` finds `<picture>` and not slugger's "Misc Pictures".
	r = await docs("picture");
	// DELIBERATE (0.16.3): from the image plugin's own "Images" section, where it was the home page's line.
	assert.ok(r.ok && r.log.startsWith("From \"Images\"") && r.log.includes("`<picture>`") && !r.log.includes("slugger"), r.log);
	// Added with the Squatch Snacks rerun: the plugin option, and the topics its agent looked for
	// and didn't find.
	await pool([[["notFound"], "`notFound: \"/404.html\"` (with `hostFile: true`)"], [["moving", "a", "page"], "### Moving a page"], [["structured", "data"], "### Structured data (JSON-LD)"], [["analytics"], "A script for production only, such as analytics"], [["csv"], "return dataSource("], [["money", "and", "units"], "### Money and units"], [["a", "default", "date"], "### A default date that a page's own beats"], [["stylus"], "Stylus as a `beforeBuild` command, with nib"], [["math"], "`math: { render: \"katex\" }`"], [["katex"], "katex"], [["mathjax"], "MathJax"], [["reactPlugin"], "reactPlugin()"], [["ssqch/react"], "React components in a site's pages and layouts"], [["React", "components"], "## React components"], [["when", "the", "reference", "isn't", "what", "it", "seems"], "**Bundlers and linked installs.**"], [["fence"], "{# src/_includes/hooks/fence.njk #}"]], async ([query, want]) => {
		const r = await docs(...query);
		assert.ok(r.ok && r.log.includes(want), `${JSON.stringify(query)}: ${r.log}`);
	});
	// The image quality options, on sharp's scale, with their defaults.
	r = await docs("avifEffort");
	// DELIBERATE (0.16.3): the image plugin's options are a table on its own "Images" section, and a
	// name answers with its row.
	assert.ok(r.ok && r.log.includes("| `avifEffort` | `2` | sharp's AVIF effort, from 0 (fastest) to 9"), r.log);
	r = await docs("images");
	// DELIBERATE (0.18.0): a section inside a page names the page first, as a passage does: "The
	// build" on its own read as any site's, and it's Netlify's (the 2026-12-02 runs).
	// DELIBERATE (0.18.2): Images is a page of its own, since the gear shed's options as tables
	// outgrew the site's 100 KB page budget; the page answers whole.
	assert.ok(r.ok && r.log.startsWith("## Images\n") && r.log.includes("| `formats` | `[\"webp\", \"auto\"]` |"), r.log);
	r = await docs();
	assert.ok(r.ok && r.log.includes("\n  leaveNoTrace ") && r.log.includes("\n    imagePlugin ") && r.log.includes("\nTopics\n  Gear up: install, "), r.log); // DELIBERATE (0.13): display titles (the audit's plan, step 5).
	r = await docs("pinecone", "crunch", "sightings");
	assert.ok(!r.ok && r.log.includes("no tracks of \"pinecone crunch sightings\" in the docs"), r.log);
	r = await docs("leaveNoTrance");
	assert.ok(!r.ok && r.log.includes("(did you mean `leaveNoTrace`?)"), r.log);
	// Words that miss can still point somewhere: a generator's card, or one word that has an answer.
	r = await docs("eleventy", "shortcode", "sightings");
	assert.ok(!r.ok && r.log.includes("in the docs. Try `ssqch docs --from eleventy`, or `ssqch docs` for everything."), r.log);
	r = await docs("pinecone", "base", "sightings");
	assert.ok(!r.ok && r.log.includes("in the docs. Try `ssqch docs base`, or `ssqch docs` for everything."), r.log);

	// Every generator that has a row or a config ssqch recognizes has field notes (see the top of this file).
	// DELIBERATE (0.10): the docs are sitesquatch.dev's pages (site/src/docs/), so a trailhead is
	// named by its page there, not a path in the repository.
	r = await docs("--from", "eleventy");
	assert.ok(r.ok && r.log.includes("\n  pathPrefix ") && r.log.includes("The trailhead (https://sitesquatch.dev/docs/trailheads/from-eleventy/):\n\n# Trailhead: moving from Eleventy"), r.log);
	r = await docs("--from", "hugoo");
	// Jekyll's trailhead (2026-11-18, from the opensource.guide study).
	const jekyll = await docs("--from", "jekyll");
	assert.ok(jekyll.ok && jekyll.log.includes("The trailhead (https://sitesquatch.dev/docs/trailheads/from-jekyll/):\n\n# Trailhead: moving from Jekyll"), jekyll.log);
	assert.ok(!r.ok && r.log.includes("--from hugoo: no trailhead for that generator (did you mean `hugo`?)"), r.log);
	assert.equal((await json("--from", "hugo")).generator, "Hugo");
	for (const args of [["--from", "hugoo"], ["--from", "hugo", "draft"]]) {
		const bad = await docs("--format", "json", ...args);
		assert.equal(bad.code, 1, bad.log);
		const report = parse(args, bad);
		assert.deepEqual(report, { schemaVersion: 1, ok: false, error: bad.stderr.trim().replace(/^error: /, "") });
		assert.match(report.error, /^--from/);
	}
	const miss = await docs("--format", "json", "pinecone crunch sightings");
	assert.equal(miss.code, 1, miss.log);
	assert.equal(parse(["pinecone crunch sightings"], miss).found, false);
});

// The two migrations of 2026-11-18 asked `ssqch docs` for these and got a table row, a list of
// option names, or nothing (opensource.guide's and expressjs.com's issues.md): each answers with
// its explanation now.
test("docs_explain_what_migrations_asked_about", async () => {
	for (const [query, says] of [
		["containers", "a block between `::: name` and `:::`"],
		["pagination", "one template makes a page for each item"],
		["data", "is called on each build, and what it answers is that name's value"],
		["i18n", "_data/i18n/<lang>.json"],
		["translations", "build a language switcher"],
		["hreflang", "writes automatic alternates when at least two translations are eligible"],
		["seo", "a partial in its layout"],
		// Added in 0.11: what the Jekyll and Eleventy moves needed.
		// DELIBERATE (0.13): the other generators' options are modules, documented in their trailheads.
		["fromJekyll", "and kramdown's Markdown"],
		["headingIds", "`\"kramdown\"` matches Jekyll's"],
		["markdown-it-anchor", "markdown-it-anchor"],
		["charset", "`charset`: `false` leaves out"],
		["ref-common", "each varying file's most common version"],
		["From jekyll-seo-tag", "jekyll-seo-tag 2.8 writes"],
		["sitemapPlugin", "jekyll-sitemap"],
		["rssDate", "`rssDate` and `rssLastUpdatedDate`"],
		// From the httpx move: what a filter sees, and MkDocs' templates and Markdown.
		["this.page", "`this.page` is the page being rendered"],
		["safe", "marks a function's answer as HTML"],
		["fromMkdocs", "MkDocs' Markdown as defaults (Python-Markdown's reading"],
		// Added in 0.14.1, from Squatch Snacks (D1, D6): what it asked and couldn't find, and a
		// section inside another by `Parent > Child`, its code whole.
		["art direction", "another crop on a phone (art direction"],
		["netlify forms", "Netlify Forms work on a page ssqch built"],
		["forms", "Netlify Forms work on a page ssqch built"],
		["dark mode", "the starters follow the reader's setting"],
		["On a host > Netlify", "function prefersMarkdown(accept)"],
		["Serving Markdown to agents > Netlify", "export const config = { path: \"/*\""],
		// A paragraph labeled with the words is the main docs' answer, before a trailhead's heading:
		// it was the Hugo trailhead's table (the Stump Café study).
		["render hooks", "templates in `_includes/hooks/` take over how parts of Markdown render"],
		// The Stump Café study's agent asked these and got "no tracks" (cafe D1).
		["downloaded template", "A template you downloaded"],
		["html template", "A template you downloaded"],
	]) {
		const a = await json(query);
		// DELIBERATE (0.13): a trailhead's own heading answers with its section (`From jekyll-seo-tag`, which moved there).
		assert.ok(a.found && (a.section?.text ?? a.trailhead?.text ?? "").includes(says), `${query}: ${JSON.stringify(a).slice(0, 400)}`);
	}
});

// Added in 0.16: with no name to point at, a miss names the sections that have every word of it,
// and none when a word is one the docs never use or the only sections have a common word.
// DELIBERATE: "service workers" and "environment variables" now answer with their Browser code sections.
test("docs_name_the_topics_with_the_words_when_no_name_has_them", async () => {
	const r = await docs("release tags");
	assert.ok(!r.ok && r.log.includes('no tracks of "release tags" in the docs; its words are in "Templates and data"'), r.log);
	// DELIBERATE (0.24): "Configuring a site" was third for a "not released yet" note, gone with the release.
	assert.deepEqual((await json("release tags")).topics, ["Templates and data", "known gaps", "Choose colors and languages for code"]);
	assert.deepEqual((await json("pinecone counter")).topics, []);
	assert.deepEqual((await json("redirect environment")).topics, []);
	assert.deepEqual((await json("feeds and things zzq")).topics, []);
});

// Added in 0.14.1: a query nothing answers and nothing is spelled like names the names with a
// word of it in them, and a section lists a title two pages share with its parent.
test("docs_name_what_is_nearest_when_nothing_answers", async () => {
	let r = await docs("feeds and things zzq");
	assert.ok(!r.ok && r.log.includes("no tracks of \"feeds and things zzq\" in the docs; nearest names: `feedHtml`, `feedPlugin`."), r.log);
	assert.deepEqual((await json("feeds and things zzq")).nearest, ["feedHtml", "feedPlugin"]);
	r = await docs("On a host");
	assert.ok(r.log.includes("\"On a host > Netlify\""), r.log);
});

// Added in 0.11, from the fresh a11yproject.com rerun: a page's file name (as its link ends)
// answers with that page, and a trailhead's with `--from`'s answer, not a search for the words.
test("docs_answer_a_pages_file_name_with_the_page", async () => {
	// DELIBERATE (0.13): pages have display titles, with the plain words after the theme.
	const comparing = await text("comparing-builds");
	assert.ok(comparing.startsWith("## Has the stump moved? Comparing two builds\n"), comparing.slice(0, 200));
	assert.ok((await text("/docs/comparing-builds/")).startsWith("## Has the stump moved? Comparing two builds\n"));
	assert.ok((await text("comparing", "two", "builds")).startsWith("## Has the stump moved? Comparing two builds\n"), "the plain words still find it");
	assert.equal(await text("from-eleventy"), await text("--from", "eleventy"));
	assert.equal(await text("trailheads/from-jekyll.md"), await text("--from", "jekyll"));
	const components = await text("from-component-frameworks");
	assert.ok(components.startsWith("# Trailhead: moving from Astro"), components.slice(0, 200));
	// Eleventy's collection helpers answer, and say they work.
	const next = await text("getNextCollectionItem");
	assert.ok(next.includes("works in ssqch too") && next.includes("navPager(collection, page.url).next"), next);
	const tree = await text("pagesTree");
	assert.ok(tree.includes("{ root: \"Feature\" }"), tree);
	// DELIBERATE (0.16.3), new-docs2 D4: a name that's a page's title too answers with the page,
	// after the name's lines. `markdown` gave the option's row and an excerpt, and the agent asking
	// for line marks found them only with `ssqch docs "Markdown"`.
	const markdown = await text("markdown");
	assert.ok(markdown.startsWith("`markdown` (config option): "), markdown.slice(0, 200));
	assert.ok(markdown.includes("\n## Markdown\n"), markdown.slice(0, 600));
	assert.ok(markdown.includes("{1,4-6}"), "the page's line marks are in the answer");
	assert.equal((await json("markdown")).section.title, "Markdown");
});

// DELIBERATE (0.17): `--all` prints a topic with every section under it, or with no name, the
// whole documentation. The Stump Cafe study's agent read the bundled pages by hand to see a topic
// whole (cafe D2); a topic's answer lists the sections under it and says `--all` prints them.
test("docs_all_prints_a_topic_whole", async () => {
	const topic = await text("Configuring a site");
	assert.ok(topic.includes("\nIn this section (ssqch docs \"<title>\", or add --all for all of them): \"What a hook and a transform get\""), topic.slice(-400));
	assert.ok(!topic.includes("\n### Configuring with TOML\n"), "without --all, the sections under it are only named");
	const whole = await text("Configuring a site", "--all");
	assert.ok(whole.startsWith("## Configuring a site\n") && whole.includes("\n### What a hook and a transform get\n") && whole.includes("\n### Configuring with TOML\n"), whole.slice(0, 200));
	assert.ok(!whole.includes("In this section"), "--all prints the sections, not their list");
	assert.equal((await json("--all", "Configuring a site")).text, whole);
	const everything = await text("--all");
	assert.ok(everything.includes("\n## Configuring a site\n") && everything.includes("\n### Configuring with TOML\n") && everything.length > whole.length * 5, everything.slice(0, 200));
});
