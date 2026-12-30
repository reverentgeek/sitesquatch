// The stand-in for VitePress's client. The theme itself is checked with VitePress installed, in the
// oracle (`cli/vue.test.js`, with SSQCH_VUE_MODULES).
import { test } from "node:test";
import assert from "node:assert/strict";
import { vitepressAttributes } from "../engines/vitepress-dialect.ts";
import { codeColors, iconStyles, literal, localeOf, sectionsOf, siteData, standIn } from "./vitepress-client.ts";

test("site_data_has_vitepress_defaults", () => {
	const site = siteData({ title: "Trail Guide", themeConfig: { nav: [], search: { provider: "local", options: { placeholder: "Sniff" } } } }, "/trails/");
	assert.equal(site.title, "Trail Guide");
	assert.equal(site.lang, "en-US");
	assert.equal(site.base, "/trails/");
	assert.equal(site.appearance, true);
	assert.deepEqual(site.themeConfig.search.options, { placeholder: "Sniff", disableDetailedView: true });
	assert.equal(siteData({ appearance: false }, "/").appearance, false);
});

test("a_configs_functions_are_written_out", () => {
	const read = (source: string) => new Function(`return (${source});`)();
	const made = read(literal({ arrow: (p: { filePath: string }) => `edit/${p.filePath}`, method(p: string) { return `see ${p}`; }, "odd-key": /^\/trails\//, gone: undefined, list: [1, "two"] }));
	assert.equal(made.arrow({ filePath: "cedar.md" }), "edit/cedar.md");
	assert.equal(made.method("bear"), "see bear");
	assert.ok(made["odd-key"].test("/trails/cedar"));
	assert.deepEqual(made.list, [1, "two"]);
	assert.ok(!("gone" in made));
	// A native function has no source to write.
	assert.equal(read(literal({ native: Math.max })).native, undefined);
});

test("a_pages_locale_comes_from_its_folder", () => {
	const locales = { root: {}, es: {}, "pt-br": {}, "https://zh.trail.example": {} };
	assert.equal(localeOf(locales, "es/guide/cedar.md"), "es");
	assert.equal(localeOf(locales, "pt-br/index.md"), "pt-br");
	assert.equal(localeOf(locales, "guide/essentials.md"), "root");
	assert.equal(localeOf({}, "index.md"), "root");
});

test("search_sections_are_a_pages_headings", () => {
	const html = `<h1 id="cedar">Cedar <a class="header-anchor" href="#cedar">​</a></h1><p>Pack <b>water</b></p><h2 id="trailhead">Trailhead</h2><p>Park &amp; walk</p><h3 id="snacks">Snacks</h3><p>Pine Cone Crunch</p><h2 id="summit">Summit</h2><p>Fog</p>`;
	assert.deepEqual(sectionsOf(html, "/guide/cedar.html"), [
		{ id: "/guide/cedar.html#cedar", title: "Cedar", titles: [], text: "Pack water" },
		{ id: "/guide/cedar.html#trailhead", title: "Trailhead", titles: ["Cedar"], text: "Park &amp; walk" },
		{ id: "/guide/cedar.html#snacks", title: "Snacks", titles: ["Cedar", "Trailhead"], text: "Pine Cone Crunch" },
		{ id: "/guide/cedar.html#summit", title: "Summit", titles: ["Cedar"], text: "Fog" },
	]);
	assert.deepEqual(sectionsOf("<p>No headings, no tracks.</p>", "/"), []);
});

test("social_icons_are_in_the_stylesheet", () => {
	const data = { width: 24, height: 24, icons: { github: { body: "<path fill=\"currentColor\" d=\"M1 1\"/>" } } };
	const css = iconStyles(new Set(["github", "bigfoot"]), data);
	assert.ok(css.startsWith(".vpi-social-github{--icon:url(\"data:image/svg+xml,%3Csvg "), css);
	assert.ok(css.includes("viewBox='0 0 24 24'") && css.includes("fill='black'"), css);
	assert.ok(!css.includes("bigfoot"), "an icon Simple Icons doesn't have is left to the theme");
});

test("the_default_themes_code_gets_ssqchs_colors", () => {
	const css = ":root {\n  --hl-keyword: #cf222e;\n  --hl-link: #0a3069;\n}\n@media (prefers-color-scheme: dark) {\n  :root {\n    --hl-keyword: #ff7b72;\n  }\n}\n.hl-keyword { color: var(--hl-keyword); }\n.hl-strong { font-weight: bold; }\n.token.url { color: var(--hl-link); text-decoration: underline; }\n";
	assert.equal(codeColors(css), ".vp-code .hl-keyword{--shiki-light:#cf222e;--shiki-dark:#ff7b72}\n.vp-code .token.url{--shiki-light:#0a3069;--shiki-dark:#0a3069}\n");
});

test("the_stand_in_exports_what_the_default_theme_imports", () => {
	const text = standIn(siteData({}, "/"), "", ".html");
	for (const name of ["useData", "useRoute", "useRouter", "withBase", "onContentUpdated", "getScrollOffset", "dataSymbol", "inBrowser", "Content", "ClientOnly", "defineClientComponent", "defineConfig", "defineLoader"]) assert.match(text, new RegExp(`export const ${name}\\b`), name);
});

test("a_headings_attributes_take_the_configs_delimiters", () => {
	const read = (source: string) => vitepressAttributes(source, ["%{", "}%"]);
	assert.equal(read("## Moss %{#soft-moss}%"), "## Moss {#soft-moss}");
	assert.equal(read("### `a()` %{#a .api}% ###"), "### `a()` {#a .api} ###");
	assert.equal(read("Moss %{#soft}%\n---"), "Moss {#soft}\n---");
	// Plain braces are text there, and only a heading's attributes are read.
	assert.equal(read("## Parks {returns}"), "## Parks &#123;returns}");
	assert.equal(read("Pack %{#water}%"), "Pack %{#water}%");
	assert.equal(read("```md\n## Moss %{#moss}%\n```\n## Fog %{#fog}%"), "```md\n## Moss %{#moss}%\n```\n## Fog {#fog}");
});
