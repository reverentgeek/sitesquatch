// From crates/ssqch/tests/plugins.rs: configs that use the built-in plugin modules.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { ssqch, project, read, tempDir, write, FIXTURES } from "../lib/ssqch.js";

const PNG = fs.readFileSync(path.join(FIXTURES, "cli/squatch.png"));

/** `ssqch build --root <root>` plus `args`: `{ ok, log }`. */
function build(root, args = []) {
	return ssqch(["build", "--root", root, ...args]);
}


const CONFIG = `
import { defineConfig } from "ssqch";
import { imagePlugin } from "ssqch/image";
import { rssPlugin, absoluteUrl } from "ssqch/rss";
import { minifyPlugin } from "ssqch/minify";

export default defineConfig(({ env }) => ({
  dirs: { input: "src", output: "dist" },
  templateFormats: ["edge", "md"],
  markdownEngine: "edge",
  filters: { abs: (url) => absoluteUrl(url, "https://example.com/blog/") },
  plugins: [
    // Listed before the image plugin, but minifying still runs after images.
    env === "production" && minifyPlugin(),
    imagePlugin({ formats: ["webp", "auto"], widths: [16, 32], defaultAttributes: { loading: "lazy" }, webpQuality: 80 }),
    rssPlugin(),
  ],
}));
`;

const HERO = `
import { image } from "ssqch/image";
export default async function () {
  const derivatives = await image("src/img/squatch.png", { widths: [24, "auto"], formats: ["webp", "png"] });
  return { formats: Object.keys(derivatives), png: derivatives.png.map((e) => \`\${e.width}x\${e.height} \${e.sourceType} \${e.url.startsWith("/img/")} \${e.size > 0}\`) };
}
`;

const PAGE = "---\ndate: 2026-03-14\n---\n<!-- a comment -->\n<p>\n  <img src=\"/img/squatch.png\" alt=\"Squatch\">\n  <img src=\"/img/squatch.png\" alt=\"Small\" ssqch:widths=\"16\">\n  <img src=\"/img/squatch.png\" alt=\"Plain\" ssqch:ignore>\n</p>\n<p>{{ hero.formats.join(',') }} | {{ hero.png.join(' / ') }}</p>\n<p>{{ abs('#top') }} {{ abs('https://example.com') }} {{ dateToRfc3339(page.date) }}</p>\n";

// Not from a Rust test (the Squatch Snacks rerun, 2026-11-23): an `<img>`'s own `width` and
// `height` are the size it's shown at, so they stay; 0.14.2 replaced them with the largest
// copy's, and a 36-pixel logo with a copy for sharp screens showed at 72. With one of the two,
// the other follows the picture's shape (64 by 32 here).
test("an_img_keeps_its_own_width_and_height", () => {
	const root = project({
		"ssqch.config.js": "import { imagePlugin } from \"ssqch/image\";\nexport default { dirs: { input: \"src\", output: \"dist\" }, plugins: [imagePlugin({ formats: [\"auto\"] })] };\n",
		"src/img/squatch.png": PNG,
		"src/index.html": "<img src=\"/img/squatch.png\" alt=\"Both\" width=\"20\" height=\"12\" ssqch:widths=\"20,40\" sizes=\"20px\">\n<img src=\"/img/squatch.png\" alt=\"Width\" width=\"20\" ssqch:widths=\"20,40\">\n<img src=\"/img/squatch.png\" alt=\"None\" ssqch:widths=\"20,40\">\n",
	});
	const { ok, log } = build(root);
	assert.ok(ok, log);
	const html = read(root, "dist/index.html");
	assert.match(html, /alt="Both" srcset="[^"]+" sizes="20px" width="20" height="12">/);
	assert.match(html, /alt="Width" srcset="[^"]+" sizes="auto" width="20" height="10">/);
	assert.match(html, /alt="None" srcset="[^"]+" sizes="auto" width="40" height="20">/);
});

// Not from a Rust test (the Squatch Snacks rerun, 2026-11-23): the image plugin's files are on
// `leaveNoTrace`'s list, so a picture no page uses any more goes, as a page does. 0.14.2 left a
// removed photo's 15 copies, and the weight budget failed on them.
test("leave_no_trace_removes_images_no_page_uses", () => {
	const root = project({
		"ssqch.config.js": "import { imagePlugin } from \"ssqch/image\";\nexport default { dirs: { input: \"src\", output: \"dist\" }, leaveNoTrace: true, plugins: [imagePlugin({ formats: [\"webp\", \"auto\"], widths: [20] })] };\n",
		"src/img/squatch.png": PNG,
		"src/img/other.png": PNG,
		"src/index.html": "<img src=\"/img/squatch.png\" alt=\"Kept\">\n<img src=\"/img/other.png\" alt=\"Gone\" ssqch:widths=\"16\">\n",
	});
	let r = build(root);
	assert.ok(r.ok, r.log);
	const images = () => fs.readdirSync(path.join(root, "dist/img")).sort();
	assert.equal(images().length, 4, images().join(" "));
	write(root, { "src/index.html": "<img src=\"/img/squatch.png\" alt=\"Kept\">\n" });
	r = build(root);
	assert.ok(r.ok && r.log.includes("Removed  2 stale files, left no trace"), r.log);
	assert.equal(images().length, 2, images().join(" "));
});

test("the_built_in_plugins_work_together", () => {
	const root = project({
		"ssqch.config.js": CONFIG,
		"src/_data/hero.js": HERO,
		"src/img/squatch.png": PNG,
		"src/index.edge": PAGE,
	});
	let { ok, log } = build(root);
	assert.ok(ok, log);
	const html = read(root, "dist/index.html");

	// The image transform ran before minifying, and its markup was minified with the rest.
	assert.ok(!html.includes("a comment") && !html.includes("\n"), html);
	assert.ok(html.includes("<picture><source type=\"image/webp\" srcset=\"/img/"), html);
	assert.ok(html.includes("-16.webp 16w,/img/") && html.includes("-32.webp 32w"), html);
	assert.ok(html.includes("loading=\"lazy\"") && html.includes("width=\"32\" height=\"16\""), html);

	// Per-image attributes: ssqch:widths picks the widths, ssqch:ignore leaves the tag alone.
	assert.ok(html.includes("alt=\"Small\""), html);
	assert.ok(html.includes("<img src=\"/img/squatch.png\" alt=\"Plain\">"), html);
	assert.ok(!html.includes("ssqch:"), `ssqch: attributes are removed from the output: ${html}`);

	// image() in a data file shares the plugin's processor.
	assert.ok(html.includes("webp,png | 24x12 image/png true true / 64x32 image/png true true"), html);

	// RSS plugin filters and the named absoluteUrl export (WHATWG URL rules).
	assert.ok(html.includes("https://example.com/blog/#top https://example.com/ 2026-03-14T00:00:00Z"), html);

	// A line per image encoded. DELIBERATE (0.13.5): a line per page written only with --verbose.
	assert.ok(!log.includes("[ssqch] Writing "), log);
	assert.ok(log.includes("[ssqch] Encoded ./src/img/squatch.png into "), log);
	assert.ok(!log.includes("warn"), log);

	// The summary at the end: every image file is new on the first build, and reused on the next.
	assert.ok(log.includes("Built in ") && log.includes(" (production)\n"), log);
	assert.ok(log.includes("  Pages   1 written from 1 template, "), log);
	assert.ok(log.includes("  Images  8 files from 1 source, ") && log.includes(": 8 encoded, 0 reused"), log);
	assert.ok(log.includes("  Output  dist: 9 files, "), log);
	assert.ok(log.includes("  Time    setup ") && log.includes(", write "), log);
	({ ok, log } = build(root));
	assert.ok(ok, log);
	assert.ok(log.includes(": 0 encoded, 8 reused"), log);
});

test("bad_plugin_options_fail_clearly", () => {
	const cases = [
		[
			"ssqch.config.js",
			"import { imagePlugin } from \"ssqch/image\"; export default { plugins: [imagePlugin({ sharpWebpOptions: { quality: 80 } })] };",
			"plugin \"ssqch/image\": unknown option \"sharpWebpOptions\" (options: formats, widths",
		],
		[
			"src/_data/hero.js",
			"import { image } from \"ssqch/image\"; export default () => image(\"src/img/squatch.png\", { outputDir: \"./public/images\" });",
			// DELIBERATE (0.18.2): image() takes the encoder settings now, and names the plugin's options as the plugin's.
			"image(): unknown option \"outputDir\" (options: widths, formats, name, webpQuality, avifQuality, jpegQuality, avifEffort; outputDir goes on imagePlugin())",
		],
		["src/_data/hero.js", "import { image } from \"ssqch/image\"; export default () => image(\"https://example.com/a.png\");", "image(): remote images aren't supported"],
		["src/_data/hero.js", "import { minify } from \"ssqch/minify\"; export default () => minify(\"<p>\", { useShortDoctype: true });", "minify(): unknown option \"useShortDoctype\""],
		// Nearly right: what it probably meant.
		["src/_data/hero.js", "import { minify } from \"ssqch/minify\"; export default () => minify(\"<p>\", { removeComment: false });", "minify(): unknown option \"removeComment\" (did you mean \"removeComments\"?)"],
		["src/_data/hero.js", "import { image } from \"ssqch/image\"; export default () => image(\"src/img/squatch.png\", { width: [100], formats: [\"webpp\"] });", "image(): unknown option \"width\" (did you mean \"widths\"?)"],
	];
	for (const [file, source, want] of cases) {
		const files = { "src/img/squatch.png": PNG, "src/index.edge": "{{ hero }}" };
		if (file !== "ssqch.config.js") files["ssqch.config.js"] = "export default { dirs: { input: \"src\", output: \"dist\" }, templateFormats: [\"edge\", \"md\"], markdownEngine: \"edge\" };";
		files[file] = source;
		const root = project(files);
		const { ok, log } = build(root);
		assert.ok(!ok, `expected a failure for ${want}`);
		assert.ok(log.includes(want), `wanted: ${want}\n  got: ${log}`);
	}
});

const ASSETS_CONFIG = `
import { assetsPlugin } from "ssqch/assets";
export default {
  dirs: { input: "src", output: "dist" },
  templateFormats: ["edge", "md"],
  markdownEngine: "edge",
  plugins: [assetsPlugin({ files: ["/assets/index.css", "/assets/index.js"] })],
};
`;

const ASSETS_PAGE = "<link rel=\"stylesheet\" href=\"/assets/index.css\"><link rel=\"preload\" href=\"/assets/index.js?v=2\" as=\"script\"><script src=\"/assets/index.js\" defer></script><p>{{ assetUrl('/assets/index.css') }}</p>";

test("assets_are_fingerprinted_in_production_builds", () => {
	// The CSS and JS tools write into the output folder before ssqch runs.
	const root = project({
		"ssqch.config.js": ASSETS_CONFIG,
		"src/index.edge": ASSETS_PAGE,
		"dist/assets/index.css": "body { color: green }",
		"dist/assets/index.js": "console.log('squatch');",
	});
	let { ok, log } = build(root);
	assert.ok(ok, log);
	const html = read(root, "dist/index.html");
	const css = fs.readdirSync(path.join(root, "dist/assets")).find((n) => n.endsWith(".css"));
	assert.ok(css.length === "index.12345678.css".length && css.startsWith("index.") && css !== "index.css", css);
	assert.ok(!fs.existsSync(path.join(root, "dist/assets/index.css")) && !fs.existsSync(path.join(root, "dist/assets/index.js")), "plain files are renamed");
	assert.ok(html.includes(`href="/assets/${css}"`), html);
	assert.ok(html.includes(`<p>/assets/${css}</p>`), `assetUrl() returns the fingerprinted URL: ${html}`);
	assert.ok(html.includes(".js?v=2\"") && !html.includes("\"/assets/index.js"), `every reference to index.js is rewritten, keeping the query: ${html}`);
	assert.ok(log.includes("  Assets  2 fingerprinted (index."), log);

	// A second build without rebuilding the CSS and JS reuses the fingerprinted files.
	({ ok, log } = build(root));
	assert.ok(ok, log);
	assert.equal(read(root, "dist/index.html"), html);
});

// Added in 0.17: a stylesheet's `url()`s (its fonts and background pictures) point at fingerprinted
// copies, made beside the files, which stay for anything else that names them, and a page's
// preload of a font goes to the copy too. The Stump Cafe study's agent hashed its fonts by hand
// (cafe F6).
test("assets_fingerprint_what_a_stylesheet_names", () => {
	const root = project({
		"ssqch.config.js": "import { assetsPlugin } from \"ssqch/assets\";\nexport default { dirs: { input: \"src\", output: \"dist\" }, passthrough: [{ \"src/fonts\": \"assets/fonts\" }], plugins: [assetsPlugin({ files: [\"/assets/index.css\"] })] };\n",
		"src/index.html": "<link rel=\"preload\" href=\"/assets/fonts/lora.woff2\" as=\"font\"><link rel=\"stylesheet\" href=\"/assets/index.css\">",
		"src/fonts/lora.woff2": "pine cone font",
		"dist/img/bg.jpg": "a blurry photo",
		"dist/assets/index.css": "@font-face{src:url(fonts/lora.woff2?v=2) format(\"woff2\")}\nbody{background:url(\"../img/bg.jpg\")}\na{background:url(data:image/png;base64,AA==)}\nb{background:url(https://cdn.example/x.png)}\nc{background:url(gone.png)}\n",
	});
	const { ok, log } = build(root);
	assert.ok(ok, log);
	const fonts = fs.readdirSync(path.join(root, "dist/assets/fonts")).sort();
	assert.equal(fonts.length, 2, fonts.join(", "));
	const [font] = fonts.filter((n) => n !== "lora.woff2");
	assert.ok(/^lora\.[0-9a-f]{8}\.woff2$/.test(font) && fonts.includes("lora.woff2"), fonts.join(", "));
	const bg = fs.readdirSync(path.join(root, "dist/img")).find((n) => n !== "bg.jpg");
	assert.ok(/^bg\.[0-9a-f]{8}\.jpg$/.test(bg), bg);
	const name = fs.readdirSync(path.join(root, "dist/assets")).find((n) => n.endsWith(".css"));
	const css = read(root, `dist/assets/${name}`);
	assert.ok(css.includes(`url(fonts/${font}?v=2)`) && css.includes(`url("../img/${bg}")`), css);
	assert.ok(css.includes("url(data:image/png;base64,AA==)") && css.includes("url(https://cdn.example/x.png)") && css.includes("url(gone.png)"), css);
	assert.ok(read(root, "dist/index.html").includes(`href="/assets/fonts/${font}"`), read(root, "dist/index.html"));
	assert.ok(log.includes(`  Assets  1 fingerprinted (${name}), and 2 files the stylesheets name\n`), log);
});

// The plain font from the last build is still there when the stylesheet is fingerprinted.
// Both the CSS and the plain copy must use this build's last matching source.
test("a_changed_font_renames_its_stylesheet_on_the_first_rebuild", () => {
	const root = project({
		"ssqch.config.js": `import { assetsPlugin } from "ssqch/assets";
export default { dirs: { input: "src", output: "dist" }, passthrough: [{ "src/assets": "assets" }, { "fonts/*.woff2": "assets" }], plugins: [assetsPlugin({ files: ["/assets/site.css"] })] };`,
		"src/index.html": '<link rel="stylesheet" href="/assets/site.css">',
		"src/assets/site.css": "@font-face{src:url(pine.woff2)}",
		"src/assets/pine.woff2": "fallback",
		"fonts/pine.woff2": "cedar",
	});
	const check = (folder, expected) => {
		const r = build(root, ["--output", folder]);
		assert.ok(r.ok, r.log);
		const html = read(root, `${folder}/index.html`);
		const css = read(root, folder + html.match(/href="([^"]+)"/)[1]);
		const font = css.match(/url\((pine\.[a-f0-9]{8}\.woff2)\)/)[1];
		assert.equal(read(root, `${folder}/assets/${font}`), expected);
		assert.equal(read(root, `${folder}/assets/pine.woff2`), expected);
		return html;
	};
	const before = check("dist", "cedar");
	write(root, { "fonts/pine.woff2": "old growth" });
	const after = check("dist", "old growth");
	assert.notEqual(after, before);
	assert.equal(after, check("fresh", "old growth"));
});

test("development_builds_use_the_plain_paths", () => {
	const root = project({
		"ssqch.config.js": ASSETS_CONFIG,
		"src/index.edge": ASSETS_PAGE,
		"dist/assets/index.css": "body { color: green }",
		"dist/assets/index.js": "console.log('squatch');",
	});
	const { ok, log } = build(root, ["--env", "development"]);
	assert.ok(ok, log);
	const html = read(root, "dist/index.html");
	assert.ok(html.includes("href=\"/assets/index.css\"") && html.includes("<p>/assets/index.css</p>"), html);
	assert.ok(fs.existsSync(path.join(root, "dist/assets/index.css")), "nothing is renamed");
	assert.ok(!log.includes("Assets"), log);
});

test("a_missing_asset_fails_a_production_build", () => {
	const root = project({ "ssqch.config.js": ASSETS_CONFIG, "src/index.edge": ASSETS_PAGE, "dist/assets/index.css": "body {}" });
	const { ok, log } = build(root);
	assert.ok(!ok);
	assert.ok(log.includes("index.js doesn't exist; build the CSS and JS before ssqch"), log);
});

const LINKS_CONFIG = `
import { linksPlugin } from "ssqch/links";
export default {
  dirs: { input: "src", output: "dist" },
  templateFormats: ["edge", "md"],
  markdownEngine: "edge",
  plugins: [linksPlugin({ ignore: ["/downloads/"] })],
};
`;

function linksSite(index) {
	return project({
		"ssqch.config.js": LINKS_CONFIG,
		"src/index.edge": index,
		"src/about.edge": "---\npermalink: /about/\n---\n<h2 id=\"team\">Team</h2><h2 id=\"tl%3Bdr\">tl;dr</h2><h2 id=\"café\">Café</h2>",
		"src/feed.xml": "<feed/>",
		"src/_redirects": "/old-post /about/ 301\n/archive/* /about/ 301\n",
	});
}

test("the_link_checker_passes_a_clean_site", () => {
	const root = linksSite(
		"<h1 id=\"top\">Hi</h1><a href=\"/about/\">about</a><a href=\"/about/#team\">team</a><a href=\"/about/#tl%3Bdr\">as written</a><a href=\"/about/#caf%C3%A9\">decoded</a><a href=\"about/\">relative</a><a href=\"#top\">top</a><a href=\"/feed.xml\">feed</a><a href=\"/old-post\">redirected</a><a href=\"/archive/2019/\">archived</a><a href=\"/downloads/missing.zip\">ignored</a><a href=\"https://example.com/nope\">external</a><a href=\"mailto:squatch@example.com\">mail</a>",
	);
	fs.writeFileSync(path.join(root, "src/_redirects"), "/old-post /about/ 301\n/archive/* /about/ 301\n");
	const config = LINKS_CONFIG.replace("  templateFormats: [\"edge\", \"md\"],", "  templateFormats: [\"edge\"],\n  passthrough: [\"src/_redirects\", \"src/feed.xml\"],");
	fs.writeFileSync(path.join(root, "ssqch.config.js"), config);
	const { ok, log } = build(root);
	assert.ok(ok, log);
	assert.ok(log.includes("  Links   "), log);
	assert.ok(log.includes("checked, 0 broken"), log);
});

test("broken_links_fail_a_production_build_and_warn_in_development", () => {
	const root = linksSite("<a href=\"/abuot/\">typo</a><a href=\"/about/#tema\">anchor</a><a href=\"#nowhere\">here</a><img src=\"/img/missing.png\" alt=\"\">");
	let { ok, log } = build(root);
	assert.ok(!ok, log);
	assert.ok(log.includes("4 broken links:"), log);
	assert.ok(log.includes("/ -> /abuot/ (not found; did you mean /about/?)"), log);
	assert.ok(log.includes("/ -> /about/#tema (no id \"tema\" on that page; did you mean #team?)"), log);
	assert.ok(log.includes("/ -> #nowhere (no id \"nowhere\" on this page)"), log);
	assert.ok(log.includes("/ -> /img/missing.png (not found)"), log);

	({ ok, log } = build(root, ["--env", "development"]));
	assert.ok(ok, log);
	assert.ok(log.includes("warn: the trail goes cold on 4 broken links:") && log.includes("checked, 4 broken"), log);
});

function linkedImagesSite(options) {
	const config = `import { imagePlugin } from "ssqch/image";\nexport default { dirs: { input: "src", output: "dist" }, templateFormats: ["edge", "md"], markdownEngine: "edge", plugins: [imagePlugin({ formats: ["webp", "auto"], widths: [16, 48]${options} })] };`;
	const page = "<a href=\"/img/squatch.png\"><img src=\"/img/squatch.png\" width=\"16\" alt=\"Squatch\"></a>\n<a href=\"img/squatch.png\" ssqch:ignore>raw</a>\n<a href=\"/about/\">about</a>\n<a href=\"/img/missing.png\">missing</a>";
	return project({ "ssqch.config.js": config, "src/img/squatch.png": PNG, "src/index.edge": page });
}

test("links_to_images_point_at_a_generated_copy", () => {
	const root = linkedImagesSite("");
	const { ok, log } = build(root);
	assert.ok(ok, log);
	const html = read(root, "dist/index.html");
	const first = html.split("\n")[0];
	// The source is 64 px wide; the largest configured width is 48, so the link gets a 48 px PNG.
	const href = first.split("href=\"")[1].split("\"")[0];
	assert.ok(href.startsWith("/img/") && href.endsWith("-48.png"), first);
	assert.ok(fs.statSync(path.join(root, "dist", href.replace(/^\//, "")), { throwIfNoEntry: false })?.isFile(), `${href} exists`);
	assert.ok(first.includes("<picture>"), `the image inside is still a <picture>: ${first}`);
	assert.ok(html.includes("<a href=\"img/squatch.png\">raw</a>"), `ssqch:ignore keeps the link (and is removed): ${html}`);
	assert.ok(html.includes("<a href=\"/about/\">about</a>"), `links to pages are left alone: ${html}`);
	assert.ok(html.includes("<a href=\"/img/missing.png\">") && log.includes("linked image not found: /img/missing.png"), `${html}\n${log}`);
});

test("linked_images_can_be_turned_off", () => {
	const root = linkedImagesSite(", linkedImages: false");
	const { ok, log } = build(root);
	assert.ok(ok, log);
	assert.ok(read(root, "dist/index.html").startsWith("<a href=\"/img/squatch.png\">"), read(root, "dist/index.html"));
});

/** A PNG of noise (it doesn't compress away, so a third of it ends inside the image data), made without an image library. */
function noisePng(width, height) {
	const chunk = (type, data) => {
		const named = Buffer.concat([Buffer.from(type, "latin1"), data]);
		const out = Buffer.alloc(named.length + 8);
		out.writeUInt32BE(data.length, 0);
		named.copy(out, 4);
		out.writeUInt32BE(zlib.crc32(named) >>> 0, named.length + 4);
		return out;
	};
	const header = Buffer.alloc(13);
	header.writeUInt32BE(width, 0);
	header.writeUInt32BE(height, 4);
	header.set([8, 2, 0, 0, 0], 8);
	// Each row: filter 0, then its pixels.
	const rows = Buffer.alloc(height * (1 + width * 3));
	let s = 76;
	for (let i = 0; i < rows.length; i++) if (i % (1 + width * 3)) rows[i] = (s = (s * 1103515245 + 12345) & 0x7fffffff) >> 23;
	return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", header), chunk("IDAT", zlib.deflateSync(rows)), chunk("IEND", Buffer.alloc(0))]);
}

// An image that can't be decoded is a warning, and the tags that name it stay as they were
// written: no markup points at files that weren't made, and the summary counts what was.
// `imageUrl()` of it is the page's error, with the decoder's words and not an encoder's.
test("an_image_that_cant_be_decoded_is_left_as_written", () => {
	const whole = noisePng(120, 80);
	const root = project({
		"ssqch.config.js": `import { imagePlugin } from "ssqch/image";\nexport default { dirs: { input: "src", output: "dist" }, templateFormats: ["edge", "html"], htmlEngine: "edge", plugins: [imagePlugin({ formats: ["webp"], widths: [60] })] };`,
		"src/pics/t.png": whole.subarray(0, Math.floor(whole.length / 3)),
		"src/pics/ok.png": whole,
		"src/index.html": "<p><img src=\"/pics/t.png\" alt=\"t\"><a href=\"/pics/t.png\">big</a> <img src=\"/pics/ok.png\" alt=\"ok\"></p>\n",
	});
	let { ok, log } = build(root);
	assert.ok(ok, log);
	const html = read(root, "dist/index.html");
	assert.ok(html.startsWith("<p><img src=\"/pics/t.png\" alt=\"t\"><a href=\"/pics/t.png\">big</a> <img "), html);
	assert.ok(log.includes(`warn: decoding `) && log.includes(`pics/t.png: unexpected end of file\n`), log);
	assert.ok(!/vips|\.tmp/.test(log), log);
	assert.ok(log.includes("  Images  1 file from 1 source, ") && log.includes(": 1 encoded, 0 reused"), log);
	assert.equal(fs.readdirSync(path.join(root, "dist/img")).length, 1);

	fs.writeFileSync(path.join(root, "src/meta.edge"), "---\npermalink: /meta/\n---\n<meta property=\"og:image\" content=\"{{ imageUrl('/pics/t.png', { width: 60 }).url }}\">\n");
	({ ok, log } = build(root));
	assert.ok(!ok && log.includes("meta.edge") && log.includes("pics/t.png: unexpected end of file") && !/vips|\.tmp|\.cache/.test(log), log);
});

// DELIBERATE (0.14): `netlify` is `hostFile` (Cloudflare reads `_redirects` too), and with it on,
// `pages` defaults to false, so the tests that check both pages and lines set `pages: true`.
test("sitemap_and_redirects", () => {
	const root = project({
		"ssqch.config.js": `
import { sitemapPlugin } from "ssqch/sitemap";
import { redirectsPlugin } from "ssqch/redirects";
import { linksPlugin } from "ssqch/links";
export default {
  dirs: { input: "src", output: "dist" },
  templateFormats: ["edge", "md", "txt"],
  markdownEngine: "edge",
  plugins: [
    sitemapPlugin({ url: "https://example.com/", exclude: ["/tags/**"] }),
    redirectsPlugin({ hostFile: true, pages: true, redirects: { "/feed/": "/feed.xml", "/elsewhere": "https://other.example/" } }),
    linksPlugin(),
  ],
};
`,
		"src/index.md": "---\ndate: 2024-01-02\n---\nHome, see [the post](/2019/pine/).",
		"src/posts/pine.md": "---\ndate: 2024-03-04\naliases: [/2019/pine/, /pine.html]\n---\nPine",
		"src/secret.md": "---\nsitemap: false\n---\nshh",
		"src/tags/x.md": "tag page",
		"src/404.md": "---\npermalink: /404.html\n---\nnope",
		"src/feed.edge": "---\npermalink: /feed.xml\n---\n<rss/>",
		"src/redirects.txt": "---\npermalink: /_redirects\n---\n/mine  /  302",
	});
	let { ok, log } = build(root);
	assert.ok(ok, log);
	const sitemap = read(root, "dist/sitemap.xml");
	assert.ok(sitemap.includes("<loc>https://example.com/</loc>\n    <lastmod>2024-01-02</lastmod>"), sitemap);
	assert.ok(sitemap.includes("<loc>https://example.com/posts/pine/</loc>\n    <lastmod>2024-03-04</lastmod>"), sitemap);
	for (const leftOut of ["secret", "tags", "404", "feed", "2019"]) {
		assert.ok(!sitemap.includes(leftOut), `${leftOut} in ${sitemap}`);
	}
	const page = read(root, "dist/2019/pine/index.html");
	assert.ok(page.includes("<meta http-equiv=\"refresh\" content=\"0; url=/posts/pine/\">") && page.includes("<link rel=\"canonical\" href=\"/posts/pine/\">"), page);
	assert.ok(read(root, "dist/pine.html").includes("url=/posts/pine/"));
	assert.ok(read(root, "dist/elsewhere/index.html").includes("url=https://other.example/"));
	assert.equal(
		read(root, "dist/_redirects"),
		"/mine  /  302\n/2019/pine/  /posts/pine/  301\n/elsewhere  https://other.example/  301\n/feed/  /feed.xml  301\n/pine.html  /posts/pine/  301\n",
	);
	// A second build doesn't add the lines twice.
	({ ok, log } = build(root));
	assert.ok(ok, log);
	assert.equal(read(root, "dist/_redirects").split("/pine.html").length - 1, 1);

	// An alias that's another page's URL.
	fs.writeFileSync(path.join(root, "src/secret.md"), "---\nsitemap: false\naliases: /posts/pine/\n---\nshh");
	({ ok, log } = build(root));
	assert.ok(!ok && log.includes("./src/secret.md: /posts/pine/ is the URL of src/posts/pine.md"), log);
	fs.writeFileSync(path.join(root, "ssqch.config.js"), "import { sitemapPlugin } from \"ssqch/sitemap\";\nexport default { plugins: [sitemapPlugin({ url: \"example.com\" })] };");
	({ ok, log } = build(root));
	assert.ok(!ok && log.includes("url must be the site's address, like \"https://example.com\""), log);
});

test("assets_get_integrity_hashes", () => {
	const root = project({
		"ssqch.config.js": "import { assetsPlugin } from \"ssqch/assets\";\nexport default { dirs: { input: \"src\", output: \"dist\" }, plugins: [assetsPlugin({ files: [\"/app.css\"], integrity: true })] };",
		"src/index.html": "<link rel=\"stylesheet\" href=\"/app.css\">",
		"dist/app.css": "abc",
	});
	let { ok, log } = build(root);
	assert.ok(ok, log);
	const html = read(root, "dist/index.html");
	assert.ok(html.includes("integrity=\"sha384-ywB1P0WjXou1oD1pmsZQBycsMqsO3tFjGotgWkP/W+2AhgcroefMI1i67KE0yCWn\""), html);
	// Not without fingerprinting (ssqch serve), where a watcher may rewrite the file.
	fs.writeFileSync(path.join(root, "dist/app.css"), "abc");
	({ ok, log } = build(root, ["--env", "development"]));
	assert.ok(ok, log);
	assert.ok(!read(root, "dist/index.html").includes("integrity"));
});

test("sass_compiles_folders_and_files", () => {
	const root = project({
		"ssqch.config.js": "import { sassPlugin } from \"ssqch/sass\";\nimport { linksPlugin } from \"ssqch/links\";\nimport { assetsPlugin } from \"ssqch/assets\";\nexport default { dirs: { input: \"src\", output: \"dist\" }, plugins: [sassPlugin({ files: { \"styles\": \"/css\", \"print.sass\": \"/print.css\" } }), assetsPlugin({ files: [\"/css/app.css\"] }), linksPlugin()] };",
		"styles/app.scss": "@use \"colors\";\nbody { color: colors.$pine; a { color: red; } }\n",
		"styles/_colors.scss": "$pine: #01796f;\n",
		"styles/pages/blog.scss": ".post { margin: 0 auto; }\n",
		"print.sass": "body\n  font-size: 12pt\n",
		"src/index.html": "<link rel=\"stylesheet\" href=\"/css/app.css\"><link rel=\"stylesheet\" href=\"/css/pages/blog.css\"><link rel=\"stylesheet\" href=\"/print.css\">",
	});
	let { ok, log } = build(root);
	assert.ok(ok, log);
	assert.ok(log.includes("Sass    3 files (compressed)"), log);
	assert.ok(log.includes("Links   3 checked, 0 broken"), log);
	// The assets plugin fingerprinted the compiled CSS.
	const html = read(root, "dist/index.html");
	const app = html.split("\"").find((s) => s.startsWith("/css/app.") && s.endsWith(".css"));
	assert.ok(app, html);
	assert.equal(read(root, `dist${app}`), "body{color:#01796f}body a{color:red}");
	assert.equal(read(root, "dist/css/pages/blog.css"), ".post{margin:0 auto}");
	assert.equal(read(root, "dist/print.css"), "body{font-size:12pt}");
	assert.ok(!fs.existsSync(path.join(root, "dist/css/_colors.css")));

	// Expanded in development, and a mistake names the file.
	({ ok, log } = build(root, ["--env", "development"]));
	assert.ok(ok, log);
	assert.ok(read(root, "dist/css/pages/blog.css").includes(".post {\n  margin: 0 auto;\n}"));
	fs.writeFileSync(path.join(root, "styles/pages/blog.scss"), ".post { color: $missing; }");
	({ ok, log } = build(root));
	assert.ok(!ok && log.includes("styles/pages/blog.scss") && log.includes("Undefined variable"), log);
});

test("a_base_goes_in_front_of_urls_from_the_root", () => {
	const root = project({
		"ssqch.config.js": `
import { sitemapPlugin } from "ssqch/sitemap";
import { redirectsPlugin } from "ssqch/redirects";
import { linksPlugin } from "ssqch/links";
import { imagePlugin } from "ssqch/image";
import { sassPlugin } from "ssqch/sass";
export default {
  dirs: { input: "src", output: "dist" },
  templateFormats: ["edge", "md"],
  markdownEngine: "edge",
  base: "/repo/",
  plugins: [
    imagePlugin({ formats: ["webp"], widths: [16] }),
    sassPlugin({ files: { "styles/site.scss": "/site.css" } }),
    sitemapPlugin({ url: "https://you.github.io" }),
    redirectsPlugin(),
    linksPlugin(),
  ],
};
`,
		"styles/site.scss": "body { background: url(/img/squatch.png); }",
		"src/img/squatch.png": PNG,
		"src/_includes/layout.edge": "<html><head><link rel=\"stylesheet\" href=\"/site.css\"></head><body><nav><a href=\"/\">Home</a> <a href=\"/about/#team\">About</a> <a href=\"https://you.github.io/other-project/\">Other</a></nav>{{{ content }}}<script>const feed = \"{{ withBase('/feed.json') }}\";</script><p>{{ page.url }} {{ ssqch.base }}</p></body></html>",
		"src/index.md": "---\nlayout: layout.edge\n---\nSee [about](/about/), [next door](about/) and [the old page](/old/).\n\n![Squatch](/img/squatch.png)\n",
		"src/about.md": "---\nlayout: layout.edge\naliases: /old/\n---\n## Team\n",
	});
	let { ok, log } = build(root);
	assert.ok(ok, log);
	assert.ok(log.includes("0 broken"), log);
	// The output folder is the same with or without a base.
	const home = read(root, "dist/index.html");
	for (const expected of [
		"<link rel=\"stylesheet\" href=\"/repo/site.css\">",
		"<a href=\"/repo/\">Home</a>",
		"<a href=\"/repo/about/#team\">About</a>",
		"<a href=\"/repo/about/\">about</a>",
		"<a href=\"about/\">next door</a>",
		"const feed = \"/repo/feed.json\";",
		"<p>/ /repo</p>",
		"decoding=\"async\" src=\"/repo/img/",
	]) {
		assert.ok(home.includes(expected), `missing ${expected}\nin ${home}`);
	}
	assert.ok(!home.includes("/repo/repo"), home);
	assert.ok(read(root, "dist/site.css").includes("url(/repo/img/squatch.png)"));
	assert.ok(read(root, "dist/sitemap.xml").includes("<loc>https://you.github.io/repo/about/</loc>"));
	const old = read(root, "dist/old/index.html");
	assert.ok(old.includes("url=/repo/about/") && old.includes("location.replace(\"/repo/about/\" + location.hash)"), old);

	// --base wins over the config. A broken link is still caught, and reported as the template has it.
	fs.writeFileSync(path.join(root, "src/about.md"), "---\nlayout: layout.edge\naliases: /old/\n---\n## Team\n\n[gone](/nope/)\n");
	({ ok, log } = build(root, ["--base", "/preview/pr-7"]));
	assert.ok(!ok && log.includes("1 broken link:\n  /about/ -> /nope/ (not found)"), log);
	assert.ok(read(root, "dist/about/index.html").includes("<a href=\"/preview/pr-7/nope/\">gone</a>"));
	({ ok, log } = build(root, ["--base", "preview"]));
	assert.ok(!ok && log.includes("--base: base must be a URL path starting with /"), log);
});

test("a_hook_template_writes_redirect_pages_and_footnotes", () => {
	const root = project({
		"ssqch.config.js": "import { redirectsPlugin } from \"ssqch/redirects\";\nexport default { dirs: { input: \"src\", output: \"dist\" }, templateFormats: [\"edge\", \"md\"], markdownEngine: \"edge\", base: \"/docs\", data: { site: { name: \"Trails\" } }, plugins: [redirectsPlugin()] };",
		"src/_includes/hooks/redirect.liquid": "<!doctype html><title>{{ site.name }}</title><meta http-equiv=\"refresh\" content=\"0; url={{ redirect.to }}\"><p>{{ redirect.from }} is now <a href=\"{{ redirect.to }}\">here</a>.</p>\n",
		"src/_includes/hooks/footnote-ref.edge": "<sup><a href=\"#{{ footnote.label }}\">{{ footnote.label }}</a></sup>",
		"src/_includes/hooks/footnotes.edge": "@each(note in footnotes)\n<div class=\"footnote-definition\" id=\"{{ note.label }}\"><sup>{{ note.label }}</sup>{{{ note.content }}}</div>\n@end",
		"src/pine.md": "---\naliases: /old-pine/\n---\nPines[^1] are tall.\n\n[^1]: Mostly.\n",
	});
	const { ok, log } = build(root);
	assert.ok(ok, log);
	assert.equal(read(root, "dist/old-pine/index.html"), "<!doctype html><title>Trails</title><meta http-equiv=\"refresh\" content=\"0; url=/docs/pine/\"><p>/old-pine/ is now <a href=\"/docs/pine/\">here</a>.</p>\n");
	const page = read(root, "dist/pine/index.html");
	assert.ok(page.includes("<p>Pines<sup><a href=\"#1\">1</a></sup> are tall.</p>"), page);
	assert.ok(page.includes("<div class=\"footnote-definition\" id=\"1\"><sup>1</sup><p>Mostly.</p>\n</div>"), page);
});

const mtime = (root, file) => fs.statSync(path.join(root, file)).mtimeMs;

test("image_takes_a_name_for_its_files", () => {
	const root = project({
		"ssqch.config.js": "export default { dirs: { input: \"src\", output: \"dist\" }, templateFormats: [\"edge\", \"md\"], markdownEngine: \"edge\" };",
		"src/img/squatch.png": PNG,
		"src/_data/logos.js": `import { image } from "ssqch/image";
const named = await image("src/img/squatch.png", { widths: [16, 24], formats: ["webp", "png"], name: "/assets/sponsors/acme" });
const inside = await image("src/img/squatch.png", { widths: [16], formats: ["webp"], name: "cards/pine" });
let bad;
try { await image("src/img/squatch.png", { name: "../up" }); } catch (e) { bad = e.message; }
export default { urls: [...named.webp, ...named.png, ...inside.webp].map((e) => e.url).join(" "), bad };
`,
		"src/index.edge": "{{ logos.urls }}|{{ logos.bad }}",
	});
	let { ok, log } = build(root);
	assert.ok(ok, log);
	assert.equal(
		read(root, "dist/index.html"),
		"/assets/sponsors/acme-16.webp /assets/sponsors/acme-24.webp /assets/sponsors/acme-16.png /assets/sponsors/acme-24.png /img/cards/pine-16.webp|image(): image name &quot;../up&quot; must be a URL path without the width and extension, like &quot;/assets/sponsors/acme&quot;",
	);
	for (const file of ["dist/assets/sponsors/acme-16.webp", "dist/assets/sponsors/acme-24.png", "dist/img/cards/pine-16.webp"]) {
		assert.ok(fs.existsSync(path.join(root, file)), `${file} is missing`);
	}
	// DELIBERATE: named images have stable URLs and reuse their cache by contents. Touching the
	// source, as a fresh checkout does, leaves the output alone.
	const before = mtime(root, "dist/assets/sponsors/acme-16.webp");
	({ ok, log } = build(root));
	assert.ok(ok, log);
	assert.equal(mtime(root, "dist/assets/sponsors/acme-16.webp"), before, "an unchanged source was encoded again");
	const newer = new Date(Math.ceil(before) + 2000);
	fs.utimesSync(path.join(root, "src/img/squatch.png"), newer, newer);
	({ ok, log } = build(root));
	assert.ok(ok, log);
	assert.equal(mtime(root, "dist/assets/sponsors/acme-16.webp"), before, "the same bytes were encoded again");
});

// DELIBERATE (0.18.2): image() took no encoder settings ("encoder settings go on imagePlugin()"), so
// a background under a dark wash lowered every picture's JPEG quality (the Stump Cafe, F3). A call's
// own numbers name its files, as the plugin's do: the site's numbers share the site's files.
test("image_takes_encoder_settings_of_its_own", () => {
	const root = project({
		"ssqch.config.js": "export default { dirs: { input: \"src\", output: \"dist\" }, templateFormats: [\"edge\"] };",
		"src/img/squatch.png": PNG,
		"src/_data/pics.js": `import { image } from "ssqch/image";
const o = { widths: [16], formats: ["jpeg"] };
const site = (await image("src/img/squatch.png", o)).jpeg[0];
const own = (await image("src/img/squatch.png", { ...o, jpegQuality: 20 })).jpeg[0];
const same = (await image("src/img/squatch.png", { ...o, jpegQuality: 89 })).jpeg[0];
const fails = async (options) => { try { await image("src/img/squatch.png", options); } catch (e) { return e.message; } };
export default { site: site.url, own: own.url, same: same.url, range: await fails({ jpegQuality: 0 }), effort: await fails({ avifEffort: 2.5 }), unknown: await fails({ jpgQuality: 50 }) };
`,
		"src/index.edge": "{{{ JSON.stringify(pics) }}}",
	});
	const { ok, log } = build(root);
	assert.ok(ok, log);
	const pics = JSON.parse(read(root, "dist/index.html"));
	assert.equal(pics.same, pics.site, "the site's own numbers share the site's files");
	assert.notEqual(pics.own, pics.site, "a quality of its own has a name of its own");
	assert.notDeepEqual(fs.readFileSync(path.join(root, "dist", pics.own)), fs.readFileSync(path.join(root, "dist", pics.site)), "jpegQuality: 20 encoded the same bytes");
	assert.equal(pics.range, "image(): jpegQuality must be a whole number from 1 to 100 (sharp's quality), got 0");
	assert.equal(pics.effort, "image(): avifEffort must be a whole number from 0 to 9 (0 is fastest, 9 makes the smallest files), got 2.5");
	assert.equal(pics.unknown, "image(): unknown option \"jpgQuality\" (did you mean \"jpegQuality\"?) (options: widths, formats, name, webpQuality, avifQuality, jpegQuality, avifEffort)");
});

// DELIBERATE (0.16.3): a copied SVG's `size` was 0 on a first build, its copy still on its way, and
// `imagePlugin({ widths: ["auto"] })` was refused where `image()` takes it.
test("image_gives_a_copied_files_size_on_a_first_build_and_takes_auto_widths", () => {
	const svg = "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"8\" height=\"8\"><rect width=\"8\" height=\"8\"/></svg>\n";
	const root = project({
		"ssqch.config.js": "import { imagePlugin } from \"ssqch/image\";\nexport default { dirs: { input: \"src\", output: \"dist\" }, templateFormats: [\"edge\", \"html\"], plugins: [imagePlugin({ widths: [\"auto\"], formats: [\"auto\"] })] };\n",
		"src/img/pine.svg": svg,
		"src/img/squatch.png": PNG,
		"src/_data/logo.js": "import { image } from \"ssqch/image\";\nexport default (await image(\"src/img/pine.svg\", { formats: [\"auto\"] })).svg[0].size;\n",
		"src/index.edge": "{{ logo }}<img src=\"/img/squatch.png\" alt=\"\">",
	});
	const { ok, log } = build(root);
	assert.ok(ok, log);
	assert.ok(read(root, "dist/index.html").startsWith(`${svg.length}<`), read(root, "dist/index.html"));
});

// What's outside `<img>` gets published copies: `imageUrl()` for metadata, `feedHtml()` for a
// feed's content, `image()`'s `auto` key, and `ssqch:preload` for the banner.
test("images_outside_img_tags_point_at_generated_copies", () => {
	const root = project({
		"ssqch.config.js": `import { imagePlugin } from "ssqch/image";
import { rssPlugin } from "ssqch/rss";
export default { dirs: { input: "src", output: "dist" }, templateFormats: ["edge", "md"], markdownEngine: "edge",
  plugins: [rssPlugin(), imagePlugin({ formats: ["webp", "auto"], widths: [16, 32], defaultAttributes: { loading: "lazy", sizes: "auto" } })] };`,
		"src/img/squatch.png": PNG,
		"src/posts/hike/map.png": PNG,
		"src/_data/logo.js": `import { image, imageUrl } from "ssqch/image";
const d = await image("src/img/squatch.png", { formats: ["auto"], widths: [20] });
export default { keys: Object.keys(d).join(","), same: d.auto[0].url === d.png[0].url, url: imageUrl("/img/squatch.png", { width: 10, format: "webp" }).url };
`,
		"src/posts/hike/index.md": "---\ntags: posts\n---\n<img src=\"./map.png\" alt=\"Map\" loading=\"lazy\" ssqch:widths=\"16\"> <a href=\"/img/squatch.png\">big</a> <img src=\"/img/squatch.png\" width=\"20\" alt=\"Small\"> <picture><source media=\"(max-width: 40rem)\" srcset=\"./map.png\"><img src=\"/img/squatch.png\" alt=\"Cropped\"></picture>\n",
		"src/feed.edge": "---\npermalink: feed.xml\n---\n@each(post in collections.posts)\n<content>{{ feedHtml(post.templateContent, \"https://example.com\" + post.url) }}</content>\n@end\n",
		"src/index.edge": "<html><head><meta property=\"og:image\" content=\"{{ imageUrl('/img/squatch.png', { width: 1200 }).url }}\"><link rel=\"stylesheet\" href=\"/s.css\"></head><body><img src=\"/img/squatch.png\" alt=\"Banner\" ssqch:preload sizes=\"auto, 50vw\"><p>{{ logo.keys }} {{ logo.same }} {{ logo.url }} {{ JSON.stringify(imageUrl('https://cdn.example.com/a.png')) }}</p></body></html>",
		"src/bad.edge": "---\npermalink: false\n---\n",
	});
	let { ok, log } = build(root);
	assert.ok(ok, log);
	const html = read(root, "dist/index.html");
	// The source is 64 px wide, so the 1200 px copy is the original's width, as a PNG.
	const og = html.split("og:image\" content=\"")[1].split("\"")[0];
	assert.ok(og.startsWith("/img/") && og.endsWith("-64.png") && fs.existsSync(path.join(root, "dist", og.replace(/^\//, ""))), html);
	assert.ok(html.includes("<p>png,auto true /img/") && html.includes("-10.webp {&quot;url&quot;:&quot;https://cdn.example.com/a.png&quot;}</p>"), html);
	// The preload goes before the stylesheet, for the first format, without `auto` in its sizes;
	// the image loads eagerly with a high priority.
	const preload = html.indexOf("<link rel=\"preload\" as=\"image\" type=\"image/webp\" fetchpriority=\"high\" imagesrcset=\"/img/");
	assert.notEqual(preload, -1, html);
	assert.ok(preload < html.indexOf("<link rel=\"stylesheet\""), html);
	assert.ok(html.includes("-32.webp 32w\" imagesizes=\"50vw\">"), html);
	const banner = html.split("alt=\"Banner\"")[0].split("<img").pop() + html.split("alt=\"Banner\"")[1].slice(0, 80);
	assert.ok(!banner.includes("lazy") && banner.includes("fetchpriority=\"high\"") && !banner.includes("ssqch:"), banner);

	const feed = read(root, "dist/feed.xml");
	// One absolute URL per image (the page's own width when it has one), no srcset or lazy loading,
	// and a link to an image goes to its published copy.
	// A picture of the author's keeps only its `<img>`: its `<source srcset>` pointed at the
	// original, which isn't published under that name (0.14.1).
	assert.ok(!feed.includes("srcset") && !feed.includes("loading") && !feed.includes("ssqch:") && !feed.includes("source"), feed);
	assert.ok(/&lt;picture&gt;&lt;img src=&quot;https:\/\/example\.com\/img\/[^&]+-64\.png&quot; alt=&quot;Cropped&quot;&gt;&lt;\/picture&gt;/.test(feed), feed);
	assert.ok(feed.includes("&lt;img src=&quot;https://example.com/img/") && feed.includes("-64.png&quot; alt=&quot;Map&quot;&gt;"), feed);
	assert.ok(feed.includes("-20.png&quot; width=&quot;20&quot; alt=&quot;Small&quot;&gt;"), feed);
	assert.ok(feed.includes("&lt;a href=&quot;https://example.com/img/") && !feed.includes("/img/squatch.png"), feed);

	// Mistakes are named.
	fs.writeFileSync(path.join(root, "src/bad.edge"), "---\npermalink: /bad/\n---\n{{ imageUrl('/img/nope.png').url }}");
	({ ok, log } = build(root));
	assert.ok(!ok && log.includes("imageUrl(): image not found: /img/nope.png (looked for ./src/img/nope.png)") && !log.includes("imageUrl(): imageUrl()"), log);
	// Added in 0.14.1: each given the other's kind of path names the one it meant (Squatch Snacks, D5).
	fs.writeFileSync(path.join(root, "src/bad.edge"), "---\npermalink: /bad/\n---\n{{ imageUrl('src/img/squatch.png').url }}");
	({ ok, log } = build(root));
	assert.ok(!ok && log.includes("imageUrl(): image not found: src/img/squatch.png (looked for ./src/src/img/squatch.png; imageUrl() takes a path from the site's root: \"/img/squatch.png\")"), log);
	fs.writeFileSync(path.join(root, "src/bad.edge"), "---\npermalink: false\n---\n");
	fs.writeFileSync(path.join(root, "src/_data/hero.js"), "import { image } from \"ssqch/image\";\nexport default await image(\"/img/squatch.png\");\n");
	({ ok, log } = build(root));
	assert.ok(!ok && log.includes("that's a path from the site's root, which imageUrl() takes: image() takes one from the project, \"src/img/squatch.png\")"), log);
	fs.rmSync(path.join(root, "src/_data/hero.js"));
	fs.writeFileSync(path.join(root, "src/bad.edge"), "---\npermalink: /bad/\n---\n{{ imageUrl('/img/squatch.png', { size: 3 }).url }}");
	({ ok, log } = build(root));
	assert.ok(!ok && log.includes("imageUrl(): unknown option \"size\" (options: width, format)"), log);
});

// Images are encoded into `.cache/ssqch/img` and linked into the output, so the output folder
// can go without encoding anything again, and an output from before the cache is kept.
test("images_are_kept_in_the_cache_outside_the_output", () => {
	const config = `import { imagePlugin } from "ssqch/image";
export default { dirs: { input: "src", output: "dist" }, templateFormats: ["edge"], plugins: [imagePlugin({ formats: ["webp", "auto"], widths: [16, 32], prune: true })] };`;
	const root = project({ "ssqch.config.js": config, "src/img/squatch.png": PNG, "src/index.edge": "<img src=\"/img/squatch.png\" alt=\"\">" });
	let { ok, log } = build(root);
	assert.ok(ok, log);
	assert.ok(log.includes("4 files from 1 source") && log.includes("4 encoded, 0 reused"), log);
	const cached = fs.readdirSync(path.join(root, ".cache/ssqch/img"));
	assert.equal(cached.length, 4, JSON.stringify(cached));

	fs.rmSync(path.join(root, "dist"), { recursive: true });
	({ ok, log } = build(root));
	assert.ok(ok, log);
	assert.ok(log.includes("0 encoded, 4 reused"), log);
	for (const name of cached) {
		assert.ok(fs.statSync(path.join(root, "dist/img", name), { throwIfNoEntry: false })?.isFile(), `${name} is in the output`);
	}

	// An output from before the cache (or a deploy that only kept dist/img): its files are taken in.
	fs.rmSync(path.join(root, ".cache"), { recursive: true });
	({ ok, log } = build(root));
	assert.ok(ok, log);
	assert.ok(log.includes("0 encoded, 4 reused"), log);
	assert.equal(fs.readdirSync(path.join(root, ".cache/ssqch/img")).length, 4);

	// `prune` cleans the cache too.
	fs.writeFileSync(path.join(root, "src/index.edge"), "<img src=\"/img/squatch.png\" alt=\"\" ssqch:widths=\"16\">");
	({ ok, log } = build(root));
	assert.ok(ok, log);
	assert.equal(fs.readdirSync(path.join(root, ".cache/ssqch/img")).length, 2);
	assert.equal(fs.readdirSync(path.join(root, "dist/img")).length, 2);
});

// 0.8's quality options are sharp's own numbers (CHANGELOG.md, "Breaking"), and `avifEffort`
// replaces 0.7's `avifSpeed`. The defaults are 0.7's converted, so setting them changes nothing,
// names included.
test("image_quality_options_are_sharps_numbers", () => {
	const config = (options) => `import { imagePlugin } from "ssqch/image";
export default { dirs: { input: "src", output: "dist" }, templateFormats: ["edge"], plugins: [imagePlugin({ formats: ["avif", "webp", "jpeg"], widths: [16]${options} })] };`;
	const root = project({ "ssqch.config.js": config(""), "src/img/squatch.png": PNG, "src/index.edge": "<img src=\"/img/squatch.png\" alt=\"\">" });
	let { ok, log } = build(root);
	assert.ok(ok, log);
	const defaults = read(root, "dist/index.html");
	fs.writeFileSync(path.join(root, "ssqch.config.js"), config(", webpQuality: 75, avifQuality: 41, avifEffort: 2, jpegQuality: 89"));
	({ ok, log } = build(root));
	assert.ok(ok && log.includes("0 encoded, 3 reused"), log);
	assert.equal(read(root, "dist/index.html"), defaults, "the defaults, written out, are the same files");
	for (const [options, want] of [
		[", avifSpeed: 4", "plugin \"ssqch/image\": avifSpeed is 0.7's option: ssqch 0.8 has avifEffort, sharp's AVIF effort from 0 (fastest) to 9 (smallest files). 0.7's speed 8 is effort 2 (the default) and speed 4 is effort 3"],
		[", avifQuality: 60.5", "plugin \"ssqch/image\": avifQuality must be a whole number from 1 to 100 (sharp's quality), got 60.5"],
		[", avifEffort: 10", "plugin \"ssqch/image\": avifEffort must be a whole number from 0 to 9 (0 is fastest, 9 makes the smallest files), got 10"],
	]) {
		fs.writeFileSync(path.join(root, "ssqch.config.js"), config(options));
		({ ok, log } = build(root));
		assert.ok(!ok && log.includes(want), `wanted: ${want}\n  got: ${log}`);
	}
});

// The link checker reads URLs outside HTML attributes: a feed's escaped HTML, `<meta>` values,
// JSON-LD and `imagesrcset`, and absolute links on the site's own address.
test("the_link_checker_reads_feeds_meta_and_json_ld", () => {
	const root = project({
		"ssqch.config.js": `import { linksPlugin } from "ssqch/links";
export default { dirs: { input: "src", output: "dist" }, templateFormats: ["edge"], passthrough: ["src/content"], plugins: [linksPlugin({ url: "https://example.com" })] };`,
		"src/content/logo.png": PNG,
		"src/about.edge": "---\npermalink: /about/\n---\n<p>About</p>",
		"src/index.edge": `<head><meta property="og:image" content="https://example.com/content/missing.png"><meta property="og:url" content="https://example.com/"><meta name="twitter:image" content="/content/logo.png"><meta name="description" content="/not/a/link"><link rel="preload" as="image" imagesrcset="/img/gone-300.webp 300w"><script type="application/ld+json">{"@context":"https://schema.org","@id":"https://example.com/#org","logo":{"url":"https://example.com/content/images/logo.png"},"url":"https://example.com/about/"}</script></head><a href="http://example.com/wp-content/talk.pdf">old</a><a href="https://other.example/x">elsewhere</a>`,
		"src/feed.edge": "---\npermalink: feed.xml\n---\n<feed><link href=\"https://example.com/feed.xml\" rel=\"self\"/><entry><id>https://example.com/about/</id><content type=\"html\">{{ '<p><img src=\"https://example.com/content/images/a.png\"><a href=\"/about/\">a</a></p>' }}</content></entry></feed>",
	});
	let { ok, log } = build(root);
	assert.ok(!ok, log);
	assert.ok(log.includes("5 broken links:"), log);
	for (const line of [
		"/ -> https://example.com/content/missing.png (not found)",
		"/ -> https://example.com/content/images/logo.png (not found)",
		"/ -> /img/gone-300.webp (not found)",
		"/ -> http://example.com/wp-content/talk.pdf (not found)",
		"/feed.xml -> https://example.com/content/images/a.png (not found)",
	]) {
		assert.ok(log.includes(line), `${line}: ${log}`);
	}

	// Without `url`, the sitemap's address is the site's.
	fs.writeFileSync(path.join(root, "ssqch.config.js"), `import { linksPlugin } from "ssqch/links";
import { sitemapPlugin } from "ssqch/sitemap";
export default { dirs: { input: "src", output: "dist" }, templateFormats: ["edge"], passthrough: ["src/content"], plugins: [sitemapPlugin({ url: "https://example.com" }), linksPlugin()] };`);
	({ ok, log } = build(root));
	assert.ok(!ok && log.includes("5 broken links:"), log);
});

// A path in a feed entry's code is an example, as it is on a page: 0.14.0's own changelog feed
// failed the build on `<code>/snacks/*</code>`. A link in a `<pre>` is still a link.
test("the_link_checker_skips_paths_in_a_feeds_code", () => {
	const root = project({
		"ssqch.config.js": `import { linksPlugin } from "ssqch/links";
export default { dirs: { input: "src", output: "dist" }, templateFormats: ["edge"], plugins: [linksPlugin()] };`,
		"src/index.edge": "<p>Home</p>",
		"src/feed.edge": "---\npermalink: feed.xml\n---\n<feed><entry><id>/</id><content type=\"html\">{{ '<p>A pattern (<code>/snacks/*</code>) and <kbd>/help</kbd>.</p><pre><code>/etc/pine-cones</code></pre><pre><a href=\"/gone/\">gone</a></pre>' }}</content></entry></feed>",
	});
	const { ok, log } = build(root);
	assert.ok(!ok, log);
	assert.ok(log.includes("/feed.xml -> /gone/ (not found)"), log);
	for (const path of ["/snacks/*", "/help", "/etc/pine-cones"]) assert.ok(!log.includes(`-> ${path} `), `${path}: ${log}`);
});

// A listed asset can be a passthrough copy, and imports in inline module scripts are rewritten.
test("assets_rewrite_inline_module_imports_of_passthrough_files", () => {
	const root = project({
		"ssqch.config.js": `import { assetsPlugin } from "ssqch/assets";
export default { dirs: { input: "src", output: "dist" }, templateFormats: ["edge"], passthrough: [{ "js/pco.js": "assets/pco.js" }], plugins: [assetsPlugin({ files: ["/assets/pco.js"] })] };`,
		"js/pco.js": "export function setup() {}",
		"src/index.edge": "<script type=\"module\">\n import { setup } from \"/assets/pco.js\";\nsetup();\n</script>",
	});
	let { ok, log } = build(root);
	assert.ok(ok, log);
	const html = read(root, "dist/index.html");
	const hashed = html.split("from \"")[1].split("\"")[0];
	assert.ok(hashed.startsWith("/assets/pco.") && hashed.endsWith(".js") && hashed.length === "/assets/pco.12345678.js".length, html);
	assert.ok(fs.existsSync(path.join(root, "dist", hashed.replace(/^\//, ""))), hashed);
	// DELIBERATE (0.10): the passthrough copy is renamed, not copied twice. The copy step put the
	// plain file back beside the fingerprinted one, which nothing links to.
	assert.ok(!fs.existsSync(path.join(root, "dist/assets/pco.js")), "the plain passthrough copy is left in the output");
	// Built again, the passthrough copy and the fingerprinted one agree.
	fs.writeFileSync(path.join(root, "js/pco.js"), "export function setup() { return 1; }");
	({ ok, log } = build(root));
	assert.ok(ok, log);
	assert.ok(!read(root, "dist/index.html").includes(hashed), "a changed file gets a new name");
	assert.deepEqual(fs.readdirSync(path.join(root, "dist/assets")).length, 1, "one fingerprinted copy, and no plain one");

	// In development, the plain path, with no warning about a tool that hasn't written it.
	fs.rmSync(path.join(root, "dist"), { recursive: true });
	({ ok, log } = build(root, ["--env", "development"]));
	assert.ok(ok && !log.includes("isn't in the output"), log);
	assert.ok(read(root, "dist/index.html").includes("from \"/assets/pco.js\""));
});

// Not from a Rust test: the plugins and `base` find URLs where 0.7's lol_html found them, which is
// where browsers do, in HTML that's written oddly.
test("urls_in_odd_html_are_found_where_browsers_find_them", () => {
	const root = project({
		"ssqch.config.js": `import { linksPlugin } from "ssqch/links";
import { imagePlugin } from "ssqch/image";
export default { dirs: { input: "src", output: "dist" }, templateFormats: ["html"], base: "/repo/", plugins: [imagePlugin({ formats: ["webp"], widths: [16] }), linksPlugin({ fail: false })] };`,
		"src/img/squatch.png": PNG,
		"src/index.html": `<!doctype html><html><head><title>Probe</title></head><body>
<iframe src="https://www.youtube.com/embed/abc" />
<p><img src="/img/squatch.png" alt="Pine"> <a href="/next/">Next</a></p>
</iframe>
<p><img src="/img/squatch.png" alt="After"> <a href="/">Home</a></p>
<svg><title><a href="/b6/">x</a></title><style>.a{fill:url(/grad.svg#g)}</style></svg>
<!--><a href="/b3/">x</a><!-- -->
<script><!--<script></script><a href="/in-script/"></script>--><a href="/after-script/">after</a>
<p></p data-x="><a href='/in-end-tag/'>"><a href="/after-end-tag/">e</a>
<textarea/><a href="/in-textarea/"></textarea>
</body></html>
`,
	});
	const { ok, log } = build(root);
	assert.ok(ok, log);
	const html = read(root, "dist/index.html");
	for (const expected of [
		// A self-closed <iframe /> holds text to its end tag: HTML ignores the slash.
		"<p><img src=\"/img/squatch.png\" alt=\"Pine\"> <a href=\"/next/\">Next</a></p>",
		"alt=\"After\" width=\"16\" height=\"8\"> <a href=\"/repo/\">Home</a>",
		// In SVG, <title> holds markup, and <style> is still a style.
		"<svg><title><a href=\"/repo/b6/\">x</a></title><style>.a{fill:url(/repo/grad.svg#g)}</style></svg>",
		// <!--> is a whole comment.
		"<!--><a href=\"/repo/b3/\">x</a><!-- -->",
		// <!--<script> in a script starts a part that the next </script> doesn't end.
		"<a href=\"/in-script/\"></script>--><a href=\"/repo/after-script/\">after</a>",
		// A > in an end tag's quoted attribute doesn't end the tag.
		"<a href='/in-end-tag/'>\"><a href=\"/repo/after-end-tag/\">e</a>",
		"<textarea/><a href=\"/in-textarea/\"></textarea>",
	]) {
		assert.ok(html.includes(expected), `missing ${expected}\nin ${html}`);
	}
	assert.ok(log.includes("4 broken links:\n  / -> /after-end-tag/ (not found)\n  / -> /after-script/ (not found)\n  / -> /b3/ (not found)\n  / -> /b6/ (not found)"), log);
	assert.ok(log.includes("Links   7 checked, 4 broken"), log);
});

// DELIBERATE (0.10): under a `base`, the `_redirects` lines have it on both URLs, as a host
// matches the request's whole path (they had neither, so no old URL was redirected), and the link
// checker reads them with the base off, as it reads links.
test("redirects_under_a_base", () => {
	const root = project({
		"ssqch.config.js": `import { redirectsPlugin } from "ssqch/redirects";
import { linksPlugin } from "ssqch/links";
export default { dirs: { input: "src", output: "dist" }, templateFormats: ["md"], base: "/repo/", plugins: [redirectsPlugin({ hostFile: true, redirects: { "/elsewhere": "https://other.example/" } }), linksPlugin()] };`,
		"src/index.md": "See [the old post](/old/).",
		"src/posts/pine.md": "---\naliases: [/old/]\n---\nPine",
	});
	const { ok, log } = build(root);
	assert.ok(ok, log);
	assert.equal(read(root, "dist/_redirects"), "/repo/elsewhere  https://other.example/  301\n/repo/old/  /repo/posts/pine/  301\n");
	assert.ok(read(root, "dist/index.html").includes("href=\"/repo/old/\""));
});

// Not from a Rust test (the Squatch Snacks rerun, 2026-11-23): under a path, a miss needs the
// site's own catch-all to its 404 page, after every other line (a host takes the first match),
// and the site's own `_redirects` template comes first. `notFound` writes it last.
test("redirects_not_found_is_the_last_line", () => {
	const config = (options) => `import { redirectsPlugin } from "ssqch/redirects";
import { linksPlugin } from "ssqch/links";
export default { dirs: { input: "src", output: "dist" }, templateFormats: ["md", "html"], base: "/repo/", plugins: [redirectsPlugin(${options}), linksPlugin()] };`;
	const files = {
		"src/index.md": "See [the old post](/old/) and [the map](/go/map).",
		"src/404.md": "Lost",
		"src/posts/pine.md": "---\naliases: [/old/]\n---\nPine",
		"src/_redirects.html": "---\npermalink: /_redirects\n---\n{{ \"/go/map\" | withBase }}  {{ \"/posts/pine/\" | withBase }}  302\n",
	};
	const root = project({ "ssqch.config.js": config("{ hostFile: true, notFound: \"/404.html\" }"), ...files });
	const { ok, log } = build(root);
	assert.ok(ok, log);
	assert.equal(read(root, "dist/_redirects"), "/repo/go/map  /repo/posts/pine/  302\n/repo/old/  /repo/posts/pine/  301\n/repo/*  /repo/404.html  404\n");
	const refused = build(project({ "ssqch.config.js": config("{ notFound: \"/404.html\" }"), ...files }));
	assert.ok(!refused.ok && refused.log.includes("notFound is a line in _redirects: set hostFile: true too"), refused.log);
});

// Not from a Rust test: an alias YAML reads as a date is the path it looks like.
test("aliases_that_look_like_dates_are_paths", () => {
	const root = project({
		"ssqch.config.js": `import { redirectsPlugin } from "ssqch/redirects";
export default { dirs: { input: "src", output: "dist" }, templateFormats: ["md"], plugins: [redirectsPlugin({ hostFile: true, pages: true })] };`,
		"src/a.md": "---\naliases: 2024-01-01\n---\nA\n",
		"src/b.md": "---\naliases: [2019-05-15, /old/]\n---\nB\n",
	});
	const { ok, log } = build(root);
	assert.ok(ok, log);
	assert.equal(read(root, "dist/_redirects"), "/2019-05-15  /b/  301\n/2024-01-01  /a/  301\n/old/  /b/  301\n");
	assert.ok(read(root, "dist/2024-01-01/index.html").includes("url=/a/"));
	assert.ok(read(root, "dist/2019-05-15/index.html").includes("url=/b/"));
});

// Squatch Snacks (Seam1): a host takes the first `_redirects` line that matches, and the lines were
// sorted together, so `/snacks/*` came before `/snacks/pine-cone-crunch/` and took its address.
// DELIBERATE (0.14): an old URL with a `*` or a `:name` is a pattern. Its line comes after the
// exact addresses, the one with the most fixed in front first, and it gets no page (it was written
// at `snacks/*/index.html`, which answers nobody and isn't a file name Windows takes). A colon
// inside a segment is part of a name (tried without pages: Windows has no file of that name).
test("redirect_patterns_come_after_the_exact_addresses", () => {
	const config = (options) => `import { redirectsPlugin } from "ssqch/redirects";
import { linksPlugin } from "ssqch/links";
export default { dirs: { input: "src", output: "dist" }, templateFormats: ["md"], plugins: [redirectsPlugin(${options}), linksPlugin()] };`;
	const redirects = "{ \"/snacks/*\": \"/provisions/:splat\", \"/snacks/2019/*\": \"/provisions/\", \"/news/:year/:slug\": \"/provisions/\", \"/zebra/\": \"/provisions/\" }";
	const files = {
		"src/provisions.md": "---\naliases: [/snacks/, /snacks/crunch/, /a/*]\n---\n[The old shelf](/snacks/gone/) [The old news](/news/2019/pine-cones)\n",
	};
	const root = project({ "ssqch.config.js": config(`{ hostFile: true, pages: true, redirects: ${redirects} }`), ...files });
	// The links are followed through the lines: `/snacks/gone/` by a `*`, and (0.14.1) the old
	// news by `:year/:slug`, which the link checker reported as broken in 0.14.0.
	const { ok, log } = build(root);
	assert.ok(ok, log);
	assert.equal(read(root, "dist/_redirects"), [
		"/snacks/  /provisions/  301",
		"/snacks/crunch/  /provisions/  301",
		"/zebra/  /provisions/  301",
		"/snacks/2019/*  /provisions/  301",
		"/snacks/*  /provisions/:splat  301",
		"/news/:year/:slug  /provisions/  301",
		"/a/*  /provisions/  301",
		"",
	].join("\n"));
	// A page for each exact address, and none for a pattern.
	assert.ok(read(root, "dist/snacks/crunch/index.html").includes("url=/provisions/"));
	for (const none of ["dist/snacks/*", "dist/snacks/2019", "dist/news", "dist/a"]) assert.ok(!fs.existsSync(path.join(root, none)), none);
	const named = project({ "ssqch.config.js": config("{ hostFile: true, redirects: { \"/wiki/*\": \"/provisions/\", \"/wiki/Help:Contents\": \"/provisions/\" } }"), "src/provisions.md": "Provisions\n" });
	assert.ok(build(named).ok);
	assert.equal(read(named, "dist/_redirects"), "/wiki/Help:Contents  /provisions/  301\n/wiki/*  /provisions/  301\n");
	// Without the lines nothing redirects a pattern, so the build says what to set.
	const pagesOnly = project({ "ssqch.config.js": config(`{ redirects: ${redirects} }`), ...files });
	const refused = build(pagesOnly);
	assert.ok(!refused.ok, refused.log);
	assert.match(refused.log, /the redirects option: \/snacks\/2019\/\* is a pattern \(a `\*` or a `:name`\), which only a host can match, and a redirect page can't\. Set hostFile: true, so it's a line in _redirects/);
	const alias = project({ "ssqch.config.js": config(""), ...files });
	assert.match(build(alias).log, /src\/provisions\.md: \/a\/\* is a pattern/);
});

// Added in 0.14.1: a link broken on several pages (a sidebar's) is one line with the pages, not a
// line for each; on one page it's `page -> link (reason)` as before. The JSON keeps one entry each.
test("a_link_broken_on_many_pages_is_one_line", () => {
	const files = { "ssqch.config.js": "import { linksPlugin } from \"ssqch/links\";\nexport default { dirs: { input: \"src\", output: \"dist\" }, templateFormats: [\"md\"], plugins: [linksPlugin()] };" };
	for (const name of ["a", "b", "c", "d", "e"]) files[`src/${name}.md`] = "[Ranger station](/station/)";
	files["src/f.md"] = "[Old Growth](/old-growth/)";
	const root = project(files);
	let r = ssqch(["build", "--root", root]);
	assert.ok(!r.ok && r.log.includes("6 broken links:\n  /a/, /b/, /c/ and 2 more -> /station/ (not found)\n  /f/ -> /old-growth/ (not found)"), r.log);
	r = ssqch(["build", "--root", root, "--verbose"]);
	assert.ok(r.log.includes("  /a/, /b/, /c/, /d/, /e/ -> /station/ (not found)"), r.log);
	r = ssqch(["build", "--root", root, "--format", "json"]);
	assert.equal(JSON.parse(r.log).errors.filter((d) => d.code === "links").length, 6, r.log);
});

// DELIBERATE (0.17): a build with no config checks its links, as warnings. A downloaded template's
// `about.html` is built as `/about/`, so its relative links break, and the Stump Cafe study's first
// build said nothing (cafe E1). A build whose links all work prints nothing more, a site with a
// config checks only with linksPlugin(), and another generator's site gets that message alone.
test("a_build_with_no_config_checks_its_links", () => {
	const dir = tempDir("links-no-config");
	write(dir, {
		"index.html": "<link rel=\"stylesheet\" href=\"css/styles.css\"><a href=\"about.html\">About</a>\n",
		"about.html": "<p>Pine cones</p>\n",
	});
	let r = ssqch(["build", "--root", dir, "--env", "production"]);
	assert.ok(r.ok, r.log);
	assert.ok(r.log.includes("2 broken links:\n  / -> about.html (not found)\n  / -> css/styles.css (not found)"), r.log);
	assert.ok(r.log.includes("(Checked because the site has no config. Once it has one, add linksPlugin() from \"ssqch/links\" to its plugins to keep checking: ssqch docs linksPlugin. A downloaded template's relative links: ssqch docs html-templates)"), r.log);
	assert.ok(r.log.includes("Links   2 checked, 2 broken"), r.log);
	r = ssqch(["build", "--root", dir, "--format", "json"]);
	assert.equal(JSON.parse(r.log).warnings.filter((d) => d.code === "links").length, 2, r.log);

	write(dir, { "index.html": "<a href=\"/about/\">About</a>\n" });
	r = ssqch(["build", "--root", dir]);
	assert.ok(r.ok && !r.log.includes("Links") && !r.log.includes("broken"), r.log);

	write(dir, { "index.html": "<a href=\"about.html\">About</a>\n", "ssqch.config.js": "export default {};\n" });
	r = ssqch(["build", "--root", dir]);
	assert.ok(r.ok && !r.log.includes("broken"), r.log);

	fs.rmSync(path.join(dir, "ssqch.config.js"));
	write(dir, { "hugo.toml": "baseURL = \"https://example.com/\"\n" });
	r = ssqch(["build", "--root", dir]);
	assert.ok(r.log.includes("Hugo") && !r.log.includes("broken"), r.log);
});

// Added in 0.14.1: a link that works through a redirect is a note, not a warning: after a move,
// it's the link to update (Squatch Snacks, E9). A redirect page's or a `_redirects` line's, and
// never a page's link to its own old address, which shows the move off.
test("links_through_a_redirect_are_a_note", () => {
	const config = (options) => `import { redirectsPlugin } from "ssqch/redirects";
import { linksPlugin } from "ssqch/links";
export default { dirs: { input: "src", output: "dist" }, templateFormats: ["md"], plugins: [redirectsPlugin(${options}), linksPlugin()] };`;
	const files = { "src/index.md": "See [the old post](/old/) and [again](/old/).", "src/about.md": "[Pine](/old/)", "src/posts/pine.md": "---\naliases: [/old/]\n---\nPine, which [used to be here](/old/)." };
	const note = "note: 1 link goes through a redirect; linking to where it ends up saves a hop:\n  /old/ -> /posts/pine/ (from /, /about/)\n";
	const pages = project({ "ssqch.config.js": config(""), ...files });
	let r = ssqch(["build", "--root", pages]);
	assert.ok(r.ok && r.log.includes(note) && !r.log.includes("warn"), r.log);
	const lines = project({ "ssqch.config.js": config("{ hostFile: true }"), ...files });
	r = ssqch(["build", "--root", lines]);
	assert.ok(r.ok && r.log.includes(note), r.log);
	r = ssqch(["build", "--root", lines, "-q"]);
	assert.ok(r.ok && !r.log.includes("note:"), r.log);
	// A line with a pattern says where each link lands, with `:splat` and `:name` filled in, as
	// the host does: it said `/news/ -> /dispatches/:splat` (the Stump Café study).
	const moved = project({
		"ssqch.config.js": "import { redirectsPlugin } from \"ssqch/redirects\";\nimport { linksPlugin } from \"ssqch/links\";\nexport default { dirs: { input: \"src\", output: \"dist\" }, templateFormats: [\"md\"], plugins: [redirectsPlugin({ hostFile: true, redirects: { \"/news/*\": \"/dispatches/:splat\", \"/trails/:name/map/\": \"/maps/:name/\" } }), linksPlugin()] };",
		"src/index.md": "[News](/news/), [Pine](/news/pine/) and [the Cedar map](/trails/cedar/map/)",
		"src/dispatches/index.md": "Dispatches",
		"src/dispatches/pine.md": "Pine",
		"src/maps/cedar.md": "Cedar",
	});
	r = ssqch(["build", "--root", moved]);
	assert.ok(r.ok && r.log.includes("  /news/ -> /dispatches/ (from /)\n  /news/pine/ -> /dispatches/pine/ (from /)\n  /trails/cedar/map/ -> /maps/cedar/ (from /)\n"), r.log);
});

// Not from a Rust test (the Squatch Snacks rerun, 2026-11-23): a 4xx line in `_redirects` (a
// catch-all to the 404 page) doesn't rescue a link, and a line that isn't forced doesn't apply
// to a path with a file, since a host serves the file first. 0.14.1 called every link on such a
// site "redirected to /404.html" and passed the broken ones; 0.13.6 passed them without a word.
test("a_catch_all_404_in_redirects_hides_no_broken_link", () => {
	const root = project({
		"ssqch.config.js": "import { linksPlugin } from \"ssqch/links\";\nexport default { dirs: { input: \"src\", output: \"dist\" }, plugins: [linksPlugin()] };\n",
		"src/index.html": "<a href=\"/about/\">here</a> <a href=\"/nowhere/\">gone</a> <a href=\"/go/map\">moved</a>",
		"src/about.html": "About",
		"src/404.html": "Lost",
		"src/_redirects.html": "---\npermalink: /_redirects\n---\n/go/map  /about/  301\n/*  /404.html  404\n",
	});
	const r = ssqch(["build", "--root", root]);
	assert.ok(!r.ok && r.log.includes("/ -> /nowhere/ (not found)"), r.log);
	assert.ok(r.log.includes("/go/map -> /about/ (from /)") && !r.log.includes("/about/ -> /404.html"), r.log);
	// A forced 4xx line answers before the file it would find: broken, with the file there (the
	// 2026-11-24 review: a page taken down with `/trail/ /404.html 404!` passed).
	write(root, { "src/index.html": "<a href=\"/trail/\">trail</a>", "src/trail.html": "Trail", "src/_redirects.html": "---\npermalink: /_redirects\n---\n/trail/  /404.html  404!\n" });
	const forced = ssqch(["build", "--root", root]);
	assert.ok(!forced.ok && forced.log.includes("/ -> /trail/ (a forced 4xx line in _redirects answers it: `/trail/ /404.html`)"), forced.log);
});

// DELIBERATE (0.14): `redirectsPlugin({ netlify: true })` is `hostFile`, since Netlify and
// Cloudflare both read `_redirects`, and the old name stops the build and names the new one. With
// the file on, an old URL gets no page unless `pages: true` says so: a host serves a file that
// exists before it reads `_redirects`, so the page answered 200 where the line said 301.
test("redirects_host_file_turns_pages_off", () => {
	const config = (options) => `import { redirectsPlugin } from "ssqch/redirects";
import { linksPlugin } from "ssqch/links";
export default { dirs: { input: "src", output: "dist" }, templateFormats: ["md"], plugins: [redirectsPlugin(${options}), linksPlugin()] };`;
	const files = { "src/index.md": "See [the old post](/old/).", "src/posts/pine.md": "---\naliases: [/old/]\n---\nPine" };
	const lines = project({ "ssqch.config.js": config("{ hostFile: true }"), ...files });
	const { ok, log } = build(lines);
	assert.ok(ok, log);
	assert.equal(read(lines, "dist/_redirects"), "/old/  /posts/pine/  301\n");
	assert.ok(!fs.existsSync(path.join(lines, "dist/old")), "a page at /old/ beside the line");
	const both = project({ "ssqch.config.js": config("{ hostFile: true, pages: true }"), ...files });
	assert.ok(build(both).ok);
	assert.ok(read(both, "dist/old/index.html").includes("url=/posts/pine/"));
	const old = project({ "ssqch.config.js": config("{ netlify: true }"), ...files });
	const refused = build(old);
	assert.ok(!refused.ok, refused.log);
	assert.match(refused.log, /netlify is called hostFile now \(Netlify and Cloudflare both read _redirects\): redirectsPlugin\(\{ hostFile: true \}\)/);
});

// Not from a Rust test: a link to a path the system can't look up (a NUL byte, from `%00`, or a
// name too long) is broken, not an error of the build.
test("a_link_the_system_cant_look_up_is_not_found", () => {
	const long = `/${"a".repeat(3000)}/`;
	const root = project({
		"ssqch.config.js": `import { linksPlugin } from "ssqch/links";
export default { dirs: { input: "src", output: "dist" }, templateFormats: ["html"], plugins: [linksPlugin({ fail: false })] };`,
		"src/index.html": `<a href="/x%00y">nul</a> <a href="/x%00y/">nul folder</a> <a href="${long}">long</a>`,
	});
	const { ok, log } = build(root);
	assert.ok(ok, log);
	assert.ok(log.includes(`3 broken links:\n  / -> ${long} (not found)\n  / -> /x%00y (not found)\n  / -> /x%00y/ (not found)`), log);
});

// expressjs.com (ex, i18n.md): @astrojs/sitemap lists each page's translations as hreflang links,
// and the port wrote its own sitemap in an afterBuild hook for them. ssqch has no languages yet, so
// the site's `alternates` function says what a page's are.
test("sitemap_lists_a_pages_translations", () => {
	const root = project({
		"ssqch.config.js": `import { sitemapPlugin } from "ssqch/sitemap";
const langs = ["en", "fr"];
export default { base: "/trail/", templateFormats: ["njk"], plugins: [sitemapPlugin({ url: "https://example.com", lastmod: false, alternates: (page) => {
	if (page.url === "/") return null;
	const rest = page.url.replace(/^\\/(en|fr)\\//, "/");
	return [...langs.map((l) => ({ hreflang: l, href: \`/\${l}\${rest}\` })), { hreflang: "x-default", href: "https://example.com/trail/en" + rest }];
} })] };
`,
		"index.njk": "Squatch Snacks\n",
		"en/cedar.njk": "Cedar Trail\n",
		"fr/cedar.njk": "Sentier des cèdres\n",
	});
	const r = ssqch(["build", "--root", root, "--quiet"]);
	assert.ok(r.ok, r.log);
	const links = [
		"    <xhtml:link rel=\"alternate\" hreflang=\"en\" href=\"https://example.com/trail/en/cedar/\"/>",
		"    <xhtml:link rel=\"alternate\" hreflang=\"fr\" href=\"https://example.com/trail/fr/cedar/\"/>",
		"    <xhtml:link rel=\"alternate\" hreflang=\"x-default\" href=\"https://example.com/trail/en/cedar/\"/>",
	];
	assert.equal(read(root, "_site/sitemap.xml"), [
		"<?xml version=\"1.0\" encoding=\"utf-8\"?>",
		"<urlset xmlns=\"http://www.sitemaps.org/schemas/sitemap/0.9\" xmlns:xhtml=\"http://www.w3.org/1999/xhtml\">",
		"  <url>", "    <loc>https://example.com/trail/</loc>", "  </url>",
		"  <url>", "    <loc>https://example.com/trail/en/cedar/</loc>", ...links, "  </url>",
		"  <url>", "    <loc>https://example.com/trail/fr/cedar/</loc>", ...links, "  </url>",
		"</urlset>", "",
	].join("\n"));

	// With its date, a page's `<lastmod>` comes before the links. sitemaps.org's schema lists
	// `loc`, `lastmod`, `changefreq`, `priority` and then other namespaces' elements, so a
	// validator refuses a `<lastmod>` after an `<xhtml:link>` (Squatch Snacks, B2: xmllint's
	// "Element lastmod: This element is not expected"). DELIBERATE (0.14): the links came first.
	const dated = project({
		"ssqch.config.js": "import { sitemapPlugin } from \"ssqch/sitemap\";\nexport default { templateFormats: [\"njk\"], plugins: [sitemapPlugin({ url: \"https://example.com\", alternates: () => [{ hreflang: \"fr\", href: \"/fr/\" }] })] };\n",
		"index.njk": "---\ndate: 2024-03-04\n---\nSquatch Snacks\n",
	});
	const built = ssqch(["build", "--root", dated, "--quiet"]);
	assert.ok(built.ok, built.log);
	assert.ok(read(dated, "_site/sitemap.xml").includes([
		"  <url>", "    <loc>https://example.com/</loc>", "    <lastmod>2024-03-04</lastmod>",
		"    <xhtml:link rel=\"alternate\" hreflang=\"fr\" href=\"https://example.com/fr/\"/>", "  </url>",
	].join("\n")), read(dated, "_site/sitemap.xml"));

	const wrong = (alternates) => {
		const site = project({ "ssqch.config.js": `import { sitemapPlugin } from "ssqch/sitemap";\nexport default { templateFormats: ["njk"], plugins: [sitemapPlugin({ url: "https://example.com", alternates: ${alternates} })] };\n`, "index.njk": "x\n" });
		return ssqch(["build", "--root", site]).log;
	};
	assert.match(wrong("[\"fr\"]"), /alternates must be a function/);
	assert.match(wrong("() => [{ lang: \"fr\" }]"), /alternates\(\), for \/: each one is \{ hreflang: "fr", href: "\/fr\/page\/" \}/);
	assert.match(wrong("() => { throw new Error(\"no map of the trail\"); }"), /alternates\(\), for \/: no map of the trail/);
});

// Added in 0.11, from the fresh opensource.guide move: a Jekyll site's `url` is often empty, and
// jekyll-sitemap writes paths then. DELIBERATE (0.13): a sitemap of paths is one search engines
// can't read, so sitemapPlugin() asks for the address instead of warning on every build.
test("a_sitemap_without_a_url_asks_for_one", () => {
	const root = tempDir("sitemap-no-url");
	write(root, { "index.md": "# Pine\n" });
	for (const options of ["{ url: \"\" }", "{}"]) {
		write(root, { "ssqch.config.js": `import { sitemapPlugin } from "ssqch/sitemap";\nexport default { plugins: [sitemapPlugin(${options})] };\n` });
		const r = ssqch(["build", "--root", root]);
		assert.ok(!r.ok && r.log.includes("needs the site's address, like sitemapPlugin({ url: \"https://example.com\" })"), r.log);
	}
});

// Added in 0.11, from the fresh opensource.guide move: grass starts CSS with a character outside
// ASCII with a byte order mark (or `@charset` when expanded); `charset: false` leaves it out, as
// jekyll-sass-converter did.
test("sass_charset_false_leaves_out_the_byte_order_mark", () => {
	const root = tempDir("sass-charset");
	write(root, { "app.scss": ".quote::before { content: \"“\"; }\n", "index.md": "# Pine\n" });
	for (const [style, charset, starts] of [["compressed", undefined, "﻿.quote"], ["compressed", false, ".quote"], ["expanded", undefined, "@charset \"UTF-8\";\n.quote"], ["expanded", false, ".quote"]]) {
		write(root, { "ssqch.config.js": `import { sassPlugin } from "ssqch/sass";\nexport default { plugins: [sassPlugin({ files: { "app.scss": "/app.css" }, style: "${style}"${charset === false ? ", charset: false" : ""} })] };\n` });
		const r = ssqch(["build", "--root", root, "-q"]);
		assert.ok(r.ok, r.log);
		assert.ok(read(root, "_site/app.css").startsWith(starts), `${style} ${charset}: ${JSON.stringify(read(root, "_site/app.css"))}`);
	}
});

// Added in 0.11: the Eleventy RSS plugin's first names, which its sample feed still uses.
test("rss_has_the_eleventy_plugins_first_names", () => {
	const root = tempDir("rss-old-names");
	write(root, {
		"ssqch.config.js": "import { rssPlugin } from \"ssqch/rss\";\nexport default { templateFormats: [\"md\", \"njk\"], plugins: [rssPlugin()] };\n",
		"posts/a.md": "---\ntags: posts\ndate: 2026-01-02\n---\nA",
		"posts/b.md": "---\ntags: posts\ndate: 2026-03-04\n---\nB",
		"feed.njk": "---\npermalink: /feed.xml\n---\n{{ collections.posts | rssLastUpdatedDate }}|{{ collections.posts[0].date | rssDate }}",
	});
	const r = ssqch(["build", "--root", root, "-q"]);
	assert.ok(r.ok, r.log);
	assert.equal(read(root, "_site/feed.xml"), "2026-03-04T00:00:00Z|2026-01-02T00:00:00Z");
});

// Added in 0.12, from the fresh vuejs.org run: vitepress-plugin-llms wrote 96 files the move left
// out. `llms.txt` lists the pages, each with a Markdown copy, and llms-full.txt has them all.
// DELIBERATE (0.13): a copy is what the page says (its Markdown after its template engine, or a
// page from a template as Markdown), its links are whole addresses that go to the copies, and
// `hint` is gone for `markdownCopy(page.url)`: a build adds no markup of its own, and hidden text
// for models reads as cloaking (the audit's plan, 2026-11-21).
test("llms_plugin_writes_the_site_for_language_models", () => {
	const dir = tempDir("llms");
	write(dir, {
		"ssqch.config.js": "import { llmsPlugin } from \"ssqch/llms\";\nexport default { urls: \"html\", data: { layout: \"base.jinja\" }, plugins: [llmsPlugin({ url: \"https://trail.example\", description: \"Hikes and the gear for them.\", exclude: [\"/drafts/**\"] })] };\n",
		"_data/site.json": "{ \"title\": \"Trail Guide\", \"trails\": [\"Cedar\", \"Old Growth\"] }\n",
		"_includes/base.jinja": "<html><head>{% if markdownCopy(page.url) %}<link rel=\"alternate\" type=\"text/markdown\" href=\"{{ markdownCopy(page.url) }}\">{% endif %}</head><body><nav><a href=\"/\">Home</a></nav><main>{{ content | safe }}</main></body></html>",
		"index.md": "---\ntitle: Home\n---\nWelcome to the trails. Start with [the intro](guide/intro.md), or [plan a day hike](/about.html?plan=day).\n",
		"guide/index.md": "# Guide\n",
		"guide/intro.md": "---\ndescription: Where to start.\n---\n# Getting started\n\nOn {{ site.title }}:\n{% for t in site.trails %}\n- {{ t }}\n{% endfor %}\n\nPack water, then [the gear](/about.html#packs).\n",
		"guide/secret.md": "---\nllms: false\n---\n# Ranger only\n",
		"drafts/wip.md": "# Not yet\n",
		"about.jinja": "---\ntitle: About\n---\n<h1>About</h1><p>Squatch <em>Snacks</em> for the <a href=\"guide/intro.html\">trail</a>.</p><ul><li>Pine Cone Crunch</ul>",
	});
	const r = ssqch(["build", "--root", dir, "-q"]);
	assert.ok(r.ok, r.log);
	assert.equal(read(dir, "_site/llms.txt"), "# Trail Guide\n\n> Hikes and the gear for them.\n\n## Pages\n\n- [Home](https://trail.example/index.md)\n- [About](https://trail.example/about.md)\n\n## Guide\n\n- [Guide](https://trail.example/guide/index.md)\n- [Getting started](https://trail.example/guide/intro.md): Where to start.\n");
	assert.equal(read(dir, "_site/guide/intro.md"), "# Getting started\n\nOn Trail Guide:\n\n- Cedar\n\n- Old Growth\n\nPack water, then [the gear](https://trail.example/about.md#packs).\n");
	// DELIBERATE (0.14.1): a link with a query goes to the page, which reads it, not to the copy (Squatch Snacks).
	assert.equal(read(dir, "_site/index.md"), "# Home\n\nWelcome to the trails. Start with [the intro](https://trail.example/guide/intro.md), or [plan a day hike](https://trail.example/about.html?plan=day).\n");
	assert.equal(read(dir, "_site/about.md"), "# About\n\nSquatch *Snacks* for the [trail](https://trail.example/guide/intro.md).\n\n- Pine Cone Crunch\n");
	assert.ok(read(dir, "_site/llms-full.txt").startsWith("# Trail Guide\n\n> Hikes and the gear for them.\n\n---\nurl: https://trail.example/\n---\n\n# Home\n"));
	assert.ok(!fs.existsSync(path.join(dir, "_site/drafts/wip.md")) && !fs.existsSync(path.join(dir, "_site/guide/secret.md")));
	// The layout links the copy; a page without one gets "".
	assert.ok(read(dir, "_site/guide/intro.html").startsWith("<html><head><link rel=\"alternate\" type=\"text/markdown\" href=\"/guide/intro.md\"></head><body><nav>"));
	assert.ok(read(dir, "_site/guide/secret.html").startsWith("<html><head></head>"));
	write(dir, { "ssqch.config.js": "import { llmsPlugin } from \"ssqch/llms\";\nexport default { plugins: [llmsPlugin({ hint: true })] };\n" });
	const gone = ssqch(["build", "--root", dir]);
	assert.ok(!gone.ok && gone.log.includes("`hint` is gone") && gone.log.includes("markdownCopy(page.url)"), gone.log);
	write(dir, { "ssqch.config.js": "import { llmsPlugin } from \"ssqch/llms\";\nexport default { plugins: [llmsPlugin({ detail: \"x\" })] };\n" });
	const bad = ssqch(["build", "--root", dir]);
	assert.ok(!bad.ok && bad.log.includes("unknown option \"detail\" (did you mean \"details\"?)"), bad.log);
});

// Added in 0.12, from the fresh vuejs.org run: Vue's components render with the site's own Vite,
// @vitejs/plugin-vue and Vue. Without them, the error says what to install.
test("vue_plugin_without_vite_says_what_to_install", () => {
	const dir = tempDir("vue-no-vite");
	write(dir, {
		"package.json": "{ \"name\": \"trail\", \"private\": true }\n",
		"ssqch.config.js": "import { vuePlugin } from \"ssqch/vue\";\nexport default { plugins: [vuePlugin({ hydrate: \"visible\" })] };\n",
		"index.md": "<script setup>\nimport Counter from './Counter.vue'\n</script>\n\n# Trail\n\n<Counter />\n",
		"Counter.vue": "<template><button>0</button></template>\n",
	});
	const r = ssqch(["build", "--root", dir]);
	assert.ok(!r.ok && r.log.includes("vuePlugin() needs vite in the site's packages, as a VitePress site has it: `npm install -D vite @vitejs/plugin-vue vue`"), r.log);
	write(dir, { "ssqch.config.js": "import { vuePlugin } from \"ssqch/vue\";\nexport default { plugins: [vuePlugin({ hydrate: \"later\" })] };\n" });
	const bad = ssqch(["build", "--root", dir]);
	assert.ok(!bad.ok && bad.log.includes("hydrate must be false, \"load\", \"idle\" or \"visible\" (got \"later\")"), bad.log);
});

// Added in 0.13 (the audit's plan, step 6): a plugin's own Markdown steps, its render hooks as
// functions (which a site's template replaces), and defaults under the site's own options.
test("a_plugin_adds_markdown_steps_hooks_and_defaults", () => {
	const dir = tempDir("plugin-markdown");
	const plugin = (extra = "") => `const trail = {
	name: "trailLinks",
	markdown: {
		before: (source, context) => source.replace(/\\[\\[([^\\]]+)\\]\\]/g, (_, t) => \`[\${t}](/trails/\${t.toLowerCase()}/)\`),
		after: (html, context) => html + \`<!-- \${context.page.url} -->\`,
		hooks: { "containers/aside": (c, context) => \`<aside class="\${c.args}">\${c.content}</aside>\`, heading: (h) => \`<h\${h.level} class="trail">\${h.content}</h\${h.level}>\` },
	},
	defaults: { markdown: { headingIds: false, smartPunctuation: true } },${extra}
};
export default { markdown: { smartPunctuation: false }, plugins: [trail] };
`;
	write(dir, { "ssqch.config.js": plugin(), "index.md": "# Pine\n\nSee [[Cedar]], \"quoted\".\n\n::: aside tip\nPack *water*.\n:::\n" });
	let r = ssqch(["build", "--root", dir, "-q"]);
	assert.ok(r.ok, r.log);
	// The step's link, the plugin's hooks, its `headingIds: false` (no id), and the site's own smartPunctuation over the plugin's.
	assert.equal(read(dir, "_site/index.html"), "<h1 class=\"trail\">Pine</h1>\n<p>See <a href=\"/trails/cedar/\">Cedar</a>, &quot;quoted&quot;.</p>\n<aside class=\"tip\"><p>Pack <em>water</em>.</p>\n</aside>\n<!-- / -->");
	// A site's own template of a hook's name replaces the plugin's.
	write(dir, { "_includes/hooks/heading.jinja": "<h{{ heading.level }}>{{ heading.text }}!</h{{ heading.level }}>" });
	r = ssqch(["build", "--root", dir, "-q"]);
	assert.ok(r.ok && read(dir, "_site/index.html").startsWith("<h1>Pine!</h1>"), read(dir, "_site/index.html"));
	for (const [extra, says] of [
		["\n\tmarkdown: { befor: () => \"\" },", "plugin \"trailLinks\": markdown.befor isn't a plugin's Markdown step (did you mean `before`?)"],
		["\n\tdefaults: { urls: \"html\" },", "plugin \"trailLinks\": defaults.urls: a plugin's defaults can be markdown options only"],
	]) {
		write(dir, { "ssqch.config.js": plugin(extra).replace(/\n\tmarkdown: \{\n[\s\S]*?\n\t\},\n\tdefaults: \{ markdown: \{ headingIds: false, smartPunctuation: true \} \},/, "") });
		r = ssqch(["build", "--root", dir]);
		assert.ok(!r.ok && r.log.includes(says), r.log);
	}
	write(dir, { "ssqch.config.js": "export default { plugins: [{ name: \"slow\", markdown: { after: async (html) => html } }] };\n" });
	r = ssqch(["build", "--root", dir]);
	assert.ok(!r.ok && r.log.includes("plugin \"slow\": markdown.after answered with a promise"), r.log);
});

// Added in 0.13: `ssqch/from-vitepress`, VitePress's Markdown as a plugin, writes what the dialect did.
test("from_vitepress_is_the_vitepress_dialect_as_a_plugin", () => {
	const dir = tempDir("from-vitepress");
	const page = "<script setup>\nimport X from './x.vue'\n</script>\n\n# What's Vue?\n\n::: tip\nPack *water*.\n:::\n\n[[toc]]\n";
	write(dir, { "ssqch.config.js": "import { fromVitepress } from \"ssqch/from-vitepress\";\nexport default { plugins: [fromVitepress()] };\n", "index.md": page });
	const r = ssqch(["build", "--root", dir, "-q"]);
	assert.ok(r.ok, r.log);
	const before = read(dir, "_site/index.html");
	// DELIBERATE (0.13): the old option is refused with the module's name.
	write(dir, { "ssqch.config.js": "export default { markdown: { dialect: \"vitepress\" } };\n" });
	const old = ssqch(["build", "--root", dir]);
	assert.ok(!old.ok && old.log.includes("markdown.dialect is fromVitepress() from \"ssqch/from-vitepress\" now"), old.log);
	assert.ok(before.includes("id=\"what-s-vue\"") && before.includes("class=\"tip custom-block\"") && !before.includes("<script"), before);
});

// Added in 0.13: `fromJekyll()` from "ssqch/from-jekyll": kramdown's Markdown as defaults the
// site's own options replace, and Jekyll's `page` and `site` in templates.
test("from_jekyll_gives_kramdown_and_jekylls_templates", () => {
	const dir = tempDir("from-jekyll");
	write(dir, {
		"ssqch.config.js": "import { fromJekyll } from \"ssqch/from-jekyll\";\nexport default { templateFormats: [\"liquid\", \"md\"], markdownEngine: \"liquid\", markdown: { smartPunctuation: false }, data: { layout: \"base.liquid\" }, plugins: [fromJekyll()] };\n",
		"_includes/base.liquid": "<title>{{ page.title }}</title>{{ content }}",
		"index.md": "---\ntitle: Pine\n---\n<aside markdown=\"1\">\n*Hush*, \"pine\" at https://example.com\n</aside>\n",
	});
	let r = ssqch(["build", "--root", dir, "-q"]);
	assert.ok(r.ok, r.log);
	// `page.title` is the front matter's; Markdown inside the aside; the site's own smartPunctuation; no bare-URL link.
	assert.equal(read(dir, "_site/index.html"), "<title>Pine</title><aside>\n<p><em>Hush</em>, &quot;pine&quot; at https://example.com</p>\n</aside>\n");
	write(dir, { "ssqch.config.js": "import { fromJekyll } from \"ssqch/from-jekyll\";\nexport default { plugins: [fromJekyll({ kramdwon: true })] };\n" });
	r = ssqch(["build", "--root", dir]);
	assert.ok(!r.ok && r.log.includes("unknown option \"kramdwon\" (did you mean \"kramdown\"?)"), r.log);
	// DELIBERATE (0.13): the old options are refused with their module's name.
	for (const [config, says] of [["{ jekyllTemplates: true }", "\"jekyllTemplates\" is gone: it's fromJekyll() from \"ssqch/from-jekyll\" now"], ["{ markdown: { admonitions: \"mkdocs\" } }", "markdown.admonitions is fromMkdocs() from \"ssqch/from-mkdocs\" now"]]) {
		write(dir, { "ssqch.config.js": `export default ${config};\n` });
		r = ssqch(["build", "--root", dir]);
		assert.ok(!r.ok && r.log.includes(says), r.log);
	}
});

// Added in 0.13: `fromHugo()` from "ssqch/from-hugo": Hugo's shortcodes as containers, as
// `markdown: { shortcodes: "hugo" }` reads them.
test("from_hugo_reads_shortcodes_as_containers", () => {
	const dir = tempDir("from-hugo");
	write(dir, {
		"ssqch.config.js": "import { fromHugo } from \"ssqch/from-hugo\";\nexport default { markdownEngine: false, plugins: [fromHugo()] };\n",
		"_includes/containers/note.jinja": "<div class=\"note {{ container.props.type }}\">{{ container.content | safe }}</div>",
		"index.md": "{{< note type=\"tip\" >}}\nPack *water*.\n{{< /note >}}\n",
	});
	assert.ok(ssqch(["build", "--root", dir, "-q"]).ok);
	const withPlugin = read(dir, "_site/index.html");
	assert.ok(withPlugin.startsWith("<div class=\"note tip\"><p>Pack <em>water</em>.</p>"), withPlugin);
	// DELIBERATE (0.13): the option on its own is refused with the module's name.
	write(dir, { "ssqch.config.js": "export default { markdownEngine: false, markdown: { shortcodes: \"hugo\" } };\n" });
	const old = ssqch(["build", "--root", dir]);
	assert.ok(!old.ok && old.log.includes("markdown.shortcodes is fromHugo() from \"ssqch/from-hugo\" now"), old.log);
	write(dir, { "ssqch.config.js": "import { fromHugo } from \"ssqch/from-hugo\";\nexport default { plugins: [fromHugo({ shortcodes: true })] };\n" });
	const bad = ssqch(["build", "--root", dir]);
	assert.ok(!bad.ok && bad.log.includes("this plugin takes no options (got \"shortcodes\")"), bad.log);
});

test("markdown_copies_find_unicode_paths_and_skip_other_pages_that_opt_out", () => {
	const root = project({
		"ssqch.config.js": `import { llmsPlugin } from "ssqch/llms";
export default { plugins: [llmsPlugin()] };`,
		"index.md": "[Forest](/森/) [Trail](/%E6%A3%AE/#trail) [Query](/森/?map=1) [Slash](/a%2Fb/)",
		"森.md": "# Forest",
		"a/b.md": "# A trail",
		"hidden.md": "---\nllms: false\n---\n# Hidden",
		"links.jinja": '[{{ markdownCopy("/hidden/") }}][{{ markdownCopy("/森/") }}]',
	});
	const r = build(root);
	assert.ok(r.ok, r.log);
	const copy = read(root, "_site/index.md");
	assert.ok(copy.includes("[Forest](/森/index.md) [Trail](/森/index.md#trail) [Query](/森/?map=1) [Slash](/a%2Fb/)"), copy);
	assert.equal(read(root, "_site/links/index.html"), "[][/森/index.md]");
	assert.ok(!fs.existsSync(path.join(root, "_site/hidden/index.md")));
});

// Added in 0.13, from the ReverentGeek blog's first build with llmsPlugin(): a copy's pictures
// and links to them had the source's path, which imagePlugin() publishes under another name.
// They take the addresses the page shows, and `ssqch patrol` checks a copy's own links.
test("llms_copies_link_the_pictures_the_page_publishes", () => {
	const dir = project({
		"ssqch.config.js": "import { imagePlugin } from \"ssqch/image\";\nimport { llmsPlugin } from \"ssqch/llms\";\nexport default { dirs: { input: \"src\", output: \"dist\" }, plugins: [imagePlugin({ widths: [32], formats: [\"auto\"] }), llmsPlugin({ url: \"https://trail.example\" })] };\n",
		"src/img/squatch.png": PNG,
		"src/index.md": "# Pine\n\n![A squatch](/img/squatch.png)\n\n<img src=\"/img/squatch.png\" alt=\"Also a squatch\">\n\n[The full size](/img/squatch.png)\n",
	}, "llms-images");
	const r = ssqch(["build", "--root", dir, "-q"]);
	assert.ok(r.ok, r.log);
	const copy = read(dir, "dist/index.md");
	const published = [...copy.matchAll(/https:\/\/trail\.example(\/img\/[^)"\s]+)/g)].map((m) => m[1]);
	assert.equal(published.length, 3, copy);
	for (const p of published) assert.ok(fs.existsSync(path.join(dir, "dist", p)), `${p} isn't in the build: ${copy}`);
	assert.ok(!copy.includes("/img/squatch.png"), copy);
	const patrol = ssqch(["patrol", path.join(dir, "dist"), "--format", "json"]);
	assert.ok(!JSON.parse(patrol.stdout).warnings.some((w) => w.code === "copy-broken"), patrol.stdout);

	// Code is an example, and stays as it's written (the blog starter's post that shows how to add
	// a picture had the published file's name in its copy).
	write(dir, { "src/how.md": "# How\n\n![A squatch](/img/squatch.png)\n\nWrite `![A squatch](/img/squatch.png)`, or:\n\n```md\n[The full size](/img/squatch.png)\n```\n" });
	assert.ok(ssqch(["build", "--root", dir, "-q"]).ok);
	const how = read(dir, "dist/how/index.md");
	assert.ok(how.includes("Write `![A squatch](/img/squatch.png)`, or:") && how.includes("```md\n[The full size](/img/squatch.png)\n```"), how);
	assert.ok(/!\[A squatch\]\(https:\/\/trail\.example\/img\/[^)]+\)\n/.test(how) && !how.startsWith("# How\n\n![A squatch](/img/squatch.png)"), how);
});

// The new-blog fresh run wrote its feed from memory: no docs page had one. Added in 0.13.5:
// feedPlugin() writes it from a collection, newest first, each entry's content as feedHtml()
// makes it (a picture as one generated copy, every URL whole), in Atom or RSS.
test("feed_plugin_writes_the_feed", () => {
	const post = (n, extra = "") => `---\ntitle: Pine cone ${n} & co\ndate: 2026-01-0${n}\ntags: posts\ndescription: The ${n} one.\n---\nCone ${n}.${extra}\n`;
	const dir = project({
		"ssqch.config.js": "import { imagePlugin } from \"ssqch/image\";\nimport { feedPlugin } from \"ssqch/rss\";\nexport default { dirs: { input: \"src\", output: \"dist\" }, plugins: [imagePlugin({ widths: [32], formats: [\"auto\"] }), feedPlugin({ url: \"https://trail.example\" })] };\n",
		"src/_data/site.json": "{ \"title\": \"Field Notes\", \"description\": \"Cones, counted.\" }",
		"src/img/squatch.png": PNG,
		"src/a.md": post(1),
		"src/b.md": post(2, "\n\n![A squatch](/img/squatch.png)"),
		"src/c.md": post(3),
	}, "feed-plugin");
	let r = ssqch(["build", "--root", dir, "-q"]);
	assert.ok(r.ok, r.log);
	let feed = read(dir, "dist/feed.xml");
	assert.ok(feed.startsWith("<?xml version=\"1.0\" encoding=\"utf-8\"?>\n<feed xmlns=\"http://www.w3.org/2005/Atom\">\n  <title>Field Notes</title>\n  <subtitle>Cones, counted.</subtitle>\n  <link href=\"https://trail.example/feed.xml\" rel=\"self\"/>\n"), feed);
	assert.ok(feed.includes("<updated>2026-01-03T00:00:00Z</updated>"), feed);
	// Newest first, the title escaped, the description as the summary.
	const titles = [...feed.matchAll(/<entry>\n    <title>([^<]*)<\/title>/g)].map((m) => m[1]);
	assert.deepEqual(titles, ["Pine cone 3 &amp; co", "Pine cone 2 &amp; co", "Pine cone 1 &amp; co"]);
	assert.ok(feed.includes("<summary>The 2 one.</summary>"), feed);
	// The picture: one generated copy, whole address, and the file is there.
	const src = /img src=&quot;https:\/\/trail\.example(\/img\/[^&]+)&quot;/.exec(feed)?.[1];
	assert.ok(src && fs.existsSync(path.join(dir, "dist", src)), feed);

	// An author's page is Atom's `<uri>`, as `author: { name, email, url }` says (it was dropped,
	// the 2026-11-24 review).
	write(dir, { "ssqch.config.js": "import { feedPlugin } from \"ssqch/rss\";\nexport default { dirs: { input: \"src\", output: \"dist\" }, plugins: [feedPlugin({ url: \"https://trail.example\", author: { name: \"A ranger\", email: \"ranger@trail.example\", url: \"https://trail.example/about/\" } })] };\n" });
	r = ssqch(["build", "--root", dir, "-q"]);
	assert.ok(r.ok, r.log);
	assert.ok(read(dir, "dist/feed.xml").includes("<author><name>A ranger</name><uri>https://trail.example/about/</uri><email>ranger@trail.example</email></author>"), read(dir, "dist/feed.xml"));

	// RSS, two entries, under a base.
	write(dir, { "ssqch.config.js": "import { feedPlugin } from \"ssqch/rss\";\nexport default { dirs: { input: \"src\", output: \"dist\" }, base: \"/trail\", plugins: [feedPlugin({ url: \"https://trail.example\", format: \"rss\", limit: 2, output: \"/rss.xml\" })] };\n" });
	r = ssqch(["build", "--root", dir, "-q"]);
	assert.ok(r.ok, r.log);
	feed = read(dir, "dist/rss.xml");
	assert.ok(feed.includes("<rss version=\"2.0\"") && feed.includes("<link>https://trail.example/trail/</link>") && feed.includes("<atom:link href=\"https://trail.example/trail/rss.xml\""), feed);
	assert.equal((feed.match(/<item>/g) ?? []).length, 2, feed);
	assert.ok(feed.includes("<link>https://trail.example/trail/c/</link>") && feed.includes("<pubDate>Sat, 03 Jan 2026 00:00:00 +0000</pubDate>"), feed);

	// What's wrong is said.
	const config = (opts) => write(dir, { "ssqch.config.js": `import { feedPlugin } from "ssqch/rss";\nexport default { dirs: { input: "src", output: "dist" }, plugins: [feedPlugin(${opts})] };\n` });
	config("");
	r = ssqch(["build", "--root", dir, "-q"]);
	assert.ok(!r.ok && r.log.includes("needs the site's address, like feedPlugin({ url: \"https://example.com\" })"), r.log);
	config("{ url: \"https://trail.example\", collection: \"notes\" }");
	r = ssqch(["build", "--root", dir, "-q"]);
	assert.ok(!r.ok && r.log.includes("there's no collection `notes` to make the feed from (the collections are `all`, `posts`)"), r.log);
	config("{ url: \"https://trail.example\", format: \"json\" }");
	r = ssqch(["build", "--root", dir, "-q"]);
	assert.ok(!r.ok && r.log.includes("format must be \"atom\" or \"rss\" (got \"json\")"), r.log);

	// Newest first whatever order the collection is in, without a page that has no address, and
	// with a body that awaits an async filter (kept from its render: it can't render again later).
	write(dir, {
		"ssqch.config.js": "import { feedPlugin } from \"ssqch/rss\";\nexport default { dirs: { input: \"src\", output: \"dist\" }, filters: { later: async (s) => { await new Promise((r) => setTimeout(r, 20)); return `${s}!`; } }, collections: { newest: (pages) => [...pages.byTag(\"posts\")].reverse() }, plugins: [feedPlugin({ url: \"https://trail.example\", collection: \"newest\" })] };\n",
		"src/c.md": "---\ntitle: Cedar\ndate: 2026-01-03\ntags: posts\n---\nCedar {{ later(\"trail\") }}\n",
		"src/d.md": "---\ntitle: Hidden\ndate: 2026-01-04\ntags: posts\npermalink: false\n---\nNo page.\n",
	});
	r = ssqch(["build", "--root", dir, "-q"]);
	assert.ok(r.ok, r.log);
	feed = read(dir, "dist/feed.xml");
	assert.deepEqual([...feed.matchAll(/<entry>\n    <title>([^<]*)<\/title>/g)].map((m) => m[1]), ["Cedar", "Pine cone 2 &amp; co", "Pine cone 1 &amp; co"]);
	assert.ok(feed.includes("<content type=\"html\">&lt;p&gt;Cedar trail!&lt;/p&gt;") && !feed.includes("false"), feed);
});

// Added in 0.17: `feedId` in a post's front matter keeps its entry's id when the page moves, so a
// feed reader doesn't show it again as new. The Stump Cafe study's agent replaced feedPlugin with
// 30 lines of template for it (cafe Def2).
test("feed_plugin_keeps_an_entrys_feed_id", () => {
	const post = (n, extra = "") => `---\ntitle: Pine cone ${n}\ndate: 2026-01-0${n}\ntags: posts\n${extra}---\nCone ${n}.\n`;
	const config = (format) => `import { feedPlugin } from "ssqch/rss";\nexport default { dirs: { input: "src", output: "dist" }, plugins: [feedPlugin({ url: "https://trail.example", title: "Field Notes", format: "${format}" })] };\n`;
	const dir = project({
		"ssqch.config.js": config("atom"),
		"src/dispatches/a.md": post(1, "feedId: https://trail.example/news/a/\n"),
		"src/dispatches/b.md": post(2),
	}, "feed-id");
	let r = ssqch(["build", "--root", dir, "-q"]);
	assert.ok(r.ok, r.log);
	let feed = read(dir, "dist/feed.xml");
	assert.ok(feed.includes("<link href=\"https://trail.example/dispatches/a/\"/>\n    <id>https://trail.example/news/a/</id>"), feed);
	assert.ok(feed.includes("<link href=\"https://trail.example/dispatches/b/\"/>\n    <id>https://trail.example/dispatches/b/</id>"), feed);
	// RSS: an id that isn't the entry's address isn't its permalink.
	write(dir, { "ssqch.config.js": config("rss") });
	r = ssqch(["build", "--root", dir, "-q"]);
	feed = read(dir, "dist/feed.xml");
	assert.ok(feed.includes("<guid isPermaLink=\"false\">https://trail.example/news/a/</guid>") && feed.includes("<guid>https://trail.example/dispatches/b/</guid>"), feed);
	// Anything but text is an error that names the page.
	write(dir, { "src/dispatches/a.md": post(1, "feedId: 7\n") });
	r = ssqch(["build", "--root", dir, "-q"]);
	assert.ok(!r.ok && r.log.includes("dispatches/a.md: feedId must be text: the id the entry had, usually its address before the page moved, not 7"), r.log);
});

// Added in 0.13, from the ReverentGeek blog's move to llmsPlugin() and llms.txt's v2 (August
// 2026): a part of the site gets an llms.txt of its own, which covers the pages under it and which
// the site's lists in their place; "Optional" (links an agent can skip) comes last; and past the
// budget, pages from the end move into it without their notes.
// A layout's picture with the same alt as one in the body isn't the body's: the copy took the
// first `<img>` with that alt on the page, a logo before the tree (the 2026-11-24 review).
test("llms_copies_match_a_picture_by_its_source_not_its_alt", () => {
	const dir = project({
		"ssqch.config.js": "import { llmsPlugin } from \"ssqch/llms\";\nexport default { dirs: { input: \"src\", output: \"dist\" }, plugins: [llmsPlugin({ url: \"https://trail.example\" })] };\n",
		"src/_includes/base.jinja": "<html><body><img src=\"/img/logo.png\" alt=\"Pine\"><main>{{ content }}</main></body></html>",
		"src/img/logo.png": PNG,
		"src/img/tree.png": PNG,
		"src/t.md": "---\nlayout: base.jinja\ntitle: T\n---\n# T\n\n![Pine](/img/tree.png)\n",
	}, "llms-image-alt");
	const r = ssqch(["build", "--root", dir, "-q"]);
	assert.ok(r.ok, r.log);
	const copy = read(dir, "dist/t/index.md");
	assert.ok(copy.includes("![Pine](https://trail.example/img/tree.png)") && !copy.includes("logo"), copy);
	// With the image plugin, two files with the same picture are one copy, and either is its
	// source (the blog's post and its feature image).
	write(dir, { "ssqch.config.js": "import { imagePlugin } from \"ssqch/image\";\nimport { llmsPlugin } from \"ssqch/llms\";\nexport default { dirs: { input: \"src\", output: \"dist\" }, plugins: [imagePlugin({ widths: [32], formats: [\"auto\"] }), llmsPlugin({ url: \"https://trail.example\" })] };\n" });
	assert.ok(ssqch(["build", "--root", dir, "-q"]).ok);
	const encoded = read(dir, "dist/t/index.md");
	const src = /!\[Pine\]\(https:\/\/trail\.example(\/img\/[^)]+)\)/.exec(encoded)?.[1];
	assert.ok(src && !src.includes("tree") && fs.existsSync(path.join(dir, "dist", src)), encoded);
});

test("llms_copies_link_a_figures_picture", () => {
	// `figures: true` moves the words into the <figcaption> and leaves the page's alt empty: the
	// copy linked the picture's source, which the image plugin doesn't publish (the Stump Café study).
	const dir = project({
		"ssqch.config.js": "import { imagePlugin } from \"ssqch/image\";\nimport { llmsPlugin } from \"ssqch/llms\";\nexport default { dirs: { input: \"src\", output: \"dist\" }, markdown: { figures: true }, plugins: [imagePlugin({ widths: [32], formats: [\"auto\"] }), llmsPlugin({ url: \"https://trail.example\" })] };\n",
		"src/_includes/base.jinja": "<html><body><main>{{ content }}</main></body></html>",
		"src/img/tree.png": PNG,
		"src/t.md": "---\nlayout: base.jinja\ntitle: T\n---\n# T\n\n![A pine on the Cedar Trail](/img/tree.png)\n",
	}, "llms-figure");
	const r = ssqch(["build", "--root", dir, "-q"]);
	assert.ok(r.ok, r.log);
	assert.ok(read(dir, "dist/t/index.html").includes("<figcaption>A pine on the Cedar Trail</figcaption>"));
	const copy = read(dir, "dist/t/index.md");
	const src = /!\[A pine on the Cedar Trail\]\(https:\/\/trail\.example(\/img\/[^)]+)\)/.exec(copy)?.[1];
	assert.ok(src && !src.includes("tree") && fs.existsSync(path.join(dir, "dist", src)), copy);
});

test("minify_xml_reaches_the_feed_and_the_sitemap_plugins_write", () => {
	// `xml: true` says "such as feeds and sitemaps", and it minified only a template's own XML:
	// the plugins' files are written outside the transforms (the Stump Café study).
	const dir = project({
		"ssqch.config.js": "import { minifyPlugin } from \"ssqch/minify\";\nimport { feedPlugin } from \"ssqch/rss\";\nimport { sitemapPlugin } from \"ssqch/sitemap\";\nexport default { dirs: { input: \"src\", output: \"dist\" }, plugins: [minifyPlugin({ xml: true }), sitemapPlugin({ url: \"https://trail.example\" }), feedPlugin({ url: \"https://trail.example\", title: \"Trail notes\", collection: \"posts\" })] };\n",
		"src/posts/cedar.md": "---\ntitle: Cedar Trail\ndate: 2026-11-01\ntags: posts\n---\nPine cones.\n",
		"src/index.md": "# Home\n",
	}, "minify-generated-xml");
	const r = ssqch(["build", "--root", dir, "-q"]);
	assert.ok(r.ok, r.log);
	for (const file of ["dist/sitemap.xml", "dist/feed.xml"]) {
		const xml = read(dir, file);
		assert.ok(!/>\s+</.test(xml), `${file}:\n${xml}`);
	}
});

test("llms_txt_for_a_part_of_the_site_and_an_optional_section", () => {
	const dir = tempDir("llms-paths");
	const config = (options) => `import { llmsPlugin } from "ssqch/llms";\nexport default { data: { layout: "base.jinja" }, plugins: [llmsPlugin(${options})] };\n`;
	write(dir, {
		"ssqch.config.js": config(`{ url: "https://trail.example", title: "Trail Guide", paths: ["/docs/", { path: "/docs/api/", title: "Trail API", description: "Every endpoint." }], section: (page) => (page.data.old ? "Optional" : undefined) }`),
		"_includes/base.jinja": "<html><head><link rel=\"describedby\" href=\"{{ llmsTxt(page.url) }}\"></head><body><main>{{ content | safe }}</main></body></html>",
		"index.md": "# Home\n",
		"old.md": "---\nold: true\ndescription: The 2019 trail map.\n---\n# Old map\n",
		"news.md": "# News\n",
		"docs/index.md": "# Docs\n",
		"docs/guide/start.md": "---\ndescription: Where to start.\n---\n# Start\n",
		"docs/api/index.md": "# API\n",
		"docs/api/trails.md": "# Trails\n",
	});
	const r = ssqch(["build", "--root", dir, "-q"]);
	assert.ok(r.ok, r.log);
	assert.equal(read(dir, "_site/llms.txt"), "# Trail Guide\n\n## Pages\n\n- [Home](https://trail.example/index.md)\n\n## Docs\n\n- [Docs](https://trail.example/docs/llms.txt)\n\n## News\n\n- [News](https://trail.example/news/index.md)\n\n## Optional\n\n- [Old map](https://trail.example/old/index.md): The 2019 trail map.\n");
	assert.equal(read(dir, "_site/docs/llms.txt"), "# Trail Guide: Docs\n\n## Pages\n\n- [Docs](https://trail.example/docs/index.md)\n\n## Api\n\n- [Trail API](https://trail.example/docs/api/llms.txt): Every endpoint.\n\n## Guide\n\n- [Start](https://trail.example/docs/guide/start/index.md): Where to start.\n");
	assert.equal(read(dir, "_site/docs/api/llms.txt"), "# Trail API\n\n> Every endpoint.\n\n## Pages\n\n- [API](https://trail.example/docs/api/index.md)\n\n## Trails\n\n- [Trails](https://trail.example/docs/api/trails/index.md)\n");
	// The layout links the file that covers each page.
	assert.ok(read(dir, "_site/docs/guide/start/index.html").includes("href=\"/docs/llms.txt\""));
	assert.ok(read(dir, "_site/docs/api/trails/index.html").includes("href=\"/docs/api/llms.txt\""));
	assert.ok(read(dir, "_site/news/index.html").includes("href=\"/llms.txt\""));

	// Past the budget, pages from the end move into "Optional", without their notes.
	// The last page's note is what it takes to fit 5 characters under.
	const tightConfig = (budget) => config(`{ title: "Trail Guide", budget: ${budget}, section: () => "Trails" }`);
	write(dir, { "ssqch.config.js": tightConfig(false), "_includes/base.jinja": "{{ content | safe }}" });
	assert.ok(ssqch(["build", "--root", dir, "-q"]).ok);
	const roomy = read(dir, "_site/llms.txt");
	assert.ok(roomy.endsWith("- [Old map](/old/index.md): The 2019 trail map.\n"), roomy);
	write(dir, { "ssqch.config.js": tightConfig(roomy.length - 5) });
	const tight = ssqch(["build", "--root", dir, "-q"]);
	assert.ok(tight.ok, tight.log);
	const txt = read(dir, "_site/llms.txt");
	assert.equal(txt, roomy.replace("- [Old map](/old/index.md): The 2019 trail map.\n", "\n## Optional\n\n- [Old map](/old/index.md)\n"));
	assert.ok(txt.length <= roomy.length - 5);
	// A budget the notes can't make up leaves the file as it is, and says so.
	write(dir, { "ssqch.config.js": config(`{ budget: 20 }`) });
	const over = ssqch(["build", "--root", dir]);
	assert.ok(over.ok && over.log.includes("over the budget of 20 even without its pages' notes: give a part of the site an llms.txt of its own"), over.log);
	assert.ok(!read(dir, "_site/llms.txt").includes("## Optional"));

	write(dir, { "ssqch.config.js": config(`{ paths: ["/missing/"] }`) });
	const empty = ssqch(["build", "--root", dir]);
	assert.ok(empty.ok && empty.log.includes("no listed pages under /missing/, so /missing/llms.txt isn't written"), empty.log);
	assert.ok(!fs.existsSync(path.join(dir, "_site/missing/llms.txt")));
	for (const [options, says] of [[`{ paths: ["docs"] }`, "must be a folder's URL path, starting and ending with /"], [`{ paths: "/docs/" }`, "paths must be a list"], [`{ paths: [{ path: "/docs/", name: "x" }] }`, "has `name`, which isn't an option"], [`{ budget: "big" }`, "budget must be a number of characters"]]) {
		write(dir, { "ssqch.config.js": config(options) });
		const bad = ssqch(["build", "--root", dir]);
		assert.ok(!bad.ok && bad.log.includes(says), `${options}: ${bad.log}`);
	}
});

// Found moving a Gatsby blog (2026-11-27, I1): Gatsby, Hugo and Docusaurus keep a site's pictures
// in `static/`, which `passthrough` publishes at `/`, and imagePlugin() said "image not found" for
// each one the build had just published. A picture is found there by its URL too, and one that
// isn't anywhere says every place it was looked for.
test("images_in_a_passthrough_folder_are_found", () => {
	const dir = tempDir("image-passthrough");
	write(dir, {
		"ssqch.config.js": "import { imagePlugin } from \"ssqch/image\";\nexport default { dirs: { input: \"src\" }, passthrough: [{ static: \"/\" }], plugins: [imagePlugin({ widths: [100] })] };\n",
		"src/index.md": "![A pine cone](/media/cone.png)\n\n![Gone](/media/gone.png)\n",
	});
	fs.mkdirSync(path.join(dir, "static/media"), { recursive: true });
	fs.writeFileSync(path.join(dir, "static/media/cone.png"), PNG);
	const r = ssqch(["build", "--root", dir]);
	assert.ok(r.ok, r.log);
	const html = read(dir, "_site/index.html");
	assert.match(html, /<img [^>]*src="\/img\/[^"]+-64\.png" alt="A pine cone"/, html);
	assert.ok(r.log.includes("image not found: /media/gone.png (in ./src/index.md; looked for ./src/media/gone.png and ./static/media/gone.png)"), r.log);
	assert.ok(!r.log.includes("not found: /media/cone.png"), r.log);
});

// Added after 0.24.2, from the 2026-12-30 runs: `footnotes` gets a list, and the hook was skipped
// for anything but an object, so the build stopped with "no template for `hooks/footnotes`".
test("a_plugins_footnotes_hook_gets_the_list_of_notes", () => {
	const dir = tempDir("footnotes-hook");
	write(dir, {
		"ssqch.config.js": "export default { dirs: { input: \"src\", output: \"dist\" }, plugins: [{ name: \"notes\", markdown: { hooks: { footnotes: (notes) => `<aside>${notes.map((n) => n.label + n.content.trim()).join(\"\")}</aside>` } } }] };\n",
		"src/index.md": "Pine[^a].\n\n[^a]: Tall.\n",
	});
	const r = ssqch(["build", "--root", dir, "-q"]);
	assert.ok(r.ok, r.log);
	assert.ok(read(dir, "dist/index.html").includes("<aside>a<p>Tall.</p></aside>"), read(dir, "dist/index.html"));
});

// DELIBERATE: the first Atom feed keeps its ID. Later feeds need identities of their own.
test("atom IDs distinguish feeds, survive moves and leave entry IDs alone", () => {
	const dir = project({
		"src/cedar.md": "---\ntags: posts\ndate: 2026-01-01\nfeedId: https://old.example/cedar/\n---\nCedar",
	}, "atom-ids");
	const configure = (extra) => write(dir, { "ssqch.config.js": `import { feedPlugin } from "ssqch/rss";
const feed = (options) => feedPlugin({ url: "https://cedar.example", title: "Cedar", ...options });
export default {
	dirs: { input: "src", output: "dist" },
	schemas: { posts: { fields: {}, unknown: "error" } },
	plugins: [feed({format:"rss", output:"/news.xml"}), feed({}), feed({output:"/gear.xml"}), feed({output:"/trails.xml", ${extra}})]
};` });
	configure('atomId:"urn:cedar:trails"');
	const result = build(dir, ["--base", "/park"]);
	assert.ok(result.ok, result.log);
	for (const [file, id] of [["feed", "https://cedar.example/park/"], ["gear", "https://cedar.example/park/gear.xml"], ["trails", "urn:cedar:trails"]]) {
		const feed = read(dir, `dist/${file}.xml`);
		assert.ok(feed.includes(`<id>${id}</id>`) && feed.includes("<id>https://old.example/cedar/</id>"), feed);
	}
	for (const [options, error] of [['atomId:"relative"', "absolute URI"], ['atomId:"https://cedar.example/"', "share the ID"], ['atomId:"urn:abc", format:"rss"', "only for Atom"]]) {
		configure(options);
		const bad = build(dir);
		assert.ok(!bad.ok && bad.log.includes(error), bad.log);
	}
});

test("a missing feed image in a passthrough folder names the path once", () => {
	const dir = project({
		"ssqch.config.js": 'import { feedPlugin } from "ssqch/rss"; export default { dirs: { input:"src" }, passthrough:["src/media"], plugins:[feedPlugin({ title:"Pond", url:"https://pond.example" })] };',
		"src/media/other.svg": "<svg/>",
		"src/pond.md": "---\ntags: posts\n---\n![Pond](/media/pond.svg)",
	}, "feed-image");
	const r = build(dir);
	assert.ok(r.ok && r.log.includes("looked for ./src/media/pond.svg)"), r.log);
});
