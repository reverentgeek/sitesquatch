---
title: "Find a missing page"
description: "Use ssqch trace to find out why a page was skipped or why readers can't find it in your blog or docs."
---
<img align="right" src="../../../docs/assets/stickers/axe-stump.svg" alt="" width="110">

Can you open the page if you type its address?

- **No.** [Trace the source file](#why-didnt-my-page-build) to see whether a draft setting or a rule in your config kept it out of the build.
- **Yes.** [Check the built site](#where-can-readers-find-my-page) to see which pages link to it, whether it appears in the feed, or [why it's missing from the sidebar](#a-guide-with-no-links).

These examples use [Node.js 24 or newer](install.md). Try them in fresh folders so you can change what gets published without touching your own site.

## Why didn't my page build?

Create a blog and switch to its folder. If you're using the blog from [Build your first site](field-guide.md), stop the preview and work in `my-site` instead.

```sh
npx ssqch init my-blog
cd my-blog
```

Open `src/posts/the-stump-has-moved.md`. Add `draft: true` just below the first `---`. The whereabouts of the stump are still in dispute.

Run these commands one at a time. Use the file name because a skipped post might never get a URL.

```sh
npx ssqch trace src/posts/the-stump-has-moved.md --env production
npx ssqch trace src/posts/the-stump-has-moved.md --env development
```

**Production** shows what happens when you build to publish. The first command exits with an error and points to `draft: true` on line 2. That's why the post was skipped.

**Development** shows what the local preview sees. Look for `/posts/the-stump-has-moved/` and the file it would write. Neither command writes the page.

Remove the `draft: true` line and repeat the production command. You should see the same URL you saw in development.

### A template went missing after a move

Suppose your old site had a separate contact form. You brought along a rule to ignore it, and now you want SiteSquatch to build that page.

In the blog, create `src/contact.jinja` with `<h1>Contact</h1>`. In `ssqch.config.js`, add this line just below `dirs`.

```js
  ignore: ["contact.jinja"],
```

```sh
npx ssqch trace src/contact.jinja
```

The error names `contact.jinja` in `ignore`. The rule starts inside `src`, so it matches even though it doesn't say `src/`. Remove the line you added and run the command again. Look for `Writes  dist/contact/index.html`.

## Where can readers find my page?

Use the same blog with the draft line removed. Add these two lines below the first `---` in `src/posts/the-stump-has-moved.md`.

```yaml
sitemap: false
llms: false
```

Build the blog, then ask `--in-output` to check the files in `dist`. It reads the last local build. It doesn't rebuild or visit your live site.

```sh
npx ssqch build
npx ssqch trace /posts/the-stump-has-moved/ --in-output
```

Look for three things in the report.

- **Page file** says `present`. Anyone with the address can read the post once you publish the build.
- **Sitemaps** and **llms.txt listings** both say `(0)`. The post has no Markdown copy of its own.
- **HTML pages linking here** lists the home page and the stumps tag page. **Feeds** lists `feed.xml`, which still contains the post. Even the home page's Markdown copy links to it.

If you want to keep a post unpublished, use `draft: true`. Leaving it out of a list doesn't make it private.

To put the post back on both lists, remove the two lines, then repeat **both** commands. You should see `sitemap.xml`, `llms.txt`, and `posts/the-stump-has-moved/index.md`.

### A guide with no links

In a terminal outside the blog folder, create a docs site and add a guide. Leave the sidebar alone for now.

```sh
npx ssqch init my-docs --starter docs
cd my-docs
npx ssqch new docs/guides --title "Trail cameras"
npx ssqch build
npx ssqch trace /docs/guides/trail-cameras/ --in-output
```

The build warns that the guide is missing from the sidebar. It can still report `0 broken`. A link that nobody added is remarkably hard to break.

The report shows a page file, a sitemap entry, and a Markdown copy. But **HTML pages linking here** and **HTML pages linking here in navigation** both say `(0)`.

In `src/_data/nav.yml`, add this line directly below the Deploying entry, with the same indentation.

```yaml
    - { title: Trail cameras, url: /docs/guides/trail-cameras/ }
```

Repeat the build and trace commands. The warning should disappear and the navigation results should now include `docs/index.html`. If you meant to leave the guide off the sidebar, use [`sidebar: false`](field-guide.md#checking-the-docs-sidebar) and link to it from a related page.

For the full list of checks, including what the report can't tell you about search or JavaScript, see the [`--in-output` reference](where-values-come-from.md#--in-output).
