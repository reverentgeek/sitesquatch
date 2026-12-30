---
title: "Trailhead: moving from VitePress"
navTitle: "From VitePress"
description: "Keep your VitePress Markdown, theme, and Vue components, and build them with ssqch."
---
Keep your Markdown, your theme, and your Vue components. `ssqch scout --write-draft` writes a config, a layout, and a 404 page that build your site with the theme it has now, VitePress's default one included. You can turn any of it into templates later, or never.

A large real-world VitePress docs site (111 pages, 33 component names) moved with no Markdown page edited, 99.9% of its article text the same as VitePress's, and the generator step at 0.54 s against VitePress's 5.7 s.

## Scouting

`ssqch scout` (see [Scouting a site](../trailheads.md#scouting-a-site)) reads `.vitepress/config.ts` (`srcDir`, `srcExclude`, `cleanUrls`, the sitemap's `hostname`, `head`, the markdown-it plugins it `use`s) and lists what your pages use, each with its file and line: Vue's `<script setup>` blocks, containers and the closing `:::`s Prettier indents, `-vue` fences, `[[toc]]`, every component by name with the `.vue` file it comes from and whether it has state, the front matter the theme reads (`layout`, `hero`, `outline`, `aside`, `page: true`), data loaders named like ssqch's data, and dynamic routes. `--write-draft` writes a first `ssqch.config.js`, and `ssqch baseline "pnpm run build" --from .vitepress/dist` builds the reference to compare with. Run scout again as you go: what the config or a template does counts as done.

A whole move with the loop, scout's report before, halfway and at the end, with `baseline` and `diff` between: [A move, step by step](../agents.md#a-move-step-by-step).

```js
// ssqch.config.js, as scout drafts it for a real-world docs site
import { sitemapPlugin } from "ssqch/sitemap";
import { vuePlugin } from "ssqch/vue";
import { fromVitepress } from "ssqch/from-vitepress";

export default {
	dirs: { input: "src", output: "dist" },
	templateFormats: ["md", "njk"],
	markdownEngine: false,
	data: { layout: "vitepress.njk" },
	layoutAliases: { doc: "vitepress.njk", home: "vitepress.njk", page: "vitepress.njk" },
	urls: "html",
	ignore: ["api/api.data.ts", "error-reference/errors.data.ts", "examples/examples.data.ts", "tutorial/tutorial.data.ts", "tutorial/**/description.md", ".vitepress/**", "public/**"],
	passthrough: { "src/public/**": "." },
	markdown: { highlight: true },
	plugins: [
		fromVitepress(),
		vuePlugin({ theme: true, hydrate: "load", components: { TrailSchoolLink: ".vitepress/theme/components/TrailSchoolLink.vue", ScoutVideoLink: ".vitepress/theme/components/ScoutVideoLink.vue" } }),
		sitemapPlugin({ url: "https://example.com" }),
	],
};
```

- **`templateFormats: ["md", "njk"]` and `markdownEngine: false`:** VitePress's pages are its Markdown, and Vue's `{{ }}` in them isn't a template language's. The 404 page is the one `.njk` page.
- **`layout` and `layoutAliases`:** every page gets the layout with the theme in it, and a page's own `layout: home` or `layout: page` still tells the theme which kind of page it is ([Keeping your VitePress theme](#keeping-your-vitepress-theme)).
- **`urls: "html"`:** with `cleanUrls` off (VitePress's default) a page is `/guide/intro.html`. With `cleanUrls: true`, leave it out: ssqch's URLs are folders (`/guide/intro/`).
- **`ignore`:** VitePress's data loaders are `*.data.ts`, and `api/api.data.ts` is the name ssqch gives a folder's data. Listed by their paths, they aren't read as data, and the `.data.js` files the move adds (a dynamic route's pagination) still are; `vuePlugin()` runs the loaders for the components and pages that import their `data`.
- **`vuePlugin()`:** the Vue components the pages use, rendered with your Vite and Vue (`npm install -D vite @vitejs/plugin-vue vue`, which a VitePress site has already), with the ones the theme registers for every page in `components`. `theme: true` puts the theme around each page, and `hydrate: "load"` runs it in the browser.
- **`passthrough: { "src/public/**": "." }`:** `public/`'s files at the site's root. `{ "src/public": "." }` puts them there too. To keep the folder name, use `{ "src/public": "public" }`.
- **`fromVitepress()`** from `ssqch/from-vitepress`: VitePress's Markdown (below), as one plugin. It turns on VitePress's heading ids and email autolinks unless your `markdown` sets them, and a template of yours with a hook's or container's name replaces its markup.

## What maps

| VitePress | SiteSquatch |
| --- | --- |
| Pages, front matter, `{#id}` on headings | The same |
| `::: tip`, `info`, `warning`, `danger`, `details`, `raw`, `code-group` | `fromVitepress()` writes VitePress's markup, default titles and all. A template in `_includes/containers/tip.*` replaces one. |
| A closing `:::` indented under a list (Prettier writes them) | The same: it closes its container |
| Heading anchors, `tabindex`, VitePress's ids | `fromVitepress()`'s heading, with `headingIds: "vitepress"` (`What's Vue?` is `what-s-vue`) |
| `markdown.anchor.slugify` and `markdown.attrs` in the config | Used as they are, with `vuePlugin()` ([below](#your-own-heading-ids)) |
| Links to `.md` files, external links in a new tab | `fromVitepress()`'s links: `.html` with `urls: "html"`, `./` in front of a relative one, `target="_blank" rel="noreferrer"` on an external one |
| Code blocks, `[title]`, `vue-html`, `-vue` fences | `fromVitepress()`'s wrapper, copy button and label; `highlight: true` for colors, with ssqch's classes rather than Shiki's |
| `[[toc]]` | The same, in any case |
| `<script setup>`, `<style>`, `<ClientOnly>` in a page | Left out by `fromVitepress()`, as VitePress writes none of it |
| A component in a page (`<TrailSchoolLink href="..." />`) | A template in `_includes/components/TrailSchoolLink.*`, with `component.props` and `component.content` ([components](../templates.md)) |
| A `.vue` component a page imports, or the theme registers | `vuePlugin()` from `ssqch/vue` renders it with your Vite and Vue at build time; with `fromVitepress()`, VitePress's loaders and `useData()` work in it too; `hydrate: "visible"` runs it in the browser as an island (a real-world site's demos work this way). Scout drafts it, with the theme's `app.component()`s. |
| A component with state, without Vue | Its HTML from a template, and what it does from a custom element in `ssqch/elements` |
| `themeConfig.nav` and `sidebar` | With `theme: true`, the same: the theme reads them from `.vitepress/config`. For a layout of your own they're data: move them to `_data/themeConfig.js` and import that file in `.vitepress/config.ts`, so both read one list. `navTree` marks the page you're on; a sidebar keyed by path is the longest key the page's URL starts with. In Jinja, read `link.get("items")`: `link.items` is the dict's method where there's no key. |
| The default theme, a theme that extends it, or your own | `vuePlugin({ theme: true })` keeps it ([below](#keeping-your-vitepress-theme)). To replace it, write a layout in `_includes/`: the theme's markup is in your build's HTML; `toc()`, `navTree` and `navPager` make the outline, the sidebar and the pager. |
| `layout: home`, `layout: page`, `page: true` | The theme reads them, with `layoutAliases` for the names. `page` is ssqch's own in a template, so `page: true` is warned about: `layout: page` says the same without the warning. |
| `[param].md` with `[param].paths.ts` | `pagination` over the same list, `size: 1`, a `permalink` with the item's value, and `addAllPagesToCollections: true`, in `[param].data.js` beside the page |
| `head` in the config | The layout's `<head>` |
| `sitemap: { hostname }` | `sitemapPlugin({ url })`, with the same URLs. The file is ssqch's own (a tag a line, pages by URL, with `<lastmod>`; `lastmod: false` leaves it out), so `ssqch diff` lists `sitemap.xml` as changed, and that's expected: no reader of a sitemap needs VitePress's bytes |
| A page with no date of its own | Its file's time in ssqch, which a checkout or a save moves: dates and the order of lists change from one build to the next, and on each save `ssqch serve` renders the pages that show it (every page that reads collections, when the site's code sorts by dates). `dateFallback: "git"` gives it its last commit's date (`ssqch scout` counts the pages that have none) |
| `markdown.config(md)` plugins | A render hook, a container, or `markdown.preprocess` |
| `vitepress-plugin-llms` | `llmsPlugin()` from `ssqch/llms`: `llms.txt`, a Markdown copy of each page and `llms-full.txt` |

## Your own heading ids

A VitePress config can change how heading ids are made, and links to your sections depend on them. With `fromVitepress()` and `vuePlugin()` both in `plugins`, ssqch reads two settings from `.vitepress/config`:

- **`markdown.anchor.slugify`:** your function makes the ids.
- **`markdown.attrs`:** your `leftDelimiter` and `rightDelimiter` mark a heading's attributes, so `## Moss %{#soft-moss}%` gets the id `soft-moss`, and plain braces in a heading are text. `disable: true` turns attributes off. Attributes anywhere but on a heading print as text.

`markdown: { headingIds }` or `markdown: { headingAttributes }` in `ssqch.config.js` wins over the VitePress config. Only `vuePlugin()` can read that config, because it uses your site's Vite. Without it, or when the config doesn't load, the build warns that heading ids differ from VitePress's. To fix that without `vuePlugin()`, pass the same function yourself:

```js
// ssqch.config.js
import { fromVitepress } from "ssqch/from-vitepress";
import { slugify } from "./.vitepress/slugify.js";

export default {
	markdown: { headingIds: slugify },
	plugins: [fromVitepress()],
};
```

## Keeping your VitePress theme

`vuePlugin({ theme: true })` renders your theme around each page: the nav, sidebar, outline, home page, footer, and slots, as VitePress writes them. It works with VitePress's default theme, a theme that extends it, and one written from scratch. The theme comes from your own `vitepress` package, so keep that in `devDependencies`.

`ssqch scout --write-draft` writes both files this needs. The config turns the theme on and gives every page one layout:

```js
data: { layout: "vitepress.njk" },
layoutAliases: { doc: "vitepress.njk", home: "vitepress.njk", page: "vitepress.njk" },
plugins: [fromVitepress(), vuePlugin({ theme: true, hydrate: "load" })],
```

The layout is short, because `<VitePressHead />` writes the head your VitePress config describes, and `<VitePressTheme>` is the theme with the page in it:

```njk
{# src/_includes/vitepress.njk #}
<!DOCTYPE html>
<html>
<head>
	<meta charset="utf-8">
	<VitePressHead />
	<link rel="stylesheet" href="/assets/vue.css">
</head>
<body>
	<div id="app"><VitePressTheme>{{ content | safe }}</VitePressTheme></div>
</body>
</html>
```

### What VitePressHead writes

> [!NOTE]
> **Not released yet.** This ships with the next version of ssqch.

`<VitePressHead />` writes these for each page, from `.vitepress/config` and the page's front matter:

- **The title and description,** with `title`, `titleTemplate`, and `description` from the page, its locale, or the site, in that order.
- **The tags in `head`:** the site's, then the locale's, then the page's. A later `<meta>` replaces an earlier one with the same first attribute, as in VitePress. Your analytics, icons, and social cards come along.
- **What `transformPageData()` and `transformHead()` add,** such as a canonical link for each page. `transformHead()` gets empty `content` and `assets`, because ssqch has no VitePress bundle to describe. If either function throws, the build stops and names the page.
- **The dark mode script,** from `appearance`. It reads the choice VitePress saved, so your readers keep theirs. `appearance: false` leaves it out.
- **`lang` and `dir` on `<html>`,** from the page's locale. An attribute you write there yourself is kept.

Leave out a `<title>`, viewport, or description of your own, or the page has two. A layout that writes all of its own tags doesn't need `<VitePressHead />`. If your site has a component by that name in `vuePlugin()`'s `components`, yours is the one that renders.

### What works, and what differs

- **What the theme reads:** `.vitepress/config` (`themeConfig`, `locales`, `lastUpdated`, `appearance`) and each page's own front matter (`hero`, `features`, `outline`, `sidebar`, `aside`). If the config doesn't load, the build stops and says why.
- **`hydrate: "load"`** runs the theme in the browser: the dark mode switch, the menu on a phone, the outline, search, copy buttons, and code groups. It runs your other components too. Without it, pages are HTML only, and those parts don't work.
- **Search:** `provider: "local"` works, one index per locale, and so does Algolia. The local search doesn't have its detailed view, which needs VitePress's own build of each page.
- **Code colors:** with `markdown: { highlight: true }`, `/assets/vue.css` has ssqch's colors for the theme's light and dark modes. To change one, set its variables in your CSS: `.vp-code .hl-keyword { --shiki-light: #1e754f; --shiki-dark: #f286c4; }`.
- **The 404 page:** a `404.njk` with `permalink: /404.html` and nothing else is the theme's own "page not found". A `404.md` is a page of yours.
- **Languages:** the theme picks the locale from the page's folder and `<VitePressHead />` sets `lang` to match. VitePress's language menu links to the same page in every locale, translated or not, so `linksPlugin()` reports the missing ones. `themeConfig.i18nRouting: false` links to each locale's home page instead.
- **Moving between pages** loads the next page, where VitePress swaps it in place.
- **A Vite plugin the theme needs** goes in the `vite` option. A theme that imports `virtual:group-icons.css` needs `vuePlugin({ theme: true, vite: { plugins: [groupIconVitePlugin()] } })`.
- **While serving,** an edit to the theme, its components, or `.vitepress/config` rebuilds the site.

A site that wrote its own wrapper component for this, as this page used to show, still works. To drop the wrapper, use `theme: true` and `<VitePressTheme>`.

## Inline Vue in pages

VitePress compiles each page into a Vue component, so a page can have Vue in its HTML: `{{ count }}`, `v-model`, `v-if`. ssqch's pages are HTML, and with `markdownEngine: false` those print as written (scout lists each, with its line). For each, either write the text itself (a version number, a link), or move that part into a `.vue` component of its own, beside the page, and use it there (`<CountDemo />`, imported in the page's `<script setup>`): `vuePlugin()` renders it, and with `hydrate`, runs it. `dialect: "vitepress"` does what Vue's compiler does to the rest of the page's HTML: a self-closing `<sup />` gets its end tag, and `v-pre` and event listeners (`@click`) are left out.

## Known gaps

- **Shiki's colors:** ssqch highlights with its own classes (`highlight: true`), so code is colored by its stylesheet, not inline. A site with one Shiki theme (VitePress's `markdown.theme: "github-dark"`) has no `vp-adaptive-theme` on its code blocks: a fence hook of your own (`_includes/hooks/fence.*`, starting from the dialect's markup) writes them without it.
- **`llms.txt`:** `llmsPlugin()` writes llmstxt.org's format, not vitepress-plugin-llms' word for word. For the same bytes, a page with `permalink: /llms.txt` that lists `collections.all` writes your own.
- **What only runs in VitePress's app:** a REPL, `<Teleport>`, and components that read the router at run time need their own JavaScript in the browser: a custom element, or Vue loaded for that part.
- **Speed in the dev server:** VitePress compiles the one module the browser asks for (a few milliseconds); ssqch builds the site again (about half a second for a 111-page site, the Vue components kept from the last build when only pages changed).

## Checking the move

`ssqch diff .cache/ssqch/baseline/ref-1 dist` leaves out Vue's scoped-style attributes (`data-v-*`), its server renderer's `<!--[-->` markers and Vite's fingerprints (`style.Bfpn8qS8.css`). Expect two differences on every page: VitePress's client app in `<head>` (its scripts and preloads), and Shiki's inline colors where ssqch writes classes. The text should match. A Vite build's asset names and Vue's scope ids depend on the folder it ran in, so the reference builds' are their own; the comparison takes that into account.

**Only dates:** a file whose changes are all dates or years says `only dates changed (2025 -> 2026)`, and the end of the report counts them (`All 12 changed files differ only in dates or years`). The usual cause is a page with no `date` of its own (in [What maps](#what-maps)), dated by its file's time: give it a `date` or set `dateFallback: "git"`, and write a copyright year as `{{ now() | dateformat("%Y") }}`.
