// From crates/ssqch/tests/cli.rs.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { ssqch, tempDir, write, read, exists } from "../lib/ssqch.js";

/** Every file under `dir`, as paths with forward slashes. */
function walk(dir) {
	const out = [];
	const stack = [dir];
	while (stack.length) {
		const d = stack.pop();
		for (const entry of fs.readdirSync(d, { withFileTypes: true })) {
			const p = path.join(d, entry.name);
			if (entry.isDirectory()) stack.push(p);
			else out.push(path.relative(dir, p).split(path.sep).join("/"));
		}
	}
	return out;
}

for (const failure of ["render error", "interruption"]) {
	test(`production recovers draft output after a development ${failure}`, () => {
		const dir = tempDir("draft-recovery");
		const draft = "dist/a-draft/index.html";
		const replaced = "dist/b-replaced/index.html";
		write(dir, {
			"ssqch.config.js": `import fs from "node:fs";
import { setTimeout } from "node:timers/promises";
export default { dirs: { input: "src", output: "dist" }, leaveNoTrace: true, strict: true, transforms: {
  async stop(content, page) {
    if (process.env.SSQCH_TEST_STOP !== "interruption" || page.url !== "/z-last/") return content;
    const draft = new URL(${JSON.stringify(draft)}, import.meta.url);
    const replaced = new URL(${JSON.stringify(replaced)}, import.meta.url);
    for (let i = 0; i < 500; i++) {
      if (fs.existsSync(replaced) && fs.readFileSync(draft, "utf8").includes("Draft notes")) process.exit(73);
      await setTimeout(10);
    }
    throw new Error("the drafts were never written");
  }
} };`,
			"src/z-last.md": "Public notes.\n",
			"dist/companion.txt": "A different tool wrote this.\n",
			[draft]: "A different tool used this path before the draft.\n",
		});
		const build = (args = [], options) => ssqch(["build", "--root", dir, "--format", "json", ...args], options);
		let r = build(["--env", "production"]);
		assert.ok(r.ok, r.log);
		write(dir, {
			"src/a-draft.md": "---\ndraft: true\n---\nDraft notes.\n",
			"src/b-replaced.md": "---\ndraft: true\n---\nAnother draft.\n",
		});
		if (failure === "render error") write(dir, { "src/z-last.md": "{{ missingValue }}\n" });
		r = build(["--env", "development"], { env: { SSQCH_TEST_STOP: failure } });
		assert.equal(r.ok, false, r.log);
		if (failure === "render error") assert.match(r.log, /missingValue/);
		else assert.equal(r.code, 73, r.log);
		assert.match(read(dir, draft), /Draft notes/);
		const companionReplacement = read(dir, replaced);
		// Even byte-for-byte identical contents can belong to another tool after a replacement.
		write(dir, { "dist/tool-temp.html": companionReplacement });
		fs.renameSync(path.join(dir, "dist/tool-temp.html"), path.join(dir, replaced));

		write(dir, { "src/z-last.md": "Public notes.\n" });
		r = build(["--env", "production", "--output", "fresh"]);
		assert.ok(r.ok, r.log);
		assert.equal(exists(dir, draft), true, "a different output leaves this folder alone");
		r = build(["--env", "production"]);
		assert.ok(r.ok, r.log);
		const report = JSON.parse(r.stdout);
		assert.equal(report.removed, 1);
		assert.equal(report.drafts, 2);
		assert.equal(report.pages.new, 0);
		assert.equal(report.pages.gone, 0);
		assert.equal(read(dir, replaced), companionReplacement);
		assert.equal(read(dir, "dist/companion.txt"), "A different tool wrote this.\n");
		assert.deepEqual(walk(path.join(dir, "dist")).filter((f) => f !== "companion.txt" && f !== "b-replaced/index.html"), walk(path.join(dir, "fresh")));
		assert.equal(read(dir, "dist/z-last/index.html"), read(dir, "fresh/z-last/index.html"));
	});
}

// DELIBERATE: a production build reports stale files it owns and retains when leaveNoTrace is off.
test("production reports retained stale files from a development build", () => {
	const dir = tempDir("retained-stale-output");
	const configure = (leaveNoTrace) => write(dir, {
		"ssqch.config.js": `export default { dirs: { input: "src", output: "dist" }, leaveNoTrace: ${leaveNoTrace} };`,
	});
	configure(false);
	write(dir, {
		"src/z-draft.md": "---\ndraft: true\n---\nLast draft.\n",
		"src/a-draft.md": "---\ndraft: true\n---\nFirst draft.\n",
		"src/index.md": "Public notes.\n",
		"dist/companion.txt": "A different tool wrote this.\n",
	});
	const build = (...args) => {
		const r = ssqch(["build", "--root", dir, ...args]);
		assert.ok(r.ok, r.log);
		return r;
	};
	const dev = build("--env", "development", "--format", "json");
	assert.equal(JSON.parse(dev.stdout).stale, undefined);
	const first = "a-draft/index.html";
	const last = "z-draft/index.html";
	const production = build("--env", "production", "--format", "json");
	const report = JSON.parse(production.stdout);
	assert.deepEqual(report.stale, [first, last]);
	assert.deepEqual(report.warnings, []);
	assert.equal(report.removed, 0);
	assert.equal(exists(dir, `dist/${first}`), true);
	assert.equal(exists(dir, `dist/${last}`), true);
	const text = build("--env", "production").stdout;
	assert.match(text, /^  Stale +2 stale files left in output \(e\.g\. `a-draft\/index\.html`\)\. Enable `leaveNoTrace` or clean the output before deploying\.$/m);
	assert.ok(!text.includes(last), text);
	assert.equal(build("--env", "production", "--quiet").stdout, "");

	configure(true);
	const cleaned = JSON.parse(build("--env", "production", "--format", "json").stdout);
	assert.equal(cleaned.stale, undefined);
	assert.equal(cleaned.removed, 2);
	assert.equal(exists(dir, `dist/${first}`), false);
	assert.equal(exists(dir, `dist/${last}`), false);
	assert.equal(read(dir, "dist/companion.txt"), "A different tool wrote this.\n");
	assert.doesNotMatch(build("--env", "production").stdout, /^  Stale\s/m);
});

// EJS tags in `permalink` and `computed` are rendered, and a relative include in a theme's page
// or layout starts from that file's folder.
test("ejs_data_strings_and_theme_includes", () => {
	const dir = tempDir("ejs-data-strings");
	write(dir, {
		"ssqch.config.js": "export default { theme: \"themes/trail\", dirs: { input: \"src\" }, templateFormats: [\"ejs\"] };\n",
		"src/index.ejs": "---\ntitle: pine\npermalink: /<%= title %>/\ncomputed:\n  label: \"<%= title %> trail\"\nlayout: frame.ejs\n---\n<%= label %>\n",
		"themes/trail/cones.ejs": "<%- include(\"./card.ejs\") %>\n",
		"themes/trail/card.ejs": "Pine cones",
		"themes/trail/_includes/frame.ejs": "<main><%- content %></main><%- include(\"./frame-footer\") %>",
		"themes/trail/_includes/frame-footer.ejs": "<footer>stump</footer>",
	});
	const { ok, log } = ssqch(["build", "--root", dir]);
	assert.ok(ok, log);
	const r = (p) => { try { return read(dir, `_site/${p}`); } catch (e) { throw new Error(`${e.message}\n${log}`); } };
	assert.equal(r("pine/index.html"), "<main>pine trail\n</main><footer>stump</footer>");
	assert.equal(r("cones/index.html").trim(), "Pine cones");
});

// A page bundle and a theme leave out a template in a language the site doesn't render (it
// could be a draft), and a file name that isn't ASCII doesn't trip the check for a date in it.
test("bundles_leave_out_unrendered_templates", () => {
	let dir = tempDir("bundles-unrendered");
	write(dir, {
		"ssqch.config.js": "export default { dirs: { input: \"src\", output: \"dist\" }, pageBundles: true };\n",
		"src/trail/index.md": "# Trail\n",
		"src/trail/private.edge": "---\ndraft: true\ninternalNote: not ready to publish\n---\nUnpublished trail notes: {{ internalNote }}\n",
		"src/trail/notes.md": "---\npermalink: false\n---\nnot rendered here\n",
		"src/trail/map.svg": "<svg/>",
		"src/森林步道.md": "# Pine cones\n",
	});
	let { ok, log } = ssqch(["build", "--root", dir, "--env", "production", "--format", "json"]);
	assert.ok(ok, log);
	assert.ok(log.includes("private.edge isn't rendered"), log);
	let files = walk(path.join(dir, "dist"));
	assert.ok(files.some((f) => f.endsWith("trail/map.svg")), JSON.stringify(files));
	assert.ok(!files.some((f) => f.endsWith(".edge") || f.endsWith(".md")), JSON.stringify(files));
	assert.ok(files.some((f) => f.includes("森林步道")), JSON.stringify(files));

	// A theme's are left out the same way.
	dir = tempDir("theme-unrendered");
	write(dir, {
		"ssqch.config.js": "export default { dirs: { input: \"src\", output: \"dist\" }, theme: \"themes/trail\" };\n",
		"src/index.md": "# Trail\n",
		"themes/trail/private.edge": "---\ndraft: true\ninternalNote: unpublished\n---\nUnpublished trail notes: {{ internalNote }}\n",
		"themes/trail/cones.svg": "<svg/>",
	});
	({ ok, log } = ssqch(["build", "--root", dir, "--env", "production", "--format", "json"]));
	assert.ok(ok, log);
	assert.ok(log.includes("themes/trail/private.edge isn't rendered"), log);
	files = walk(path.join(dir, "dist"));
	assert.ok(files.some((f) => f.endsWith("cones.svg")), JSON.stringify(files));
	assert.ok(!files.some((f) => f.endsWith(".edge")), JSON.stringify(files));
});

// DELIBERATE (0.17): `bundles` is `pageBundles` now: the Stump Cafe study's agent read it as CSS
// and JavaScript bundles (cafe D4). The old name, in a config or in sitesquatch.toml, says the new one.
test("bundles_is_page_bundles_now", () => {
	const dir = tempDir("bundles-renamed");
	write(dir, { "ssqch.config.js": "export default { bundles: true };\n", "index.md": "# Trail\n" });
	let r = ssqch(["build", "--root", dir, "-q"]);
	assert.ok(!r.ok && r.log.includes("\"bundles\" is gone: it's pageBundles now") && r.log.includes("pageBundles: true"), r.log);
	fs.rmSync(path.join(dir, "ssqch.config.js"));
	write(dir, { "sitesquatch.toml": "bundles = true\n" });
	r = ssqch(["build", "--root", dir, "-q"]);
	assert.ok(!r.ok && r.log.includes("`bundles` is `page_bundles` now: page_bundles = true"), r.log);
	write(dir, { "sitesquatch.toml": "page_bundles = true\n" });
	r = ssqch(["build", "--root", dir, "-q"]);
	assert.ok(r.ok, r.log);
});

// An alias is read as ssqch's key in its own layer of the cascade, so a page's `computed` is
// still above its folder's `eleventyComputed`; and a schema that flags unknown keys knows it.
test("aliases_keep_their_place_in_the_cascade", () => {
	const dir = tempDir("alias-cascade");
	write(dir, {
		"ssqch.config.js": "export default { dirs: { input: \"src\", output: \"dist\" }, schemas: { pages: { files: [\"**/*.md\"], fields: {}, unknown: \"error\" } } };\n",
		"src/posts/posts.json": "{ \"eleventyComputed\": { \"title\": \"Directory\" }, \"redirect_from\": [\"/old-trail/\"] }\n",
		"src/posts/pine.md": "---\ncomputed:\n  title: Page\n---\n{{ title }}\n",
		"src/posts/cedar.md": "---\neleventyComputed:\n  title: Cedar\nredirect_from: []\n---\n{{ title }}\n",
	});
	let { ok, log } = ssqch(["build", "--root", dir, "--format", "json"]);
	assert.ok(ok, log);
	const r = (p) => { try { return read(dir, `dist/${p}`); } catch (e) { throw new Error(`${e.message}\n${log}`); } };
	assert.equal(r("posts/pine/index.html").trim(), "<p>Page</p>");
	assert.equal(r("posts/cedar/index.html").trim(), "<p>Cedar</p>");

	// Both names in one layer is still an error, naming the file.
	write(dir, { "src/posts/posts.json": "{ \"eleventyComputed\": {}, \"computed\": {} }\n" });
	({ ok, log } = ssqch(["build", "--root", dir]));
	assert.ok(!ok && log.includes("posts.json") && log.includes("`eleventyComputed` and `computed` are two names for one key"), log);
});

// Not from a Rust test: a failed build reports what 0.7's did. 0.7 rendered every page's body
// before any layout and stopped at the first phase that failed, so a broken filter in a body is
// one error, not one more for each layout that would have shown it.
test("a_failed_build_reports_the_first_phase_that_failed", () => {
	const dir = tempDir("phases");
	write(dir, {
		"ssqch.config.js": "export default { dirs: { input: \"src\" }, templateFormats: [\"njk\"], filters: { boom: () => { throw new Error(\"no snacks\"); } } };\n",
		"src/_includes/base.njk": "{{ content | safe }}{{ \"x\" | layoutboom }}\n",
		"src/p1.njk": "---\nlayout: base.njk\n---\npage 1\n",
		"src/p2.njk": "---\nlayout: base.njk\n---\npage 2\n",
		"src/z.njk": "---\nlayout: base.njk\n---\n{{ \"x\" | boom }}\n",
		"src/late.njk": "---\nlayout: base.njk\n---\n{% for p in collections.all %}{{ p.url | boom }}{% endfor %}\n",
	});
	const errors = () => {
		const r = ssqch(["build", "--root", dir, "-q"]);
		assert.ok(!r.ok, r.log);
		return r.log.split("\n").filter((line) => line.startsWith("  - ")).map((line) => line.slice(4, line.indexOf(":")));
	};
	// The bodies of pages that don't read collections, then those that do, then layouts.
	assert.deepEqual(errors(), ["rendering z.njk with `njk`"]);
	write(dir, { "src/z.njk": "---\nlayout: base.njk\n---\nfine\n" });
	assert.deepEqual(errors(), ["rendering late.njk with `njk`"]);
	write(dir, { "src/late.njk": "---\nlayout: base.njk\n---\nfine\n" });
	// DELIBERATE (0.12): the layout's one error on the 4 pages is one line with the count
	// (vuejs.org's move printed one layout error 86 times); `--format json` still lists each.
	const r = ssqch(["build", "--root", dir, "-q"]);
	assert.ok(r.log.includes("4 error(s):\n") && r.log.includes("(and 3 more pages with the same error: "), r.log);
	assert.deepEqual(errors().length, 1);
});

// `--profile` lists where the time went after the summary, the slowest of each kind, and prints
// it with --quiet too: it was asked for.
test("build_profile_lists_the_slowest_of_each_kind", () => {
	const dir = tempDir("profile");
	write(dir, {
		"ssqch.config.js": "export default { dirs: { input: \"src\", output: \"dist\" }, templateFormats: [\"md\", \"njk\"], filters: { shout: (s) => String(s).toUpperCase() } };\n",
		"src/_includes/base.njk": "<main>{{ content | safe }}</main>\n",
		"src/index.njk": "---\nlayout: base.njk\n---\n{{ \"pine\" | shout }}\n",
	});
	let r = ssqch(["build", "--root", dir, "--profile"]);
	assert.ok(r.ok, r.log);
	assert.ok(r.stdout.includes("Built in ") && r.stdout.includes("Profile: where the time went, slowest first"), r.stdout);
	for (const heading of ["  Pages\n", "  Layouts (renders)\n", "  Template engines (renders)\n", "  Filters (calls)\n"]) assert.ok(r.stdout.includes(heading), `${heading.trim()} in:\n${r.stdout}`);
	assert.match(r.stdout, /\n {4}[\d.]+ [µm]?s {2}shout \(1\)\n/);
	r = ssqch(["build", "--root", dir, "--profile", "-q"]);
	assert.ok(!r.stdout.includes("Built in ") && r.stdout.includes("Profile: where the time went"), r.stdout);
	r = ssqch(["build", "--root", dir]);
	assert.ok(!r.stdout.includes("Profile:"), r.stdout);
});

// Added in 0.11, from the fresh a11yproject.com move: Eleventy's `addLayoutAlias("post",
// "layouts/post.njk")` made `layout: post` that file, and without it ssqch found
// `_includes/post.njk`, a partial. `layoutAliases` names it; the page's `layout` stays `post`.
test("layout_aliases_name_another_layout", () => {
	const dir = tempDir("layout-aliases");
	write(dir, {
		"ssqch.config.js": "export default { templateFormats: [\"md\", \"njk\"], layoutAliases: { post: \"layouts/post.njk\" } };\n",
		"_includes/post.njk": "a post card",
		"_includes/layouts/post.njk": "<article data-layout=\"{{ layout }}\">{{ content | safe }}</article>",
		"pine.md": "---\nlayout: post\n---\nCones\n",
	});
	let r = ssqch(["build", "--root", dir]);
	assert.ok(r.ok, r.log);
	assert.equal(read(dir, "_site/pine/index.html"), "<article data-layout=\"post\"><p>Cones</p>\n</article>");
	write(dir, { "ssqch.config.js": "export default { layoutAliases: { a: \"b\", b: \"a\" } };\n", "pine.md": "---\nlayout: a\n---\nCones\n" });
	r = ssqch(["build", "--root", dir]);
	assert.ok(!r.ok && r.log.includes("Layout alias loop: a -> b -> a (layoutAliases)"), r.log);
	write(dir, { "ssqch.config.js": "export default { layoutAliases: [\"post\"] };\n" });
	r = ssqch(["build", "--root", dir]);
	assert.ok(!r.ok && r.log.includes("layoutAliases must be an object of { name: layout }"), r.log);
});

// Added in 0.11, from the fresh opensource.guide move: Jekyll drops the blank lines after the
// closing `---` (every page and layout had one more `\n` in ssqch's build). DELIBERATE (0.13):
// `trimAfterFrontMatter` is gone. Those lines are whitespace browsers and `ssqch diff` don't see;
// where one matters (a feed), the template loses it, which `ssqch scout --patch` does.
test("trim_after_front_matter_is_gone", () => {
	const dir = tempDir("trim-front-matter");
	write(dir, {
		"ssqch.config.js": "export default { trimAfterFrontMatter: true, templateFormats: [\"liquid\"] };\n",
		"index.liquid": "---\n---\n\n<p>x</p>\n",
	});
	let r = ssqch(["build", "--root", dir, "-q"]);
	assert.ok(!r.ok && r.log.includes("\"trimAfterFrontMatter\" is gone: the blank lines after a template's front matter") && r.log.includes("`ssqch scout --patch`"), r.log);
	write(dir, { "ssqch.config.js": "export default { templateFormats: [\"liquid\"] };\n" });
	r = ssqch(["build", "--root", dir, "-q"]);
	assert.ok(r.ok, r.log);
	assert.equal(read(dir, "_site/index.html"), "\n<p>x</p>\n");
});

// Added in 0.11, from the fresh opensource.guide move: Jekyll's own `_site` was read as 405 more
// pages when ssqch wrote to `dist`.
test("another_generators_site_folder_isnt_read_as_pages", () => {
	const dir = tempDir("other-site-folder");
	write(dir, {
		"ssqch.config.js": "export default { dirs: { output: \"dist\" } };\n",
		"index.md": "# Pine\n",
		"_site/index.html": "<p>Jekyll's</p>\n",
		"_site/trail/index.html": "<p>Jekyll's</p>\n",
		"guides/_site/index.md": "# Not at the top\n",
	});
	const r = ssqch(["build", "--root", dir, "-q"]);
	assert.ok(r.ok, r.log);
	assert.ok(exists(dir, "dist/index.html") && !exists(dir, "dist/_site") && !exists(dir, "dist/trail"));
	assert.ok(exists(dir, "dist/guides/_site/index.html"));
});

// Added in 0.11, from the a11yproject.com rerun: a site that keeps eleventy-navigation's filter
// (as `ssqch import eleventy` does when templates call it) reads `eleventyNavigation` on purpose.
test("a_foreign_key_a_site_filter_reads_isnt_warned_about", () => {
	const dir = tempDir("foreign-key-kept");
	write(dir, {
		"ssqch.config.js": "export default { templateFormats: [\"md\", \"liquid\"] };\n",
		"index.md": "---\neleventyNavigation:\n  key: Pine\n---\n# Pine\n",
	});
	let r = ssqch(["build", "--root", dir]);
	assert.ok(r.ok && r.log.includes("sets `eleventyNavigation`"), r.log);
	write(dir, { "ssqch.config.js": "export default { templateFormats: [\"md\", \"liquid\"], filters: { eleventyNavigation: (pages) => pages } };\n" });
	r = ssqch(["build", "--root", dir]);
	assert.ok(r.ok && !r.log.includes("eleventyNavigation"), r.log);
});

// Added in 0.11, from the fresh opensource.guide rerun: `/{{ page.filePathStem }}/` made every
// article's URL `//ar/metrics/`, and the files landed where they should, so nothing said so.
test("a_url_with_a_double_slash_is_warned_about", () => {
	const dir = tempDir("double-slash");
	write(dir, {
		"ssqch.config.js": "export default {};\n",
		"guides/guides.json": "{ \"permalink\": \"/{{ page.filePathStem }}/\" }\n",
		"guides/pine.md": "# Pine\n",
		"index.md": "# Home\n",
	});
	const r = ssqch(["build", "--root", dir]);
	assert.ok(r.ok && r.log.includes("warn: 1 page has `//` in its URL: //guides/pine/ (./guides/pine.md). Its permalink puts a `/` before a value that starts with one"), r.log);
});

// Added in 0.11, from the fresh opensource.guide rerun: `site.articles` (a Jekyll collection) was
// empty on 380 pages with no word; it's warned about as `site.posts` is.
test("a_jekyll_collection_under_site_is_warned_about", () => {
	const dir = tempDir("site-collection");
	write(dir, {
		"ssqch.config.js": "export default { templateFormats: [\"md\", \"liquid\"] };\n",
		"_articles/pine.md": "---\ntags: articles\n---\n# Pine\n",
		"index.liquid": "{% for a in site.articles %}{{ a.url }}{% endfor %}",
	});
	const r = ssqch(["build", "--root", dir]);
	assert.ok(r.ok && r.log.includes("warn: index.liquid uses `site.articles` (Jekyll's). ssqch's lists of pages are `collections`: `collections.articles` is the pages tagged `articles`"), r.log);
});

// Added in 0.12, from the fresh vuejs.org run: VitePress's data loaders (`api/api.data.ts`) are
// named the way ssqch names a folder's data, and `ignore` didn't keep them out.
test("ignore_keeps_a_data_file_out_and_a_data_error_says_why_it_was_read", () => {
	const dir = tempDir("data-ignore");
	write(dir, {
		"ssqch.config.js": "export default {};\n",
		"api/api.data.js": "import md from \"markdown-it-not-installed\";\nexport default { load: () => md };\n",
		"api/index.md": "# API\n",
	});
	let r = ssqch(["build", "--root", dir]);
	assert.ok(!r.ok && r.log.includes("ssqch read api/api.data.js as the directory data for api/, by its name: if it isn't ssqch data (a VitePress loader is named this way too), list it in `ignore`"), r.log);
	write(dir, { "ssqch.config.js": "export default { ignore: [\"**/*.data.js\"] };\n" });
	r = ssqch(["build", "--root", dir]);
	assert.ok(r.ok && exists(dir, "_site/api/index.html"), r.log);
});

// Added in 0.12, from the fresh vuejs.org run: VitePress's `page: true` on 9 pages was replaced by
// ssqch's `page` with no word.
test("front_matter_page_is_warned_about", () => {
	const dir = tempDir("front-matter-page");
	write(dir, {
		"ssqch.config.js": "export default {};\n",
		"index.md": "---\npage: true\n---\n# Home\n",
		"about.md": "# About\n",
	});
	const r = ssqch(["build", "--root", dir]);
	assert.ok(r.ok && r.log.includes("warn: index.md sets `page` in its front matter. `page` is ssqch's (the page's url, inputPath, date and headings), so the front matter's value is replaced"), r.log);
});

// Added in 0.12, from the fresh vuejs.org run: one layout's error printed once for each of 86 pages.
test("the_same_error_on_many_pages_is_one_line", () => {
	const dir = tempDir("same-error");
	const pages = Object.fromEntries(Array.from({ length: 5 }, (_, i) => [`p${i + 1}.md`, "---\nlayout: base.jinja\n---\nhi\n"]));
	write(dir, { "ssqch.config.js": "export default {};\n", "_includes/base.jinja": "{% if x is matching %}y{% endif %}{{ content }}\n", ...pages });
	const r = ssqch(["build", "--root", dir]);
	assert.ok(!r.ok && r.log.includes("5 error(s):\n  - rendering layout _includes/base.jinja for p1.md: _includes/base.jinja:1: unknown test `matching` (and 4 more pages with the same error: p2.md, p3.md, p4.md, ...)\n"), r.log);
});

// Added in 0.12, from the fresh vuejs.org run: what a VitePress site needed as hooks and filters.
// DELIBERATE (0.13): `containers: "markdown-it"` is what `containers: true` does (step 7), so the
// indented closing `:::` below needs no option.
test("vitepress_habits_have_options", () => {
	const dir = tempDir("vitepress-options");
	write(dir, {
		"ssqch.config.js": [
			"import { sitemapPlugin } from \"ssqch/sitemap\";",
			"export default {",
			"\turls: \"html\",",
			"\tmarkdown: { autolinks: \"email\", preprocess: async (source) => source.replace(/<script setup>[\\s\\S]*?<\\/script>\\n?/g, \"\") },",
			"\tplugins: [sitemapPlugin({ url: \"https://trail.example\" })],",
			"};",
		].join("\n"),
		"_includes/hooks/table.jinja": "<table tabindex=\"0\">{{ table.content | safe }}</table>",
		"index.md": "# Home\n",
		"guide/index.md": "# Guide\n",
		"guide/intro.md": "<script setup>\nimport Pine from \"./Pine.vue\"\n</script>\n\n::: info\n- Write ranger@example.com\n- not example.com\n  :::\n\n| Trail | Miles |\n| --- | --- |\n| Cedar | 3 |\n",
	});
	const r = ssqch(["build", "--root", dir]);
	assert.ok(r.ok, r.log);
	assert.ok(exists(dir, "_site/guide/intro.html") && exists(dir, "_site/guide/index.html") && exists(dir, "_site/index.html"));
	assert.equal(read(dir, "_site/guide/intro.html"), "<div class=\"info\">\n<ul>\n<li>Write <a href=\"mailto:ranger@example.com\">ranger@example.com</a></li>\n<li>not example.com</li>\n</ul>\n</div>\n<table tabindex=\"0\"><thead><tr><th>Trail</th><th>Miles</th></tr></thead><tbody>\n<tr><td>Cedar</td><td>3</td></tr>\n</tbody></table>\n");
	// DELIBERATE (0.13): `format: "vitepress"` is gone (byte parity no reader of a sitemap needs);
	// `urls: "html"` still gives the same URLs, in ssqch's sitemap.
	const sitemap = read(dir, "_site/sitemap.xml");
	for (const loc of ["https://trail.example/</loc>", "https://trail.example/guide/</loc>", "https://trail.example/guide/intro.html</loc>"]) assert.ok(sitemap.includes(`<loc>${loc}`), sitemap);
	write(dir, { "ssqch.config.js": "import { sitemapPlugin } from \"ssqch/sitemap\";\nexport default { plugins: [sitemapPlugin({ url: \"https://trail.example\", format: \"vitepress\" })] };\n" });
	const gone = ssqch(["build", "--root", dir]);
	assert.ok(!gone.ok && gone.log.includes("`format` is gone: the sitemap is ssqch's own"), gone.log);
	// Wrong values say what they can be.
	write(dir, { "ssqch.config.js": "export default { urls: \"ugly\" };\n" });
	const bad = ssqch(["build", "--root", dir]);
	assert.ok(!bad.ok && bad.log.includes("urls must be \"folders\" (/guide/intro/) or \"html\" (/guide/intro.html), not \"ugly\""), bad.log);
	write(dir, { "ssqch.config.js": "export default { markdown: { containers: \"markdown-it\" } };\n" });
	const old = ssqch(["build", "--root", dir]);
	assert.ok(!old.ok && old.log.includes("markdown.containers: \"markdown-it\" is what `containers: true` does now"), old.log);
});

// Added in 0.17: a table's alignment as class names, for a site whose Content-Security-Policy
// blocks `style` attributes, and each column's alignment in a table hook. The Stump Cafe study's
// agent rewrote the `style` attributes with three `replace` filters in a hook (cafe B3).
test("table_alignment_can_be_classes", () => {
	const dir = tempDir("table-align");
	const table = "| A | B | C | D |\n| :-- | :-: | --: | --- |\n| 1 | 2 | 3 | 4 |\n";
	write(dir, { "t.md": table });
	let r = ssqch(["build", "--root", dir, "-q"]);
	assert.ok(r.ok && read(dir, "_site/t/index.html").includes("<th style=\"text-align:left\">A</th><th style=\"text-align:center\">B</th><th style=\"text-align:right\">C</th><th>D</th>"), read(dir, "_site/t/index.html"));
	write(dir, { "ssqch.config.js": "export default { markdown: { tableAlign: { left: \"text-start\", right: \"text-end\" } } };\n" });
	r = ssqch(["build", "--root", dir, "-q"]);
	assert.ok(r.ok, r.log);
	assert.ok(read(dir, "_site/t/index.html").includes("<td class=\"text-start\">1</td><td>2</td><td class=\"text-end\">3</td><td>4</td>"), read(dir, "_site/t/index.html"));
	write(dir, { "_includes/hooks/table.jinja": "<table>{% for a in table.aligns %}[{{ a or \"none\" }}]{% endfor %}</table>" });
	r = ssqch(["build", "--root", dir, "-q"]);
	assert.ok(r.ok && read(dir, "_site/t/index.html").includes("<table>[left][center][right][none]</table>"), read(dir, "_site/t/index.html"));
	write(dir, { "ssqch.config.js": "export default { markdown: { tableAlign: { rigth: \"text-end\" } } };\n" });
	r = ssqch(["build", "--root", dir, "-q"]);
	assert.ok(!r.ok && r.log.includes("markdown.tableAlign.rigth isn't an alignment (did you mean `right`?)"), r.log);
	write(dir, { "ssqch.config.js": "export default { markdown: { tableAlign: \"class\" } };\n" });
	r = ssqch(["build", "--root", dir, "-q"]);
	assert.ok(!r.ok && r.log.includes("markdown.tableAlign must be \"style\" or the class names for each alignment"), r.log);
});

// Added in 0.12, from the fresh vuejs.org run: VitePress's Markdown, as one option.
// DELIBERATE (0.13): VitePress's Markdown is fromVitepress() from "ssqch/from-vitepress" (the
// audit's plan, step 6), which writes what `dialect: "vitepress"` did.
test("the_vitepress_dialect_writes_vitepress_markup", () => {
	const dir = tempDir("vitepress-dialect");
	write(dir, {
		"ssqch.config.js": "import { fromVitepress } from \"ssqch/from-vitepress\";\nexport default { urls: \"html\", markdownEngine: false, plugins: [fromVitepress()] };\n",
		"_includes/containers/warning.jinja": "<aside class=\"own\">{{ container.content | safe }}</aside>",
		"guide/intro.md": "<script setup>\nimport { ref } from 'vue'\n</script>\n\n## What's Vue?\n\nRead [the guide](./next.md) or [Vue School](https://vueschool.io).\n\n::: tip\n- one\n  :::\n\n::: warning\nOurs\n:::\n",
		"guide/next.md": "# Next\n",
	});
	const r = ssqch(["build", "--root", dir]);
	assert.ok(r.ok, r.log);
	assert.equal(read(dir, "_site/guide/intro.html"), "<h2 id=\"what-s-vue\" tabindex=\"-1\">What's Vue? <a class=\"header-anchor\" href=\"#what-s-vue\" aria-label=\"Permalink to “What's Vue?”\">​</a></h2>\n<p>Read <a href=\"./next.html\">the guide</a> or <a href=\"https://vueschool.io\" target=\"_blank\" rel=\"noreferrer\">Vue School</a>.</p>\n<div class=\"tip custom-block\"><p class=\"custom-block-title custom-block-title-default\">TIP</p>\n<ul>\n<li>one</li>\n</ul>\n</div>\n<aside class=\"own\"><p>Ours</p>\n</aside>\n");
});

// Not from a Rust test (the Squatch Snacks rerun, 2026-11-23): an error rendering a paginated
// page, or working out its `computed`, says which item it was on, as a schema's error does, and
// the same error on two items is still one line, naming the others.
test("errors_on_a_paginated_page_name_the_item", () => {
	const dir = tempDir("paginated-errors");
	write(dir, {
		"ssqch.config.js": "export default { dirs: { input: \"src\", output: \"dist\" }, filters: { money: (n) => n.toFixed(2) } };\n",
		"src/_data/snacks.json": "[{ \"name\": \"Pine Cone Crunch\", \"price\": 3 }, { \"name\": \"Moss Mix\" }, { \"name\": \"Summit Brittle\" }]",
		"src/snack.jinja": "---\npagination: { data: snacks, size: 1, alias: snack }\npermalink: \"/{{ snack.name | slugify }}/\"\n---\n{{ snack.price | money }}\n",
	});
	let r = ssqch(["build", "--root", dir, "-q"]);
	assert.ok(!r.ok && r.log.includes("  - rendering snack.jinja with `jinja` (item 2 of snacks, \"Moss Mix\"): snack.jinja:5: money(): "), r.log);
	assert.ok(r.log.includes("(and 1 more page with the same error: snack.jinja (item 3 of snacks, \"Summit Brittle\"))"), r.log);
	write(dir, { "src/snack.jinja": "---\npagination: { data: snacks, size: 1, alias: snack }\npermalink: \"/{{ snack.name | slugify }}/\"\ncomputed:\n  cents: \"{{ snack.price.toFixed(2) }}\"\n---\nx\n" });
	r = ssqch(["build", "--root", dir, "-q"]);
	assert.ok(!r.ok && r.log.includes("in snack.jinja: computed.cents (item 2 of snacks, \"Moss Mix\"): "), r.log);
});

// PaperMod's move (2026-12-30): each page was left to the other to report, so neither was, and the
// build passed without them.
test("pages_that_fail_only_for_each_other_fail_the_build", () => {
	const dir = tempDir("read-each-other");
	write(dir, {
		"ssqch.config.js": "export default { filters: { other(name) { return this.data.collections.all.find((p) => p.data.title === name).templateContent.length; } } };\n",
		"a.jinja": "---\ntitle: a\n---\n{{ \"b\" | other }}\n",
		"b.jinja": "---\ntitle: b\n---\n{{ \"a\" | other }}\n",
		"c.md": "hi\n",
	});
	const r = ssqch(["build", "--root", dir]);
	assert.ok(!r.ok && r.log.includes("a.jinja") && r.log.includes("b.jinja") && r.log.includes("other"), r.log);
	// One that fails on its own is still one error, however many pages show it.
	write(dir, { "a.jinja": "---\ntitle: a\n---\n{{ 1 | bigfoot }}\n", "ssqch.config.js": read(dir, "ssqch.config.js").replace("filters: {", "filters: { bigfoot() { throw new Error(\"a pine cone in the works\"); },") });
	const one = ssqch(["build", "--root", dir]);
	assert.ok(!one.ok && one.log.includes("error: 1 error(s)") && one.log.includes("rendering a.jinja") && !one.log.includes("b.jinja"), one.log);
});

// Pinia's move (2026-12-30): with the root as the input folder, `--output` made the config's own
// output input, and the next build read the other folder.
test("a_build_elsewhere_doesnt_read_other_builds_as_pages", () => {
	const dir = tempDir("output-elsewhere");
	write(dir, { "ssqch.config.js": "import { llmsPlugin } from \"ssqch/llms\";\nexport default { dirs: { input: \".\", output: \"dist\" }, plugins: [llmsPlugin({ title: \"Trails\", description: \"Into the Mild\" })] };\n", "a.md": "# A\n" });
	const build = (...more) => {
		const r = ssqch(["build", "--root", dir, ...more]);
		assert.ok(r.ok, r.log);
		return [/Pages\s+(\d+) written/.exec(r.log)[1], r.log];
	};
	assert.equal(build()[0], "1");
	assert.ok(exists(dir, "dist/a/index.md"), "a Markdown copy, which would be a page");
	assert.equal(build("--output", "dist-before")[0], "1");
	const [pages, log] = build();
	assert.equal(pages, "1", log);
	assert.ok(log.includes("note: dist-before: left out 2 files an earlier build wrote there."), log);
	// A page of the site's own in that folder is one, and the note goes with the folder.
	write(dir, { "dist-before/notes.md": "Mine.\n" });
	assert.equal(build()[0], "2");
	fs.rmSync(path.join(dir, "dist-before"), { recursive: true });
	const [after, quiet] = build();
	assert.ok(after === "1" && !quiet.includes("left out"), quiet);
});

test("a_languages_own_404_page_isnt_in_the_sitemap", () => {
	const dir = tempDir("locale-404");
	const page = (url, more = "") => `---\npermalink: ${url}\n${more}---\nLost.\n`;
	write(dir, {
		"ssqch.config.js": "import { sitemapPlugin } from \"ssqch/sitemap\";\nexport default { locales: [\"en\", \"fr\"], plugins: [sitemapPlugin({ url: \"https://trail.example\" })] };\n",
		"404.md": page("/404.html"), "fr.md": page("/fr/404.html"), "fa.md": page("/fa/404/", "lang: fa\n"), "errors.md": page("/errors/404/"),
	});
	const r = ssqch(["build", "--root", dir]);
	assert.ok(r.ok, r.log);
	assert.deepEqual([...read(dir, "_site/sitemap.xml").matchAll(/<loc>([^<]*)/g)].map((m) => m[1]), ["https://trail.example/errors/404/"]);
});

// A layout's component read `page.headings` as an empty list: the page's body was let go before it rendered.
test("a_layouts_component_reads_the_pages_headings", () => {
	const dir = tempDir("layout-component-headings");
	write(dir, {
		"ssqch.config.js": "export default { data: { layout: \"base.njk\" } };\n",
		"_includes/base.njk": "<TrailMap />{{ content | safe }}\n",
		"_includes/components/TrailMap.njk": "<nav>{% for h in page.headings %}{{ h.text }};{% endfor %}</nav>",
		"index.md": "# Cedar\n\n## Summit\n", "moss.md": "# Moss\n",
	});
	const r = ssqch(["build", "--root", dir]);
	assert.ok(r.ok, r.log);
	assert.ok(read(dir, "_site/index.html").startsWith("<nav>Cedar;Summit;</nav>") && read(dir, "_site/moss/index.html").startsWith("<nav>Moss;</nav>"), read(dir, "_site/index.html"));
});

// The PaperMod rerun on 0.24.1: a second config beside the site, `input: "../content"`. `byGlob` found
// nothing and said nothing, and an "edit this page" link had the home folder's name in it.
test("an_input_folder_beside_the_project_names_its_pages_from_the_project", () => {
	const dir = tempDir("input-beside");
	write(dir, {
		"port/ssqch.config.js": "export default { dirs: { input: \"../content\", output: \"public\" }, templateFormats: [\"md\", \"njk\"], collections: { trails: (pages) => pages.byGlob(\"../content/trails/**/*.md\") } };\n",
		"content/trails/cedar.md": "Cedar\n", "content/trails/north/moss.md": "Moss\n", "content/about.md": "About\n",
		"content/index.njk": "{{ page.inputPath }}{% for t in collections.trails %} {{ t.inputPath }}{% endfor %}\n",
	});
	const root = path.join(dir, "port");
	const r = ssqch(["build", "--root", root]);
	assert.ok(r.ok, r.log);
	assert.equal(read(dir, "port/public/index.html").trim(), "../content/index.njk ../content/trails/cedar.md ../content/trails/north/moss.md");
	const traced = ssqch(["trace", "../content/about.md", "--root", root, "--format", "json"]);
	assert.equal(JSON.parse(traced.stdout).inputPath, "../content/about.md", traced.log);
});
