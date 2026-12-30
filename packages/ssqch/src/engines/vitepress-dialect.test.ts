// `dialect: "vitepress"`, from the vuejs.org move: each expected string is what that move's port
// matched in VitePress's own HTML.
import { test } from "node:test";
import assert from "node:assert/strict";
import { renderComponents } from "../components.ts";
import { VITEPRESS_HOOKS, vitepressAfter, vitepressBefore, vitepressHref, vitepressSlug } from "./vitepress-dialect.ts";

test("vitepress_slugs_are_mdit_vues", () => {
	assert.equal(vitepressSlug("What's Vue?"), "what-s-vue");
	assert.equal(vitepressSlug("1. Third level"), "_1-third-level");
	assert.equal(vitepressSlug("Café — “quoted” <tag>"), "cafe-—-quoted-tag");
	assert.equal(vitepressSlug("  --Lots   of  -- space--  "), "lots-of-space");
});

test("vues_parts_of_a_page_are_left_out_and_vue_fences_read", () => {
	const page = "<script setup>\nimport X from './X.vue'\n</script>\n\n# Pines\n\n<style scoped>\n.a {}\n</style>\n<ClientOnly>\n<Map />\n</ClientOnly>\n\n```html\n<script>kept in a fence</script>\n```\n\n```sh-vue\nnpm i {{ 'vue' }}@{{ \"3\" }}\n```\n";
	assert.equal(vitepressBefore(page), "\n# Pines\n\n\n```html\n<script>kept in a fence</script>\n```\n\n```sh\nnpm i vue@3\n```\n");
});

test("vitepress_links_and_urls", () => {
	assert.equal(vitepressHref("./essentials.md#x", true), "./essentials.html#x");
	assert.equal(vitepressHref("essentials.md", false), "./essentials");
	assert.equal(vitepressHref("../api/index.md", true), "./../api/");
	assert.equal(vitepressHref("/guide/intro", true), "/guide/intro.html");
	assert.equal(vitepressHref("/guide/intro", false), "/guide/intro");
	assert.equal(vitepressHref("/logo.svg", true), "/logo.svg");
	assert.equal(vitepressHref("#top", true), "#top");
	const link = VITEPRESS_HOOKS["hooks/link"];
	assert.equal(link({ href: "https://vueschool.io/ä", content: "Vue School" }, { htmlUrls: true }), "<a href=\"https://vueschool.io/%C3%A4\" target=\"_blank\" rel=\"noreferrer\">Vue School</a>");
	assert.equal(link({ href: "/guide/x", title: "X", content: "x" }, { htmlUrls: true }), "<a href=\"/guide/x.html\" title=\"X\">x</a>");
});

test("vitepress_blocks_have_its_markup", () => {
	const o = { htmlUrls: true };
	assert.equal(VITEPRESS_HOOKS["hooks/heading"]({ level: 2, id: "pines", text: "Pines ", content: "<em>Pines</em>" }, o), "<h2 id=\"pines\" tabindex=\"-1\"><em>Pines</em> <a class=\"header-anchor\" href=\"#pines\" aria-label=\"Permalink to “Pines”\">​</a></h2>");
	assert.equal(VITEPRESS_HOOKS["containers/info"]({ args: "", content: "<p>x</p>\n" }, o), "<div class=\"info custom-block\"><p class=\"custom-block-title custom-block-title-default\">INFO</p>\n<p>x</p>\n</div>");
	assert.equal(VITEPRESS_HOOKS["containers/details"]({ args: "", content: "<p>x</p>\n" }, o), "<details class=\"details custom-block\"><summary>Details</summary>\n<p>x</p>\n</details>");
	assert.equal(VITEPRESS_HOOKS["hooks/fence"]({ lang: "vue-html", info: "vue-html [App.vue]", code: "<div>\n</div>\n" }, o), "<div class=\"vp-code-block-title\"><div class=\"vp-code-block-title-bar\"><span class=\"vp-code-block-title-text\" data-title=\"App.vue\">App.vue</span></div><div class=\"language-template vp-adaptive-theme\"><button title=\"Copy Code\" class=\"copy\"></button><span class=\"lang\">template</span><pre class=\"shiki vp-code\" tabindex=\"0\"><code><span class=\"line\">&lt;div&gt;</span>\n<span class=\"line\">&lt;/div&gt;</span></code></pre></div></div>");
	// A highlighted token over a line break is closed and opened again, as Shiki's lines are.
	assert.equal(VITEPRESS_HOOKS["hooks/fence"]({ lang: "js", info: "js", code: "", highlighted: "<span class=\"hl-string\">`a\nb`</span>\n" }, o).includes("<span class=\"line\"><span class=\"hl-string\">`a</span></span>\n<span class=\"line\"><span class=\"hl-string\">b`</span></span>"), true);
});

test("toc_markers_and_comments_after", () => {
	const html = "<p>[[TOC]]</p>\n<!-- note -->\n<h2 id=\"a\" tabindex=\"-1\">A <a class=\"header-anchor\" href=\"#a\">​</a></h2>\n<h3 id=\"b\">B</h3>\n<h2 id=\"c\">C</h2>\n<pre><code>&lt;!-- kept --&gt;<!-- kept --></code></pre>";
	assert.equal(vitepressAfter(html), "<nav class=\"table-of-contents\"><ul><li><a href=\"#a\">A</a><ul><li><a href=\"#b\">B</a></li></ul></li><li><a href=\"#c\">C</a></li></ul></nav>\n\n<h2 id=\"a\" tabindex=\"-1\">A <a class=\"header-anchor\" href=\"#a\">​</a></h2>\n<h3 id=\"b\">B</h3>\n<h2 id=\"c\">C</h2>\n<pre><code>&lt;!-- kept --&gt;<!-- kept --></code></pre>");
});

// The vuejs.org rerun: Vue's compiler closes a self-closing element and drops `v-pre` and listeners.
test("raw_html_is_written_as_vues_compiler_writes_it", () => {
	assert.equal(vitepressAfter("<h2>Props <sup class=\"vt-badge\" data-text=\"3.3+\" /></h2>\n<p><span v-pre>{{ raw }}</span> <button @click=\"go()\" v-on:keyup.enter=\"go\">Go</button></p>\n<p>A<br/>B <img src=\"x.png\" /> <Badge text=\"kept\" /></p>\n<pre><code>&lt;sup /&gt;<b @click=\"x\" /></code></pre>"),
		"<h2>Props <sup class=\"vt-badge\" data-text=\"3.3+\"></sup></h2>\n<p><span>{{ raw }}</span> <button>Go</button></p>\n<p>A<br/>B <img src=\"x.png\" /> <Badge text=\"kept\" /></p>\n<pre><code>&lt;sup /&gt;<b @click=\"x\" /></code></pre>");
});

// 22 of pinia.vuejs.org's pages have `<MasteringPiniaLink` with its attributes on lines of their own.
test("a_components_tag_over_several_lines_is_read_on_one", () => {
	assert.equal(vitepressBefore("Go.\n\n<TrailLink\n  href=\"/cedar\"\n  title=\"a > b\"\n/>\n\nBack.\n"), "Go.\n\n<TrailLink href=\"/cedar\" title=\"a > b\" />\n\nBack.\n");
	assert.equal(vitepressBefore("<Trail\n  :miles=\"4\"\n>\nCedar\n</Trail>\n"), "<Trail :miles=\"4\" >\nCedar\n</Trail>\n");
	// A tag on one line, an element of HTML's, a tag that never ends, and code stay as they are.
	for (const page of ["<TrailLink href=\"/\" />\n", "<div\n  class=\"a\"\n>\n", "<Trail\n\n  a=\"b\"\n/>\n", "```vue\n<Trail\n  a=\"b\"\n/>\n```\n", "    <Trail\n    a=\"b\"\n    />\n"]) assert.equal(vitepressBefore(page), page);
});

test("a_line_break_in_a_components_attribute_stays_in_its_value", () => {
	const page = vitepressBefore("<Trail\n  note=\"Cedar\n  Old Growth\"\n  :stops=\"[\n    'a',\n    'b',\n  ]\"\n/>\n");
	assert.equal(page.trimEnd().split("\n").length, 1);
	let props: unknown;
	renderComponents(page, (_, value) => { props = value.props; return ""; }, {});
	assert.deepEqual(props, { note: "Cedar\n  Old Growth", stops: ["a", "b"] });
});
