import assert from "node:assert/strict";
import { test } from "node:test";
import { publicationFiles, publicationXml } from "./publication-files.ts";

const origin = "https://trail.example";

function inspect(files: Record<string, string>, page: string) {
	return publicationFiles(Object.keys(files), (file) => files[file], page, (href, from, target) => {
		const url = new URL(href, `${origin}/base/${from}`);
		if (url.origin !== origin || !url.pathname.startsWith("/base/")) return false;
		const file = url.pathname.slice("/base/".length);
		return (file.endsWith("/") ? `${file}index.html` : file) === target;
	});
}

test("finds sitemap locations and feed permalinks, including custom filenames", () => {
	const files = {
		"meta/latest.atom": `<?xml version="1.0"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <link href="${origin}/base/meta/latest.atom" rel="self"/>
  <entry><id>tag:older-url</id><link href="../page/?p=1&amp;q=2" rel='alternate'/>
  <content><![CDATA[<entry><link href="/base/other/"/></entry>]]></content></entry>
</feed>`,
		"meta/guide.xml": `<urlset><url><loc>${origin}/base/page/</loc>
<xhtml:link href="/base/other/" rel="alternate"/><image:image><image:loc>/base/other/</image:loc></image:image></url>
<!-- <url><loc>/base/other/</loc></url> --></urlset>`,
		"feeds/posts.xml": `<rss><channel><link>/base/other/</link>
<item><link><![CDATA[/base/page/?p=1&q=2]]></link><guid>/base/other/</guid></item>
<item><link>/base/where/</link><description>&lt;link&gt;/base/other/&lt;/link&gt;</description></item>
</channel></rss>`,
		"other.xml": '<feed><entry><link rel="self" href="/base/page/"/></entry></feed>',
		"something.xml": "<something><url><loc>/base/page/</loc></url></something>",
	};
	assert.deepEqual(inspect(files, "page/index.html"), {
		sitemaps: ["meta/guide.xml"], feeds: ["feeds/posts.xml", "meta/latest.atom"], llmsLists: [],
		markdownCopy: null, markdownLinkedFrom: [], llmsFullCopy: false,
	});
	assert.deepEqual(inspect(files, "other/index.html").sitemaps, []);
	assert.deepEqual(inspect(files, "other/index.html").feeds, []);
	assert.equal(publicationXml(files["meta/latest.atom"]).self, `${origin}/base/meta/latest.atom`);
});

test("finds nested llms.txt listings and distinguishes listing, Markdown copy and aggregate entry", () => {
	const files = {
		"llms.txt": "# Trail Guide\n\n## Docs\n\n- [Docs](docs/llms.txt)\n",
		"docs/llms.txt": "# Trail Guide: Docs\n\n## Guides\n\n- [Cedar](cedar/index.md): See [Pine](pine/)\n- [Oak](oak/)\n",
		"docs/cedar/index.md": "# Cedar\n\n[It's me](/base/docs/cedar/)\n",
		"docs/index.md": "# Docs\n\nRead [Cedar][tree].\n\n[tree]: cedar/index.md\n",
		"docs/pine/index.md": "# Pine\n\n[Pine and Oak](../oak/)\n",
		"llms-full.txt": "# Trail Guide\n\n---\nurl: /base/docs/cedar/\n---\n\n# Cedar\n\n[Only a self-link](/base/docs/cedar/)\n\n---\nurl: /base/docs/pine/\n---\n\n# Pine\n\n[Oak](/base/docs/oak/)\n",
	};
	assert.deepEqual(inspect(files, "docs/cedar/index.html"), {
		sitemaps: [], feeds: [], llmsLists: ["docs/llms.txt"], markdownCopy: "docs/cedar/index.md",
		markdownLinkedFrom: ["docs/index.md"], llmsFullCopy: true,
	});
	assert.deepEqual(inspect(files, "docs/oak/index.html"), {
		sitemaps: [], feeds: [], llmsLists: ["docs/llms.txt"], markdownCopy: null,
		markdownLinkedFrom: ["docs/pine/index.md", "llms-full.txt"], llmsFullCopy: false,
	});
	assert.deepEqual(inspect(files, "docs/pine/index.html").llmsLists, []);
	delete (files as Partial<typeof files>)["docs/cedar/index.md"];
	assert.deepEqual(inspect(files, "docs/cedar/index.html").llmsLists, ["docs/llms.txt"]);
	assert.equal(inspect(files, "docs/cedar/index.html").markdownCopy, null);
});

test("ignores links and aggregate headers in Markdown examples, images, comments and plain text", () => {
	const examples = "A plain URL https://trail.example/base/guide.html, an image ![Guide](/base/guide.html), and `[Guide](/base/guide.html)`.\n\n<!-- [Guide](/base/guide.html)\n\n---\nurl: /base/guide.html\n---\n-->\n\n```md\n---\nurl: /base/guide.html\n---\n\n[Guide](/base/guide.html)\n```\n\n    [Guide](/base/guide.html)\n\n[unused]: /base/guide.html\n";
	const files = {
		"intro.md": examples,
		"llms.txt": examples,
		"llms-full.txt": examples,
		"guide.md": "# Guide",
	};
	assert.deepEqual(inspect(files, "guide.html"), {
		sitemaps: [], feeds: [], llmsLists: [], markdownCopy: "guide.md", markdownLinkedFrom: [], llmsFullCopy: false,
	});
	files["llms-full.txt"] += "\n[Guide](/base/guide.html)\n";
	assert.deepEqual(inspect(files, "guide.html").markdownLinkedFrom, ["llms-full.txt"]);
});
