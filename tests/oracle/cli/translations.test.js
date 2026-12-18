import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { changeAndWait, serveSite, waitFor } from "../lib/serve.js";
import { REPO, exists, project, read, ssqch, ssqchOk, tempDir, write } from "../lib/ssqch.js";

const spanishGuide = "src/en/primeros-pasos.md";
const englishOutput = "dist/en/getting-started/index.html";
const spanishOutput = "dist/es/empezar/index.html";
const siteAddress = "https://trail.example/handbook";

const docsConfig = (alternates = "") => `
import { linksPlugin } from "ssqch/links";
import { sitemapPlugin } from "ssqch/sitemap";
export default {
	dirs: { input: "src", output: "dist" },
	templateFormats: ["md", "liquid"],
	base: "/handbook",
	locales: ["es", "en"],
	leaveNoTrace: true,
	data: { layout: "manual.liquid" },
	plugins: [
		sitemapPlugin({ url: "https://trail.example", exclude: ["/es/acceso/"], ${alternates} }),
		linksPlugin(),
	],
};
`;

const spanishPage = (permalink) => `---
lang: ES
translationKey: getting-started
permalink: /{{ page.lang }}/${permalink}/
---
# Primeros pasos
`;

function manual() {
	return project({
		"ssqch.config.ts": docsConfig(),
		"src/_includes/manual.liquid": `<!doctype html>
<html lang="{{ page.lang }}">
<body>
<nav aria-label="Language">
{% for translation in page.translations -%}
<a hreflang="{{ translation.lang }}" href="{{ translation.url }}" data-url="{{ translation.url }}">{{ translation.lang }}</a>
{% endfor -%}
</nav>
{{ content }}
</body>
</html>
`,
		"src/en/getting-started.md": "---\ntranslationKey: getting-started\n---\n# Getting started\n",
		[spanishGuide]: spanishPage("empezar"),
		"src/en/packing.md": "---\ntranslationKey: packing\n---\n# Packing list\n",
		"src/es/equipo.md": "---\ntranslationKey: packing\ndraft: true\n---\n# Lista de equipo\n",
		"src/es/borrador.md": "---\ntranslationKey: packing\npermalink: false\n---\n# Notas\n",
		"src/en/access.md": "---\ntranslationKey: access\n---\n# Access\n",
		"src/es/acceso.md": "---\ntranslationKey: access\n---\n# Acceso\n",
		"src/en/permits.md": "---\ntranslationKey: permits\n---\n# Permits\n",
		"src/es/permisos.md": "---\ntranslationKey: permits\nsitemap: false\n---\n# Permisos\n",
		"src/en/credits.md": "# Credits\n",
	}, "translations-manual");
}

function switcher(html, lang) {
	assert.ok(html.includes(`<html lang="${lang}">`), html);
	return Array.from(html.matchAll(/<a hreflang="([^"]+)" href="([^"]+)" data-url="([^"]+)"/g), ([, language, href, url]) => [language, href, url]);
}

function sitemapEntries(dir) {
	const xml = read(dir, "dist/sitemap.xml");
	return new Map(Array.from(xml.matchAll(/<url>\s*<loc>([^<]+)<\/loc>([\s\S]*?)<\/url>/g), ([, loc, entry]) => [
		loc.replace(siteAddress, ""),
		Array.from(entry.matchAll(/<xhtml:link rel="alternate" hreflang="([^"]+)" href="([^"]+)"\/>/g), ([, lang, href]) => [lang, href]),
	]));
}

test("multilingual docs link published translations at their final URLs", () => {
	const dir = manual();
	const args = ["build", "--root", dir, "--format", "json"];
	const result = ssqch(args);
	assert.ok(result.ok, result.log);
	const { warnings } = JSON.parse(result.stdout);
	assert.equal(warnings.length, 1, result.log);
	assert.match(warnings[0].message, /\bpacking\b/);
	assert.match(warnings[0].message, /\bes\b/);
	assert.equal(warnings[0].file, "src/en/packing.md");

	const introLinks = [
		["es", "/handbook/es/empezar/", "/es/empezar/"],
		["en", "/handbook/en/getting-started/", "/en/getting-started/"],
	];
	assert.deepEqual(switcher(read(dir, englishOutput), "en"), introLinks);
	assert.deepEqual(switcher(read(dir, spanishOutput), "es"), introLinks);
	assert.deepEqual(switcher(read(dir, "dist/en/packing/index.html"), "en"), [
		["en", "/handbook/en/packing/", "/en/packing/"],
	]);
	assert.deepEqual(switcher(read(dir, "dist/en/credits/index.html"), "en"), []);
	for (const file of ["dist/es/equipo/index.html", "dist/es/borrador/index.html"]) {
		assert.equal(exists(dir, file), false, file);
	}

	assert.match(read(dir, "dist/sitemap.xml"), /xmlns:xhtml="http:\/\/www\.w3\.org\/1999\/xhtml"/);
	const sitemap = sitemapEntries(dir);
	const introAlternates = introLinks.map(([lang, , url]) => [lang, siteAddress + url]);
	assert.deepEqual(sitemap.get("/en/getting-started/"), introAlternates);
	assert.deepEqual(sitemap.get("/es/empezar/"), introAlternates);
	for (const url of ["/en/packing/", "/en/credits/", "/en/access/", "/en/permits/"]) {
		assert.deepEqual(sitemap.get(url), [], url);
	}
	for (const url of ["/es/equipo/", "/es/borrador/", "/es/acceso/", "/es/permisos/"]) {
		assert.equal(sitemap.has(url), false, url);
	}
	assert.deepEqual(switcher(read(dir, "dist/en/permits/index.html"), "en"), [
		["es", "/handbook/es/permisos/", "/es/permisos/"],
		["en", "/handbook/en/permits/", "/en/permits/"],
	]);

	write(dir, {
		"ssqch.config.ts": docsConfig(`alternates: page => page.url === "/en/getting-started/"
			? [{ hreflang: "x-default", href: page.url }]
			: undefined`),
	});
	ssqchOk(args);
	const custom = sitemapEntries(dir);
	assert.deepEqual(custom.get("/en/getting-started/"), [["x-default", siteAddress + "/en/getting-started/"]]);
	assert.deepEqual(custom.get("/es/empezar/"), []);
});

test("serving a multilingual manual updates links on the other language's page", async () => {
	const dir = manual();
	const { server, info } = await serveSite(dir, [], {
		logFile: path.join(tempDir("translations-serve-log"), "serve.log"),
	});
	try {
		assert.ok(info.ok, server.log());
		assert.deepEqual(switcher(read(dir, "dist/es/equipo/index.html"), "es"), []);
		assert.deepEqual(switcher(read(dir, "dist/en/packing/index.html"), "en"), [
			["en", "/handbook/en/packing/", "/en/packing/"],
		]);
		const english = path.join(dir, englishOutput);
		await waitFor(english, 'href="/handbook/es/empezar/"');
		const href = 'href="/handbook/es/comenzar/"';
		await changeAndWait(path.join(dir, spanishGuide), spanishPage("comenzar"), english, href);
		assert.deepEqual(switcher(read(dir, englishOutput), "en"), [
			["es", "/handbook/es/comenzar/", "/es/comenzar/"],
			["en", "/handbook/en/getting-started/", "/en/getting-started/"],
		]);
		await waitFor(path.join(dir, "dist/sitemap.xml"), `href="${siteAddress}/es/comenzar/"`);
		assert.equal(exists(dir, "dist/es/comenzar/index.html"), true);
	} finally {
		await server.stop();
	}
});

test("a multilingual catalog groups computed size-one pages by product", () => {
	const dir = project({
		"sitesquatch.toml": 'input = "src"\noutput = "dist"\ntemplate_formats = ["liquid"]\nlocales = ["en", "es"]\n',
		"src/_data/catalog.json": JSON.stringify([
			{ sku: "pine", lang: "es", slug: "crujiente", name: "Crujiente de piñón" },
			{ sku: "cedar", lang: "en", slug: "cedar-trail-mix", name: "Cedar Trail Mix" },
			{ sku: "pine", lang: "en", slug: "pine-cone-crunch", name: "Pine Cone Crunch" },
			{ sku: "cedar", lang: "es", slug: "mezcla", name: "Mezcla del sendero" },
		]),
		"src/product.liquid": `---
pagination: { data: catalog, size: 1, alias: product }
computed:
  lang: "{{ product.lang }}"
  translationKey: "{{ product.sku }}"
permalink: "/{{ page.lang }}/products/{{ product.slug }}/"
---
<html lang="{{ page.lang }}">
<h1>{{ product.name }}</h1>
{% for translation in page.translations -%}
<a hreflang="{{ translation.lang }}" href="{{ translation.url }}" data-url="{{ translation.url }}">{{ translation.lang }}</a>
{% endfor -%}
</html>
`,
	}, "translations-catalog");
	const result = ssqch(["build", "--root", dir, "--format", "json"]);
	assert.ok(result.ok, result.log);
	assert.deepEqual(JSON.parse(result.stdout).warnings, []);
	for (const [english, spanish] of [["pine-cone-crunch", "crujiente"], ["cedar-trail-mix", "mezcla"]]) {
		const urls = [`/en/products/${english}/`, `/es/products/${spanish}/`];
		const links = urls.map((url) => [url.slice(1, 3), url, url]);
		for (const [lang, url] of links) {
			assert.deepEqual(switcher(read(dir, `dist${url}index.html`), lang), links);
		}
	}
});

test("a duplicate translation names both pages competing for the language", () => {
	const dir = manual();
	write(dir, { "src/es/empezar.md": "---\ntranslationKey: getting-started\npermalink: /es/otra-guia/\n---\n# Otra guía\n" });
	const result = ssqch(["build", "--root", dir, "--format", "json"]);
	assert.equal(result.ok, false, result.log);
	const { errors } = JSON.parse(result.stdout);
	assert.equal(errors.length, 1, result.log);
	assert.match(errors[0].message, /getting-started/);
	assert.match(errors[0].message, /\bes\b/);
	assert.match(errors[0].message, /src\/en\/primeros-pasos\.md/);
	assert.match(errors[0].message, /src\/es\/empezar\.md/);
});

test("the multilingual example replaces a fallback when its translation arrives", () => {
	const dir = tempDir("translated-snacks");
	const example = path.join(REPO, "examples/sites/multilingual");
	for (const file of ["src", "ssqch.config.js"]) fs.cpSync(path.join(example, file), path.join(dir, file), { recursive: true });
	const build = () => ssqchOk(["build", "--root", dir]);
	build();
	const spanish = () => read(dir, "dist/es/snacks/index.html");
	assert.match(spanish(), /rel="canonical" href="\/en\/snacks\/"/);
	assert.match(spanish(), /<main lang="en">/);
	assert.doesNotMatch(read(dir, "dist/sitemap.xml"), /\/es\/snacks\//);
	write(dir, {
		"src/en/snacks.md": read(dir, "src/en/snacks.md").replace("key: snacks", "translationKey: snacks"),
		"src/es/snacks.md": "---\ntitle: Bocadillos\ntranslationKey: snacks\n---\nHay bocadillos.\n",
	});
	build();
	assert.match(spanish(), /<h1>Bocadillos<\/h1>/);
	assert.doesNotMatch(spanish(), /rel="canonical"/);
	assert.match(read(dir, "dist/en/snacks/index.html"), /rel="alternate" hreflang="es" href="\/es\/snacks\/"/);
	assert.match(read(dir, "dist/sitemap.xml"), /hreflang="es" href="https:\/\/sitesquatch.dev\/es\/snacks\/"/);
});
