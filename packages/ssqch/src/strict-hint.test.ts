import { test } from "node:test";
import assert from "node:assert/strict";
import { didYouMean, loopItem, undefinedMessage, undefinedOnLine } from "./strict-hint.ts";

const data = { title: "Snacks", t: { buttons: { allSnacks: "All snacks" } }, posts: [{ title: "Pine" }] };

test("an undefined name gets the nearest name beside it", () => {
	assert.equal(undefinedMessage("t.buttons.allSnaks", data), "`t.buttons.allSnaks` is undefined (strict is on; did you mean `t.buttons.allSnacks`?)");
	assert.equal(undefinedMessage("titel", data), "`titel` is undefined (strict is on; did you mean `title`?)");
	assert.equal(didYouMean("posts[0].titel", data), "; did you mean `posts[0].title`?");
	// Nothing close, nothing rendering, or a loop's variable (`post` isn't the data's): no guess.
	assert.equal(didYouMean("t.buttons.pinecones", data), "");
	assert.equal(didYouMean("titel", undefined), "");
	assert.equal(didYouMean("post.titel", { posts: [] }), "");
});

test("the one undefined name on a line is found", () => {
	assert.equal(undefinedOnLine("<h1>{{ title }}</h1><a>{{- t.buttons.allSnaks | upper -}}</a>", "{{", "}}", data), "t.buttons.allSnaks");
	// Two names that could be it: neither is named.
	assert.equal(undefinedOnLine("{{ item.name }} {{ item.nme }}", "{{", "}}", data), undefined);
	assert.equal(undefinedOnLine("{{ title }}", "{{", "}}", data), undefined);
});

test("a loop's variable is read against its list's first item", () => {
	const posts = { posts: [{ url: "/pine/", data: { site: "Trails", title: "Pine" } }], trails: { cedar: { length: 3 } } };
	const before = "<ul>\n{% for post in posts %}\n<li>";
	assert.equal(didYouMean("post.data.titel", posts, before), "; did you mean `post.data.title`?", "two letters swapped beat another name two edits away");
	assert.equal(didYouMean("post.dta.title", posts, before), "; did you mean `post.data`?");
	assert.equal(undefinedMessage("post.ur", posts, before), "`post.ur` is undefined (strict is on; did you mean `post.url`?)");
	// The innermost loop over the name, a pair's value, Liquid's arguments and Edge's @each.
	assert.deepEqual(loopItem("post", "{% for post in trails %}{% for post in posts limit:2 %}", posts), posts.posts[0]);
	assert.deepEqual(loopItem("trail", "{%- for name, trail in trails -%}", posts), { length: 3 });
	assert.deepEqual(loopItem("post", "@each((post, i) in posts)", posts), posts.posts[0]);
	// No loop, a list the data hasn't, or an empty one: no guess.
	assert.equal(didYouMean("post.titel", posts, "<p>"), "");
	assert.equal(loopItem("post", "{% for post in collections.posts %}", posts), undefined);
	assert.equal(loopItem("post", "{% for post in empty %}", { empty: [] }), undefined);
	// The loop's other names on the line pass, and so does a call.
	assert.equal(undefinedOnLine("<a href=\"{{ post.url }}\">{{ post.data.titel }}</a> {{ upper(post.url) }}", "{{", "}}", posts, before), "post.data.titel");
});
