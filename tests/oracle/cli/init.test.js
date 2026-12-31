// From crates/ssqch/tests/cli.rs.
import { test } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import fs from "node:fs";
import { ssqch, ssqchAsync, pool, expectedVersion, tempDir, write, read, exists, isFile } from "../lib/ssqch.js";

// A path that doesn't exist yet, as the Rust tests' temp_dir gives.
const fresh = (name) => path.join(tempDir(name), "site");

test("init_creates_a_site_that_builds", () => {
	const dir = fresh("init");
	const d = dir;
	let r = ssqch(["init", d]);
	assert.ok(r.ok, r.log);
	for (const file of ["ssqch.config.js", "src/_includes/layout.jinja", "src/index.jinja", "src/tags.jinja", "src/tag.jinja", "src/img/stump.jpg", "src/posts/i-know-what-i-saw.md", "src/posts/upon-further-review-a-stump.md", "src/posts/the-stump-has-moved.md", "src/posts/raiders-of-the-lost-path.md", "src/posts/the-cache-of-the-wild.md", "src/posts/the-stump-has-a-forwarding-address.md", "src/posts/honey-i-shrunk-the-site.md", "src/404.md", "src/_data/site.json", "ssqch.d.ts", "jsconfig.json", ".gitignore", "AGENTS.md", "CLAUDE.md"]) {
		assert.ok(isFile(dir, file), `${file} wasn't created:\n${r.log}`);
	}
	assert.ok(r.log.includes("Camp is set up. Next: cd "), r.log);
	// Instructions for coding agents: short, since an agent carries them through a session, and
	// pointing at what answers for this version. CLAUDE.md is the one-line import.
	const agents = read(dir, "AGENTS.md");
	assert.ok(Buffer.byteLength(agents) <= 1536 && agents.includes("`ssqch docs <name>`") && agents.includes("`src/posts/` has the posts") && agents.includes("(Jinja)") && agents.includes("`ssqch new posts --title"), `${Buffer.byteLength(agents)} bytes:\n${agents}`);
	// DELIBERATE: point both starters to the walkthrough for missing pages and links.
	assert.ok(agents.includes("`ssqch trace <page> --in-output`") && agents.includes("`ssqch docs finding-a-missing-page --all`"), agents);
	assert.equal(read(dir, "CLAUDE.md"), "@AGENTS.md\n");
	const generic = ssqch(["docs", "agents"]);
	assert.ok(generic.ok && Buffer.byteLength(generic.log) <= 1536 && generic.log.startsWith("# A SiteSquatch site\n") && generic.log.includes("its `dirs` say where"), generic.log);
	// A site's own AGENTS.md is never replaced.
	write(dir, { "AGENTS.md": "Ours.\n" });
	r = ssqch(["init", d]);
	assert.ok(r.ok && r.log.includes("kept    AGENTS.md (already there)"), r.log);
	assert.equal(read(dir, "AGENTS.md"), "Ours.\n");

	r = ssqch(["build", "--root", d]);
	assert.ok(r.ok, r.log);
	// DELIBERATE (0.13): the starter links each page's canonical address, its Markdown copy and llms.txt
	// (the audit's plan, step 3), and the copies' links are checked too.
	// DELIBERATE (0.13.5): the starter is a blog, with a page for each tag, a page of tags and a feed
	// (the new-blog run), so it has more links.
	// DELIBERATE (0.14): two more posts, on redirects and footprint budgets (the 0.5 review's
	// examples), and a redirect page for the one that moved.
	// DELIBERATE (0.14.1): paths in the feed's code (`/feed.xml`, the old address in backticks) are
	// examples, not links, as they are on a page.
	// DELIBERATE (0.18.0): the stump's picture is AVIF too, three more sources to check.
	assert.ok(r.log.includes("Links   222 checked, 0 broken"), r.log);
	// The post that moved: its old address sends readers on, and stays out of the sitemap.
	assert.ok(read(dir, "dist/posts/where-did-the-stump-go/index.html").includes("<meta http-equiv=\"refresh\" content=\"0; url=/posts/the-stump-has-a-forwarding-address/\">") && !read(dir, "dist/sitemap.xml").includes("where-did-the-stump-go"), r.log);
	// The stump's photo, copied as its bytes, and made a <picture> in the post.
	assert.ok(fs.readFileSync(path.join(dir, "src/img/stump.jpg")).subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])), "a JPEG");
	// DELIBERATE (0.18.0): AVIF first, then WebP.
	assert.ok(read(dir, "dist/posts/upon-further-review-a-stump/index.html").includes("<picture><source type=\"image/avif\""), r.log);
	// DELIBERATE: the starter's example counts every format it builds.
	assert.match(read(dir, "dist/posts/honey-i-shrunk-the-site/index.html"), /nine copies/);
	assert.equal(fs.readdirSync(path.join(dir, "dist/img")).filter((f) => /\.(avif|webp|jpe?g)$/.test(f)).length, 9);
	// The tab icon: the footprint, linked from every page.
	assert.ok(isFile(dir, "dist/favicon.svg") && read(dir, "dist/index.html").includes("<link rel=\"icon\" href=\"/favicon.svg\" type=\"image/svg+xml\">"), r.log);
	assert.ok(read(dir, "dist/tags/stumps/index.html").includes("<title>Tagged stumps | Field Notes</title>") && read(dir, "dist/tags/index.html").includes("<a href=\"/tags/trails/\">trails</a> (2)"), r.log);
	assert.ok(read(dir, "dist/posts/the-cache-of-the-wild/index.html").includes("Tagged <a href=\"/tags/raccoons/\">raccoons</a>, <a href=\"/tags/trails/\">trails</a></p>"));
	assert.ok(read(dir, "dist/feed.xml").includes("<entry>\n    <title>The Cache of the Wild</title>\n    <link href=\"https://example.com/posts/the-cache-of-the-wild/\"/>") && read(dir, "dist/feed.xml").includes("<content type=\"html\">&lt;p&gt;"), read(dir, "dist/feed.xml"));
	let home = read(dir, "dist/index.html");
	assert.ok(home.includes("<a href=\"/posts/i-know-what-i-saw/\">I Know What I Saw</a> (January 1, 2026)"), home);
	// Newest first.
	const at = (title) => {
		const i = home.indexOf(title);
		assert.notEqual(i, -1, `${title} isn't on the home page: ${home}`);
		return i;
	};
	assert.ok(at("The Stump Has Moved") < at("Upon Further Review, a Stump") && at("Upon Further Review, a Stump") < at("I Know What I Saw"), home);
	assert.ok(read(dir, "dist/404.html").includes("several eyewitness accounts"));
	// A site's first build says so; the next one doesn't.
	assert.ok(r.log.includes("First confirmed sighting. Built in "), r.log);

	// The next post starts from the starter's blueprint, and is on the home page.
	r = ssqch(["new", "--root", d, "posts", "--title", "My second post", "--date", "2026-02-03"]);
	assert.deepEqual([r.ok, r.log], [true, "Created src/posts/my-second-post.md from src/_blueprints/posts.md. Fresh tracks: fill in its fields, then build.\n"]);
	// DELIBERATE (0.18.0): the blueprint has the posts' tags and description to fill in.
	assert.equal(read(dir, "src/posts/my-second-post.md"), "---\ntitle: My second post\ndate: 2026-02-03\ntags: []\ndescription:\n---\nWrite down what you saw.\n");
	r = ssqch(["build", "--root", d]);
	assert.ok(r.ok, r.log);
	assert.ok(r.log.includes("Built in ") && !r.log.includes("First confirmed sighting"), r.log);
	home = read(dir, "dist/index.html");
	assert.ok(home.includes("<a href=\"/posts/my-second-post/\">My second post</a> (February 3, 2026)") && !exists(dir, "dist/_blueprints"), home);

	// Running it again keeps what's there.
	write(dir, { "src/index.jinja": "mine" });
	r = ssqch(["init", d]);
	assert.ok(r.ok, r.log);
	assert.ok(r.log.includes("Nothing to do"), r.log);
	assert.equal(read(dir, "src/index.jinja"), "mine");

	// --quiet prints only warnings and errors.
	const quiet = fresh("init-quiet");
	r = ssqch(["init", quiet, "--quiet"]);
	assert.ok(r.ok && r.log === "" && isFile(quiet, "src/index.jinja"), r.log);
});

// The engines' sites are independent, so four are made and built at once (`pool`).
test("init_starts_a_site_in_each_engine", async () => {
	await pool(["njk", "edge", "liquid", "hbs", "ejs"], async (engine) => {
		const dir = fresh(`init-${engine}`);
		const d = dir;
		let r = await ssqchAsync(["init", d, "--engine", engine]);
		assert.ok(r.ok, r.log);
		for (const file of [`src/_includes/layout.${engine}`, `src/index.${engine}`, `src/tags.${engine}`, `src/tag.${engine}`]) {
			assert.ok(isFile(dir, file), `${file} wasn't created:\n${r.log}`);
		}
		assert.ok(!exists(dir, "src/index.jinja"), engine);
		const config = read(dir, "ssqch.config.js");
		assert.ok(config.includes(`templateFormats: ["${engine}", "md"],\n  markdownEngine: "${engine}",`), config);

		r = await ssqchAsync(["build", "--root", d]);
		assert.ok(r.ok, `${engine}: ${r.log}`);
		// DELIBERATE (0.18.0): 222, with the AVIF sources.
		assert.ok(r.log.includes("Links   222 checked, 0 broken") && !r.log.includes("warn"), `${engine}: ${r.log}`);
		assert.ok(read(dir, "dist/posts/the-cache-of-the-wild/index.html").includes("Tagged <a href=\"/tags/raccoons/\">raccoons</a>, <a href=\"/tags/trails/\">trails</a></p>") && read(dir, "dist/feed.xml").includes("<content type=\"html\">&lt;p&gt;"), `${engine}: tags and feed`);
		const home = read(dir, "dist/index.html");
		assert.ok(home.includes("<a href=\"/posts/i-know-what-i-saw/\">I Know What I Saw</a> (January 1, 2026)"), `${engine}: ${home}`);
		assert.ok(home.includes("<title>Field Notes</title>"), `${engine}: ${home}`);
		const post = read(dir, "dist/posts/i-know-what-i-saw/index.html");
		assert.ok(post.includes("<title>I Know What I Saw | Field Notes</title>") && post.includes("<h1>I Know What I Saw</h1>") && post.includes("<code>posts.json</code>"), `${engine}: ${post}`);
		assert.ok(post.includes(`Built with SiteSquatch ${expectedVersion()}. Allegedly.`), `${engine}: ${post}`);
		const missing = read(dir, "dist/404.html");
		assert.ok(missing.includes("<h1>Page not found</h1>") && missing.includes("<a href=\"/\">Back to the trailhead</a>"), `${engine}: ${missing}`);
	});
});

// The docs starter runs Pagefind (npx) on a production build; SEARCH=0 skips it, so a test
// doesn't fetch it.
const NO_SEARCH = { SEARCH: "0" };

test("init_starts_a_docs_site", async () => {
	const dir = fresh("init-docs");
	const d = dir;
	// DELIBERATE: point to the bundled example and search test from init.
	assert.match(ssqch(["init", "--help"]).log, /bundled\/examples\/multilingual/);
	let r = ssqch(["init", d, "--starter", "docs"]);
	assert.match(r.log, /Checking search from a script/);
	assert.ok(r.ok, r.log);
	for (const file of ["ssqch.config.js", "src/_data/nav.yml", "src/_includes/doc.jinja", "src/assets/docs.css", "src/docs/guides/writing.md", "ssqch.d.ts", ".gitignore"]) {
		assert.ok(isFile(dir, file), `${file} wasn't created:\n${r.log}`);
	}
	// The same pages, whichever language the templates are in.
	const check = async (dir, engine) => {
		const agents = read(dir, "AGENTS.md");
		assert.ok(Buffer.byteLength(agents) <= 1536 && agents.includes("`sidebar: false`"), agents);
		assert.ok(agents.includes("`ssqch trace <page> --in-output`") && agents.includes("`ssqch docs finding-a-missing-page --all`"), agents);
		const r = await ssqchAsync(["build", "--root", dir], { env: NO_SEARCH });
		assert.ok(r.ok, `${engine}: ${r.log}`);
		assert.ok(r.log.includes(", 0 broken") && !r.log.includes("warn"), `${engine}: ${r.log}`);
		const rd = (p) => read(dir, path.join("dist", p));
		const page = rd("docs/guides/writing/index.html");
		for (const expected of [
			"<title>Writing pages | Squatch Docs</title>",
			"<span>Guides</span> › <span aria-current=\"page\">Writing pages</span>",
			"<a href=\"/docs/guides/writing/\" aria-current=\"page\">Writing pages</a>",
			"<a rel=\"prev\" href=\"/docs/install/\">← Installation</a>",
			"<a rel=\"next\" href=\"/docs/guides/deploying/\">Deploying →</a>",
			"<a href=\"#tabs\">Tabs</a>",
			"<h2 id=\"notes\">Notes <a class=\"anchor\" data-pagefind-ignore href=\"#notes\"",
			"<div class=\"tabs\"><section class=\"tab\" data-label=\"npm\"><p class=\"tab-label\">npm</p>",
			"<div class=\"warning\"><p class=\"container-title\">Check twice</p>",
			"<details><summary>How do these work?</summary>",
			"<span class=\"line highlighted\">",
			"this site is called Squatch Docs.",
			// The page names the starter's own files.
			`<code>src/_includes/containers/name.${engine}</code>`,
		]) {
			assert.ok(page.includes(expected), `${engine}: missing ${JSON.stringify(expected)} in\n${page}`);
		}
		assert.ok(rd("404.html").includes("Page not found") && rd("index.html").includes("Read the docs"), engine);
		// The home page has no title of its own.
		assert.ok(rd("index.html").includes("<title>Squatch Docs</title>"), `${engine}: ${rd("index.html")}`);
	};
	await check(dir, "jinja");
	const rd = (p) => read(dir, path.join("dist", p));
	// A new page from the starter's blueprint passes the starter's schema.
	r = ssqch(["new", "--root", d, "docs/guides", "--title", "Search"]);
	assert.deepEqual([r.ok, r.log], [true, "Created src/docs/guides/search.md from src/_blueprints/docs.md. Fresh tracks: fill in its fields, then build.\n"]);
	r = ssqch(["build", "--root", d], { env: NO_SEARCH });
	// DELIBERATE: a published docs page missing from the sidebar now warns and still builds.
	// Re-froze all six docs starters for the generated check and the instructions it adds.
	assert.ok(r.ok && r.stderr.includes("src/docs/guides/search.md (/docs/guides/search/) is missing from the sidebar") && rd("docs/guides/search/index.html").includes("<title>Search | Squatch Docs</title>"), r.log);
	assert.ok(isFile(dir, "dist/assets/docs.js") && isFile(dir, "dist/highlight.css"));
	// DELIBERATE (0.18.0): a title with nothing in it stops the build, as a missing one does. "string"
	// took `title: ""`, and the page built with an empty heading (the Mac control run, 2026-12-02).
	const search = read(dir, "src/docs/guides/search.md");
	for (const title of ["\"\"", "\"  \""]) {
		write(dir, { "src/docs/guides/search.md": search.replace("title: Search", `title: ${title}`) });
		r = ssqch(["build", "--root", d], { env: NO_SEARCH });
		assert.ok(!r.ok && r.log.includes("src/docs/guides/search.md: `title` needs some text (schema `docs`)"), r.log);
	}
	write(dir, { "src/docs/guides/search.md": search });

	// The other engines' sites, four at once.
	await pool(["njk", "edge", "liquid", "hbs", "ejs"], async (engine) => {
		const other = fresh(`init-docs-${engine}`);
		const r = await ssqchAsync(["init", other, "--starter", "docs", "--engine", engine]);
		assert.ok(r.ok, `${engine}: ${r.log}`);
		assert.ok(isFile(other, `src/_includes/doc.${engine}`) && !exists(other, "src/_includes/doc.jinja"), `${engine}: ${r.log}`);
		const config = read(other, "ssqch.config.js");
		assert.ok(config.includes(`templateFormats: ["${engine}", "md"],\n  markdownEngine: "${engine}",`), config);
		await check(other, engine);
	});

	const other = fresh("init-docs-shop");
	r = ssqch(["init", other, "--starter", "shop"]);
	assert.ok(!r.ok && r.log.includes("--starter shop: not a starter (use site or docs)"), r.log);
	assert.ok(!fs.existsSync(other));
});

test("init_docs_checks_published_sidebar_urls", () => {
	const dir = fresh("init-docs-nav");
	const started = ssqch(["init", dir, "--starter", "docs"]);
	assert.ok(started.ok, started.log);

	const build = () => {
		const r = ssqch(["build", "--root", dir, "--base", "/repo/", "--env", "development", "--format", "json"], { env: NO_SEARCH });
		assert.ok(r.ok, r.log);
		return JSON.parse(r.stdout).warnings.map(({ message }) => message);
	};
	assert.deepEqual(build(), []);

	const nav = read(dir, "src/_data/nav.yml");
	const missing = "src/docs/guides/cedar.md";
	const entry = "    - { title: Cedar, url: /trails/cedar/ }\n";
	write(dir, {
		[missing]: "---\ntitle: Cedar\npermalink: /trails/cedar/\n---\nCedar Trail\n",
		"src/docs/guides/unlisted.md": "---\ntitle: Unlisted\nsidebar: false\n---\nUnlisted Trail\n",
		"src/docs/guides/draft.md": "---\ntitle: Draft\ndraft: true\n---\nDraft Trail\n",
		"src/docs/guides/unpublished.md": "---\ntitle: Unpublished\npermalink: false\n---\nUnpublished Trail\n",
		// This uses collections before rendering, so the callback runs twice in the same build.
		"src/other.md": "---\ncomputed:\n  title: '{{ collections.all | length }}'\n---\nOther\n",
		"src/_data/nav.yml": nav + "    - { title: Deploying again, url: /docs/guides/deploying/ }\n",
	});
	const warnings = build();
	assert.equal(warnings.length, 2, warnings.join("\n"));
	assert.match(warnings[0], /src\/_data\/nav\.yml: sidebar lists \/docs\/guides\/deploying\/ more than once\. Keep one entry/);
	assert.match(warnings[1], /src\/_data\/nav\.yml: src\/docs\/guides\/cedar\.md \(\/trails\/cedar\/\) is missing from the sidebar\. Add its URL or set sidebar: false/);
	assert.ok(isFile(dir, "dist/trails/cedar/index.html") && isFile(dir, "dist/docs/guides/unlisted/index.html") && isFile(dir, "dist/docs/guides/draft/index.html"));

	write(dir, { "src/_data/nav.yml": nav + entry });
	assert.deepEqual(build(), []);
	assert.ok(read(dir, "dist/trails/cedar/index.html").includes('href="/repo/trails/cedar/" aria-current="page"'));
});

test("init_rejects_an_unknown_engine", () => {
	const dir = fresh("init-pug");
	const r = ssqch(["init", dir, "--engine", "pug"]);
	assert.ok(!r.ok);
	assert.ok(r.log.includes("--engine pug: not a starter engine (use jinja, njk, edge, liquid, hbs, ejs)"), r.log);
	assert.ok(!fs.existsSync(dir));
});

// Both new-site runs (2026-11-22): `npm init -y` on npm 12 writes `"type": "commonjs"`, and every
// command then warned `Failed to load the ES module ... ssqch.config.js`. DELIBERATE (0.13.5):
// init sets `"type": "module"` and adds `build` and `serve` scripts; a project with JavaScript of
// its own keeps its type and gets `ssqch.config.mjs`. No package.json, none written.
test("init_makes_package_json_ready", () => {
	const npmInit = "{\n  \"name\": \"camp\",\n  \"version\": \"1.0.0\",\n  \"main\": \"index.js\",\n  \"scripts\": {\n    \"test\": \"echo \\\"Error: no test specified\\\" && exit 1\"\n  },\n  \"type\": \"commonjs\"\n}\n";
	let dir = tempDir("init-package");
	write(dir, { "package.json": npmInit });
	let r = ssqch(["init", dir]);
	assert.ok(r.ok && r.stdout.includes("  updated package.json: \"type\": \"module\" and the build and serve scripts\n"), r.log);
	const pkg = JSON.parse(read(dir, "package.json"));
	assert.equal(pkg.type, "module");
	assert.deepEqual(pkg.scripts, { test: "echo \"Error: no test specified\" && exit 1", build: "ssqch build", serve: "ssqch serve" });
	assert.ok(read(dir, "package.json").startsWith("{\n  \"name\": \"camp\",") && read(dir, "package.json").endsWith("}\n"));
	r = ssqch(["build", "--root", dir]);
	assert.ok(r.ok && !r.log.includes("Failed to load the ES module"), r.log);
	// Again: nothing to change.
	r = ssqch(["init", dir]);
	assert.ok(r.ok && !r.stdout.includes("package.json") && r.stdout.includes("Nothing to do"), r.log);

	// A project with CommonJS of its own keeps its type, and the config is a .mjs.
	dir = tempDir("init-package-cjs");
	write(dir, { "package.json": npmInit, "lib/server.js": "module.exports = 1;\n" });
	r = ssqch(["init", dir]);
	assert.ok(r.ok && r.stdout.includes("  created ssqch.config.mjs\n") && !exists(dir, "ssqch.config.js"), r.log);
	assert.equal(JSON.parse(read(dir, "package.json")).type, "commonjs");
	r = ssqch(["build", "--root", dir]);
	assert.ok(r.ok && !r.log.includes("Failed to load the ES module"), r.log);
	r = ssqch(["init", dir]);
	assert.ok(r.stdout.includes("  kept    ssqch.config.mjs (already there)\n") && !exists(dir, "ssqch.config.js"), r.log);

	// DELIBERATE (0.16.2, the new docs site's rerun): with ssqch installed in the project, a bare
	// `ssqch serve` isn't on the PATH, so the last line says the script, or the package manager's
	// way to run it.
	dir = tempDir("init-package-local");
	write(dir, { "package.json": "{\n  \"name\": \"camp\",\n  \"devDependencies\": { \"ssqch\": \"^0.16.1\" }\n}\n" });
	r = ssqch(["init", dir], { env: { npm_command: "" } });
	assert.ok(r.ok && r.stdout.includes(` && npm run serve, then open http://localhost:8080\n`), r.log);
	dir = tempDir("init-package-pnpm");
	write(dir, { "package.json": "{\n  \"name\": \"camp\",\n  \"scripts\": { \"serve\": \"vite\" },\n  \"devDependencies\": { \"ssqch\": \"^0.16.1\" }\n}\n", "pnpm-lock.yaml": "" });
	r = ssqch(["init", dir], { env: { npm_command: "" } });
	assert.ok(r.ok && r.stdout.includes(` && pnpm exec ssqch serve, then open`), r.log);

	// No package.json: none is written.
	dir = fresh("init-no-package");
	assert.ok(ssqch(["init", dir]).ok);
	assert.ok(!exists(dir, "package.json"));
});

// Not from a Rust test (the Squatch Snacks rerun, 2026-11-23): beside a config of the site's own,
// init writes what any site uses (AGENTS.md, the types) and leaves the starter's pages out, since
// they need its config: 0.14.2 wrote src/tag.jinja, and the site stopped building on
// `collections.tagList`.
test("init_beside_a_config_of_its_own_leaves_the_starters_pages_out", () => {
	const dir = tempDir("init-own-config");
	write(dir, { "ssqch.config.js": "export default { dirs: { input: \"src\", output: \"dist\" } };\n", "src/index.md": "Ours\n" });
	let r = ssqch(["init", dir]);
	assert.ok(r.ok && r.stdout.includes("  kept    ssqch.config.js (already there)\n") && r.stdout.includes("  created AGENTS.md\n"), r.log);
	assert.match(r.stdout, /  left out the starter's \d+ files in src\/: they need the starter's config, and ssqch.config.js is this site's own\n/);
	assert.ok(!exists(dir, "src/tag.jinja") && !exists(dir, "src/posts") && isFile(dir, "ssqch.d.ts"), r.log);
	r = ssqch(["build", "--root", dir]);
	assert.ok(r.ok, r.log);
});

// DELIBERATE (0.18.0): `--root` names the folder to create, as it names the site's folder for every
// other command. It was ignored: `ssqch init --root site` wrote the starter where it ran and
// exited 0 (found 2026-12-02). Two different folders is an error, and the global options a starter
// has no use for are refused.
test("init_takes_root_as_its_folder", () => {
	const where = tempDir("init-root");
	fs.mkdirSync(path.join(where, "here"));
	let r = ssqch(["init", "--root", "../site", "--quiet"], { cwd: path.join(where, "here") });
	assert.ok(r.ok, r.log);
	assert.ok(isFile(where, "site/ssqch.config.js"), r.log);
	assert.deepEqual(fs.readdirSync(path.join(where, "here")), []);
	r = ssqch(["init", "site", "--root", "site", "--quiet"], { cwd: where });
	assert.ok(r.ok, r.log);
	r = ssqch(["init", "a", "--root", "b"], { cwd: where });
	assert.equal(r.code, 2, r.log);
	assert.ok(r.stderr.includes("ssqch init got two folders, a and --root b: name one (`ssqch init <dir>`)"), r.stderr);
	assert.ok(!exists(where, "a") && !exists(where, "b"), r.log);
	// The other global options mean nothing to a starter, and were ignored too: they're refused.
	for (const args of [["--output", "dist"], ["-o", "dist"], ["--base", "/x/"], ["--env", "production"], ["--offline"], ["--verbose"]]) {
		r = ssqch(["init", "c", ...args], { cwd: where });
		assert.equal(r.code, 2, r.log);
		assert.ok(/does nothing for ssqch init/.test(r.stderr) && !exists(where, "c"), r.stderr);
	}
});

// Added in 0.18.0 (the 2026-12-02 runs: all four met the git note on their first build, and three
// stopped to decide what to make of it). init says it once, and a JSON build lists it in `notes`.
test("init_says_when_git_dates_have_no_commits", () => {
	const where = tempDir("init-git");
	let r = ssqch(["init", "blog"], { cwd: where });
	assert.ok(r.ok, r.log);
	assert.ok(r.stdout.includes("\nThe starter dates pages from their commits (lastModified: \"git\" in ssqch.config.js), and blog isn't a git repository yet, so until a first commit they use their files' times and a production build says so. `git init` and a first commit date them, or set lastModified and dateFallback to \"file\".\n"), r.stdout);
	r = ssqch(["build", "--root", "blog", "--format", "json"], { cwd: where });
	assert.ok(r.ok, r.log);
	const report = JSON.parse(r.stdout);
	assert.deepEqual(report.notes.map((n) => n.code), ["last-modified"]);
	assert.ok(report.notes[0].message.endsWith("`git init` and a first commit date them, or setting `lastModified: \"file\"` and `dateFallback: \"file\"` dates pages by their files without this note"), report.notes[0].message);
	// In the terminal it's the note it was, on standard error.
	r = ssqch(["build", "--root", "blog"], { cwd: where });
	assert.ok(r.stderr.includes("note: `lastModified: \"git\"`, but the project isn't in a git repository"), r.stderr);
	// A starter written beside a config of the site's own says nothing about the starter's dates.
	write(where, { "own/ssqch.config.js": "export default {};\n" });
	r = ssqch(["init", "own"], { cwd: where });
	assert.ok(r.ok && !r.stdout.includes("dates pages from their commits"), r.stdout);
});

// DELIBERATE (0.18.2): the starters' canonical link has the site's `base`, from
// `absoluteUrl(page.url, site.url)`. It joined `site.url` and `page.url`, so a site under a path
// told search engines addresses without it, and the docs starter's link check failed its build.
// The frozen starters build without a base, so only this sees it.
// Each starter in each engine, four at once (`pool`).
test("init_starters_canonical_links_keep_the_base", async () => {
	const sites = ["blog", "docs"].flatMap((starter) => ["jinja", "njk", "edge", "liquid", "hbs", "ejs"].map((engine) => [starter, engine]));
	await pool(sites, async ([starter, engine]) => {
		const dir = fresh(`init-base-${starter}-${engine}`);
		let r = await ssqchAsync(["init", dir, "--engine", engine, ...(starter === "docs" ? ["--starter", "docs"] : [])]);
		assert.ok(r.ok, r.log);
		r = await ssqchAsync(["build", "--root", dir, "--base", "/repo/"], { env: NO_SEARCH });
		assert.ok(r.ok, `${starter} in ${engine}: ${r.log}`);
		if (starter === "docs") assert.ok(!r.stderr.includes("src/_data/nav.yml"), `${engine}: ${r.log}`);
		const home = read(dir, "dist/index.html");
		assert.ok(home.includes("<link rel=\"canonical\" href=\"https://example.com/repo/\">"), `${starter} in ${engine}: ${home}`);
	});
});

// The blog rerun on 0.24.1: a post with no date took its file's time and led the home page.
test("the_blog_starter_stops_at_a_post_with_no_date", () => {
	const dir = fresh("init-undated-post");
	assert.ok(ssqch(["init", dir]).ok);
	const first = ssqch(["build", "--root", dir]);
	assert.ok(first.ok && !first.log.includes("run ssqch types"), first.log);
	write(dir, { "src/posts/pine-cones.md": "---\ntitle: Too many pine cones\n---\nHelp.\n" });
	const r = ssqch(["build", "--root", dir]);
	assert.ok(!r.ok && r.log.includes("src/posts/pine-cones.md: `date` is required"), r.log);
});
