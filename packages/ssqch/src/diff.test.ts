// From crates/sitesquatch/src/diff.rs.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { canonicalTag, canonicalText, canonicalUrl, compare, compareRuns, diffJson, diffText, isSame, keyed, knownChange, runsJson, runsText, tokens, withoutFingerprints } from "./diff.ts";
import type { DiffOptions } from "./diff.ts";
import { globToRegExp } from "./glob.ts";

const options = (more: Partial<DiffOptions> = {}): DiffOptions => ({ exact: false, ignore: [], only: undefined, lines: 0, ...more });

function build(files: Record<string, string>): string {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ssqch-diff-"));
	for (const [file, text] of Object.entries(files)) {
		fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
		fs.writeFileSync(path.join(dir, file), text);
	}
	return dir;
}

test("redirect_checks_follow_removed_urls_to_files_outside_the_diff", async () => {
	const before = build({ "old/cedar/index.html": '<h2 id="trail">Cedar</h2>', "old/pine/index.html": "Pine" });
	const after = build({ "new/cedar/index.html": '<h2 id="trail">Cedar</h2>', "_redirects": "/old/* /moved/:splat 301\n/moved/* /new/:splat 301\n" });
	const selection = { only: [globToRegExp("old/**")], exclude: [globToRegExp("old/pine/**")] };
	const unchecked = await compare(before, after, options(selection));
	assert.deepEqual(unchecked.redirects, { "/old/cedar/": "/moved/:splat" });
	assert.equal(Object.hasOwn(diffJson(unchecked, 0), "redirectChecks"), false);
	assert.match(diffText(unchecked, 0, false), /\(redirected to \/moved\/:splat\)/);
	const checked = await compare(before, after, options({ ...selection, checkRedirects: true, exact: true, ungrouped: true, ignore: [/trail/g] }));
	assert.deepEqual(checked.removed, ["/old/cedar/"]);
	assert.deepEqual(checked.redirects, unchecked.redirects);
	assert.deepEqual(diffJson(checked, 0).redirectChecks, [{ from: "/old/cedar/", to: "/new/cedar/", chain: ["/old/cedar/", "/moved/cedar/", "/new/cedar/"], status: "ok" }]);
	assert.match(diffText(checked, 0, false), /Redirect checks \(1\)\n  \/old\/cedar\/ -> \/moved\/cedar\/ -> \/new\/cedar\/ \(ok\)/);
	assert.doesNotMatch(diffText(checked, 0, false), /redirected to/);
});

test("redirect_checks_are_reported_even_with_no_differences_or_collapsed_removals", async () => {
	const before = build(Object.fromEntries(Array.from({ length: 6 }, (_, i) => [`img/AbcDefGhi${i}-256.jpg`, "Pine"])));
	const after = build({ "_redirects": "/img/* /missing/:splat 301" });
	const enabled = options({ checkRedirects: true, exact: true });
	const same = await compare(before, before, enabled);
	assert.equal(isSame(same), true);
	assert.deepEqual(diffJson(same, 0).redirectChecks, []);
	assert.match(diffText(same, 0, false), /Redirect checks \(0\)/);
	const report = await compare(before, after, enabled);
	assert.equal(isSame(report), false);
	assert.equal(report.redirectChecks?.length, 6);
	assert.match(diffText(report, 0, false), /6 images named by an id/);
	assert.match(diffText(report, 0, false), /Redirect checks \(6\)/);
	assert.match(diffText(report, 0, false), /\/img\/AbcDefGhi5-256\.jpg -> \/missing\/AbcDefGhi5-256\.jpg \(missing(?:\)|:)/);
});

test("html_is_compared_as_tags_and_text", () => {
	const t = tokens("<p class=\"a\">Hello\n   <b>big</b> world</p>\n<pre>  keep\n    this</pre><!-- c --><script>let a = '<p>';</script>");
	assert.deepEqual(t.map((x) => [x.tag, x.text]), [
		[true, "<p class=\"a\">"],
		[false, "Hello "],
		[true, "<b>"],
		[false, "big"],
		[true, "</b>"],
		[false, " world"],
		[true, "</p>"],
		[true, "<pre>"],
		[false, "  keep"],
		[false, "    this"],
		[true, "</pre>"],
		[true, "<!-- c -->"],
		[true, "<script>"],
		[false, "let a = '<p>';"],
		[true, "</script>"],
	]);
});

test("spaces_that_show_and_names_with_dates_count", () => {
	const texts = (html: string) => tokens(html).map((t) => t.text);
	// A space next to an inline tag is visible; between block tags it isn't.
	assert.notDeepEqual(texts("<p>a<b>b</b></p>"), texts("<p>a <b>b</b></p>"));
	assert.notDeepEqual(texts("<a>x</a><a>y</a>"), texts("<a>x</a> <a>y</a>"));
	assert.deepEqual(texts("<div><p>a</p><p>b</p></div>"), texts("<div>\n  <p>a</p>\n  <p>\n    b\n  </p>\n</div>\n"));
	// Whitespace that shows: in a field's value, a <pre>'s blank line, an attribute's value.
	assert.notDeepEqual(texts("<textarea>  pine</textarea>"), texts("<textarea>pine</textarea>"));
	assert.notDeepEqual(texts("<pre>pine\n\ncone</pre>"), texts("<pre>pine\ncone</pre>"));
	assert.notDeepEqual(texts("<p title=\"pine  cone\">Trail</p>"), texts("<p title=\"pine cone\">Trail</p>"));
	// Whitespace between attributes doesn't, and neither does the newline after <pre>.
	assert.deepEqual(texts("<p  class=\"a\"\n   id=\"b\" >x</p><br />"), texts("<p class=\"a\" id=\"b\">x</p><br/>"));
	assert.deepEqual(texts("<pre>\npine</pre>"), texts("<pre>pine</pre>"));
	// Unicode's spaces are spaces, as they were to 0.7 (a no-break space, a line separator).
	assert.deepEqual(texts("<p>pine   cone</p>"), texts("<p>pine cone</p>"));
	// A fingerprint goes; a date in a file's name stays.
	assert.equal(withoutFingerprints("/assets/index.3f2a1b4c.css /a/app.00112233.js"), "/assets/index.css /a/app.js");
	assert.equal(withoutFingerprints("/files/report.20240101.pdf /files/notes.19991231.txt"), "/files/report.20240101.pdf /files/notes.19991231.txt");
	assert.equal(withoutFingerprints("app.3f2a1b4c.json app.3f2a1b4c.jsx"), "app.json app.3f2a1b4c.jsx");
	// Vite's and Rollup's base64url hashes, after a `.` or a `-` (vuejs.org's move); a word stays.
	assert.equal(withoutFingerprints("/assets/style.Bfpn8qS8.css /assets/index-D_xVD091.js /a/chunk.Bem-lx-m.js"), "/assets/style.css /assets/index.js /a/chunk.js");
	assert.equal(withoutFingerprints("/js/my-Template.js /js/trail-12345678.js /js/pine-cones.js"), "/js/my-Template.js /js/trail-12345678.js /js/pine-cones.js");
});

test("noise_is_ignored_and_changes_are_classified", async () => {
	const page = (css: string, body: string) => `<html><head><title>T</title><meta name="generator" content="SiteSquatch v${css.length}"><link rel="stylesheet" href="/assets/index.${css}.css" integrity="sha384-${css}"></head><body>${body}</body></html>`;
	const before = build({
		"index.html": page("11111111", "<h2 id=\"team\">Team</h2><p>Old   text</p>"),
		"same/index.html": page("11111111", "<p>Same</p>"),
		"markup/index.html": page("11111111", "<p>Words</p>"),
		"old/index.html": "<p>bye</p>",
		"assets/index.11111111.css": "body { color: red }\n",
		"assets/font.woff2": "\u0000\u0001",
		"feed.xml": "<rss>1</rss>\n",
	});
	const after = build({
		"index.html": page("22222222", "<h2>Team</h2>\n<p>New text</p>"),
		"same/index.html": page("22222222", "\n  <p>Same</p>\n"),
		"markup/index.html": page("22222222", "<p class=\"lead\">Words</p>"),
		"new/index.html": "<p>hi</p>",
		"assets/index.22222222.css": "body { color: blue }\n",
		"assets/font.woff2": "\u0000\u0001",
		"feed.xml": "<rss>1</rss>\n",
	});
	let report = await compare(before, after, options());
	assert.deepEqual(report.added, ["/new/"]);
	assert.deepEqual(report.removed, ["/old/"]);
	assert.deepEqual([report.unchangedPages, report.unchangedFiles], [1, 2]);
	const byUrl = (url: string) => report.changed.find((f) => f.url === url)!;
	const home = byUrl("/");
	assert.deepEqual(home.what, ["text", "markup"]);
	assert.deepEqual(home.notes, ["ids removed (links to them break): #team"]);
	// The second is under the heading the first changed, which has its id in the build before.
	assert.deepEqual(home.hunks, [{ removed: ["<h2 id=\"team\">"], added: ["<h2>"] }, { removed: ["Old text"], added: ["New text"], at: "#team" }]);
	assert.deepEqual(byUrl("/markup/").what, ["markup"]);
	const css = byUrl("/assets/index.css");
	assert.deepEqual(css.renamed, ["assets/index.11111111.css", "assets/index.22222222.css"]);
	assert.deepEqual(css.hunks, [{ removed: ["body { color: red }"], added: ["body { color: blue }"] }]);
	assert.equal(report.changed.length, 3);

	const text = diffText(report, 10, false);
	assert.ok(text.includes("  ~ /  (text and markup)\n      ids removed (links to them break): #team\n      - <h2 id=\"team\">\n      + <h2>\n      @ under #team\n      - Old text\n      + New text\n"), text);
	assert.ok(text.includes("  ~ /assets/index.css  (index.11111111.css -> index.22222222.css)"), text);
	assert.ok(text.endsWith("Changes found: 4 pages and 1 other file (3 changed, 1 added, 1 removed); 1 page and 2 other files are the same. The stump has moved.\n"), text);
	const json = diffJson(report, 1) as { same: boolean; summary: { changed: number }; changed: Array<{ url: string; changedLines: number; hunks: unknown[] }> };
	assert.equal(json.same, false);
	assert.equal(json.summary.changed, 3);
	const homeJson = json.changed.find((f) => f.url === "/")!;
	assert.equal(homeJson.changedLines, 4);
	assert.equal(homeJson.hunks.length, 1);

	// --exact: fingerprints are different files, and every byte counts but what --ignore leaves out.
	const exact = await compare(before, after, options({ exact: true }));
	assert.ok(exact.added.includes("/assets/index.22222222.css") && exact.removed.includes("/assets/index.11111111.css"));
	assert.ok(exact.changed.some((f) => f.url === "/same/"));
	const addresses = build({ "api/index.html": "<p>&lt;Client object at 0x108946cf0&gt;</p>\n" });
	const others = build({ "api/index.html": "<p>&lt;Client object at 0x10a2b3c4d&gt;</p>\n" });
	assert.equal((await compare(addresses, others, options({ exact: true }))).changed.length, 1);
	assert.equal((await compare(addresses, others, options({ exact: true, ignore: [/object at 0x[0-9a-f]+/gu] }))).changed.length, 0);

	// Vue's scope ids and fragment markers, and Astro's, aren't a difference; --exact counts them.
	const vue = build({ "guide/index.html": "<div class=\"tip\" data-v-ba3e0d0a><!--[--><p data-v-ba3e0d0a=\"\">Pack out what you pack in.</p><!--]--><!----><span data-astro-cid-j7pv25f6>x</span></div>\n" });
	const plain = build({ "guide/index.html": "<div class=\"tip\"><p>Pack out what you pack in.</p><span>x</span></div>\n" });
	assert.equal((await compare(vue, plain, options())).changed.length, 0);
	assert.equal((await compare(vue, plain, options({ exact: true }))).changed.length, 1);

	// An ignore pattern, and only some files.
	report = await compare(before, after, options({ ignore: [/(Old|New)\s+text/gu], only: [globToRegExp("index.html")] }));
	assert.equal(report.changed.length, 1);
	assert.deepEqual(report.changed[0].what, ["markup"]);
	assert.ok(!report.added.length && !report.removed.length);

	// Pages that differ only in a date or a year say so.
	const datedBefore = build({ "index.html": "<footer>&copy; 2025, March 14, 2025</footer>", "a/index.html": "<time>2025-03-14</time>" });
	const datedAfter = build({ "index.html": "<footer>&copy; 2026, March 14, 2026</footer>", "a/index.html": "<time>2026-01-02T10:00:00Z</time>" });
	report = await compare(datedBefore, datedAfter, options());
	const dated = report.changed.find((f) => f.url === "/")!;
	assert.deepEqual(dated.onlyDates, ["2025", "2026"]);
	assert.deepEqual(dated.notes, ["only dates changed (2025 -> 2026)"]);
	assert.ok(diffText(report, 10, false).includes("\nAll 2 changed files differ only in dates or years. See `ssqch docs \"dates that changed\"`"));
	assert.equal((diffJson(report, 0) as { changed: Array<{ onlyDates: boolean }> }).changed[0].onlyDates, true);
	// Text that changed too isn't only dates.
	const words = build({ "index.html": "<footer>&copy; 2026, Cedar</footer>", "a/index.html": "<time>2025-03-14</time>" });
	report = await compare(datedBefore, words, options());
	assert.ok(report.changed.every((f) => f.onlyDates === undefined) && !diffText(report, 10, false).includes("only in dates"));

	assert.ok(isSame(await compare(before, before, options())));
	await assert.rejects(compare(path.join(before, "nope"), after, options()), /isn't a folder; give `ssqch diff` two build folders/);
	for (const dir of [before, after, datedBefore, datedAfter, words]) fs.rmSync(dir, { recursive: true });
});

test("lines_beyond_the_limit_are_counted_not_kept", async () => {
	const before = build({ "notes.txt": Array.from({ length: 30 }, (_, i) => `pine ${i}`).join("\n") });
	const after = build({ "notes.txt": Array.from({ length: 30 }, (_, i) => `cedar ${i}`).join("\n") });
	const report = await compare(before, after, options({ lines: 3 }));
	const file = report.changed[0];
	assert.equal(file.changedLines, 60);
	assert.deepEqual(file.hunks, [{ removed: ["pine 0", "pine 1", "pine 2"], added: [] }]);
	assert.ok(diffText(report, 3, false).includes("      - pine 2\n      ... 57 more changed lines (--lines 0 shows all)\n"));
	for (const dir of [before, after]) fs.rmSync(dir, { recursive: true });
});

test("a fingerprinted name that's another file's key keeps every file", async () => {
	// `x.11111111.css` keeps its own path (it shares `x.css` with `x.css`), and that path is
	// `x.11111111.22222222.css` without its last fingerprint: 0.7 lost one of the two.
	const keys = keyed(["x.11111111.22222222.css", "x.11111111.css", "x.css"], false);
	assert.deepEqual([...keys.values()].sort(), ["x.11111111.22222222.css", "x.11111111.css", "x.css"]);
	const before = build({ "x.css": "a", "x.11111111.css": "b", "x.11111111.22222222.css": "c" });
	const after = build({ "x.22222222.css": "a" });
	const report = await compare(before, after, options());
	assert.deepEqual([...report.removed].sort(), ["/x.11111111.22222222.css", "/x.11111111.css"]);
	assert.equal(report.unchangedFiles, 1);
	for (const dir of [before, after]) fs.rmSync(dir, { recursive: true });
});

// What browsers read the same is the same (blog #8, v8 #23): a migration's diff was mostly these.
test("markup_browsers_read_the_same_is_the_same", () => {
	const same = (a: string, b: string) => assert.deepEqual(tokens(a), tokens(b), `${a} vs ${b}`);
	const differ = (a: string, b: string) => assert.notDeepEqual(tokens(a), tokens(b), `${a} vs ${b}`);
	same("<script defer src=\"/a.js\"></script>", "<SCRIPT src='/a.js' defer=\"defer\"></script>");
	same("<input disabled=\"\" type=text>", "<input type=\"text\" disabled />");
	same("<br/>", "<br>");
	same("<svg><path d=\"M0\"/></svg>", "<svg><path d=\"M0\"></path></svg>");
	same("<svg/><p>x</p>", "<svg></svg><p>x</p>");
	same("<img srcset=\"a.jpg 1x,b.jpg   2x\" sizes=\"(min-width: 40em) 50vw,100vw\">", "<img sizes=\"(min-width: 40em) 50vw, 100vw\" srcset=\"a.jpg 1x, b.jpg 2x\">");
	same("<h2 id=\"it&#39;s\">It&#39;s &quot;here&quot;</h2>", "<h2 id=\"it's\">It's \"here\"</h2>");
	same("<a href=\"/?a=1&amp;b=2\">Tom &amp; Jerry &gt; all</a>", "<a href=\"/?a=1&b=2\">Tom & Jerry > all</a>");
	same("<p class=\" a  b \">x</p>", "<p class=\"a b\">x</p>");
	same("<pre><code>it&#39;s</code></pre>", "<pre><code>it's</code></pre>");
	same("<!DOCTYPE html>", "<!doctype html>");
	// What a browser reads differently stays different.
	differ("<p class=\"a b\">x</p>", "<p class=\"b a\">x</p>");
	differ("<p>a&nbsp;b</p>", "<p>a b</p>");
	differ("<p>&lt;b&gt;</p>", "<p><b></p>");
	differ("<input value=\"defer\">", "<input value>");
	differ("<div/>x", "<div></div>x");
	differ("<script>it&#39;s</script>", "<script>it's</script>");
	// The first of two attributes with one name is the one a browser keeps.
	assert.deepEqual(canonicalTag("<a href=\"/one\" HREF=\"/two\">", false), ["<a href=\"/one\">", false]);
	assert.deepEqual(canonicalTag("<path d=\"M0\" />", true), ["<path d=\"M0\">", true]);
	// httpx: a Python repr printed unescaped is shown as it's written, not as a tag; a custom
	// element's name is still a tag's.
	assert.deepEqual(canonicalTag("<httpx._client.UseClientDefault object at 0x10>", false), ["<httpx._client.UseClientDefault object at 0x10>", false]);
	assert.deepEqual(canonicalTag("<Pine-Cone.Snack B=1>", false), ["<pine-cone.snack b=\"1\">", false]);
	assert.equal(canonicalText("&copy; &#169; &#xA0; & &amp;amp;"), "&copy; \u00a9 &nbsp; &amp; &amp;amp;");
});

// A feed holds its pages' HTML escaped or in CDATA: read as HTML, `<br />` and `<br>` are the
// same there too, and XML's names keep their case.
test("a_feeds_escaped_html_is_compared_as_html", async () => {
	const feed = (content: string, date: string) => `<?xml version="1.0"?>\n<feed><entry><updated>${date}</updated><content type="html">${content}</content></entry></feed>\n`;
	const before = build({ "feed.xml": feed("&lt;p&gt;Pine &amp;amp; cone&lt;br /&gt;&lt;/p&gt;", "2026-01-01"), "rss.xml": "<rss><description><![CDATA[<p class='a'>x</p>]]></description></rss>" });
	const after = build({ "feed.xml": feed("&lt;p&gt;Pine &amp;amp; cone&lt;br&gt;&lt;/p&gt;", "2026-01-02"), "rss.xml": "<rss><description>&lt;p class=\"a\"&gt;x&lt;/p&gt;</description></rss>" });
	const report = await compare(before, after, options());
	assert.deepEqual(report.changed.map((f) => [f.path, f.kind, f.hunks, f.notes]), [["feed.xml", "text", [{ removed: ["2026-01-01"], added: ["2026-01-02"] }], ["only dates changed (2026-01-01 -> 2026-01-02)"]]]);
	assert.deepEqual(tokens("<pubDate>x</pubDate>", true).map((t) => t.text), ["<pubDate>", "x", "</pubDate>"]);
});

// opensource.guide's and the blog's sitemaps had the same URLs in another order.
test("the_same_lines_in_another_order_are_said_to_be", async () => {
	const before = build({ "sitemap.xml": "<urlset><url><loc>/a/</loc></url><url><loc>/b/</loc></url></urlset>" });
	const after = build({ "sitemap.xml": "<urlset><url><loc>/b/</loc></url><url><loc>/a/</loc></url></urlset>" });
	const report = await compare(before, after, options());
	assert.deepEqual(report.changed[0].notes, ["the same lines, in another order"]);
});

// A link is compared by where it points (lit.dev's output has 33 links whose targets matter), not
// by what's there.
test("links_are_compared_by_their_targets", { skip: process.platform === "win32" && "symlinks need privileges on Windows" }, async () => {
	const before = build({ "a.txt": "A\n", "b.txt": "B\n" });
	const after = build({ "a.txt": "A\n", "b.txt": "B\n", "same.txt": "x" });
	fs.symlinkSync("a.txt", path.join(before, "latest.txt"));
	fs.symlinkSync("b.txt", path.join(after, "latest.txt"));
	fs.symlinkSync("a.txt", path.join(before, "steady.txt"));
	fs.symlinkSync("a.txt", path.join(after, "steady.txt"));
	fs.writeFileSync(path.join(before, "flat.txt"), "A\n");
	fs.symlinkSync("a.txt", path.join(after, "flat.txt"));
	const report = await compare(before, after, options());
	assert.deepEqual(report.changed.map((f) => [f.path, f.notes, f.hunks]), [
		["flat.txt", ["a link in one build and a file in the other"], [{ removed: ["(a file, not a link)"], added: ["-> a.txt"] }]],
		["latest.txt", ["a link, to somewhere else"], [{ removed: ["-> a.txt"], added: ["-> b.txt"] }]],
	]);
});

// One cause on many pages is one group, the most pages first (osg `scripts/compare.py` did this by
// hand for 387 pages): the same lines, or the same tags with other attribute values. A page's
// other changes are listed with it after the groups; a page with none isn't listed again.
test("changes_on_several_files_are_grouped", async () => {
	const page = (body: string) => `<html><head><title>T</title></head><body>${body}</body></html>`;
	const before = build({
		"a/index.html": page("<footer>Built with Eleventy</footer><a href=\"#pine\">x</a>"),
		"b/index.html": page("<footer>Built with Eleventy</footer><a href=\"#cedar\">y</a><p>Old</p>"),
		"c/index.html": page("<footer>Built with Eleventy</footer>"),
		"d/index.html": page("<p>Alone</p>"),
	});
	const after = build({
		"a/index.html": page("<footer>Built with ssqch</footer><a href=\"#pine-1\">x</a>"),
		"b/index.html": page("<footer>Built with ssqch</footer><a href=\"#cedar-1\">y</a><p>New</p>"),
		"c/index.html": page("<footer>Built with ssqch</footer>"),
		"d/index.html": page("<p>Alone, changed</p>"),
	});
	const report = await compare(before, after, options());
	assert.deepEqual(report.groups.map((g) => [g.urls, g.same, g.kind, g.hunk]), [
		[["/a/", "/b/", "/c/"], true, "text", { removed: ["Built with Eleventy"], added: ["Built with ssqch"] }],
		[["/a/", "/b/"], false, "markup", { removed: ["<a href=\"#pine\">"], added: ["<a href=\"#pine-1\">"] }],
	]);
	const text = diffText(report, 10, false);
	assert.ok(text.includes("Changed (4)\n  The same change on more than one file, the most files first (--ungrouped lists each file with all of it):\n  ~ 3 pages: /a/, /b/, /c/\n      - Built with Eleventy\n      + Built with ssqch\n  ~ 2 pages, the same but for attribute values: /a/, /b/\n      - <a href=\"#pine\">\n      + <a href=\"#pine-1\">\n  And what's left on 2 files:\n  ~ /b/  (text and markup)\n      - Old\n      + New\n  ~ /d/  (text)\n"), text);
	assert.ok(!text.includes("~ /a/  ("), text);
	const json = diffJson(report, 0) as { groups: Array<{ files: number; kind: string }>; changed: Array<{ url: string; groups: number[] }> };
	assert.deepEqual(json.groups.map((g) => [g.files, g.kind]), [[3, "text"], [2, "markup"]]);
	assert.deepEqual(json.changed.map((f) => [f.url, f.groups]), [["/a/", [0, 1]], ["/b/", [0, 1]], ["/c/", [0]], ["/d/", []]]);
	// --ungrouped: each file with all its changes, as before.
	const each = await compare(before, after, options({ ungrouped: true }));
	assert.equal(each.groups.length, 0);
	assert.ok(diffText(each, 10, false).includes("  ~ /a/  (text and markup)\n      - Built with Eleventy\n"));
});

// The same tags with other attributes are one change too (the blog's `<picture>`s with another
// number of widths), when the change is a run of three lines or more; one changed `<meta>` isn't
// another's.
// Squatch Snacks (B4): a footer that changed on 16 pages was `@ under` the 404 page's heading,
// which the other 15 don't have. A group says where it is only when that's true of every file.
test("a_group_is_under_a_heading_only_when_every_file_is", async () => {
	const page = (heading: string, footer: string) => `<main><h1 id="${heading}">Title</h1><p>Words of ${heading}.</p></main><footer><h2 id="visit">Visit</h2>${footer}</footer>`;
	const site = (footer: string, tail: string) => build(Object.fromEntries(["alpha", "beta", "gamma"].map((n) => [`${n}/index.html`, page(n, footer).replace("</main>", `${tail}</main>`)])));
	// Under each page's own heading: no place. The second change is under the footer's, on all three.
	const report = await compare(site("<p>Old hours</p>", "<p>Old note</p>"), site("<p>New hours</p>", "<p>New note</p>"), options());
	assert.deepEqual(report.groups.map((g) => [g.urls.length, g.hunk]), [
		[3, { removed: ["Old note"], added: ["New note"] }],
		[3, { removed: ["Old hours"], added: ["New hours"], at: "#visit" }],
	]);
	const text = diffText(report, 0, false);
	assert.ok(text.includes("  ~ 3 pages: /alpha/, /beta/, /gamma/\n      - Old note\n      + New note\n  ~ 3 pages: /alpha/, /beta/, /gamma/\n      @ under #visit\n      - Old hours\n"), text);
	assert.ok(!text.includes("#alpha"), text);
	// A file listed on its own still says where each change is.
	const ungrouped = diffText(await compare(site("<p>Old hours</p>", "<p>Old note</p>"), site("<p>New hours</p>", "<p>New note</p>"), options({ ungrouped: true })), 0, false);
	assert.ok(ungrouped.includes("  ~ /beta/  (text)\n      @ under #beta\n      - Old note\n      + New note\n      @ under #visit\n"), ungrouped);
});

test("the_same_tags_with_other_attributes_are_grouped", async () => {
	const picture = (widths: number[], extra = "") => `<picture>${widths.map((w) => `<source srcset="/img/a-${w}.webp">`).join("")}<img src="/img/a.gif"${extra}></picture>`;
	const before = build({
		"a/index.html": `<main>${picture([300, 600])}</main><meta name="description" content="A">`,
		"b/index.html": `<main>${picture([300, 600, 900])}</main><meta property="og:title" content="B">`,
		"c/index.html": `<main>${picture([300], " fetchpriority=\"high\"")}</main>`,
	});
	const after = build({
		"a/index.html": "<main><img src=\"/img/a.gif\" width=\"600\"></main><meta name=\"description\" content=\"A, again\">",
		"b/index.html": "<main><img src=\"/img/a.gif\" width=\"900\"></main><meta property=\"og:title\" content=\"B, again\">",
		"c/index.html": "<main><img src=\"/img/a.gif\" width=\"300\"></main>",
	});
	const report = await compare(before, after, options());
	assert.deepEqual(report.groups.map((g) => [g.urls, g.match]), [[["/a/", "/b/", "/c/"], "tags"]]);
	assert.ok(diffText(report, 10, false).includes("  ~ 3 pages, the same tags with other attributes: /a/, /b/, /c/\n"));
	// The two `<meta>`s are each their page's own.
	assert.deepEqual(report.changed.map((f) => [f.url, f.ownHunks.length]), [["/a/", 1], ["/b/", 1], ["/c/", 0]]);
});

// Jekyll prints the build's time into every page (osg #14): builds made the same way vary the
// same way on each, and that's one group, as in a diff of two.
test("what_varies_the_same_way_on_several_files_is_grouped", async () => {
	const site = (time: string, extra = "") => build({ "a/index.html": `<p>A</p><footer>Built ${time}</footer>`, "b/index.html": `<p>B</p><footer>Built ${time}</footer>`, "c/index.html": `<p>C${extra}</p>` });
	const runs = [site("at nine"), site("at ten", "!"), site("at nine")];
	const report = await compareRuns(runs, options());
	assert.deepEqual(report.groups.map((g) => [g.urls, g.match, g.hunk]), [[["/a/", "/b/"], "lines", { removed: ["Built at nine"], added: ["Built at ten"] }]]);
	const text = runsText({ ...report, runs: ["ref-1", "ref-2", "ref-3"] }, 10, false);
	assert.ok(text.includes("Varies (3)\n  The same difference on more than one file, the most files first (--ungrouped lists each file with all of it):\n  ~ 2 pages: /a/, /b/\n      - Built at nine\n      + Built at ten\n  And each file, with what's left:\n  ~ /c/  (2 versions: ref-1, ref-3 agree; ref-2 differs)\n      - C\n      + C!\n"), text);
	assert.ok(!text.includes("~ /a/  ("), text);
	const json = runsJson(report, 0) as { groups: unknown[]; varies: Array<{ url: string; groups: number[] }> };
	assert.equal(json.groups.length, 1);
	assert.deepEqual(json.varies.map((v) => [v.url, v.groups]), [["/a/", [0]], ["/b/", [0]], ["/c/", []]]);
	assert.equal((await compareRuns(runs, options({ ungrouped: true }))).groups.length, 0);
});

// A race needs many builds (a11yproject.com's KSS, rerun): the versions are counted, and the build
// with the most common version of the most files is the one to compare with.
test("many_builds_are_counted_and_the_typical_one_named", async () => {
	const site = (a: string, b: string) => build({ "a/index.html": `<p>${a}</p>`, "b/index.html": `<p>${b}</p>` });
	const runs = [site("x", "1"), site("y", "1"), site("y", "2"), site("y", "1"), site("y", "1"), site("y", "1"), site("x", "2")];
	const report = await compareRuns(runs, options());
	assert.equal(report.typical, 1);
	const text = runsText({ ...report, runs: runs.map((_, i) => `ref-${i + 1}`) }, 10, false);
	assert.ok(text.includes("~ /a/  (2 versions: 5 of 7 builds (ref-2, ref-3, ref-4, ...) agree; ref-1, ref-7 differ)"), text);
	assert.ok(text.includes("The build most like the others: ref-2, with the most common version of 2 of the 2 files that vary.\n"), text);
	assert.equal((runsJson({ ...report, runs: runs.map((_, i) => `ref-${i + 1}`) }, 0) as { typical: string }).typical, "ref-2");
});

// vuejs.org's 20 builds each had their own CSS: after --runs 20, more builds aren't the advice.
test("every_build_different_after_many_runs_says_more_wont_help", async () => {
	const few = [build({ "a.css": "1" }), build({ "a.css": "2" }), build({ "a.css": "3" })];
	const text = (runs: string[], dirs: string[]) => compareRuns(dirs, options()).then((r) => runsText({ ...r, runs }, 10, false));
	assert.match(await text(["ref-1", "ref-2", "ref-3"], few), /each build has its own\. More builds \(--runs 20\) show whether one is usual\./);
	const many = Array.from({ length: 20 }, (_, i) => build({ "a.css": String(i) }));
	const said = await text(many.map((_, i) => `ref-${i + 1}`), many);
	assert.match(said, /With 20 builds, more won't find one: something writes it differently each time/);
	// No file has a most common version, so no build is named as the one most like the others.
	assert.ok(!said.includes("The build most like the others"), said);
	assert.ok(!said.includes("--runs 20"), said);
});

// A build's time printed in each page's own text (Jekyll's `site.time` in every page's JSON-LD,
// opensource.guide), or a few milliseconds apart in each feed (the Rust blog): dates of one form
// that changed, so one group, though the text around them isn't the same.
test("the_same_dates_changed_in_other_text_are_grouped", async () => {
	const page = (name: string, time: string) => `<script type="application/ld+json">{"name":"${name}","dateModified":"${time}"}</script><p>${name}</p>`;
	const before = build({ "a/index.html": page("Pine", "2026-11-19T20:30:06Z"), "b/index.html": page("Cedar", "2026-11-19T20:30:06Z"), "c/index.html": page("Fir", "2026-11-18T09:00:00Z"), "d/index.html": page("Oak", "19 Nov 2026") });
	const after = build({ "a/index.html": page("Pine", "2026-11-19T20:30:18Z"), "b/index.html": page("Cedar", "2026-11-19T20:30:18Z"), "c/index.html": page("Fir", "2026-11-18T09:00:01Z"), "d/index.html": page("Oak", "20 Nov 2026") });
	const report = await compare(before, after, options());
	assert.deepEqual(report.groups.map((g) => [g.urls, g.match, g.kind]), [[["/a/", "/b/", "/c/"], "dates", "dates"]]);
	assert.ok(diffText(report, 10, false).includes("  ~ 3 pages, the same dates in other text: /a/, /b/, /c/\n"));
	// A date of another form is another change.
	assert.deepEqual(report.changed.find((f) => f.url === "/d/")!.groups, []);
});

// Zola writes `=` as `&#x3D;` in a feed's escaped HTML: unescaped once, the tags read as tags, and
// a tag that doesn't read as one isn't rewritten into something else.
test("a_feeds_numeric_entities_are_unescaped_and_odd_tags_stay_as_written", async () => {
	const before = build({ "feed.xml": "<feed><content type=\"html\">&lt;a href&#x3D;&quot;https:&#x2F;&#x2F;example.com&#x2F;#trail&quot;&gt;Trail&lt;&#x2F;a&gt;</content></feed>" });
	const after = build({ "feed.xml": "<feed><content type=\"html\">&lt;a href=&quot;https://example.com/#trail&quot;&gt;Trail&lt;/a&gt;</content></feed>" });
	assert.equal((await compare(before, after, options())).changed.length, 0);
	assert.deepEqual(canonicalTag("<a href&#x3D;\"https://x/#y\" class=b>", false), ["<a href&#x3D;\"https://x/#y\" class=b>", false]);
});

// Eleventy's Nunjucks printed a bare date as JavaScript's Date.toString(), and ssqch prints ISO
// 8601: a date-only change, grouped (70 a11yproject.com pages were listed one by one).
test("a_date_printed_by_javascript_is_a_date", async () => {
	const page = (name: string, date: string) => `<script type="application/ld+json">{"name":"${name}","datePublished":"${date}"}</script>`;
	const before = build({ "a/index.html": page("Pine", "Mon Mar 08 2021 00:00:00 GMT+0000 (Coordinated Universal Time)"), "b/index.html": page("Cedar", "Tue Mar 09 2021 00:00:00 GMT+0000 (Coordinated Universal Time)") });
	const after = build({ "a/index.html": page("Pine", "2021-03-08T00:00:00.000Z"), "b/index.html": page("Cedar", "2021-03-09T00:00:00.000Z") });
	const report = await compare(before, after, options());
	assert.deepEqual(report.groups.map((g) => [g.urls, g.match]), [[["/a/", "/b/"], "dates"]]);
	assert.ok(report.changed.every((f) => f.onlyDates));
});

// What a reader and a search engine end up at is called out like a title: a page whose canonical
// link or refresh changed has moved, and a feed's entries are what readers' apps track.
test("canonical_links_redirects_and_feed_entries_are_called_out", async () => {
	const before = build({
		"a/index.html": "<head><link rel=\"canonical\" href=\"https://example.com/a/\"></head><p>A</p>",
		"old/index.html": "<meta http-equiv=\"refresh\" content=\"0; url=/new/\"><p>Moved</p>",
		"feed.xml": "<feed><entry><id>tag:a</id><title>A</title></entry><entry><id>tag:b</id><title>B</title></entry></feed>",
	});
	const after = build({
		"a/index.html": "<head><link href=\"https://example.com/a\" rel=\"canonical\"></head><p>A</p>",
		"old/index.html": "<meta content=\"0;url=/newer/\" http-equiv=\"refresh\"><p>Moved</p>",
		"feed.xml": "<feed><entry><id>tag:b</id><title>B</title></entry><entry><id>tag:c</id><title>C</title></entry></feed>",
	});
	const report = await compare(before, after, options({ ungrouped: true }));
	const notes = Object.fromEntries(report.changed.map((f) => [f.url, f.notes]));
	assert.deepEqual(notes["/a/"], ["canonical link: https://example.com/a/ -> https://example.com/a"]);
	assert.deepEqual(notes["/old/"], ["redirects to: /new/ -> /newer/"]);
	assert.deepEqual(notes["/feed.xml"], ["feed entries removed (readers see them go): tag:a", "feed entries added (readers see them as new): tag:c"]);
});

// A heading reworded on a post, and again in the feed that carries the post's HTML (found
// 2026-12-21 on the 0.23.0 starter blog): every hunk of the page is in a group with the feed's, and
// the page's note that its id is gone, which a reader's links need, was dropped with them. A file
// whose lines are all grouped is listed after the groups for the notes that say what a change
// costs (ids gone, a feed's entries), and for those alone.
test("a_file_whose_hunks_are_all_grouped_keeps_its_notes", async () => {
	const post = (id: string, heading: string) => `<head><title>Post</title></head><main><h2 id="${id}">${heading}</h2><p>Words.</p></main>`;
	const feed = (id: string, heading: string) => `<feed><entry><id>tag:post</id><content type="html">&lt;h2 id=&quot;${id}&quot;&gt;${heading}&lt;/h2&gt;</content></entry></feed>`;
	const site = (id: string, heading: string, year: string) => build({ "posts/one/index.html": post(id, heading), "feed.xml": feed(id, heading), "dates/index.html": `<p>Updated ${year}</p>`, "dates.txt": `Updated ${year}` });
	const before = site("correction", "The correction", "2025");
	const after = site("fixed", "How we fixed it", "2026");
	const report = await compare(before, after, options());
	assert.equal(report.groups.length, 2);
	const page = report.changed.find((f) => f.url === "/posts/one/")!;
	assert.equal(page.ownLines, 0);
	assert.deepEqual(page.notes, ["ids removed (links to them break): #correction"]);
	const text = diffText(report, 10, false);
	assert.ok(text.includes("  And what's left on 1 file:\n  ~ /posts/one/  (text and markup)\n      ids removed (links to them break): #correction\n\n2 of the 4 changed files differ only in dates"), text);
	// The grouped lines are shown once, with their group; the dates stay in theirs.
	assert.equal(text.split("- The correction").length, 2, text);
	assert.ok(!text.includes("~ /dates/  ("), text);
	assert.ok(!text.includes("only dates changed (2025"), text);
	// The JSON had it all along, and --ungrouped lists the file with its lines and its note.
	assert.deepEqual((diffJson(report, 0) as { changed: Array<{ url: string; notes: string[] }> }).changed.find((f) => f.url === "/posts/one/")!.notes, ["ids removed (links to them break): #correction"]);
	assert.ok(diffText(await compare(before, after, options({ ungrouped: true })), 10, false).includes("  ~ /posts/one/  (text and markup)\n      ids removed (links to them break): #correction\n      - <h2 id=\"correction\">\n"));
});

// A canonical link or a title that changed on every page is what the group already shows: the
// pages aren't listed again for the note that restates it (a site's new address, on 10,000 pages).
// A page with a line of its own keeps every note.
test("a_grouped_canonical_link_or_title_is_not_listed_again", async () => {
	const page = (host: string, title: string, body = "") => `<head><title>${title}</title><link rel="canonical" href="https://${host}/x/"></head><main>${body}</main>`;
	const before = build({ "a/index.html": page("example.com", "Pine"), "b/index.html": page("example.com", "Pine"), "c/index.html": page("example.com", "Pine", "<p>Old</p>") });
	const after = build({ "a/index.html": page("trail.example", "Pine"), "b/index.html": page("trail.example", "Pine"), "c/index.html": page("trail.example", "Pine", "<p>New</p>") });
	const report = await compare(before, after, options());
	assert.deepEqual(report.groups.map((g) => g.urls), [["/a/", "/b/", "/c/"]]);
	assert.deepEqual(report.changed.find((f) => f.url === "/a/")!.notes, ["canonical link: https://example.com/x/ -> https://trail.example/x/"]);
	const text = diffText(report, 10, false);
	assert.ok(!text.includes("~ /a/"), text);
	assert.ok(!text.includes("~ /b/"), text);
	// /c/ has a line of its own, and its note with it.
	assert.ok(text.includes("  And what's left on 1 file:\n  ~ /c/  (text and markup)\n      canonical link: https://example.com/x/ -> https://trail.example/x/\n      - Old\n"), text);
	// The notes are all in the JSON, as they were.
	assert.deepEqual((diffJson(report, 0) as { changed: Array<{ url: string; notes: string[] }> }).changed.map((f) => f.notes.length), [1, 1, 1]);
});

// A heading id gone from a footer every page shares is one entry, in the form of a group's heading,
// and not one for each page; a page that lost another id is its own.
test("pages_that_lost_the_same_id_are_one_entry", async () => {
	const page = (name: string, id: string, extra = "") => `<main><p>${name}</p>${extra}</main><footer><h2 id="${id}">Visit</h2></footer>`;
	const before = build({ "a/index.html": page("A", "visit"), "b/index.html": page("B", "visit"), "c/index.html": page("C", "visit"), "d/index.html": page("D", "visit", '<h3 id="d-only">D</h3>'), "e/index.html": page("E", "visit") });
	const after = build({ "a/index.html": page("A", "stop"), "b/index.html": page("B", "stop"), "c/index.html": page("C", "stop"), "d/index.html": page("D", "stop", '<h3 id="d-new">D</h3>'), "e/index.html": page("E", "stop") });
	const report = await compare(before, after, options());
	const text = diffText(report, 10, false);
	assert.ok(text.includes("  ~ 4 pages: /a/, /b/, /c/ and 1 more\n      ids removed (links to them break): #visit\n"), text);
	assert.equal(text.split("ids removed (links to them break): #visit").length, 2, text);
	assert.ok(!text.includes("~ /a/  ("), text);
	// What's left counts files: the four collapsed and the one with ids of its own.
	assert.ok(text.includes("  And what's left on 5 files:\n"), text);
	assert.ok(text.includes("  ~ /d/  (markup)\n      ids removed (links to them break): #d-only, #visit\n"), text);
});

// The same for builds made the same way: a file that varies by an id is listed with the note.
test("a_varying_file_whose_hunks_are_all_grouped_keeps_its_notes", async () => {
	const post = (id: string) => `<main><h2 id="${id}">Same words</h2></main>`;
	const feed = (id: string) => `<feed><content>&lt;h2 id=&quot;${id}&quot;&gt;Same words&lt;/h2&gt;</content></feed>`;
	const run = (id: string) => build({ "post/index.html": post(id), "feed.xml": feed(id) });
	const report = await compareRuns([run("a1"), run("b2")], options());
	assert.equal(report.groups.length, 1);
	const text = runsText({ ...report, runs: ["ref-1", "ref-2"] }, 10, false);
	assert.ok(text.includes("  And each file, with what's left:\n  ~ /post/  (2 versions: ref-1 agrees; ref-2 differs)\n      ids removed (links to them break): #a1\n"), text);
});

// A random id on every page, in builds made the same way: one entry, with what the builds did.
test("varying_files_that_lost_the_same_id_are_one_entry", async () => {
	const run = (id: string, extra = "") => build(Object.fromEntries(["a", "b", "c", "d"].map((n) => [`${n}/index.html`, `<main><p>${n}</p>${n === "d" ? extra : ""}</main><footer><h2 id="${id}">Visit</h2></footer>`])));
	const report = await compareRuns([run("one"), run("two", "<h3 id=\"own\">D</h3>")], options());
	const text = runsText({ ...report, runs: ["ref-1", "ref-2"] }, 10, false);
	assert.ok(text.includes("  And each file, with what's left:\n  ~ 3 pages: /a/, /b/, /c/  (2 versions: ref-1 agrees; ref-2 differs)\n      ids removed (links to them break): #one\n  ~ /d/  (2 versions: ref-1 agrees; ref-2 differs)\n"), text);
});

// vuejs.org's two biggest groups were VitePress's client app and Shiki's colors on every page:
// expected in a move, and said so.
test("a_frameworks_client_app_and_shikis_colors_are_known_changes", () => {
	assert.match(knownChange({ removed: ["<script>", "window.__VP_HASH_MAP__=JSON.parse(\"{}\")", "</script>"], added: [] }) ?? "", /^VitePress's client app/);
	assert.match(knownChange({ removed: ["<astro-island uid=\"x\">"], added: [] }) ?? "", /^Astro's islands/);
	assert.match(knownChange({ removed: ["<span style=\"color:#F97583;\">import</span>"], added: ["<span class=\"hl-keyword\">import</span>"] }) ?? "", /^Shiki's inline colors/);
	assert.equal(knownChange({ removed: ["<p>Old text</p>"], added: ["<p>New text</p>"] }), undefined);
});

// The vuejs.org rerun: a minified stylesheet differing 180 KB in showed two identical excerpts of its start.
test("a_long_changed_line_is_shown_where_it_differs", async () => {
	const css = (color: string) => `${"a{b:c}".repeat(500)}.pine{color:${color}}${"d{e:f}".repeat(100)}`;
	const text = diffText(await compare(build({ "app.css": css("green") }), build({ "app.css": css("teal") }), options()), 10, false);
	assert.ok(text.includes("- (from character 2,973) …") && text.includes(".pine{color:green}") && text.includes(".pine{color:teal}"), text);
});

test("a URL reads the same percent-encoded or not, where a browser would encode it itself", () => {
	assert.equal(canonicalUrl("#%D9%83%D8%AA%D8%A7%D8%A8%D8%A9"), "#كتابة");
	assert.equal(canonicalUrl("caf%C3%A9%20menu.png"), "café menu.png");
	// ASCII that means something in a URL stays encoded, and bytes that aren't UTF-8 stay as written.
	assert.equal(canonicalUrl("a%2Fb%23c%3Fd"), "a%2Fb%23c%3Fd");
	assert.equal(canonicalUrl("x%FFy"), "x%FFy");
	assert.equal(canonicalUrl("%C3%A9%2F"), "é%2F");
	// A `%` that doesn't start an escape reads the same bare or as `%25`; one before two hex digits doesn't.
	assert.equal(canonicalUrl("#sec-%25arrayiteratorprototype%25-object"), canonicalUrl("#sec-%arrayiteratorprototype%-object"));
	assert.equal(canonicalUrl("/100%25"), "/100%");
	assert.equal(canonicalUrl("/%2541"), "/%2541");
	assert.equal(canonicalUrl("/%25%41"), canonicalUrl("/%%41"));
});
