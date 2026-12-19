import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { SITE } from "../lib/docs.ts";

const dist = path.join(SITE, "dist");
const built = existsSync(path.join(dist, "index.html"));
const read = (file: string) => readFileSync(path.join(dist, file), "utf8");

test("the first blog post keeps its bookmarks and Atom ID from ReverentGeek", { skip: !built }, () => {
	const slug = "how-a-blog-can-pass-every-link-check-and-still-break-a-bookmark";
	const url = `/blog/${slug}/`;
	const post = read(url + "index.html");
	const feed = read("blog/feed.xml");
	assert.ok(read("index.html").includes('href="/blog/"'));
	assert.ok(read("blog/index.html").includes(`href="${url}"`));
	assert.ok(post.includes(`rel="canonical" href="https://sitesquatch.dev${url}"`));
	for (const id of ["where-did-the-post-go", "keep-the-name-and-the-address"]) assert.ok(post.includes(`id="${id}"`));
	assert.ok(read(url + "index.md").includes("npx ssqch diff before after"));
	assert.ok(feed.includes(`<id>https://reverentgeek.com/${slug}/</id>`));
	assert.ok(feed.includes(`<link href="https://sitesquatch.dev${url}"`));
	const video = "/assets/blog/field-report-01.mp4";
	assert.ok(existsSync(path.join(dist, video)));
	assert.ok(post.includes(`src="${video}"`));
	assert.ok(feed.includes(`https://sitesquatch.dev${video}`));
});
