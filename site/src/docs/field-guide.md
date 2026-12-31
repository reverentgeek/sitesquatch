---
title: "Field guide: build your first site"
navTitle: "Build your first site"
description: "Change one title and see it update in three places. Then build a small blog from scratch."
---
<img align="right" src="../../../docs/assets/stickers/compass.svg" alt="" width="110">

Start with a working blog. You'll change a post's title once and see it update in three places. You'll need [Node.js 24 or newer](install.md) and a text editor.

In a terminal, go to the folder where you want to keep your project. The first command creates a blog in a new folder called `my-site`. The last one starts a local preview.

```sh
npx ssqch init my-site
cd my-site
npx ssqch serve
```

Open the address the server prints (usually <http://localhost:8080>). Leave the terminal running while you edit.

## Change one title

Open `my-site/src/posts/i-know-what-i-saw.md` in your editor. Replace the line that says `title: I Know What I Saw` with this one.

```yaml
title: I Know What I Probably Saw
```

Save the file. Look for `Fresh tracks` in the terminal. If nothing happens, restart with `SSQCH_WATCH=poll npx ssqch serve` and save another change. See [local preview](local-preview.md) for PowerShell and other checks. Now check where the new title appears.

1. **Home page.** Find the new title in the list of posts. Follow the link to read the post.
2. **Topic list.** Choose **Tags**, then **sightings**. A tag groups related posts. This one puts your post in the sightings list.
3. **News feed.** Open `my-site/dist/feed.xml` in your editor and search for the new title. People who follow the blog in a feed reader get their list of posts from this file.

Three updates. You only had to revise your testimony once.

You can keep the blog and [write your next post](new-pages.md). To share it, stop the preview with Ctrl+C and [publish your site](deploying.md). If an edit didn't show up, [check the preview](local-preview.md#a-page-that-looks-out-of-date).

If a post shows up in the preview but disappears when you publish, [find out why it was skipped](finding-a-missing-page.md).

## What init writes

The starter gives you a home page, seven posts, a page for each tag, a tag index, an Atom feed at `/feed.xml`, and a 404 page. Change the navigation in `src/_includes/layout.jinja` and every page that uses that layout gets the new links.

Before publishing, replace `https://example.com` in `src/_data/site.json` with your site's address and rebuild so feed links take readers to your site. While you're still choosing a domain, `ssqch patrol --allow placeholder-url` lets you [check the rest of the site](patrol.md) locally.

For a documentation site or a project that already has files, see [Starter options](#starter-options).

## Build a site by hand

Want to see how the blog works? Build a smaller one with a single post. When you add another post, its link will appear on the home page automatically.

Stop the preview with Ctrl+C. In a **separate empty folder**, create the four files below. This keeps your first blog intact.

```text
ssqch.config.js
src/
  _includes/layout.jinja
  index.jinja
  posts/pine-cone-crunch.md
```

## Step 1: The config

`ssqch.config.js` sits in your project root. It tells ssqch where your source files live and where the finished site should go. The home page will use the `shout` filter to put its heading in capital letters. The exclamation point is also part of the service.

```js
// ssqch.config.js
import { defineConfig } from "ssqch";

export default defineConfig({
  dirs: { input: "src", output: "dist" },
  filters: {
    shout: (text) => `${text.toUpperCase()}!`,
  },
});
```

## Step 2: A layout

Layouts live in `src/_includes`. Save this as `src/_includes/layout.jinja`. Both pages use it. `{{ content }}` marks where each page's body goes (Jinja escapes what it prints, but `content` is already HTML, so it's marked safe):

```html
<!doctype html>
<html lang="en">
  <head><title>{{ title }}</title></head>
  <body>
    <main>{{ content }}</main>
  </body>
</html>
```

## Step 3: A post and a home page

The settings between the two `---` lines at the top of a file are its **front matter**. Here the `posts` tag adds the page to `collections.posts`, the list we'll use on the home page. Save this as `src/posts/pine-cone-crunch.md`:

```markdown
---
layout: layout.jinja
title: Pine Cone Crunch
tags: posts
---
Crunchy, foresty, and only slightly sticky.
```

Save the home page as `src/index.jinja`. It uses the filter for its heading and loops over the collection. As you add posts tagged `posts`, their links appear here without editing the home page:

```html
---
layout: layout.jinja
title: Squatch Snacks
---
<h1>{{ title | shout }}</h1>
<ul>
  {% for post in collections.posts %}
    <li><a href="{{ post.url }}">{{ post.data.title }}</a></li>
  {% endfor %}
</ul>
```

## Step 4: Build it

The post and its link on the home page now come from the same file. Run the build from your project folder to turn the two pages into HTML you can publish.

```sh
npx ssqch build
```

You'll see a summary of what it built (`--verbose` adds a line for each page as it's written):

```text
First confirmed sighting. Built in 2.75 ms (production)
  Pages   2 written from 2 templates, 410 B
  Output  dist: 2 files, 410 B
  Time    setup 224 µs, data 435 µs, read 1.54 ms, paginate 45 µs, render 205 µs, write 282 µs, copy 0 µs, after 20 µs
```

`dist/index.html` has a `SQUATCH SNACKS!` heading and a link to `/posts/pine-cone-crunch/`. You've got a website! (A site's first build is its first confirmed sighting. After that it's plain `Built in`.)

Run `npx ssqch serve` and open the address it prints. Click **Pine Cone Crunch** to check that you can reach the post. You can [publish the site](deploying.md) now or [learn more about the preview server](local-preview.md).

## Starter options

`ssqch init` creates the folder if needed. Leave off the name to use the current folder. You can also use `ssqch init --root my-site`. Naming two different folders (`ssqch init a --root b`) is an error. The only other global option `init` accepts is `--quiet`.

**Starting in an existing project?** `init` skips starter files that are already there. If you have a `package.json`, it adds missing `build` and `serve` scripts and reports what it changed. Without a `package.json`, it writes none.

The config is an ES module. In a fresh project, `init` sets `"type": "module"` in an existing `package.json`, even if `npm init -y` set it to `"commonjs"`. If the project already has JavaScript of its own, `init` preserves its `type` and uses `ssqch.config.mjs` when needed.

**Choosing a template language.** The layout and home page use [Jinja](template-languages.md#jinja-and-nunjucks) by default. You can pass `--engine edge`, `--engine liquid`, `--engine njk` (Nunjucks), `--engine hbs` (Handlebars), or `--engine ejs`. The config lists that engine in `templateFormats` and runs Markdown through it. `--engine` works with `--starter docs` too.

Writing documentation? `npx ssqch init my-docs --starter docs` creates a docs site instead. One `nav.yml` drives the sidebar, breadcrumbs, and previous/next links, so changing the order there changes navigation throughout the site. Pages include a table of contents, notes, tabs, and highlighted code. A schema checks front matter, a link checker catches broken paths, and production builds add Pagefind search. The pages are plain HTML that reads without JavaScript (a small script turns tab sections into tabs), and every file is yours to edit: there's no theme package underneath.

## Put a guide on the docs homepage

The docs starter indexes four guides for search. The guide layout adds the **View as Markdown** link and copy button. The landing page and 404 use a different layout. To open the Introduction at `/` with the guide layout, keep `src/404.md` and make these changes together.

1. Remove the starter landing page, `src/index.md`. Add `permalink: /` to the front matter in `src/docs/index.md`.
2. In `src/_data/nav.yml` change only the Introduction's URL from `/docs/` to `/`.
3. In `src/_includes/base.jinja` and `src/404.md` change links to `/docs/` to `/`. Leave links to `/docs/install/` and the other guides alone.

Run `npx ssqch build`, then `npx ssqch serve --built --port 0`. Open the address it prints. Search for a phrase from the Introduction and follow the result back to `/`. [Checking search from a script](deploying.md#checking-search-from-a-script) tests the index at that address. The live preview skips indexing.

For a site in two languages, see `node_modules/ssqch/bundled/examples/multilingual/` and `ssqch docs multilingual`.

## Checking the docs sidebar

Try [adding a guide and checking which pages link to it](finding-a-missing-page.md#a-guide-with-no-links) in a fresh docs site.

New sites from `ssqch init --starter docs` warn during `ssqch build` and `ssqch serve` when a published page from `src/docs/` is missing from `src/_data/nav.yml` or the sidebar lists the same URL more than once. The build continues, and a JSON build report lists the warnings in `warnings`. The missing-entry check uses collections, which omit pages with `excludeFromCollections: true` and include only the first pagination URL by default.

For a missing page, add its URL to a group's `pages` list, for example `- { title: Search, url: /docs/guides/search/ }`. Use the URL shown in the warning, which includes any custom permalink and leaves off the site's `base`. For a duplicate, keep one entry. To publish a page and deliberately leave it off the sidebar, omit its entry and put `sidebar: false` in its front matter. Drafts and pages with `permalink: false` don't need an entry.
