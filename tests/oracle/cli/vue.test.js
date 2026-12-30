// `vuePlugin({ theme: true })` from "ssqch/vue" renders a site's VitePress theme around its pages
// with the site's own VitePress. The repository doesn't install it, so these need a folder that
// has it: SSQCH_VUE_MODULES, a `node_modules` with vitepress (`npm install --prefix <dir>
// vitepress@1.6.4`, then `<dir>/node_modules`), which brings vite and vue. Without it they're
// skipped, and the errors for a site that isn't ready are checked either way.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { ssqch, read, tempDir, write } from "../lib/ssqch.js";
import { start, sleep, waitFor } from "../lib/serve.js";

const MODULES = process.env.SSQCH_VUE_MODULES ? path.resolve(process.env.SSQCH_VUE_MODULES) : undefined;
const hasVitepress = MODULES !== undefined && ["vitepress", "vite", "vue", "@vitejs/plugin-vue"].every((p) => fs.existsSync(path.join(MODULES, p, "package.json")));
if (MODULES && !hasVitepress) throw new Error(`SSQCH_VUE_MODULES: ${MODULES} needs vitepress, vite, vue and @vitejs/plugin-vue`);
const needsVitepress = { skip: !hasVitepress && "needs SSQCH_VUE_MODULES: a node_modules folder with vitepress" };

const config = (options, more = "") => `import { fromVitepress } from "ssqch/from-vitepress";\nimport { vuePlugin } from "ssqch/vue";\nexport default { dirs: { input: "src" }, ${more}templateFormats: ["md", "njk"], markdownEngine: false, urls: "html", markdown: { highlight: true }, data: { layout: "vitepress.njk" }, layoutAliases: { home: "vitepress.njk" }, plugins: [fromVitepress(), vuePlugin(${options})] };\n`;
const FILES = {
	"ssqch.config.js": config("{ theme: true, hydrate: \"load\" }"),
	".vitepress/config.ts": "import { defineConfig } from \"vitepress\";\nexport default defineConfig({ title: \"Trail Guide\", themeConfig: {\n  nav: [{ text: \"Guide\", link: \"/guide/cedar\" }],\n  sidebar: [{ text: \"Trails\", items: [{ text: \"Cedar\", link: \"/guide/cedar\" }, { text: \"Old Growth\", link: \"/guide/old-growth\" }] }],\n  editLink: { pattern: ({ filePath }) => `https://trail.example/edit/${filePath}` },\n  socialLinks: [{ icon: \"github\", link: \"https://trail.example/git\" }],\n  search: { provider: \"local\" },\n} });\n",
	"src/_includes/vitepress.njk": "<!DOCTYPE html>\n<html lang=\"en-US\"><head><title>{{ title }}</title><link rel=\"stylesheet\" href=\"/assets/vue.css\"></head>\n<body><div id=\"app\"><VitePressTheme>{{ content | safe }}</VitePressTheme></div></body></html>\n",
	"src/index.md": "---\nlayout: home\nhero:\n  name: Trail Guide\n  tagline: Into the Mild\n---\n",
	"src/guide/cedar.md": "# Cedar\n\nPack water <Badge type=\"tip\" text=\"flat\" />\n\n## Trailhead\n\n```js\nconst miles = 4;\n```\n\n## Summit\n\nFog.\n",
	"src/guide/old-growth.md": "# Old Growth\n\n## Moss\n\nSoft.\n",
	"src/404.njk": "---\npermalink: /404.html\n---\n",
};

/** A VitePress site in a new folder with VitePress installed (linked from SSQCH_VUE_MODULES). */
function vitepressSite(name, files = {}) {
	const dir = tempDir(name);
	write(dir, { ...FILES, ...files });
	fs.symlinkSync(MODULES, path.join(dir, "node_modules"), "junction");
	return dir;
}

test("a_vitepress_theme_without_vitepress_says_so", () => {
	const dir = tempDir("vitepress-theme-none");
	write(dir, { "package.json": "{ \"name\": \"trail\", \"private\": true }\n", "ssqch.config.js": config("{ theme: true }"), "src/index.md": "# Trail\n" });
	const r = ssqch(["build", "--root", dir]);
	assert.ok(!r.ok && r.log.includes("theme: true needs vitepress in the site's packages, where its theme is: keep it in `devDependencies`"), r.log);
	write(dir, { "ssqch.config.js": config("{ theme: \"default\" }") });
	const bad = ssqch(["build", "--root", dir]);
	assert.ok(!bad.ok && bad.log.includes("theme must be true or false"), bad.log);
});

test("the_default_vitepress_theme_renders_around_each_page", needsVitepress, () => {
	const dir = vitepressSite("vitepress-theme");
	const r = ssqch(["build", "--root", dir]);
	assert.ok(r.ok && !r.log.includes("warn"), r.log);
	const cedar = read(dir, "_site/guide/cedar.html");
	for (const part of ["class=\"VPNavBar", "class=\"VPSidebar", "href=\"/guide/old-growth.html\"", "https://trail.example/edit/guide/cedar.md", "class=\"VPBadge tip\"", "Old Growth", "vpi-social-github"]) assert.ok(cedar.includes(part), `${part}\n${cedar}`);
	assert.ok(read(dir, "_site/index.html").includes("Into the Mild") && read(dir, "_site/index.html").includes("VPHomeHero"));
	assert.ok(read(dir, "_site/404.html").includes("PAGE NOT FOUND"));
	const css = read(dir, "_site/assets/vue.css");
	assert.ok(css.includes(".vpi-social-github{--icon:") && css.includes(".vp-code .hl-keyword{--shiki-light:") && !css.includes("fonts.googleapis.com"));
	const index = JSON.parse(read(dir, "_site/assets/vue/search-root.json"));
	assert.equal(index.documentCount, 5);
	// The same again, byte for byte.
	const again = `${dir}-again`;
	fs.renameSync(path.join(dir, "_site"), again);
	assert.ok(ssqch(["build", "--root", dir]).ok);
	for (const file of ["guide/cedar.html", "assets/vue.css", "assets/vue/search-root.json"]) assert.equal(read(dir, `_site/${file}`), fs.readFileSync(path.join(again, file), "utf8"), file);
	// Without `theme: true` or fromVitepress(), the error names what's missing.
	write(dir, { "ssqch.config.js": config("{ theme: true }").replace("fromVitepress(), ", "") });
	const alone = ssqch(["build", "--root", dir]);
	assert.ok(!alone.ok && alone.log.includes("theme: true needs fromVitepress() from \"ssqch/from-vitepress\" in plugins"), alone.log);
	write(dir, { "ssqch.config.js": config("{ theme: true }"), ".vitepress/config.ts": "throw new Error(\"a pine cone in the works\");\n" });
	const broken = ssqch(["build", "--root", dir]);
	assert.ok(!broken.ok && broken.log.includes(".vitepress/config.ts didn't load, and the theme needs its `themeConfig`: a pine cone in the works"), broken.log);
});

test("a_vitepress_theme_that_extends_the_default_works_under_a_base", needsVitepress, () => {
	const dir = vitepressSite("vitepress-theme-base", {
		"ssqch.config.js": config("{ theme: true, hydrate: \"load\", components: { Snack: \".vitepress/theme/Snack.vue\" } }", "base: \"/trails/\", passthrough: { \"src/public/**\": \".\" }, "),
		".vitepress/theme/index.ts": "import DefaultTheme from \"vitepress/theme\";\nimport { h } from \"vue\";\nimport { useData } from \"vitepress\";\nexport default { extends: DefaultTheme, Layout: () => h(DefaultTheme.Layout, null, { \"doc-before\": () => h(\"p\", { class: \"ranger\" }, \"Ranger note: \" + useData().page.value.title) }) };\n",
		".vitepress/theme/Snack.vue": "<template><img src=\"/logo.svg\" alt=\"Squatch Snacks\"></template>\n",
		"src/public/logo.svg": "<svg xmlns=\"http://www.w3.org/2000/svg\"/>\n",
		"src/guide/old-growth.md": "# Old Growth\n\n<Snack />\n",
	});
	const r = ssqch(["build", "--root", dir]);
	assert.ok(r.ok, r.log);
	const html = read(dir, "_site/guide/old-growth.html");
	for (const part of ["Ranger note: Old Growth", "src=\"/trails/logo.svg\"", "href=\"/trails/guide/cedar.html\"", "src=\"/trails/assets/vue/islands.js\""]) assert.ok(html.includes(part), `${part}\n${html}`);
	assert.ok(!html.includes("/trails/trails/"), html);
	assert.ok(fs.existsSync(path.join(dir, "_site/logo.svg")));
});

// The Pinia rerun on 0.24.1: scout's draft had none of the config's 13 head tags, one description for
// every page, and `en-US` on the Chinese ones.
test("vitepress_head_writes_what_the_config_says", needsVitepress, () => {
	const layout = "<!DOCTYPE html>\n<html>\n<head>\n\t<meta charset=\"utf-8\">\n\t<VitePressHead />\n</head>\n<body><VitePressTheme>{{ content | safe }}</VitePressTheme></body></html>\n";
	const dir = vitepressSite("vitepress-head", {
		"src/_includes/vitepress.njk": layout,
		".vitepress/config.ts": "export default { title: \"Trail Guide\", description: \"Into the \\\"Mild\\\"\", appearance: \"dark\",\n  head: [[\"link\", { rel: \"icon\", href: \"/cone.svg\" }], [\"meta\", { property: \"og:type\", content: \"website\" }], [\"script\", { defer: true, src: \"https://trail.example/count.js\" }], [\"script\", {}, \"let cones = 1 < 2;\"]],\n  locales: { root: { label: \"English\" }, fr: { label: \"Français\", lang: \"fr-FR\", description: \"Au vert\", head: [[\"meta\", { property: \"og:type\", content: \"article\" }]] } },\n  transformPageData(page) { page.frontmatter.head ??= []; page.frontmatter.head.push([\"link\", { rel: \"canonical\", href: `https://trail.example/${page.relativePath}` }]); },\n  transformHead: async ({ title }) => [[\"meta\", { property: \"og:title\", content: title }]],\n};\n",
		"src/index.md": "---\nlayout: home\ntitleTemplate: Snacks & Maps\n---\n",
		"src/guide/old-growth.md": "---\ndescription: Moss\nhead:\n  - [meta, { name: robots, content: noindex }]\n---\n# Old Growth\n",
		"src/fr/index.md": "# Sentier\n",
	});
	const r = ssqch(["build", "--root", dir]);
	assert.ok(r.ok && !r.log.includes("warn"), r.log);
	const head = (file) => read(dir, `_site/${file}`).split("</head>")[0];
	const cedar = head("guide/cedar.html");
	for (const part of ["<html lang=\"en-US\" dir=\"ltr\">", "<title>Cedar | Trail Guide</title>", "<meta name=\"description\" content=\"Into the &quot;Mild&quot;\">", "name=\"viewport\"", "|| \"dark\";", "<link rel=\"icon\" href=\"/cone.svg\">", "<meta property=\"og:type\" content=\"website\">", "<script defer src=\"https://trail.example/count.js\"></script>", "<script>let cones = 1 < 2;</script>", "<link rel=\"canonical\" href=\"https://trail.example/guide/cedar.md\">", "<meta property=\"og:title\" content=\"Cedar | Trail Guide\">"]) assert.ok(cedar.includes(part), `${part}\n${cedar}`);
	// Each page's tags are its own: a function that adds one to a page doesn't add it to the next.
	for (const file of ["guide/cedar.html", "guide/old-growth.html", "index.html", "fr/index.html", "404.html"]) assert.equal(head(file).split("rel=\"canonical\"").length, 2, `${file}\n${head(file)}`);
	const moss = head("guide/old-growth.html");
	assert.ok(moss.includes("content=\"Moss\"") && moss.includes("<meta name=\"robots\" content=\"noindex\">"), moss);
	assert.ok(head("index.html").includes("<title>Trail Guide | Snacks &amp; Maps</title>"), head("index.html"));
	const fr = head("fr/index.html");
	assert.ok(fr.includes("<html lang=\"fr-FR\" dir=\"ltr\">") && fr.includes("content=\"Au vert\"") && fr.includes("content=\"article\"") && !fr.includes("content=\"website\""), fr);
	assert.ok(head("404.html").includes("<title>404 | Trail Guide</title>") && head("404.html").includes("content=\"Not Found\""), head("404.html"));
	assert.ok(!/[\uE050-\uE053]/.test(read(dir, "_site/index.html")));
	// A language the layout writes itself is kept, `base` goes on once, and `appearance: false` has no script.
	write(dir, { "src/_includes/vitepress.njk": layout.replace("<html>", "<html lang=\"en-GB\">"), "ssqch.config.js": config("{ theme: true }", "base: \"/trails/\", "), ".vitepress/config.ts": "export default { appearance: false, head: [[\"link\", { rel: \"icon\", href: \"/trails/cone.svg\" }]] };\n" });
	assert.ok(ssqch(["build", "--root", dir]).ok);
	const kept = head("guide/cedar.html");
	assert.ok(kept.includes("<html lang=\"en-GB\" dir=\"ltr\">") && kept.includes("href=\"/trails/cone.svg\"") && !kept.includes("<script>"), kept);
	write(dir, { ".vitepress/config.ts": "export default { transformHead() { throw new Error(\"a pine cone in the works\"); } };\n" });
	const broken = ssqch(["build", "--root", dir]);
	assert.ok(!broken.ok && /the VitePress config's transformHead\(\) failed for src\/[^:]+: a pine cone in the works/.test(broken.log), broken.log);
});

test("serve_rebuilds_when_the_vitepress_theme_changes", needsVitepress, async () => {
	const dir = vitepressSite("vitepress-theme-serve");
	const log = path.join(tempDir("vitepress-theme-serve-log"), "serve.log");
	const server = start(["serve", "--port", "0", "--root", dir], { logFile: log, env: { SSQCH_CHECK_REBUILDS: "1" } });
	const said = () => { try { return fs.readFileSync(log, "utf8"); } catch { return ""; } };
	try {
		await waitFor(log, "Serving ", 60_000);
		await sleep(1000);
		for (const [file, from, to] of [
			["src/guide/cedar.md", "Fog.", "Fog and bears."],
			[".vitepress/config.ts", "text: \"Guide\"", "text: \"Field Guide\""],
			[".vitepress/config.ts", "themeConfig: {", "markdown: { anchor: { slugify: (text) => `trail-${text}` } }, themeConfig: {"],
		]) {
			const at = said().length;
			fs.writeFileSync(path.join(dir, file), read(dir, file).replace(from, to));
			for (let i = 0; i < 600 && !said().slice(at).includes("check-rebuilds: "); i++) await sleep(100);
			assert.match(said().slice(at), /check-rebuilds: the rebuild after .+ wrote what a clean build writes/, `${file}: ${said().slice(at)}`);
			await sleep(1000);
		}
		assert.ok(read(dir, "_site/guide/cedar.html").includes("Fog and bears.") && read(dir, "_site/guide/cedar.html").includes("Field Guide"));
		assert.ok(read(dir, "_site/guide/cedar.html").includes("id=\"trail-Summit\""));
		assert.ok(fs.existsSync(path.join(dir, "_site/assets/vue/islands.js")));
	} finally {
		await server.stop();
	}
});

// pinia.vuejs.org's config has both, and its move lost 978 of 1,187 heading ids without a word.
const IDS = "markdown: { attrs: { leftDelimiter: \"%{\", rightDelimiter: \"}%\" }, anchor: { slugify: (text) => text.replace(/ /g, \"_\") } }, themeConfig: {";
const HEADINGS = "# Old Growth\n\n## Soft Moss\n\n## Fog %{#low-fog}%\n\n## Parks {returns}\n";
const idsOf = (html) => [...html.matchAll(/<h[12] id="([^"]*)"/g)].map((m) => m[1]);

test("the_vitepress_configs_heading_ids_are_used", needsVitepress, () => {
	const dir = vitepressSite("vitepress-ids", { ".vitepress/config.ts": FILES[".vitepress/config.ts"].replace("themeConfig: {", IDS), "src/guide/old-growth.md": HEADINGS });
	const r = ssqch(["build", "--root", dir]);
	assert.ok(r.ok && !r.log.includes("warn"), r.log);
	const html = read(dir, "_site/guide/old-growth.html");
	assert.deepEqual(idsOf(html), ["Old_Growth", "Soft_Moss", "low-fog", "Parks_{returns}"]);
	assert.ok(!html.includes("%{") && html.includes("Parks {returns}"), html);
	// The site's own `headingIds` wins, and a site with no components needs no theme for it.
	write(dir, { "ssqch.config.js": config("{ theme: true }").replace("markdown: {", "markdown: { headingIds: \"github\",") });
	assert.ok(ssqch(["build", "--root", dir]).ok);
	assert.deepEqual(idsOf(read(dir, "_site/guide/old-growth.html")).slice(0, 3), ["old-growth", "soft-moss", "low-fog"]);
	const plain = (more) => `import { fromVitepress } from "ssqch/from-vitepress";\nimport { vuePlugin } from "ssqch/vue";\nexport default { dirs: { input: "src" }, templateFormats: ["md", "njk"], markdownEngine: false, urls: "html", plugins: [${more}] };\n`;
	write(dir, { "ssqch.config.js": plain("vuePlugin(), fromVitepress()"), "src/guide/cedar.md": "# Cedar\n", "src/index.md": "# Home\n" });
	const bare = ssqch(["build", "--root", dir]);
	assert.ok(bare.ok && !bare.log.includes("warn"), bare.log);
	assert.deepEqual(idsOf(read(dir, "_site/guide/old-growth.html")), ["Old_Growth", "Soft_Moss", "low-fog", "Parks_{returns}"]);
	// A config that doesn't load says what's lost.
	write(dir, { ".vitepress/config.ts": `throw new Error("a pine cone in the works");\nexport default { ${IDS} } };\n` });
	const broken = ssqch(["build", "--root", dir]);
	assert.ok(broken.ok && broken.log.includes(".vitepress/config.ts didn't load, so its `markdown.anchor.slugify` and `markdown.attrs` aren't used, and heading ids differ from VitePress's: a pine cone in the works"), broken.log);
});

test("from_vitepress_alone_says_which_settings_it_cant_read", () => {
	const dir = tempDir("vitepress-ids-unread");
	const site = (more) => `import { fromVitepress } from "ssqch/from-vitepress";\nexport default { ${more}plugins: [fromVitepress()] };\n`;
	write(dir, { "ssqch.config.js": site(""), ".vitepress/config/index.ts": "export { default } from \"./shared\";\n", ".vitepress/config/shared.ts": `// attrs: { disable: true }\nexport default { ${IDS.replace(/attrs: \{.*?\}%" \}, /, "")} } };\n`, "index.md": "# Cedar\n" });
	const r = ssqch(["build", "--root", dir]);
	assert.ok(r.ok && r.log.includes("fromVitepress(): the VitePress config is read by vuePlugin(), which isn't in plugins, so its `markdown.anchor.slugify` isn't used, and heading ids differ from VitePress's."), r.log);
	write(dir, { "ssqch.config.js": site("markdown: { headingIds: (text) => text }, ") });
	const own = ssqch(["build", "--root", dir]);
	assert.ok(own.ok && !own.log.includes("warn"), own.log);
	// With vuePlugin() and no Vite to read it with, it still builds, and says so.
	write(dir, { "ssqch.config.js": site("").replace("export default", "import { vuePlugin } from \"ssqch/vue\";\nexport default").replace("fromVitepress()] }", "fromVitepress(), vuePlugin()] }") });
	const noVite = ssqch(["build", "--root", dir]);
	assert.ok(noVite.ok && noVite.log.includes("vuePlugin(): the VitePress config wasn't read, so its `markdown.anchor.slugify` isn't used"), noVite.log);
	// Scout lists it, in a config that's a folder too.
	fs.rmSync(path.join(dir, "ssqch.config.js"));
	const todo = JSON.parse(ssqch(["scout", dir, "--format", "json"]).stdout).todo.map((t) => t.code);
	assert.ok(todo.includes("vitepress-slugify") && !todo.includes("vitepress-attrs"), todo.join(" "));
});
