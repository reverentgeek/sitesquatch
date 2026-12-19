---
title: "How a Blog Can Pass Every Link Check and Still Break a Bookmark"
coverAlt: "SiteSquatch reports 222 links checked and zero broken. So why did the bookmark break?"
description: "Rename a file, and every link on your blog can follow it. What happens to the link in last week's email? Let's find out with SiteSquatch."
metaDescription: "Compare two builds of your site with ssqch diff, spot a broken bookmark and a changed Atom feed ID, and keep the original URL with a permalink."
date: 2026-12-19
author: David Neal
authorUrl: https://reverentgeek.com/
cover: /assets/blog/the-missing-bookmark.png
permalink: /blog/how-a-blog-can-pass-every-link-check-and-still-break-a-bookmark/
feedId: https://reverentgeek.com/how-a-blog-can-pass-every-link-check-and-still-break-a-bookmark/
---

Suppose you're the author of a blog post called *I Know What I Saw*. Someone has sent you a better photograph. You'd like to add the word *Probably*.

One word. How much trouble could that be?

The post is in the starter blog that comes with [SiteSquatch](https://sitesquatch.dev/), the static site generator [I've been working on](https://reverentgeek.com/what-i-learned-building-a-static-site-generator-in-rust/). (If you're new to static site generators, [let's build a website with one](https://reverentgeek.com/why-use-a-static-site-generator-lets-build-a-website-with-sitesquatch/)!)

The post's title lives in a Markdown file. Change the title and build the blog again, and the home page, the post, the list of sightings, and the feed all pick up the correction. So do the Markdown copies. Nine files change, and the address stays put.

Now tidy up the filename to match. Change `i-know-what-i-saw.md` to `i-know-what-i-probably-saw.md`.

The next build has some encouraging news.

```text
Links   222 checked, 0 broken
```

Here's the link I'd like you to check. It's the one somebody pasted into an email last week.

<figure>
<video controls playsinline preload="none" width="432" height="540" poster="/assets/blog/field-report-01.webp" src="/assets/blog/field-report-01.mp4" aria-label="The missing bookmark, a silent walkthrough of the three edits described in this post"></video>
<figcaption><a href="https://sitesquatch.dev/assets/blog/field-report-01.mp4">Watch The Missing Bookmark</a> (45 seconds, no audio).</figcaption>
</figure>

<div id="where-did-the-post-go"></div>

## Where did the post go? Ask `ssqch diff`

The starter uses the filename to make the address. Every page on the blog that links to this post gets the new address. Last week's email is a little harder to rebuild.

Save the original build in a folder called `before` and the one with the renamed file in a separate folder called `after`. Use fresh folders so you don't pick up leftovers from an earlier build. With Node.js 24 or newer, go to their parent folder and run the `diff` command from `ssqch`, SiteSquatch's command-line tool.

```sh
npx ssqch diff before after
```

Here's the part of the report we're looking for.

```text
Added (2)
  + /posts/i-know-what-i-probably-saw/
  + /posts/i-know-what-i-probably-saw/index.md

Removed (2)
  - /posts/i-know-what-i-saw/
  - /posts/i-know-what-i-saw/index.md

...
  ~ /feed.xml
      feed entries removed (readers see them go): https://example.com/posts/i-know-what-i-saw/
      feed entries added (readers see them as new): https://example.com/posts/i-know-what-i-probably-saw/
```

There's our missing bookmark!

You can do this with two folders of HTML from the generator you already use. In the SiteSquatch 0.23.0 starter, the post moved from `/posts/i-know-what-i-saw/` to `/posts/i-know-what-i-probably-saw/`.

There's a second change that's easy to miss in a browser. The starter uses the post's URL for its Atom feed ID. The old entry dropped out of the feed. To a feed reader, the correction can look like a brand-new sighting.

<div id="keep-the-name-and-the-address"></div>

## Keep the new filename and the old address with a permalink

Put this line in the post's front matter, just below the first `---`.

```yaml
permalink: /posts/i-know-what-i-saw/
```

Build the blog one more time, and the bookmark works again! The feed entry has its original ID back, too. Compare this build with the one where only the title changed, and all 46 files match, byte for byte.

> **Note:** That's with a fresh starter that isn't in a Git repository yet. The starter gets a post's "updated" date from Git, so if you've already committed yours, that date can differ between the two builds.

### Why not just redirect the old address?

You can. Add the old address to the post's `aliases` in the starter, and SiteSquatch leaves a redirect there. That rescues the bookmark, but the feed ID still changes, so feed readers can still mistake the correction for a new post. The permalink takes care of both.

## What to ask when a coding agent edits your site

A list of what changed is what I want to see when a coding agent finishes an edit. Show me the old address, what's there now, and what else changed. It's a good question to ask when I made the edit, too.

[Try all three edits in your browser](https://sitesquatch.dev/field-reports/the-missing-bookmark/). There's a prompt for your coding agent and a walkthrough if you'd like to do the experiment yourself.
