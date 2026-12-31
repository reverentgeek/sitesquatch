// From crates/ssqch/tests/cli.rs. DELIBERATE (0.13): `ssqch inspect` is `ssqch trace` (the audit's
// plan, step 5: it follows a value's tracks back through the cascade), with the same options and JSON.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { ssqch, tempDir, write, exists } from "../lib/ssqch.js";

// DELIBERATE: this mode reports what exists in a build, separately from the cascade.
test("trace_in_output_reports_a_post_excluded_from_sitemap_and_llms", () => {
	const dir = tempDir("trace-output-blog");
	const started = ssqch(["init", dir]);
	assert.ok(started.ok, started.log);
	const inputPath = "src/posts/cedar.md";
	write(dir, { [inputPath]: "---\ntitle: Cedar tracks\ndate: 2026-01-03\ntags: [stumps]\nsitemap: false\nllms: false\n---\nThe track ends at a cedar.\n" });
	const built = ssqch(["build", "--root", dir, "--base", "/preview/", "--output", "review"]);
	assert.ok(built.ok, built.log);
	assert.match(fs.readFileSync(path.join(dir, "review/feed.xml"), "utf8"), /The track ends at a cedar/);

	const trace = ssqch(["trace", inputPath, "--root", dir, "--base", "/preview/", "--output", "review", "--in-output", "--format", "json"]);
	assert.ok(trace.ok, trace.log);
	const report = JSON.parse(trace.stdout);
	assert.equal(report.schemaVersion, 1);
	assert.equal(report.inputPath, inputPath);
	assert.equal(report.outputPath, "review/posts/cedar/index.html");
	assert.equal(report.output, "review");
	assert.equal(report.pagePresent, true);
	assert.ok(report.linkedFrom.includes("index.html"), trace.stdout);
	assert.ok(!report.navigationFrom.includes("index.html"), trace.stdout);
	assert.deepEqual(report.sitemaps, []);
	assert.deepEqual(report.feeds, ["feed.xml"]);
	assert.deepEqual(report.llmsLists, []);
	assert.equal(report.markdownCopy, null);
	assert.ok(report.markdownLinkedFrom.includes("index.md") && report.markdownLinkedFrom.includes("llms-full.txt"), trace.stdout);
	assert.equal(report.llmsFullCopy, false);
	assert.deepEqual(report.unknown, ["custom search indexes", "scripts"]);
});

test("trace_in_output_reports_a_docs_guide_outside_the_sidebar", () => {
	const dir = tempDir("trace-output-docs");
	const started = ssqch(["init", dir, "--starter", "docs"]);
	assert.ok(started.ok, started.log);
	const inputPath = "src/docs/guides/cedar.md";
	write(dir, { [inputPath]: "---\ntitle: Cedar tracks\nsidebar: false\n---\nThe track ends at a cedar.\n" });
	const built = ssqch(["build", "--root", dir], { env: { SEARCH: "0" } });
	assert.ok(built.ok && built.log.includes(", 0 broken"), built.log);
	const route = "/docs/guides/cedar/";
	const trace = (...args) => ssqch(["trace", route, "--root", dir, "--in-output", ...args]);
	const result = trace("--format", "json");
	assert.ok(result.ok, result.log);
	const report = JSON.parse(result.stdout);
	assert.deepEqual(report, {
		schemaVersion: 1,
		inputPath,
		url: route,
		outputPath: "dist/docs/guides/cedar/index.html",
		output: "dist",
		pagePresent: true,
		linkedFrom: [],
		navigationFrom: [],
		sitemaps: ["sitemap.xml"],
		feeds: [],
		llmsLists: ["llms.txt"],
		markdownCopy: "docs/guides/cedar/index.md",
		markdownLinkedFrom: [],
		llmsFullCopy: true,
		unknown: ["custom search indexes", "scripts"],
	});
	// DELIBERATE (0.22): text explains how to refresh the output and what the check leaves out.
	const text = trace();
	assert.ok(text.ok && text.stdout.includes(route) && text.stdout.includes("sitemap.xml") && text.stdout.includes("llms.txt"), text.log);
	assert.match(text.stdout, /The output may be stale\. Run `ssqch build` with the same options to refresh it\./);
	assert.match(text.stdout, /Outside this check  custom search indexes, scripts/);

	// The file can disappear while the generated listings still refer to it. Trace leaves them as found.
	fs.unlinkSync(path.join(dir, report.outputPath));
	const missing = trace("--format", "json");
	assert.ok(missing.ok, missing.log);
	assert.deepEqual(JSON.parse(missing.stdout), { ...report, pagePresent: false });
	assert.ok(!exists(dir, report.outputPath));
});

test("trace_in_output_preserves_trace_failures_and_requires_a_built_page_route", () => {
	const dir = tempDir("trace-output-errors");
	write(dir, {
		"ssqch.config.js": "export default { dirs: { input: 'src', output: 'dist' } };\n",
		"src/cedar.md": "# Cedar\n",
		"src/draft.md": "---\ndraft: true\n---\n# Draft\n",
		"src/unwritten.md": "---\npermalink: false\n---\n# Unwritten\n",
	});
	const trace = (target, ...args) => ssqch(["trace", target, "--root", dir, "--in-output", "--env", "production", "--format", "json", ...args]);
	const failure = (target, message) => {
		const result = trace(target);
		assert.equal(result.code, 1, result.log);
		const report = JSON.parse(result.stdout);
		assert.equal(report.ok, false, result.log);
		assert.match(report.error, message);
		return report;
	};
	failure("/cedar/", /dist/);
	assert.ok(!exists(dir, "dist"));
	assert.equal(failure("src/draft.md", /draft/).skipped.reason, "draft");
	failure("/missing/", /no page at "\/missing\/"/);
	fs.mkdirSync(path.join(dir, "dist"));
	failure("src/unwritten.md", /permalink: false/);
	const usage = trace("/cedar/", "--field", "title");
	assert.equal(usage.code, 2, usage.log);
	assert.match(usage.stderr, /--field/);
});

test("inspect_says_where_a_page_and_its_data_come_from", () => {
	const dir = tempDir("inspect");
	const d = dir;
	// The hook makes a data file, as a build's would; it and `console.log` mustn't get into the report.
	write(dir, {
		"ssqch.config.js": "import { writeFileSync } from \"node:fs\";\nconsole.log(\"from the config\");\nexport default {\n  dirs: { input: \"src\", output: \"dist\" },\n  data: { build: () => ({ n: 7 }) },\n  beforeBuild: [() => writeFileSync(\"src/_data/made.json\", \"{ \\\"by\\\": \\\"the hook\\\" }\"), { run: \"echo from-a-command\" }],\n  afterBuild: () => writeFileSync(\"after.txt\", \"ran\"),\n};\n",
		"src/_data/site.json": "{ \"name\": \"Trails\", \"author\": { \"name\": \"Sam\" } }",
		"src/_includes/base.jinja": "---\nsection: none\ntheme: light\n---\n{{ content }}",
		"src/_includes/guide.jinja": "---\nlayout: base.jinja\nsection: guides\n---\n{{ content }}",
		"src/guides/guides.json": "{ \"layout\": \"guide.jinja\", \"tags\": \"guides\", \"level\": \"easy\", \"permalink\": \"/guides/{{ page.fileSlug }}/\", \"computed\": { \"label\": \"{{ title }} ({{ level }})\" } }",
		"src/guides/2024-03-02-pine.md": "---\ntitle: Pine\nlevel: hard\nhero: { alt: A pine }\n---\nPine.\n",
		"src/guides/2024-03-02-pine.json": "{ \"level\": \"medium\", \"reviewed\": true }",
		"src/tags.jinja": "---\npagination: { data: collections, size: 1, alias: tag }\npermalink: \"/tags/{{ tag }}/\"\n---\n{{ tag }}",
	});
	// The report (standard output), or what went wrong.
	const run = (args) => {
		const r = ssqch(["trace", "--root", d, ...args]);
		return [r.ok, r.ok ? r.stdout : r.stderr];
	};

	let [ok, log] = run(["/guides/pine/"]);
	assert.ok(ok, log);
	assert.ok(log.startsWith("/guides/pine/\n  From        src/guides/2024-03-02-pine.md (jinja, md)\n  Writes      dist/guides/pine/index.html\n  Layouts     _includes/guide.jinja > _includes/base.jinja\n  Date        2024-03-02T00:00:00Z (from the file's name)\n  Collections all, guides\n"), log);
	// The columns are as wide as the longest name, so compare the rows without their padding.
	const rows = log.split("\n").map((l) => l.split(/\s+/).filter(Boolean).join(" "));
	for (const expected of [
		"site {name, author} src/_data/site.json",
		"build {n} the config's `data`",
		"ssqch {version, generator, env, serving, …} built in",
		"section \"guides\" layout _includes/guide.jinja (over layout _includes/base.jinja)",
		"theme \"light\" layout _includes/base.jinja",
		"layout \"guide.jinja\" src/guides/guides.json",
		"level \"hard\" front matter (over src/guides/guides.json, src/guides/2024-03-02-pine.json)",
		"reviewed true src/guides/2024-03-02-pine.json",
		"hero {alt} front matter",
		"label \"Pine (hard)\" computed",
		"page {url, outputPath, inputPath, fileSlug, …} built in",
	]) {
		assert.ok(rows.some((r) => r === expected), `missing ${JSON.stringify(expected)} in\n${log}`);
	}
	// No page was built, and `afterBuild` didn't run.
	assert.ok(!exists(dir, "dist") && !exists(dir, "after.txt"));
	// `beforeBuild` did, since data can depend on it. What it and the config print isn't in the report.
	let r = ssqch(["trace", "--root", d, "/guides/pine/", "--field", "made.by", "--format", "json"]);
	assert.ok(r.ok, r.stderr);
	let json;
	try { json = JSON.parse(r.stdout); } catch (e) { throw new Error(`${e.message}: ${r.stdout}`); }
	assert.deepEqual(json.field, { name: "made.by", value: "the hook", from: "src/_data/made.json", setBy: [{ from: "src/_data/made.json", value: "the hook" }] });
	// DELIBERATE (0.14): a command's output is held while tracing, as under `-q` (Squatch Snacks,
	// E10: Tailwind's banner printed on every trace), and printed only if the command fails.
	assert.ok(r.stderr.includes("from the config") && !r.stderr.includes("from-a-command"), r.stderr);

	// One field, by the template's path, with every level that set it.
	[ok, log] = run(["src/guides/2024-03-02-pine.md", "--field", "level"]);
	assert.ok(ok, log);
	assert.equal(log, "level = \"hard\"\n\nSet by (the last one wins):\n    src/guides/guides.json                    \"easy\"\n    src/guides/2024-03-02-pine.json           \"medium\"\n  > front matter                              \"hard\"\n");
	[ok, log] = run(["/guides/pine", "--field", "site.author.name", "--format", "json"]);
	assert.ok(ok, log);
	try { json = JSON.parse(log); } catch (e) { throw new Error(`${e.message}: ${log}`); }
	assert.equal(json.schemaVersion, 1);
	assert.deepEqual(json.date, { value: "2024-03-02T00:00:00Z", from: "the file's name" });
	assert.deepEqual(json.field, { name: "site.author.name", value: "Sam", from: "src/_data/site.json", setBy: [{ from: "src/_data/site.json", value: "Sam" }] });
	[ok, log] = run(["/guides/pine/", "--format", "json"]);
	assert.ok(ok, log);
	json = JSON.parse(log);
	assert.deepEqual(json.data.title, { value: "Pine", from: "front matter", setBy: [{ from: "front matter", value: "Pine" }] });

	// A page of a paginated template, and what goes wrong.
	[ok, log] = run(["/tags/guides/", "--field", "tag"]);
	assert.ok(ok && log.includes("tag = \"guides\"") && log.includes("> pagination (its `alias`)"), log);
	[ok, log] = run(["src/tags.jinja"]);
	assert.ok(!ok && log.includes("src/tags.jinja makes 2 pages; give the URL of one: /tags/all/, /tags/guides/"), log);
	[ok, log] = run(["/guides/pines/"]);
	assert.ok(!ok && log.includes("no page at \"/guides/pines/\""), log);
	[ok, log] = run(["/guides/pine/", "--field", "titel"]);
	assert.ok(!ok && log.includes("/guides/pine/ has no `titel` in its data (it has: "), log);

	// `index.html` is only the end of a URL when it's a whole part of it.
	write(dir, { "src/a.md": "---\npermalink: /my/\ntitle: Cedar\n---\n" });
	write(dir, { "src/b.md": "---\npermalink: /myindex.html\ntitle: Pine\n---\n" });
	for (const [url, title] of [["/myindex.html", "\"Pine\""], ["/my/", "\"Cedar\""], ["/my/index.html", "\"Cedar\""], ["/my", "\"Cedar\""]]) {
		[ok, log] = run([url, "--field", "title", "--format", "json"]);
		assert.ok(ok, log);
		json = JSON.parse(log);
		assert.equal(JSON.stringify(json.field.value), title, `${url}: ${log}`);
	}
});

// DELIBERATE: a skipped source path adds its cause to the failure report without tracing its data.
test("trace_explains_drafts_from_the_winning_declaration", () => {
	const dir = tempDir("trace-drafts");
	const inputPath = "src/posts/pine '$HOME'.md";
	write(dir, {
		"ssqch.config.js": `import { appendFileSync } from "node:fs";
export default {
	dirs: { input: "src", output: "dist" },
	beforeBuild: () => appendFileSync("before.txt", "before"),
	afterBuild: () => appendFileSync("after.txt", "after"),
};
`,
		[inputPath]: "---\ntitle: Cedar's secret\ndraft: true\n---\nPrivate.\n",
		"src/posts/posts.data.json": '{\n  "draft": true\n}\n',
		"src/posts/fir.md": "# Fir\n",
		"src/posts/spruce.md": "# Spruce\n",
		"src/posts/spruce.data.json": '{\n  "related": {\n    "draft": true\n  },\n  "draft": true\n}\n',
		"src/posts/cedar.md": "---\ndraft: false\n---\nPublished.\n",
		"src/_includes/draft.jinja": "---\ndraft: true\n---\n{{ content }}\n",
		"src/hickory.md": "---\nlayout: draft.jinja\n---\nPrivate.\n",
		"src/hickory.data.js": 'export default { computed: { title() { throw new Error("computed draft title ran"); } } };\n',
	});
	const run = (target, ...args) => ssqch(["trace", "--root", dir, target, "--env", "production", ...args]);
	const text = run(inputPath);
	assert.equal(text.code, 1, text.log);
	assert.equal(text.stdout, "");
	assert.match(text.stderr, /draft: true.*pine.*\.md:3/);
	const quotedSource = process.platform === "win32" ? "'src/posts/pine ''$HOME''.md'" : "'src/posts/pine '\\''$HOME'\\''.md'";
	assert.ok(text.stderr.includes(`From the project root, run ssqch trace ${quotedSource} --env development`), text.stderr);
	assert.equal(fs.readFileSync(path.join(dir, "before.txt"), "utf8"), "before");

	for (const [target, input, file, line] of [
		[inputPath, inputPath, inputPath, 3],
		["posts/fir.md", "src/posts/fir.md", "src/posts/posts.data.json", 2],
		[path.join(dir, "src/posts/spruce.md"), "src/posts/spruce.md", "src/posts/spruce.data.json", 5],
		["src/hickory.md", "src/hickory.md", "src/_includes/draft.jinja", 2],
	]) {
		const r = run(target, "--format", "json", "--field", "title");
		assert.equal(r.code, 1, r.log);
		const report = JSON.parse(r.stdout);
		assert.deepEqual(report, { schemaVersion: 1, ok: false, error: report.error, skipped: { inputPath: input, reason: "draft", file, line } });
		assert.ok(r.stderr.includes(`error: ${report.error}\n`), r.log);
		assert.doesNotMatch(r.log, /Cedar's secret|Private\./);
	}

	const published = run("src/posts/cedar.md", "--format", "json");
	assert.ok(published.ok, published.log);
	assert.equal(JSON.parse(published.stdout).url, "/posts/cedar/");
	// Development expands the layout's draft as a page. Production trace reports the skip before computing it.
	const development = ssqch(["trace", "--root", dir, inputPath, "--env", "development", "--field", "title", "--format", "json"]);
	assert.equal(development.code, 1, development.log);
	assert.match(JSON.parse(development.stdout).error, /computed draft title ran/);
	fs.unlinkSync(path.join(dir, "src/hickory.data.js"));
	const preview = ssqch(["trace", "--root", dir, inputPath, "--env", "development", "--field", "title", "--format", "json"]);
	assert.ok(preview.ok, preview.log);
	assert.equal(JSON.parse(preview.stdout).field.value, "Cedar's secret");
	const url = run("/posts/fir/", "--format", "json");
	assert.equal(url.code, 1, url.log);
	assert.match(JSON.parse(url.stdout).error, /no page at "\/posts\/fir\/"/);
	assert.equal(JSON.parse(url.stdout).skipped, undefined);
	write(dir, { "src/_data/draft.json": "true\n", "src/ash.md": "# Ash\n" });
	const global = run("src/ash.md", "--format", "json");
	assert.equal(global.code, 1, global.log);
	assert.deepEqual(JSON.parse(global.stdout).skipped, { inputPath: "src/ash.md", reason: "draft", file: "src/_data/draft.json", line: 1 });
	assert.ok(!exists(dir, "dist") && !exists(dir, "after.txt"));
});

test("trace_explains_scan_skips_and_preserves_strict_failures", () => {
	const dir = tempDir("trace-scan-skips");
	const config = (strict) => `export default {
	dirs: { input: "src", output: "dist" },
	ignore: ["ignored/**"],
	passthrough: ["src/copy/*.md", { "src/assets": "." }],
	templateFormats: ["md"],
	strict: ${strict},
};
`;
	write(dir, {
		"ssqch.config.js": config(false),
		"src/index.md": "# Campsite\n",
		"src/ignored/not-a-page.md": "---\ndraft: secret\n---\n",
		"src/copy/not-a-page.md": "---\ndraft: secret\n---\n",
		"src/assets/nested/sample.md": "# Sample\n",
		"src/spruce.edge": "Disabled.\n",
		"src/archive.bin": "Unrecognized.\n",
	});
	const run = (target, ...args) => ssqch(["trace", "--root", dir, target, "--format", "json", ...args]);
	for (const [inputPath, evidence, fix] of [
		["src/ignored/not-a-page.md", { reason: "ignore", pattern: "ignored/**" }, /Remove or narrow the matching `ignore` rule/],
		["src/copy/not-a-page.md", { reason: "passthrough", pattern: "src/copy/*.md" }, /copied without rendering/],
		["src/assets/nested/sample.md", { reason: "passthrough", pattern: "src/assets" }, /copied without rendering/],
		["src/spruce.edge", { reason: "template-formats", format: "edge" }, /Add "edge" to `templateFormats`/],
	]) {
		const r = run(inputPath);
		assert.equal(r.code, 1, r.log);
		const report = JSON.parse(r.stdout);
		assert.deepEqual(report, { schemaVersion: 1, ok: false, error: report.error, skipped: report.skipped });
		const { file: _file, line: _line, ...skipped } = report.skipped;
		assert.deepEqual(skipped, { inputPath, ...evidence });
		assert.match(report.error, fix);
		assert.ok(r.stderr.includes(`error: ${report.error}\n`), r.log);
		assert.doesNotMatch(r.log, /draft: secret/);
	}
	for (const target of ["src/ignored/missing.md", "src/archive.bin", "/spruce/"]) {
		const r = run(target);
		assert.equal(r.code, 1, r.log);
		const report = JSON.parse(r.stdout);
		assert.match(report.error, /no page at /);
		assert.equal(report.skipped, undefined);
	}
	write(dir, { "ssqch.config.js": config(true) });
	const strict = run("src/spruce.edge");
	assert.equal(strict.code, 1, strict.log);
	assert.match(JSON.parse(strict.stdout).error, /strict is on/);
	assert.equal(JSON.parse(strict.stdout).skipped, undefined);
	assert.ok(!exists(dir, "dist"));
});

// Squatch Snacks (B6): `trace --format json` had the machine's whole path in it, as
// `data.page.outputPath`, which is the value a template gets. 0.7 gave the output folder's path
// joined to the page's, and a page that printed it wasn't the same on two machines.
// DELIBERATE (0.14): `page.outputPath` is named as `page.inputPath` is, from the project root
// (`./dist/about/index.html`), for a template, a collection's item, `this.page` in a filter and a
// transform. A plugin's pages (`alternates()`, an `afterBuild` hook's `written`) keep whole paths,
// with which they read files.
test("a_pages_output_path_is_from_the_project_root", () => {
	const dir = tempDir("output-path");
	write(dir, {
		"ssqch.config.js": `export default {
  dirs: { input: "src", output: "dist" },
  filters: { where() { return this.page.outputPath; } },
  transforms: { stamp: (content, page) => (page.outputPath.endsWith(".html") ? content + "[transform " + page.outputPath + " " + page.inputPath + "]" : content) },
};
`,
		"src/about.jinja": "[page {{ page.outputPath }} {{ page.inputPath }}][filter {{ where() }}]{% for p in collections.all %}[item {{ p.outputPath }}]{% endfor %}",
		"src/none.jinja": "---\npermalink: false\n---\n{{ page.outputPath }}",
	});
	const built = ssqch(["build", "--root", dir, "--quiet"]);
	assert.ok(built.ok, built.log);
	assert.equal(fs.readFileSync(path.join(dir, "dist/about/index.html"), "utf8"), "[page ./dist/about/index.html ./src/about.jinja][filter ./dist/about/index.html][item ./dist/about/index.html][item False][transform ./dist/about/index.html ./src/about.jinja]");
	const traced = JSON.parse(ssqch(["trace", "--root", dir, "/about/", "--format", "json"]).stdout);
	assert.equal(traced.outputPath, "dist/about/index.html");
	assert.equal(traced.data.page.value.outputPath, "./dist/about/index.html");
	// Nothing in the report says where the project is on this machine.
	assert.ok(!JSON.stringify(traced).includes(JSON.stringify(dir).slice(1, -1)), JSON.stringify(traced));
	// A page that isn't written has none, as before (`[item False]` above is its item, in Jinja).
	const unwritten = JSON.parse(ssqch(["trace", "--root", dir, "src/none.jinja", "--format", "json"]).stdout);
	assert.equal(unwritten.data.page.value.outputPath, false);
});

// Added in 0.14.1: where `page.lastModified` (and an undated page's date, with `dateFallback:
// "git"`) came from, and why it's the file's time when git had nothing: Squatch Snacks' request 2
// was this question, and `trace` said "built in" while the build fell back quietly (E8).
test("trace_says_where_git_dates_came_from", () => {
	const dir = tempDir("trace-git");
	write(dir, {
		"ssqch.config.js": "export default { dirs: { input: \"src\", output: \"dist\" }, lastModified: \"git\", dateFallback: \"git\" };\n",
		"src/privacy.md": "---\ntitle: Privacy\n---\nHi\n",
	});
	let r = ssqch(["trace", "/privacy/", "--root", dir]);
	assert.ok(r.ok, r.log);
	assert.match(r.log, /Date {8}\S+ \(from the file's modification time: `dateFallback: "git"`, but the project isn't in a git repository\)/);
	assert.match(r.log, /Modified {4}\S+ \(from the file's modification time: `lastModified: "git"`, but the project isn't in a git repository\)/);
	r = ssqch(["trace", "/privacy/", "--root", dir, "--field", "page.lastModified"]);
	assert.ok(r.log.includes("> the file's modification time: `lastModified: \"git\"`, but the project isn't in a git repository"), r.log);
	const git = (...args) => spawnSync("git", ["-C", dir, "-c", "user.email=ranger@example.com", "-c", "user.name=Ranger", ...args], { encoding: "utf8", env: { ...process.env, GIT_AUTHOR_DATE: "2026-03-01T12:00:00Z", GIT_COMMITTER_DATE: "2026-03-01T12:00:00Z" } });
	if (git("--version").status !== 0) return;
	git("init", "-q");
	git("add", "-A");
	git("commit", "-qm", "First tracks");
	r = ssqch(["trace", "/privacy/", "--root", dir, "--format", "json"]);
	const report = JSON.parse(r.log);
	assert.deepEqual(report.lastModified, { value: "2026-03-01T12:00:00Z", from: "git: the last commit to src/privacy.md" }, r.log);
	assert.equal(report.date.from, "git: the last commit to src/privacy.md", r.log);
	fs.appendFileSync(path.join(dir, "src/privacy.md"), "More\n");
	r = ssqch(["trace", "/privacy/", "--root", dir]);
	assert.ok(r.log.includes("`lastModified: \"git\"`, but it has changes that aren't committed"), r.log);
});

// DELIBERATE (after 0.24.2, the new magazine's run): lists are joined, and trace said "over", as
// for a value that's replaced. The build says it too when ids are joined to a list of records.
test("trace_and_the_build_say_when_lists_are_joined", () => {
	const dir = tempDir("trace-joined");
	write(dir, {
		"ssqch.config.js": "export default { dirs: { input: \"src\", output: \"dist\" } };\n",
		"src/_data/authors.json": "[{ \"id\": \"ada\" }, { \"id\": \"bo\" }]",
		"src/_data/scripts.json": "[\"/a.js\"]",
		"src/posts/posts.json": "{ \"level\": \"easy\" }",
		"src/posts/pine.md": "---\nauthors: [ada]\nscripts: [/b.js]\nlevel: hard\n---\nPine.\n",
	});
	let r = ssqch(["trace", "--root", dir, "/posts/pine/"]);
	const rows = r.stdout.split("\n").map((l) => l.trim().replace(/\s+/g, " "));
	assert.ok(rows.includes("authors [3 items] front matter (joined with src/_data/authors.json)"), r.log);
	assert.ok(rows.includes("level \"hard\" front matter (over src/posts/posts.json)"), r.log);
	r = ssqch(["trace", "--root", dir, "/posts/pine/", "--field", "authors"]);
	assert.ok(r.stdout.includes("Set by (the lists marked > are joined, in this order):\n  > src/_data/authors.json") && r.stdout.includes("  > front matter"), r.log);
	r = ssqch(["build", "--root", dir]);
	assert.ok(r.ok && r.log.includes("note: `authors` on 1 page is joined to the site's own `authors` list, so it has all 2 records in that list too."), r.log);
	assert.ok(!r.log.includes("`scripts`"), r.log);
	// With `deepMerge: false` the page's list is the only one.
	write(dir, { "ssqch.config.js": "export default { dirs: { input: \"src\", output: \"dist\" }, deepMerge: false };\n" });
	r = ssqch(["trace", "--root", dir, "/posts/pine/"]);
	assert.ok(r.stdout.includes("front matter (over src/_data/authors.json)"), r.log);
	r = ssqch(["build", "--root", dir]);
	assert.ok(r.ok && !r.log.includes("is joined"), r.log);
});
