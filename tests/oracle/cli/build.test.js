// From crates/ssqch/tests/cli.rs.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { ssqch, tempDir, write, read, exists, isFile, project } from "../lib/ssqch.js";

const unixOnly = { skip: process.platform === "win32" && "unix only" };

// DELIBERATE: malformed draft declarations used to skip pages or publish them silently.
// A draft is a publication decision and is checked before choosing pages in either environment.
test("draft_declarations_are_checked_before_page_selection", () => {
	const config = "export default { dirs: { input: 'src', output: 'dist' }, strict: true, schemas: { posts: { files: '**/*.md', fields: { draft: 'boolean?' } } } };\n";
	const cases = [
		["src/posts/cedar.md", "---\ndraft: \"false\"\n---\n# Cedar\n", "draft", 2],
		["src/posts/cedar.md", "---\ndraft: null\n---\n# Cedar\n", "draft", 2],
		["src/posts/cedar.md", "---\ncomputed:\n  draft: true\n---\n# Cedar\n", "computed.draft", 3],
		["src/posts/posts.data.json", "{\n  \"computed\": { \"draft\": true }\n}\n", "computed.draft", 2],
		["src/_data/computed.json", "{\n  \"draft\": true\n}\n", "computed.draft", 2],
		["ssqch.config.js", config.replace("strict: true", "data: { computed: { draft: true } }, strict: true"), "computed.draft", 1],
	];
	for (const [file, contents, field, line] of cases) {
		const dir = tempDir("invalid-draft");
		write(dir, { "ssqch.config.js": config, "src/posts/cedar.md": "# Cedar\n", [file]: contents });
		for (const env of ["development", "production"]) {
			const r = ssqch(["build", "--root", dir, "--env", env, "--format", "json"]);
			assert.ok(!r.ok, `${file} in ${env}\n${r.log}`);
			const [problem] = JSON.parse(r.stdout).errors;
			assert.equal(problem.file, file, r.log);
			assert.equal(problem.line, line, r.log);
			assert.equal(problem.field, field, r.log);
			assert.equal(problem.code, file.endsWith(".md") ? "front-matter" : "data", r.log);
			assert.match(problem.message, /Set `draft: true` or `draft: false` directly/);
		}
	}
});

// DELIBERATE: a layout or pagination alias applied after draft selection used to change the
// page's draft value after production had already decided whether to publish it.
test("late_draft_values_from_layouts_and_pagination_are_refused", () => {
	const dir = tempDir("late-draft");
	const page = "src/cedar.md";
	const layout = "src/_includes/private.jinja";
	const computedLayout = "computed:\n  layout: '{{ pick }}'\n";
	write(dir, {
		"ssqch.config.js": "export default { dirs: { input: 'src' }, data: { letters: [true], pick: 'private.jinja' } };\n",
		[layout]: "---\ndraft: true\n---\n<main>{{ content | safe }}</main>",
		"src/static.md": "---\nlayout: private.jinja\n---\nA static draft.\n",
	});
	const build = (env) => ssqch(["build", "--root", dir, "--env", env, "--format", "json"]);
	for (const [front, file, field, advice] of [
		[computedLayout, layout, "draft", /Set `draft: true` or `draft: false` directly on the page/],
		["pagination:\n  data: letters\n  size: 1\n  alias: draft\n", page, "pagination.alias", /Give the alias another name/],
	]) {
		write(dir, { [page]: `---\n${front}---\n# Cedar\n` });
		for (const env of ["development", "production"]) {
			const r = build(env);
			assert.ok(!r.ok, r.log);
			const [problem] = JSON.parse(r.stdout).errors;
			assert.equal(problem.file, file, r.log);
			assert.equal(problem.field, field, r.log);
			assert.match(problem.message, /after draft selection/);
			assert.match(problem.message, advice);
			assert.ok(!exists(dir, "_site/cedar/index.html"));
		}
	}
	write(dir, { [page]: `---\ndraft: false\n${computedLayout}---\n# Cedar\n` });
	const r = build("production");
	assert.ok(r.ok, r.log);
	assert.equal(JSON.parse(r.stdout).drafts, 1, r.log);
	assert.match(read(dir, "_site/cedar/index.html"), /<main>.*Cedar/s);
	assert.ok(!exists(dir, "_site/static/index.html"));
});

// The Rust `walk`: every file under `dir`, as forward-slash paths relative to it.
function walk(dir) {
	const out = [];
	const stack = [dir];
	while (stack.length) {
		const d = stack.pop();
		for (const entry of fs.readdirSync(d, { withFileTypes: true })) {
			const p = path.join(d, entry.name);
			if (fs.statSync(p).isDirectory()) stack.push(p);
			else out.push(path.relative(dir, p).replaceAll("\\", "/"));
		}
	}
	return out;
}

test("development_builds_link_the_assets_a_production_build_left", () => {
	const dir = tempDir("assets-after-build");
	const d = dir;
	const w = (p, t) => write(dir, { [p]: t });
	w("ssqch.config.js", "import { assetsPlugin } from \"ssqch/assets\";\nexport default { dirs: { input: \"src\", output: \"dist\" }, plugins: [assetsPlugin({ files: [\"/assets/index.css\"] })] };\n");
	w("src/index.html", "<link rel=\"stylesheet\" href=\"/assets/index.css\"><p>hi</p>");
	w("dist/assets/index.css", "p { color: green }");

	let r = ssqch(["build", "--root", d, "--env", "production"]);
	assert.ok(r.ok, r.log);
	const built = read(dir, "dist/index.html");
	const href = built.split("href=\"")[1].split("\"")[0];
	assert.ok(href.startsWith("/assets/index.") && href !== "/assets/index.css", built);
	assert.ok(!exists(dir, "dist/assets/index.css"));

	// `ssqch serve` (a development build) without a CSS watcher links the built copy.
	r = ssqch(["build", "--root", d, "--env", "development"]);
	assert.ok(r.ok, r.log);
	const page = read(dir, "dist/index.html");
	assert.ok(page.includes(`href="${href}"`), page);
	assert.ok(r.log.includes("pages link to") && r.log.includes("from the last production build"), r.log);

	// Once a watcher writes the plain file, pages link to it.
	w("dist/assets/index.css", "p { color: blue }");
	r = ssqch(["build", "--root", d, "--env", "development"]);
	assert.ok(r.ok, r.log);
	assert.ok(read(dir, "dist/index.html").includes("href=\"/assets/index.css\""));
});

test("types_writes_the_declarations", () => {
	const dir = tempDir("types");
	const out = path.join(dir, "types/ssqch.d.ts");
	const r = ssqch(["types", "--out", out]);
	assert.ok(r.ok, r.log);
	const types = fs.readFileSync(out, "utf8");
	for (const module of ["\"ssqch\"", "\"ssqch/image\"", "\"ssqch/rss\"", "\"ssqch/minify\"", "\"ssqch/assets\"", "\"ssqch/links\""]) {
		assert.ok(types.includes(`declare module ${module}`), `missing ${module}`);
	}
	// A glob like `**/README.md` in a doc comment ends the comment early, and
	// the rest of the file stops parsing.
	types.split("\n").forEach((raw, n) => {
		const line = raw.trim();
		if (line.includes("*/")) {
			assert.ok(line.split("*/").length - 1 === 1 && line.endsWith("*/"), `ssqch.d.ts line ${n + 1}: a \`*/\` inside the comment closes it early: ${line}`);
		}
	});
});

// `ssqch types` in a `beforeBuild` command printed its line above every build's report, `--quiet`
// or not, and asked for the file to be listed in jsconfig.json when it was (Pack Mule).
test("types_says_what_it_wrote_once_and_quiet_says_nothing", () => {
	const dir = tempDir("types-quiet");
	write(dir, { "ssqch.config.js": "export default {};\n" });
	let r = ssqch(["types", "--root", dir]);
	assert.ok(r.ok && r.stdout === "Wrote " + path.join(dir, "ssqch.d.ts") + ". List it in jsconfig.json's \"include\" so editors pick it up.\n", r.log);
	write(dir, { "jsconfig.json": "{ \"include\": [\"ssqch.config.js\", \"ssqch.d.ts\"] }\n" });
	r = ssqch(["types", "--root", dir]);
	assert.ok(r.ok && r.stdout === "Wrote " + path.join(dir, "ssqch.d.ts") + ".\n", r.log);
	r = ssqch(["types", "--root", dir, "--quiet"]);
	assert.ok(r.ok && r.stdout === "" && fs.existsSync(path.join(dir, "ssqch.d.ts")), r.log);
});

// Browser code that included ssqch.d.ts for `Schemas` believed in the config's Node `process`
// (Pack Mule): --schemas-only writes the schemas alone.
test("types_schemas_only_writes_the_schemas_without_node", () => {
	const dir = tempDir("types-schemas-only");
	write(dir, { "ssqch.config.js": "export default { schemas: { gear: { files: \"gear/*.md\", fields: { weight: \"number\" } } } };\n" });
	const r = ssqch(["types", "--root", dir, "--schemas-only"]);
	assert.ok(r.ok && r.stdout.includes("ssqch-schemas.d.ts (with 1 schema)"), r.log);
	const text = fs.readFileSync(path.join(dir, "ssqch-schemas.d.ts"), "utf8");
	assert.ok(text.includes("interface Schemas {") && text.includes("weight: number;") && !text.includes("declare var process") && !text.includes("namespace NodeJS"), text);
	assert.ok(!fs.existsSync(path.join(dir, "ssqch.d.ts")));
});

// The before-and-after recipe (`ssqch diff --help`) builds into a second folder between two
// builds into the first: the second build mustn't forget what the first folder holds (the
// Squatch Snacks rerun, 2026-11-23: moved pages stayed in dist/ and answered 200).
test("leave_no_trace_remembers_each_output_folder", () => {
	const dir = tempDir("leave-no-trace-outputs");
	write(dir, { "ssqch.config.js": "export default { leaveNoTrace: true };\n", "a.md": "A\n", "b.md": "B\n" });
	let r = ssqch(["build", "--root", dir]);
	assert.ok(r.ok, r.log);
	r = ssqch(["build", "--root", dir, "--output", "dist-before"]);
	assert.ok(r.ok && isFile(dir, "dist-before/b/index.html"), r.log);
	fs.rmSync(path.join(dir, "b.md"));
	r = ssqch(["build", "--root", dir]);
	assert.ok(r.ok && r.log.includes("Removed  1 stale file, left no trace"), r.log);
	assert.ok(!exists(dir, "_site/b") && isFile(dir, "dist-before/b/index.html"), "the other folder is left as it was");
	r = ssqch(["build", "--root", dir, "--output", "dist-before"]);
	assert.ok(r.ok && r.log.includes("Removed  1 stale file") && !exists(dir, "dist-before/b"), r.log);
});

test("leave_no_trace_removes_only_stale_files_ssqch_wrote", () => {
	const dir = tempDir("leave-no-trace");
	const d = dir;
	const w = (p, t) => write(dir, { [p]: t });
	const config = (on) => `export default { leaveNoTrace: ${on}, passthrough: "files" };\n`;
	w("ssqch.config.js", config(false));
	w("keep.md", "Keep\n");
	w("gone.md", "Gone\n");
	w("files/old.txt", "old\n");
	let r = ssqch(["build", "--root", d]);
	assert.ok(r.ok, r.log);
	// Another tool (a CSS build, say) writes into the output too.
	w("_site/assets/index.css", "body{}");

	fs.rmSync(path.join(dir, "gone.md"));
	fs.rmSync(path.join(dir, "files/old.txt"));
	const site = path.join(dir, "_site");
	// With it off, nothing goes.
	r = ssqch(["build", "--root", d]);
	assert.ok(r.ok, r.log);
	assert.ok(isFile(site, "gone/index.html") && isFile(site, "files/old.txt"));

	w("ssqch.config.js", config(true));
	r = ssqch(["build", "--root", d]);
	assert.ok(r.ok, r.log);
	assert.ok(r.log.includes("Removed  2 stale files, left no trace"), r.log);
	assert.ok(!exists(site, "gone"), "the emptied folder goes too");
	assert.ok(!exists(site, "files/old.txt"));
	assert.ok(isFile(site, "keep/index.html"));
	assert.ok(isFile(site, "assets/index.css"), "files other tools wrote stay");

	// Nothing stale the next time.
	r = ssqch(["build", "--root", d]);
	assert.ok(r.ok && !r.log.includes("Removed"), r.log);

	// DELIBERATE (0.13): `clean` isn't another name for it in the config any more (a rename
	// replaces the old name, the audit's plan): it's refused with ssqch's name, as the command is.
	w("ssqch.config.js", "export default { clean: true, passthrough: \"files\" };\n");
	r = ssqch(["build", "--root", d]);
	assert.ok(!r.ok && r.log.includes("\"clean\" isn't a config option. ssqch calls it `leaveNoTrace`"), r.log);
	w("ssqch.config.js", "export default { leaveNoTrace: true, passthrough: \"files\" };\n");
	fs.rmSync(path.join(dir, "keep.md"));
	w("stay.md", "Stay\n");
	r = ssqch(["build", "--root", d]);
	assert.ok(r.ok && r.log.includes("Removed  1 stale file, left no trace") && !exists(site, "keep"), r.log);
	// In TOML it's `leave_no_trace`, or `clean`.
	fs.rmSync(path.join(dir, "ssqch.config.js"));
	for (const key of ["leave_no_trace", "clean"]) {
		w("sitesquatch.toml", `${key} = true\n`);
		const r = ssqch(["build", "--root", d]);
		assert.ok(r.ok, `${key}: ${r.log}`);
	}
});

// What moving lit.dev found: heading ids through the default Jinja, `layout: ""`, a computed
// layout, a layout file with no stem, linked passthrough files, the blank line after front
// matter, and the Node functions fast-glob, node-fetch and Lit's plugin load.
test("lit_dev_layouts_links_and_front_matter", () => {
	const dir = tempDir("lit-dev");
	const d = dir;
	const w = (p, t) => write(dir, { [p]: t });
	const unix = process.platform !== "win32";
	w("ssqch.config.js", String.raw`import { pathToFileURL } from "node:url";
import path from "node:path";
import fs, { createReadStream } from "node:fs";
export default {
  dirs: { input: "src", output: "dist" },
  passthrough: ["src/samples"],
  data: { checks: async () => {
    const helper = await import(pathToFileURL(path.resolve("helper.js")).href);
    const names = await new Promise((resolve, reject) => fs.readdir("src", (err, list) => err ? reject(err) : resolve(list)));
    const missing = await new Promise((resolve) => fs.stat("nope", (err) => resolve(err.code)));
    fs.rmSync("link.js", { force: true });
    fs.symlinkSync("helper.js", "link.js");
    let stream;
    stream = typeof createReadStream;
    return [process.versions.node.split(".")[0], helper.pines, names.length, missing, fs.readlinkSync("link.js"), fs.lstatSync("link.js").isSymbolicLink(), stream].join(" ");
  } },
};
`);
	w("helper.js", "export const pines = 7;\n");
	w("src/index.md", "---\ntitle: Trails\n---\n## Cedar {#cedar .wide}\n\nIt’s {# a ranger's note #}open.\n\n## Old Growth {#old-growth}\n");
	w("src/robots.html", "---\nlayout: \"\"\n---\nUser-agent: *\n");
	w("src/_includes/article.html", "<article>{{ content }}</article>");
	w("src/_includes/.html", "<bare>{{ content }}</bare>");
	w("src/articles/articles.data.js", "export default { computed: { layout: \"article\" } };\n");
	w("src/articles/a.md", "Pine cones\n");
	w("src/stump.html", "---\nlayout: .html\n---\nstump");
	w("src/keywords.json.html", "---\npermalink: keywords.json\n---\n\n[\"pine\"]");
	w("src/checks.html", "{{ checks }}");
	w("src/samples/ts/a.ts", "export {};\n");
	fs.mkdirSync(path.join(dir, "src/samples/js"), { recursive: true });
	if (unix) fs.symlinkSync("../ts/a.ts", path.join(dir, "src/samples/js/a.ts"));
	let r = ssqch(["build", "--root", d]);
	assert.ok(r.ok, r.log);
	const rd = (p) => read(dir, `dist/${p}`);
	assert.equal(rd("index.html"), "<h2 id=\"cedar\" class=\"wide\">Cedar</h2>\n<p>It’s open.</p>\n<h2 id=\"old-growth\">Old Growth</h2>\n");
	assert.equal(rd("robots/index.html"), "User-agent: *\n");
	assert.equal(rd("articles/a/index.html"), "<article><p>Pine cones</p>\n</article>");
	assert.equal(rd("stump/index.html"), "<bare>stump</bare>");
	assert.equal(rd("keywords.json"), "\n[\"pine\"]");
	// DELIBERATE (0.8): 0.7's QuickJS reported Node 24 and had no fs.createReadStream (calling it
	// threw); on Node both are Node's own.
	assert.match(rd("checks/index.html"), /^\d+ 7 8 ENOENT helper\.js true function$/);
	if (unix) assert.equal(rd("samples/js/a.ts"), "export {};\n");

	// DELIBERATE (0.10): a computed layout that depends on the page chooses that page's layouts.
	// 0.7.0 refused it, since the layout was chosen before computed ran; the chain is chosen after
	// it now, page by page. A layout's front matter sits below the page's data, and `""` is none.
	w("src/_includes/wide.html", "---\nwidth: wide\nlabel: from the layout\n---\n<wide class=\"{{ width }}\">{{ content }}</wide>");
	w("src/articles/articles.data.js", "export default { label: \"the page's\", computed: { layout: (data) => (data.page.fileSlug === \"b\" ? \"wide.html\" : data.page.fileSlug === \"c\" ? \"\" : \"article\") } };\n");
	w("src/articles/b.md", "Cedar {{ label }}\n");
	w("src/articles/c.md", "Bare\n");
	r = ssqch(["build", "--root", d]);
	assert.ok(r.ok, r.log);
	assert.equal(rd("articles/a/index.html"), "<article><p>Pine cones</p>\n</article>");
	assert.equal(rd("articles/b/index.html"), "<wide class=\"wide\"><p>Cedar the page's</p>\n</wide>");
	assert.equal(rd("articles/c/index.html"), "<p>Bare</p>\n");
	w("src/articles/articles.data.js", "export default { computed: { layout: () => 7 } };\n");
	r = ssqch(["build", "--root", d]);
	assert.ok(!r.ok && r.log.includes("computed.layout must be a layout's name"), r.log);
	fs.rmSync(path.join(dir, "src/articles/b.md"));
	fs.rmSync(path.join(dir, "src/articles/c.md"));
	// DELIBERATE (after 0.8.0): a computed `page` is refused too. It was thrown away without a word
	// (`page` is set after computed runs), and opensource.guide lost time to it (osg #5).
	w("src/articles/articles.data.js", "export default { computed: { page: (data) => ({ ...data.page, title: data.title }) } };\n");
	r = ssqch(["build", "--root", d]);
	assert.ok(!r.ok && r.log.includes("`page` in computed isn't applied, because `page` is ssqch's"), r.log);
	// DELIBERATE (0.16.2): a computed `render` that depends on the page is refused, and one that's
	// plain text is used as written, as `layout` is. It was ignored without a word, since the engines
	// are chosen before computed runs (redux.js.org's move, #14).
	w("src/articles/articles.data.js", "export default { computed: { render: () => \"md\" } };\n");
	r = ssqch(["build", "--root", d]);
	assert.ok(!r.ok && r.log.includes("`render` in computed can't depend on the page: the engines are chosen before computed runs"), r.log);
	w("src/articles/articles.data.js", "export default {};\n");
	// A link to nothing is named, not skipped.
	if (unix) {
		fs.symlinkSync("gone.ts", path.join(dir, "src/samples/js/b.ts"));
		r = ssqch(["build", "--root", d]);
		assert.ok(!r.ok && r.log.includes("src/samples/js/b.ts is a link to gone.ts, which doesn't exist"), r.log);
	}
});

test("site_plumbing", () => {
	const dir = tempDir("plumbing");
	const d = dir;
	const w = (p, t) => write(dir, { [p]: t });
	w("ssqch.config.js", "export default {\n  dirs: { input: \"src\", output: \"dist\" },\n  templateFormats: [\"edge\", \"md\", \"liquid\"],\n  ignore: [\"drafts/**\", \"**/README.md\"],\n  pageBundles: true,\n  passthrough: [{ \"assets/**/*.png\": \"images\" }],\n};\n");
	w("src/_includes/post.edge", "<p class=\"x\">{{{ page.excerpt }}}</p><p>{{ readingTime(content) }} min</p>{{{ content }}}");
	w("src/posts/trip/index.md", "+++\ntitle = \"Trip\"\nlayout = \"post.edge\"\n+++\nIntro *para*.\n\n<!-- more -->\nRest.\n");
	w("src/posts/trip/photo.jpg", "jpg");
	w("src/posts/trip/trip.json", "{ \"tags\": \"trips\" }");
	w("src/posts/old.markdown", "---json\n{ \"title\": \"Old\", \"draft\": true }\n---\n# Old\n");
	w("src/hi.liquid", "---\ntitle: Hi There\npermalink: \"/{{ title | slugify }}/\"\n---\n{{ title }}\n");
	w("src/drafts/wip.md", "wip");
	w("src/README.md", "readme");
	w("assets/icons/a.png", "png");
	let r = ssqch(["build", "--root", d, "-q"]);
	assert.ok(r.ok, r.log);
	const files = walk(path.join(dir, "dist")).filter((f) => !f.startsWith(".cache"));
	files.sort();
	assert.deepEqual(files, ["hi-there/index.html", "images/icons/a.png", "posts/trip/index.html", "posts/trip/photo.jpg"]);
	assert.equal(read(dir, "dist/posts/trip/index.html"), "<p class=\"x\"><p>Intro <em>para</em>.</p></p><p>1 min</p><p>Intro <em>para</em>.</p>\n<!-- more -->\n<p>Rest.</p>");
	// Drafts build in development.
	r = ssqch(["build", "--root", d, "-q", "--env", "development"]);
	assert.ok(r.ok, r.log);
	assert.ok(read(dir, "dist/posts/old/index.html").includes("<h1 id=\"old\">Old</h1>"));

	// strict: printing an undefined value fails, in any engine.
	w("ssqch.config.js", "export default { dirs: { input: \"src\", output: \"dist\" }, templateFormats: [\"edge\", \"liquid\"], ignore: [\"posts/**\", \"drafts/**\", \"*.md\"], strict: true };\n");
	w("src/hi.liquid", "{% if nope %}x{% endif %}{{ titel }}");
	r = ssqch(["build", "--root", d, "-q"]);
	assert.ok(!r.ok && r.log.includes("requested variable=titel"), r.log);
	w("src/hi.liquid", "fine");
	w("src/x.edge", "{{ page.url }} {{ titel }}");
	r = ssqch(["build", "--root", d, "-q"]);
	assert.ok(!r.ok && r.log.includes("x.edge:1: `titel` is undefined (strict is on)"), r.log);
});

test("last_modified_from_git", () => {
	const dir = tempDir("lastmod");
	const d = dir;
	const w = (p, t) => write(dir, { [p]: t });
	fs.mkdirSync(path.join(dir, "src"), { recursive: true });
	const git = (args, date) => {
		try {
			execFileSync("git", ["-C", dir, ...args], { stdio: "pipe", env: { ...process.env, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.com", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.com" } });
		} catch (e) {
			assert.fail(`git ${JSON.stringify(args)}: ${e.stderr}`);
		}
	};
	w("ssqch.config.js", "import { sitemapPlugin } from \"ssqch/sitemap\";\nexport default { dirs: { input: \"src\", output: \"dist\" }, lastModified: \"git\", plugins: [sitemapPlugin({ url: \"https://example.com\" })] };\n");
	w("src/a.jinja", "{{ page.lastModified.toISOString() }}");
	w("src/b.jinja", "{{ page.lastModified.toISOString() }}");
	git(["init", "-q"], "2020-01-01T00:00:00Z");
	git(["add", "."], "2020-01-01T00:00:00Z");
	git(["commit", "-q", "-m", "first"], "2021-03-04T05:06:07Z");
	w("src/b.jinja", "{{ page.lastModified.toISOString() }} ");
	git(["commit", "-q", "-am", "second"], "2022-05-06T07:08:09Z");
	w("src/c.jinja", "{{ page.lastModified.getFullYear() }}");
	const r = ssqch(["build", "--root", d, "-q"]);
	assert.ok(r.ok, r.log);
	assert.equal(read(dir, "dist/a/index.html"), "2021-03-04T05:06:07.000Z");
	assert.equal(read(dir, "dist/b/index.html"), "2022-05-06T07:08:09.000Z ");
	// Not committed yet: the file's own time.
	assert.ok(parseInt(read(dir, "dist/c/index.html").trim(), 10) >= 2026);
	assert.ok(read(dir, "dist/sitemap.xml").includes("<loc>https://example.com/a/</loc>\n    <lastmod>2021-03-04</lastmod>"), read(dir, "dist/sitemap.xml"));
	// DELIBERATE (0.13.5): SOURCE_DATE_EPOCH pins a file's time, as it does an undated page's
	// date; a committed file keeps its commit's.
	const pinned = ssqch(["build", "--root", d, "-q"], { env: { SOURCE_DATE_EPOCH: "1767225600" } });
	assert.ok(pinned.ok, pinned.log);
	assert.equal(read(dir, "dist/c/index.html").trim(), "2026");
	assert.equal(read(dir, "dist/a/index.html"), "2021-03-04T05:06:07.000Z");
});

// The starters (ssqch init) set `lastModified: "git"`, and a new site builds before anyone runs
// `git init`. DELIBERATE (0.13.5): outside a repository it's the files' times, with no warning; it
// was a warning on every build, `lastModified: not a git repository, so pages use their files' times`.
// DELIBERATE (0.16.2): a note says so, since the new blog's rerun read today's file times as every
// post's "updated" date (new-blog2 S1, E2); still no warning, which `site/build.ts` fails on.
test("last_modified_outside_a_repository_is_quiet", () => {
	const dir = tempDir("lastmod-no-repo");
	write(dir, { "ssqch.config.js": "export default { lastModified: \"git\" };\n", "index.jinja": "{{ page.lastModified.toISOString() }}" });
	const r = ssqch(["build", "--root", dir], { env: { SOURCE_DATE_EPOCH: "1767225600" } });
	assert.ok(r.ok && !r.log.includes("warn"), r.log);
	assert.ok(r.log.includes("note: `lastModified: \"git\"`, but the project isn't in a git repository, so 1 page uses its file's time for page.lastModified, and none has page.updated. `git init` and a first commit date them"), r.log);
	assert.equal(read(dir, "_site/index.html"), "2026-01-01T00:00:00.000Z");
	assert.ok(!ssqch(["build", "--root", dir, "--quiet"]).log.includes("note:"));
	// DELIBERATE (0.17.1): a development build, a new site's first `ssqch serve`, says nothing: its
	// first minute shouldn't open with a note about dates that aren't going anywhere yet. A
	// production build still says it, and `ssqch trace` says why for a page.
	const dev = ssqch(["build", "--root", dir, "--env", "development"]);
	assert.ok(dev.ok && !dev.log.includes("note:"), dev.log);
});

// Added in 0.16.2: `page.updated` is a post's "updated" date, which the file's first commit doesn't
// give. The blog starter compared `page.lastModified` with the date, so every post of a new blog
// was "updated" today: before a commit (the files' times), and after the first one (new-blog2 S1).
test("page_updated_is_a_commit_after_the_first", () => {
	const dir = tempDir("page-updated");
	const page = "{% if page.updated and page.updated > page.date %}updated {{ page.updated.toISOString() }}{% else %}as posted{% endif %}";
	write(dir, {
		"ssqch.config.js": "export default { lastModified: \"git\" };\n",
		"a.jinja": `---\ndate: 2020-01-01\n---\n${page}`,
		"b.jinja": `---\ndate: 2020-01-01\n---\n${page}`,
	});
	const build = () => { const r = ssqch(["build", "--root", dir, "-q"]); assert.ok(r.ok, r.log); return [read(dir, "_site/a/index.html"), read(dir, "_site/b/index.html")]; };
	assert.deepEqual(build(), ["as posted", "as posted"], "not a repository");
	const git = (...args) => spawnSync("git", ["-C", dir, "-c", "user.email=ranger@example.com", "-c", "user.name=Ranger", ...args], { encoding: "utf8", env: { ...process.env, GIT_AUTHOR_DATE: "2026-03-01T12:00:00Z", GIT_COMMITTER_DATE: "2026-03-01T12:00:00Z" } });
	if (git("--version").status !== 0) return;
	git("init", "-q");
	const empty = ssqch(["build", "--root", dir]);
	assert.ok(empty.log.includes("but the repository has no commits yet, so 2 pages use their files' times for page.lastModified, and none has page.updated. A first commit dates them"), empty.log);
	assert.deepEqual(build(), ["as posted", "as posted"], "no commits");
	git("add", "-A");
	git("commit", "-qm", "First tracks");
	const first = ssqch(["build", "--root", dir]);
	assert.ok(first.ok && !first.log.includes("note:"), first.log);
	assert.deepEqual(build(), ["as posted", "as posted"], "the first commit adds them");
	fs.appendFileSync(path.join(dir, "a.jinja"), " ");
	assert.match(build()[0], /^updated \d{4}-/, "a change not committed is an edit");
	const second = spawnSync("git", ["-C", dir, "-c", "user.email=ranger@example.com", "-c", "user.name=Ranger", "commit", "-qam", "Fresh tracks"], { encoding: "utf8", env: { ...process.env, GIT_AUTHOR_DATE: "2026-04-02T12:00:00Z", GIT_COMMITTER_DATE: "2026-04-02T12:00:00Z" } });
	assert.equal(second.status, 0, second.stderr);
	assert.deepEqual(build(), ["updated 2026-04-02T12:00:00.000Z ", "as posted"], "the second commit");
});

// Found moving hexo.io (2026-11-27, #11): a page whose layout came from global data saw the
// inner layout's own `layout` as its `layout`, so a computed `layout` that returned it unchanged
// lost the page's layout, and `trace` named the config's data for the outer layout's name.
test("a_global_layout_stays_the_pages_layout", () => {
	const dir = tempDir("global-layout");
	write(dir, {
		"ssqch.config.js": "export default { dirs: { input: \"src\" }, data: { layout: \"page.jinja\", computed: { layout: (d) => d.layout } } };\n",
		"src/a.md": "Cedar\n",
		"src/_includes/page.jinja": "---\nlayout: base.jinja\n---\n<main>{{ content | safe }}</main>",
		"src/_includes/base.jinja": "<body data-layout=\"{{ layout }}\">{{ content | safe }}</body>",
	});
	const r = ssqch(["build", "--root", dir, "-q"]);
	assert.ok(r.ok, r.log);
	assert.equal(read(dir, "_site/a/index.html"), "<body data-layout=\"page.jinja\"><main><p>Cedar</p>\n</main></body>");
	const traced = ssqch(["trace", "/a/", "--root", dir, "--field", "layout"]);
	assert.ok(traced.log.startsWith("layout = \"page.jinja\""), traced.log);
});

// Found moving hexo.io (2026-11-27, #15 and the check): a global `page` never reached a page
// (ssqch sets its own), without a word, and a `.njk` file the site's own engine renders (Hexo's
// Nunjucks, with Hexo's `site.posts`) was told its `site.posts` was Jekyll's and empty.
test("global_page_is_said_and_a_sites_own_engine_keeps_its_globals", () => {
	const dir = tempDir("global-page");
	write(dir, {
		"ssqch.config.js": "export default { templateFormats: [\"njk\"], engines: { njk: (source) => `own: ${source.length}` }, data: { page: { title: \"Cedar\" } } };\n",
		"list.njk": "{% for p in site.posts %}{{ p.title }}{% endfor %}",
	});
	const r = ssqch(["build", "--root", dir]);
	assert.ok(r.ok, r.log);
	assert.ok(r.log.includes("warn: global data `page` isn't used, because `page` is ssqch's"), r.log);
	assert.ok(!r.log.includes("site.posts"), r.log);
});

// Found moving redux.js.org (2026-11-27, N1): the docs were `../docs` beside the site's folder,
// read through links in its input, and `git log` read only the project's folder, so every
// "Last updated" was the clone's day and `trace` said "it isn't in a commit yet". Pages get
// their commits wherever they are: beside the project, through a link, in another repository.
test("git_dates_for_pages_outside_the_project", (t) => {
	const dir = tempDir("git-outside");
	const at = (date) => ({ ...process.env, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date });
	const git = (cwd, date, ...args) => spawnSync("git", ["-C", cwd, "-c", "user.email=ranger@example.com", "-c", "user.name=Ranger", ...args], { encoding: "utf8", env: at(date) });
	if (git(dir, "2026-01-01T00:00:00Z", "--version").status !== 0) return t.skip("no git");
	const page = "{{ page.lastModified.toISOString() }}|{{ page.updated.toISOString() if page.updated else 'none' }}";
	write(dir, {
		"website/ssqch.config.js": "export default { dirs: { input: \"src\" }, lastModified: \"git\" };\n",
		"website/src/home.jinja": page,
		"docs/trail.jinja": page,
		"other/creek.jinja": page,
	});
	git(dir, "", "init", "-q");
	git(dir, "2026-02-01T12:00:00Z", "add", "website", "docs");
	git(dir, "2026-02-01T12:00:00Z", "commit", "-qm", "First tracks");
	fs.appendFileSync(path.join(dir, "docs/trail.jinja"), " ");
	git(dir, "2026-03-01T12:00:00Z", "commit", "-qam", "Fresh tracks");
	// A second repository, beside the first one's files and not in them.
	fs.rmSync(path.join(dir, "other"), { recursive: true });
	const other = tempDir("git-outside-other");
	write(other, { "creek.jinja": page });
	git(other, "", "init", "-q");
	git(other, "2026-04-01T12:00:00Z", "add", "-A");
	git(other, "2026-04-01T12:00:00Z", "commit", "-qm", "Other tracks");
	try {
		fs.symlinkSync(path.join(dir, "docs"), path.join(dir, "website/src/docs"), "dir");
		fs.symlinkSync(other, path.join(dir, "website/src/other"), "dir");
	} catch (e) {
		return t.skip(`can't make links here: ${e.code}`);
	}
	const r = ssqch(["build", "--root", path.join(dir, "website")]);
	assert.ok(r.ok && !r.log.includes("note:"), r.log);
	assert.equal(read(dir, "website/_site/home/index.html"), "2026-02-01T12:00:00.000Z|none");
	assert.equal(read(dir, "website/_site/docs/trail/index.html"), "2026-03-01T12:00:00.000Z|2026-03-01T12:00:00.000Z ");
	assert.equal(read(dir, "website/_site/other/creek/index.html"), "2026-04-01T12:00:00.000Z|none");
	const traced = JSON.parse(ssqch(["trace", "/docs/trail/", "--root", path.join(dir, "website"), "--format", "json"]).stdout);
	assert.equal(traced.lastModified.from, "git: the last commit to src/docs/trail.jinja", JSON.stringify(traced.lastModified));
});

// Found in several migrations: an undated page's date was its file's time, which is when the
// checkout wrote it, so `page.date` and the sitemap's <lastmod> changed with every clone.
// `dateFallback: "git"` is the last commit that changed the file instead. The page still sorts
// after the dated ones, by path; a dated page keeps its own date.
test("date_fallback_from_git", () => {
	const dir = tempDir("datefallback");
	const w = (p, t) => write(dir, { [p]: t });
	fs.mkdirSync(path.join(dir, "src"), { recursive: true });
	const git = (args, date) => {
		try {
			execFileSync("git", ["-C", dir, ...args], { stdio: "pipe", env: { ...process.env, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.com", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.com" } });
		} catch (e) {
			assert.fail(`git ${JSON.stringify(args)}: ${e.stderr}`);
		}
	};
	w("ssqch.config.js", "export default { dirs: { input: \"src\", output: \"dist\" }, dateFallback: \"git\" };\n");
	w("src/about.jinja", "{{ page.date.toISOString() }}");
	w("src/dated.jinja", "---\ndate: 2019-09-09\n---\n{{ page.date.toISOString() }}");
	w("src/list.jinja", "---\npermalink: list.txt\n---\n{% for p in collections.all %}{{ p.url }} {% endfor %}");
	git(["init", "-q"], "2020-01-01T00:00:00Z");
	git(["add", "."], "2020-01-01T00:00:00Z");
	git(["commit", "-q", "-m", "first"], "2021-03-04T05:06:07Z");
	let r = ssqch(["build", "--root", dir, "-q"]);
	assert.ok(r.ok, r.log);
	assert.equal(read(dir, "dist/about/index.html"), "2021-03-04T05:06:07.000Z");
	assert.equal(read(dir, "dist/dated/index.html"), "2019-09-09T00:00:00.000Z");
	assert.equal(read(dir, "dist/list.txt"), "/dated/ /about/ /list.txt ");
	w("ssqch.config.js", "export default { dateFallback: \"created\" };\n");
	r = ssqch(["build", "--root", dir, "-q"]);
	assert.ok(!r.ok && r.log.includes("dateFallback must be \"git\" or \"file\", not \"created\""), r.log);
});

// DELIBERATE (0.16): before the build, the config's hooks run first and then the plugins', in
// their order; after it, the plugins' run first and the config's last, so it sees the output as
// they left it. The config's ran first after the build too, and a service worker it listed had
// 122 image copies imagePlugin({ prune }) removed a moment later (Pack Mule).
test("the_configs_after_build_hook_runs_after_the_plugins", () => {
	const dir = tempDir("hook-order");
	const said = (who) => `(e) => { console.log("${who} " + (e.written ? "after" : "before")); }`;
	write(dir, {
		"ssqch.config.js": `export default {\n  beforeBuild: ${said("config")},\n  afterBuild: ${said("config")},\n  plugins: [\n    { name: "first", beforeBuild: ${said("first")}, afterBuild: ${said("first")} },\n    { name: "second", plugins: [{ name: "inner", afterBuild: ${said("inner")} }], afterBuild: ${said("second")} },\n  ],\n};\n`,
		"index.md": "Camp\n",
	});
	const r = ssqch(["build", "--root", dir]);
	assert.ok(r.ok, r.log);
	const order = r.stdout.split("\n").filter((line) => / (before|after)$/.test(line));
	assert.deepEqual(order, ["config before", "first before", "first after", "inner after", "second after", "config after"]);
});

test("hooks_run_commands", unixOnly, () => {
	const dir = tempDir("run");
	const d = dir;
	const w = (p, t) => write(dir, { [p]: t });
	w("ssqch.config.js", "import { linksPlugin } from \"ssqch/links\";\nexport default {\n  dirs: { input: \"src\", output: \"dist\" },\n  afterBuild: [{ run: \"mkdir -p \\\"$SSQCH_OUTPUT/search\\\" && echo \\\"$SSQCH_ENV $SSQCH_SERVING\\\" > dist/search/index.js\" }, () => {}],\n  plugins: [linksPlugin()],\n};\n");
	// The command runs before the link checker, so the link it makes resolves.
	w("src/index.html", "<script src=\"/search/index.js\"></script>");
	let r = ssqch(["build", "--root", d]);
	assert.ok(r.ok, r.log);
	assert.ok(r.log.includes("[ssqch] afterBuild: mkdir -p"), r.log);
	assert.equal(read(dir, "dist/search/index.js"), "production false\n");

	// A tool installed in the project's node_modules runs by name, as in an npm script.
	w("node_modules/.bin/pinecone", "#!/bin/sh\necho crunch > \"$SSQCH_OUTPUT/snack.txt\"\n");
	fs.chmodSync(path.join(dir, "node_modules/.bin/pinecone"), 0o755);
	w("ssqch.config.js", "export default { dirs: { input: \"src\", output: \"dist\" }, afterBuild: { run: \"pinecone\" } };\n");
	r = ssqch(["build", "--root", d, "-q"]);
	assert.ok(r.ok, r.log);
	assert.equal(read(dir, "dist/snack.txt"), "crunch\n");

	// A beforeBuild hook writes into an output folder no build has made yet, as the docs'
	// PostCSS step does (`-o $SSQCH_OUTPUT/app.css`): it failed with ENOENT (the Stump Café study).
	w("ssqch.config.js", "import fs from \"node:fs\";\nexport default { dirs: { input: \"src\", output: \"fresh\" }, beforeBuild: ({ dirs }) => fs.writeFileSync(dirs.output + \"app.css\", \"body{}\") };\n");
	r = ssqch(["build", "--root", d, "-q"]);
	assert.ok(r.ok, r.log);
	assert.equal(read(dir, "fresh/app.css"), "body{}");

	w("ssqch.config.js", "export default { beforeBuild: { run: \"exit 3\" } };\n");
	r = ssqch(["build", "--root", d, "-q"]);
	assert.ok(!r.ok && r.log.includes("beforeBuild: `exit 3` exited with status 3"), r.log);
	w("ssqch.config.js", "export default { afterBuild: { cmd: \"x\" } };\n");
	r = ssqch(["build", "--root", d, "-q"]);
	// DELIBERATE (unreleased): the message names reads: "output" too, a hook that reads only the output.
	assert.ok(!r.ok && r.log.includes("afterBuild: \"cmd\" isn't an option (a hook is { run: \"command\" } or { run: (event) => ... }, with reads: \"output\" if it reads only the output)"), r.log);
	w("ssqch.config.js", "export default { afterBuild: { run: \"x\", reads: \"pages\" } };\n");
	r = ssqch(["build", "--root", d, "-q"]);
	assert.ok(!r.ok && r.log.includes("afterBuild: reads must be \"output\""), r.log);
	// A function in run, with reads: "output", runs as a function hook does.
	w("ssqch.config.js", "import fs from \"node:fs\";\nexport default { dirs: { input: \"src\", output: \"dist\" }, afterBuild: { run: ({ dirs }) => fs.writeFileSync(dirs.output + \"ran.txt\", \"yes\"), reads: \"output\" } };\n");
	r = ssqch(["build", "--root", d, "-q"]);
	assert.ok(r.ok, r.log);
	assert.equal(read(dir, "dist/ran.txt"), "yes");
});

// Added in 0.18.0 (the Windows runs, 2026-12-02): hooks run through cmd on Windows, which passed
// `$SSQCH_OUTPUT` on as those letters, so the docs' Pagefind hook failed there. ssqch fills in its
// own variables written as sh writes them, so one line works everywhere, under --output too.
test("hook_commands_read_ssqch_variables_on_every_system", () => {
	const dir = tempDir("run-vars");
	write(dir, {
		"src/index.md": "# Pine cones\n",
		"ssqch.config.js": "export default {\n  dirs: { input: \"src\" },\n  afterBuild: { run: \"node -e \\\"require('node:fs').writeFileSync(process.argv[1] + '/where.txt', process.argv[2])\\\" $SSQCH_OUTPUT ${SSQCH_ENV}\" },\n};\n",
	});
	const r = ssqch(["build", "--root", dir, "--output", "other", "-q"]);
	assert.ok(r.ok, r.log);
	assert.equal(read(dir, "other/where.txt"), "production");
});

// a11y #20: the summary said 4.43 MB of pages, measured before a minifying hook, and 4.07 MB were
// on disk. DELIBERATE (0.13.5): the size is measured after `afterBuild`.
test("the_pages_size_is_measured_after_after_build", () => {
	const dir = tempDir("pages-size-after-build");
	const page = `<p>${"pine ".repeat(400)}</p>`;
	write(dir, {
		"index.html": page,
		"ssqch.config.js": "import fs from \"node:fs\";\nexport default { afterBuild: [() => fs.writeFileSync(new URL(\"_site/index.html\", import.meta.url), \"<p>pine</p>\")] };\n",
	});
	const r = ssqch(["build", "--root", dir]);
	assert.ok(r.ok, r.log);
	assert.ok(r.log.includes("  Pages   1 written from 1 template, 11 B"), r.log);
});

// v8 #6: a paginated template whose pages shared a permalink printed 58 lines of `blog/tag.njk and
// blog/tag.njk both write to ...`. DELIBERATE (0.13.5): one line for each pair of templates, with
// how many paths, and a template that conflicts with itself says what to give its pages.
test("output_conflicts_are_grouped_by_template", () => {
	const dir = tempDir("conflicts-grouped");
	write(dir, {
		"ssqch.config.js": "export default {};\n",
		"tag.jinja": "---\npagination:\n  data: trails\n  size: 1\ntrails: [cedar, ridge, creek, meadow, cedar, ridge, creek, meadow]\npermalink: \"/trails/{{ pagination.items[0] }}/\"\n---\nx\n",
		"a.md": "---\npermalink: /about/\n---\nA\n",
		"b.md": "---\npermalink: /about/\n---\nB\n",
	});
	const r = ssqch(["build", "--root", dir]);
	assert.ok(!r.ok, r.log);
	assert.ok(r.log.includes("output conflicts (two sets of tracks lead to the same place):\n  - a.md and b.md both write to ./_site/about/index.html\n  - tag.jinja makes 8 pages that write to 4 paths: ./_site/trails/cedar/index.html, ./_site/trails/ridge/index.html, ./_site/trails/creek/index.html, and 1 more (its pages share a permalink: give each page a part of its own, like `{{ pagination.pageNumber }}`)\n"), r.log);
	assert.equal(r.log.split(" write to ").length - 1, 2, r.log);
});

// expressjs.com (ex #11): a broken include in a layout failed 222 pages, and the error printed the
// same lines three times. Each place is shown once, so a second, different one gets a frame too.
test("each_error_location_is_shown_once", () => {
	const root = project({
		"ssqch.config.js": "export default { templateFormats: [\"njk\"] };\n",
		"_includes/trail.njk": "{{ nope() }}\n",
		"cedar.njk": "{% include \"trail.njk\" %}\n",
		"old-growth.njk": "{% include \"trail.njk\" %}\n",
		"ridge.njk": "{% include \"trail.njk\" %}\n",
		"stump.njk": "{{ nah() }}\n",
	});
	const r = ssqch(["build", "--root", root]);
	assert.ok(!r.ok);
	assert.equal(r.log.split("--> _includes/trail.njk:1").length - 1, 1, r.log);
	assert.match(r.log, /--> stump\.njk:1/);
});

// opensource.guide (osg #9): Jekyll renders a `.js` file with front matter. The recipe is an engine
// for `js` that gives the text back, and Liquid first; with "js" in templateFormats, the config and
// the modules it imports were built as pages too (`_site/ssqch.config/index.html`).
test("js_templates_render_and_the_configs_modules_are_not_pages", () => {
	const root = project({
		"ssqch.config.js": "import { snack } from \"./lib/snack.js\";\nexport default { templateFormats: [\"liquid\", \"js\"], engines: { js: (s) => s }, data: { snack } };\n",
		"lib/snack.js": "export const snack = \"Pine Cone Crunch\";\n",
		"assets/js/app.js": "---\n---\nconst snack = \"{{ snack }}\";\n",
		"assets/js/js.json": "{ \"render\": \"liquid,js\", \"permalink\": \"/{{ page.filePathStem }}.js\" }\n",
	});
	const r = ssqch(["build", "--root", root, "--quiet"]);
	assert.ok(r.ok, r.log);
	assert.equal(read(root, "_site/assets/js/app.js"), "const snack = \"Pine Cone Crunch\";\n");
	assert.ok(!exists(root, "_site/ssqch.config") && !exists(root, "_site/lib"), r.log);
});

// a11yproject.com (a11y #16): `{{ p.url | url }}` for a page with `permalink: false` printed `/false`
// in its sitemap (`false`, with the base in front). It prints nothing, and says so once.
test("url_of_a_page_without_a_url_prints_nothing", () => {
	const root = project({
		"ssqch.config.js": "export default { templateFormats: [\"njk\"] };\n",
		"stash.njk": "---\npermalink: false\n---\nSquatch Snacks\n",
		"cache.njk": "---\npermalink: false\n---\nPine Cone Crunch\n",
		"index.njk": "{% for p in collections.all %}[{{ p.url | url }}]{% endfor %}\n",
	});
	const r = ssqch(["build", "--root", root]);
	assert.ok(r.ok, r.log);
	// By path: cache, index, stash.
	assert.equal(read(root, "_site/index.html"), "[][/][]\n");
	assert.equal(r.log.split("`url` got false, the url of a page with `permalink: false`, and printed nothing instead of \"false\"").length - 1, 1, r.log);
});

// DELIBERATE: a copy used to be able to replace a rendered page without a word.
// The destination decides, whether the source was named by a folder or a glob.
test("a_copy_cannot_replace_a_rendered_page", () => {
	for (const from of ["src/public", "src/public/**"]) {
		const dir = project({
			"ssqch.config.js": `export default { dirs: { input: "src", output: "dist" }, passthrough: [{ "${from}": "." }] };`,
			"src/index.jinja": "The trail guide",
			"src/public/index.html": "The old map",
		});
		const r = ssqch(["build", "--root", dir, "--format", "json"]);
		assert.ok(!r.ok, r.log);
		const [problem] = JSON.parse(r.stdout).errors;
		assert.equal(problem.code, "conflict");
		assert.equal(problem.file, "src/public/index.html");
		assert.match(problem.message, /dist\/index\.html.*src\/index\.jinja.*another destination/);
		assert.equal(read(dir, "dist/index.html"), "The trail guide");
	}
});

test("passthrough_checks_the_bytes_even_when_the_source_is_older_and_the_same_size", () => {
	const config = (from) => `export default { passthrough: [{ "${from}": "map.txt" }] };`;
	const prefix = "x".repeat(65536);
	const dir = project({
		"ssqch.config.js": config("pine.txt"),
		"index.md": "# Trails",
		"pine.txt": prefix + "pine",
		"moss.txt": prefix + "moss",
	});
	for (const file of ["pine.txt", "moss.txt"]) fs.utimesSync(path.join(dir, file), 1700000000, 1700000000);
	const run = () => {
		const r = ssqch(["build", "--root", dir]);
		assert.ok(r.ok, r.log);
		return read(dir, "_site/map.txt").slice(prefix.length);
	};
	assert.equal(run(), "pine");
	write(dir, { "ssqch.config.js": config("moss.txt") });
	assert.equal(run(), "moss");
	write(dir, { "moss.txt": prefix + "fern" });
	fs.utimesSync(path.join(dir, "moss.txt"), 1700000000, 1700000000);
	assert.equal(run(), "fern");
});

// v8.dev (v8 #19): two passthrough folders with a file of the same name copied to one place, and
// whichever copy finished last won. The one listed later wins every time, with a warning when the
// two differ; identical files say nothing.
test("passthrough_sources_that_write_one_file", () => {
	const root = project({
		"ssqch.config.js": "export default { passthrough: [{ \"cedar\": \"trail\" }, { \"ridge\": \"trail\" }] };\n",
		"cedar/map.txt": "the Cedar Trail\n",
		"ridge/map.txt": "the Old Growth Trail\n",
		"cedar/rules.txt": "Leave no trace.\n",
		"ridge/rules.txt": "Leave no trace.\n",
		"index.html": "<p>Squatch Snacks</p>\n",
	});
	for (let i = 0; i < 3; i++) {
		const r = ssqch(["build", "--root", root]);
		assert.ok(r.ok, r.log);
		assert.equal(read(root, "_site/trail/map.txt"), "the Old Growth Trail\n");
		assert.equal(read(root, "_site/trail/rules.txt"), "Leave no trace.\n");
		assert.match(r.log, /cedar\/map\.txt and ridge\/map\.txt are both copied to _site\/trail\/map\.txt, and they differ: the one listed later \(ridge\/map\.txt\) is the one written/);
		assert.ok(!r.log.includes("rules.txt"), r.log);
	}
});

// Scheduled and expiring pages: PaperMod's move published four posts Hugo was keeping offline.
test("publish_and_expiry_dates_hold_pages_back_in_production", () => {
	const page = (title, front) => `---\ntitle: ${title}\ntags: [posts]\n${front}\n---\n${title}\n`;
	const dir = project({
		"ssqch.config.js": "export default { templateFormats: [\"md\", \"njk\"], timeZone: \"America/New_York\" };\n",
		"index.njk": "{% for p in collections.posts %}{{ p.url }}={{ p.date | dateformat(\"%Y-%m-%d\") }} {% endfor %}",
		"past.md": page("Past", "publishDate: 2026-01-01"),
		"soon.md": page("Soon", "publishDate: 2026-06-01"),
		"later.md": page("Later", "publishDate: 2026-07-01T09:00:00Z\ndate: 2026-01-02"),
		"gone.md": page("Gone", "date: 2026-01-01\nexpiryDate: 2026-05-01"),
		"going.md": page("Going", "date: 2026-01-03\nexpiryDate: 2026-05-30T12:00:00Z"),
		"event.md": page("Event", "date: 2026-08-01"),
		"both.md": page("Both", "draft: true\npublishDate: 2026-05-20\nexpiryDate: 2026-01-01"),
		"news/news.json": "{ \"expiryDate\": \"2026-01-01\" }",
		"news/old.md": "Old\n",
		// The site's own data can use the name for something else.
		"_data/expiryDate.json": "\"2020-01-01\"",
	});
	const at = (iso, args = []) => {
		fs.rmSync(path.join(dir, "_site"), { recursive: true, force: true });
		const r = ssqch(["build", ...args], { cwd: dir, env: { SOURCE_DATE_EPOCH: String(Date.parse(iso) / 1000) } });
		assert.ok(r.ok, r.log);
		return r;
	};
	const json = (iso) => { const { drafts, scheduled, expired, nextChange } = JSON.parse(at(iso, ["--format", "json"]).stdout); return { drafts, scheduled, expired, nextChange }; };
	const made = () => ["past", "soon", "later", "gone", "going", "event", "both", "news/old"].filter((name) => exists(dir, `_site/${name}/index.html`)).join(" ");

	const r = at("2026-05-15T00:00:00Z");
	assert.equal(made(), "past going event");
	// A page with only a publishDate is dated by it, and a day is that day in every zone.
	assert.equal(read(dir, "_site/index.html").trim(), "/past/=2026-01-01 /going/=2026-01-03 /event/=2026-08-01");
	assert.match(r.log, /Scheduled +2 left out until published, the next 2026-06-01\n/);
	assert.match(r.log, /Expired +2 left out\n/);
	assert.deepEqual(json("2026-05-15T00:00:00Z"), { drafts: 1, scheduled: 2, expired: 2, nextChange: "2026-05-30T12:00:00Z" });
	// The day starts at midnight in `timeZone`, 04:00 UTC, and the moment itself is after the wait.
	assert.equal(json("2026-06-01T03:59:59Z").scheduled, 2);
	assert.deepEqual(json("2026-06-01T04:00:00Z"), { drafts: 1, scheduled: 1, expired: 3, nextChange: "2026-07-01T09:00:00Z" });
	assert.deepEqual(json("2026-07-02T00:00:00Z"), { drafts: 1, scheduled: 0, expired: 3, nextChange: null });
	assert.equal(made(), "past soon later event");
	at("2026-05-15T00:00:00Z", ["--env", "development"]);
	assert.equal(made(), "past soon later gone going event both news/old");

	// `holdFutureDates`: the page's `date` too, unless its publishDate decides.
	write(dir, { "ssqch.config.js": "export default { templateFormats: [\"md\", \"njk\"], holdFutureDates: true };\n", "2026-09-01-named.md": "Named\n", "decided.md": page("Decided", "date: 2026-08-01\npublishDate: 2026-01-01") });
	assert.deepEqual(json("2026-05-15T00:00:00Z"), { drafts: 1, scheduled: 4, expired: 2, nextChange: "2026-05-30T12:00:00Z" });
	assert.equal(made(), "past going");
	assert.ok(exists(dir, "_site/decided/index.html") && !exists(dir, "_site/named/index.html"));
	for (const [module, name] of [["from-hugo", "fromHugo"], ["from-jekyll", "fromJekyll"]]) {
		const config = (own) => `import { ${name} } from "ssqch/${module}";\nexport default { templateFormats: ["md", "njk"], ${own}plugins: [${name}()] };\n`;
		write(dir, { "ssqch.config.js": config("") });
		assert.equal(json("2026-05-15T00:00:00Z").scheduled, 4, name);
		write(dir, { "ssqch.config.js": config("holdFutureDates: false, ") });
		assert.equal(json("2026-05-15T00:00:00Z").scheduled, 2, name);
	}

	// trace says which date, where it's set, and until when.
	const trace = (file) => ssqch(["trace", file, "--env", "production", "--format", "json"], { cwd: dir, env: { SOURCE_DATE_EPOCH: String(Date.parse("2026-05-15") / 1000) } });
	assert.deepEqual(JSON.parse(trace("later.md").stdout).skipped, { inputPath: "later.md", reason: "scheduled", field: "publishDate", at: "2026-07-01T09:00:00Z", file: "later.md", line: 4 });
	assert.match(JSON.parse(trace("later.md").stdout).error, /its `publishDate` in later\.md:4 is still to come: 2026-07-01 09:00 UTC\. A build after that has it/);
	assert.deepEqual(JSON.parse(trace("news/old.md").stdout).skipped, { inputPath: "news/old.md", reason: "expired", field: "expiryDate", at: "2026-01-01T00:00:00Z" });
});

test("a_publish_date_that_cant_be_read_stops_the_build", () => {
	for (const [front, field, line, message] of [
		["publishDate: next Tuesday", "publishDate", 2, /`publishDate` isn't a date: .*next Tuesday/],
		["title: Cedar\nexpiryDate: 2026", "expiryDate", 3, /`expiryDate` isn't a date: 2026/],
		["computed:\n  publishDate: \"{{ date }}\"", "computed.publishDate", 3, /pages are chosen before computed data runs/],
	]) {
		const dir = project({ "ssqch.config.js": "export default {};\n", "cedar.md": `---\n${front}\n---\nCedar\n` });
		for (const env of ["development", "production"]) {
			const r = ssqch(["build", "--env", env, "--format", "json"], { cwd: dir });
			assert.ok(!r.ok, r.log);
			const [problem] = JSON.parse(r.stdout).errors;
			assert.deepEqual([problem.file, problem.field, problem.line], ["cedar.md", field, line], r.log);
			assert.match(problem.message, message);
		}
	}
	const empty = project({ "ssqch.config.js": "export default {};\n", "cedar.md": "---\npublishDate:\nexpiryDate: \"\"\n---\nCedar\n" });
	assert.ok(ssqch(["build"], { cwd: empty }).ok);
	const bad = ssqch(["build"], { cwd: project({ "ssqch.config.js": "export default { holdFutureDates: \"yes\" };\n" }) });
	assert.ok(!bad.ok && bad.log.includes("holdFutureDates must be true or false, not string"), bad.log);
});
