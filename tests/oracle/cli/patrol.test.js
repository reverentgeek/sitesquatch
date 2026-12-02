// Added in 0.13 (the audit's plan, step 3): `ssqch patrol` reads a build for what agents and
// crawlers read. It reads any folder, needs no config, and exits 0 when it's clear, 1 when it
// warns and 2 on an error.
import { test } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { project, read, ssqch, write } from "../lib/ssqch.js";

test("patrol_finds_a_site_with_the_agent_plugins_clear", () => {
	const dir = project({
		"ssqch.config.js": [
			"import { llmsPlugin } from \"ssqch/llms\";",
			"import { robotsPlugin } from \"ssqch/robots\";",
			"import { sitemapPlugin } from \"ssqch/sitemap\";",
			"export default { data: { layout: \"base.jinja\" }, plugins: [sitemapPlugin({ url: \"https://trail.example\" }), robotsPlugin(), llmsPlugin({ url: \"https://trail.example\" })] };",
		].join("\n"),
		"_includes/base.jinja": "<html><head><meta name=\"description\" content=\"{{ description }}\">{% if markdownCopy(page.url) %}<link rel=\"alternate\" type=\"text/markdown\" href=\"{{ markdownCopy(page.url) }}\">{% endif %}</head><body><main>{{ content | safe }}</main></body></html>",
		"index.md": "---\ndescription: The trails.\n---\n# Trail Guide\n\nPine cones fall along the Cedar trail, and the rangers count them every morning before the hikers come.\n",
		"404.md": "---\npermalink: /404.html\ndescription: Lost.\n---\n# Off the trail\n",
	}, "patrol");
	assert.ok(ssqch(["build", "--root", dir, "-q"]).ok);
	const r = ssqch(["patrol", "--root", dir]);
	assert.equal(r.code, 0, r.log);
	assert.ok(r.stdout.startsWith("Patrol of _site: 1 page, 1 with a Markdown copy\n  robots.txt posted, sitemap posted, llms.txt posted, 404.html posted\n"), r.stdout);
	assert.ok(r.stdout.includes("All clear: nothing on the trail for an agent to trip on."), r.stdout);
});

test("patrol_warns_with_codes_and_reads_any_folder", () => {
	const dir = project({ "_site/index.html": "<html><body><p>No heading, no main.</p></body></html>" }, "patrol-bare");
	const r = ssqch(["patrol", path.join(dir, "_site"), "--format", "json"]);
	assert.equal(r.code, 1, r.log);
	const report = JSON.parse(r.stdout);
	assert.deepEqual(report.warnings.map((w) => w.code), ["no-robots", "no-sitemap", "no-404", "no-llms", "no-h1", "no-description", "no-main"]);
	assert.deepEqual(report.warnings.find((w) => w.code === "no-h1").files, ["index.html"]);
	const text = ssqch(["patrol", path.join(dir, "_site")]);
	assert.ok(text.stdout.includes("warn[no-llms]: no llms.txt") && text.stdout.includes("`ssqch docs \"what patrol checks\"`"), text.stdout);
	const missing = ssqch(["patrol", path.join(dir, "nope")]);
	assert.equal(missing.code, 2, missing.log);
	assert.ok(missing.stderr.includes("isn't there: build the site first"), missing.stderr);
});

test("robots_plugin_writes_rules_by_purpose", () => {
	const dir = project({
		"ssqch.config.js": "import { robotsPlugin } from \"ssqch/robots\";\nimport { sitemapPlugin } from \"ssqch/sitemap\";\nexport default { base: \"/trail/\", plugins: [robotsPlugin({ ai: { training: false }, disallow: [\"/drafts/\"] }), sitemapPlugin({ url: \"https://example.com\" })] };\n",
		"index.md": "# Pine\n",
	}, "robots");
	assert.ok(ssqch(["build", "--root", dir, "-q"]).ok);
	assert.equal(read(dir, "_site/robots.txt"), "User-agent: *\nDisallow: /trail/drafts/\n\nUser-agent: GPTBot\nUser-agent: ClaudeBot\nUser-agent: Google-Extended\nUser-agent: Applebot-Extended\nUser-agent: CCBot\nUser-agent: meta-externalagent\nUser-agent: Bytespider\nDisallow: /\n\nSitemap: https://example.com/trail/sitemap.xml\n");
	for (const [options, says] of [
		["{ ai: { trainning: false } }", "ai: unknown purpose \"trainning\" (purposes: training, search, fetch)"],
		["{ disallow: [\"drafts\"] }", "disallow: \"drafts\" must be a URL path starting with /"],
		["{ sitemap: true }", "sitemap: true needs sitemapPlugin({ url }) in the config"],
	]) {
		write(dir, { "ssqch.config.js": `import { robotsPlugin } from "ssqch/robots";\nexport default { plugins: [robotsPlugin(${options})] };\n` });
		const r = ssqch(["build", "--root", dir]);
		assert.ok(!r.ok && r.log.includes(says), r.log);
	}
	// Its own robots.txt and the plugin: one sign per post.
	write(dir, { "ssqch.config.js": "import { robotsPlugin } from \"ssqch/robots\";\nexport default { passthrough: [\"robots.txt\"], plugins: [robotsPlugin()] };\n", "robots.txt": "User-agent: *\n" });
	const both = ssqch(["build", "--root", dir]);
	assert.ok(!both.ok && both.log.includes("the site copies its own robots.txt (passthrough) and robotsPlugin() writes one"), both.log);
});

// Added in 0.14 (Squatch Snacks, F6): patrol says what robots.txt lets AI crawlers do, by purpose,
// read the way each crawler reads it: its own group, or `*`. A site's own robots.txt counts too.
test("patrol_reports_the_ai_policy", () => {
	const dir = project({
		"ssqch.config.js": "import { robotsPlugin } from \"ssqch/robots\";\nexport default { plugins: [robotsPlugin({ ai: { training: false } })] };",
		"index.md": "# Home\n",
	}, "patrol-ai");
	assert.ok(ssqch(["build", "--root", dir, "-q"]).ok);
	let r = ssqch(["patrol", "--root", dir]);
	assert.ok(r.stdout.includes("\n  AI crawlers: training refused (7), search allowed (3), fetch allowed (4)\n"), r.stdout);
	r = ssqch(["patrol", "--root", dir, "--format", "json"]);
	assert.deepEqual(JSON.parse(r.stdout).ai, { training: { allowed: 0, refused: 7 }, search: { allowed: 3, refused: 0 }, fetch: { allowed: 4, refused: 0 } });
	// Everyone out but one: a crawler with a group of its own reads only that group.
	write(dir, { "_site/robots.txt": "User-agent: *\nDisallow: /\n\nUser-agent: ClaudeBot\nAllow: /\n" });
	r = ssqch(["patrol", path.join(dir, "_site")]);
	assert.ok(r.stdout.includes("\n  AI crawlers: training 6 refused, 1 allowed, search refused (3), fetch refused (4)\n"), r.stdout);
});

// Added in 0.17.2 (Pack Mule, E4): a tag that lost its `>` takes the next tag in as an attribute,
// and the page ships without it. 62 of Pack Mule's pages did, and every step that parses HTML
// passed them. patrol names each file, and where the first one is.
test("patrol_warns_about_a_tag_missing_its_gt", () => {
	const dir = project({
		"_site/index.html": "<!doctype html><html><head><title>Gear</title></head><body><main><h1>Gear</h1>\n<img src=\"/stump.jpg\" alt=\"\" loading=\"eager\"\n<p>Pine cones.</p></main></body></html>",
		"_site/ok/index.html": "<!doctype html><html><head><title>Ok</title></head><body><main><h1>Ok</h1><p title=\"1 < 2\">3 < 4</p><script>if (a <b<c) go();</script></main></body></html>",
	}, "patrol-broken-tag");
	const r = ssqch(["patrol", path.join(dir, "_site"), "--format", "json"]);
	assert.equal(r.code, 1, r.log);
	const broken = JSON.parse(r.stdout).warnings.find((w) => w.code === "broken-tag");
	assert.deepEqual(broken?.files, ["index.html"], r.stdout);
	const text = ssqch(["patrol", path.join(dir, "_site")]);
	assert.ok(text.stdout.includes("warn[broken-tag]: HTML files with a tag missing its `>`") && text.stdout.includes("`<img src=\"/stump.jpg\" alt=\"\" loading=\"eager\" <p` on line 2 of index.html"), text.stdout);
});

// Added in 0.17.2 (the 2026-12-02 runs): a site before its first deploy has a placeholder address,
// and patrol exited 1 for it with no way to say it's known. --allow takes codes: still listed, not
// counted; a code patrol doesn't have is an error.
test("patrol_allows_a_known_warning", () => {
	const page = "<!doctype html><html><head><title>Trail</title><meta name=\"description\" content=\"The Cedar trail\"><link rel=\"canonical\" href=\"https://example.com/\"></head><body><main><h1>Trail</h1></main></body></html>";
	const dir = project({ "_site/index.html": page, "_site/404.html": page.replace("<h1>Trail</h1>", "<h1>Off the trail</h1>"), "_site/robots.txt": "User-agent: *\nAllow: /\n" }, "patrol-allow");
	const site = path.join(dir, "_site");
	let r = ssqch(["patrol", site, "--format", "json"]);
	assert.equal(r.code, 1, r.log);
	assert.deepEqual(JSON.parse(r.stdout).warnings.map((w) => w.code), ["no-sitemap", "no-llms", "placeholder-url"]);
	r = ssqch(["patrol", site, "--allow", "placeholder-url,no-sitemap,no-llms", "--format", "json"]);
	assert.equal(r.code, 0, r.log);
	const report = JSON.parse(r.stdout);
	assert.deepEqual([report.warnings, report.allowed.map((w) => w.code)], [[], ["no-sitemap", "no-llms", "placeholder-url"]]);
	r = ssqch(["patrol", site, "--allow", "placeholder-url"]);
	assert.equal(r.code, 1, r.log);
	assert.ok(r.stdout.includes("\nAccepted with --allow: placeholder-url (1 file).\n"), r.stdout);
	r = ssqch(["patrol", site, "--allow", "placeholder-urls"]);
	assert.equal(r.code, 2, r.log);
	assert.ok(r.stderr.includes("--allow placeholder-urls: patrol has no such code (did you mean placeholder-url?)"), r.stderr);
});
