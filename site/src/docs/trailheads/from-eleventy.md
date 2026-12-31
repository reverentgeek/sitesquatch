---
title: "Trailhead: moving from Eleventy"
navTitle: "From Eleventy"
fullTitle: "Moving from Eleventy to SiteSquatch"
description: "Move your Eleventy config, templates, and data files to ssqch with a draft from scout."
---
SiteSquatch keeps many of the same ideas as Eleventy (a data cascade, collections, pagination, layouts) but isn't a drop-in replacement: the config is one object instead of method calls, and names are SiteSquatch's own. Nunjucks and Liquid templates render as they are, so the first build usually comes early, and what's left is the config and a few front-matter keys.

The [ReverentGeek blog](https://github.com/reverentgeek/blog) made this move (from Eleventy with Edge templates), and the [`blog-categories`](https://github.com/reverentgeek/sitesquatch/tree/main/examples/sites/blog-categories/) example is inspired by a real-world Eleventy site.

## Scouting

Run `ssqch scout` in the Eleventy site to see what the move takes. It reports filters, shortcodes, collections, transforms, plugins, and lockfiles to review, with file and line numbers. See [Scouting a site](../trailheads.md#scouting-a-site) for the full report.

The draft starts with an `ssqch.config.js` based on your Eleventy config. It carries over folders, passthrough copies, watch targets, template engines, and `pathPrefix`. Scout copies filters and shortcodes that use only their own arguments, keeping the config's indentation.

The patch proposes renaming `*.11tydata.*` files and the `eleventy:` image attributes below. Eleventy's front matter keys work as they are. It also replaces `@11ty/eleventy` with `ssqch` in `package.json` and updates its scripts. The build becomes `ssqch build`, and `eleventy --serve` becomes `ssqch serve`.

When you're ready, run `ssqch scout --write-draft --patch move.patch`. Read the draft and the patch before running `git apply move.patch`. Use the report to update your lockfile and port site-specific code. Run `ssqch scout` again during the move to see what's left.

A whole move with the loop, scout's report before, halfway and at the end, with `baseline` and `diff` between: [A move, step by step](../agents.md#a-move-step-by-step).

Scout follows relative imports in the config, such as a helper in `lib/` that calls `registerSiteFilters(eleventyConfig)`. It lists each module's filters, shortcodes, collections, and transforms with file and line numbers, and copies self-contained filters into the draft. Eleventy's packages in data files and other modules (eleventy-img or eleventy-fetch run by a data file) are listed with what replaces them.

**Packages to keep.** Your config might import `slugify`, a gulpfile might import `browser-sync`, or a data file might import `gray-matter`. If those packages came with `@11ty/eleventy` and your site doesn't list them, scout adds them to `package.json` at their installed versions. A different version can change the output. Without `node_modules`, scout lists the packages to add by hand.

**Missing filters and shortcodes.** Scout lists names that the template language, ssqch, and your Eleventy config don't define. Each entry tells you how many templates use it and where to look first.

- Scout ports `log`, `getCollectionItem`, and `getCollectionItemIndex` to the draft's `filters`. It explains how to port `slug` because Eleventy's version keeps punctuation that ssqch's `slugify` drops.
- For the RSS and navigation plugins, scout suggests replacements. Check your plugins and helper modules for the remaining names.

markdown-it's `breaks`, `linkify` and `typographer` and markdown-it-implicit-figures come along as the draft's `markdown` options, and so do the defaults where the two Markdowns write different markup, each with a comment: `headingIds: false` when the site has no markdown-it-anchor (Eleventy's headings had no ids; the ReverentGeek blog had 380), and `indentedCode: false` for Eleventy 3 (and Eleventy 2 without a library of its own), which turns indented code blocks off. Take a line out to move to ssqch's.

It also lists what changes the output before the first diff: a Date printed as it is (`{{ date }}`: `Date.toString()` in Eleventy, ISO 8601 in ssqch), date code that reads the machine's time zone (`toLocaleDateString` without `timeZone`, luxon's `fromJSDate` without `zone`), `pagination` over `collections`, templates in a folder that's passed through (Eleventy rendered them, ssqch copies them), a script that runs `ssqch build` beside another command with `&`, and a second build tool (a gulpfile, webpack, PostCSS) with what ssqch has for each part it does.

With markdown-it-anchor (and no `slugify` of the site's), the draft has `headingIds: "markdown-it-anchor"`; with `dataTemplateEngine`, a data file's `{{ '/about/' | url }}` becomes `"/about/"`; `ignores.add()` joins `.eleventyignore` in `ignore`; and a file passed through twice is listed once.

## The config

`.eleventy.js` becomes `ssqch.config.js`, an ES module whose default export is the config: an object, or a function of `{ env, serving }` that returns one.

```js
import { defineConfig } from "ssqch";
import { rssPlugin } from "ssqch/rss";

export default defineConfig(({ env }) => ({
  dirs: { input: "src", output: "_site" },
  templateFormats: ["njk", "md"],
  markdownEngine: "njk",
  filters: { year: (d) => d.getUTCFullYear() },
  collections: { posts: (pages) => pages.byGlob("src/posts/*.md") },
  plugins: [rssPlugin()],
}));
```

| Eleventy | SiteSquatch |
| --- | --- |
| `addFilter`, `addNunjucksFilter` | `filters: { name: fn }`, callable from every template language (`{{ name(x) }}` in Edge, `{{ x \| name }}` in Nunjucks and Liquid). Async functions are awaited. |
| `addShortcode` | A filter too. In Nunjucks, a config filter is also a tag, so `{% image "a.png", "Alt" %}` keeps working as it is. |
| `addPairedShortcode` | In Nunjucks, the same filter with a closing tag: `{% callout "tip" %}...{% endcallout %}` calls `callout(content, "tip")`. In Markdown, a `::: name` container (`_includes/containers/name.*`). In Edge, a component. |
| `addCollection(name, api => ...)` | `collections: { name: (pages) => ... }`. `getAll()` is `pages.all()`, `getFilteredByTag(t)` is `pages.byTag(t)`, `getFilteredByGlob(g)` is `pages.byGlob(g)`. |
| `addGlobalData` | `data: { name: value or function }` |
| `addTransform` | `transforms: { name: (content, page) => content }` |
| `addPassthroughCopy` | `passthrough`: a path, a glob, or `{ from: to }` |
| `addWatchTarget` | `watch` takes files and folders. For `css/**/*.css` use `watch: ["css"]`. Edits to other files in that folder also rebuild the site. |
| `watchIgnores` | `serve: { ignore: [...] }`: files only a watcher (Tailwind, PostCSS) reads, so saving one doesn't rebuild |
| `addPlugin` | `plugins`: objects with any of these keys, or functions that return one |
| `addLayoutAlias("post", "layouts/post.njk")` | `layoutAliases: { post: "layouts/post.njk" }` |
| `.eleventyignore`, `ignores.add()`, `.gitignore` | `ignore: ["drafts/**"]`, globs from the input folder. ssqch reads neither file, so a page one of them kept out of the build is published until it's listed (`ssqch scout` carries all three into the draft's `ignore`, `.gitignore`'s for the pages it hides now). |
| `on("eleventy.before")`, `on("eleventy.after")` | `beforeBuild`, `afterBuild`. One that only reads the output (Pagefind, a list of files) says so, `{ run, reads: "output" }`, and `ssqch serve` then renders only the pages an edit can reach ([Search](../deploying.md#search)) |
| `dir` | `dirs` (`dir` works too) |
| `markdownTemplateEngine`, `htmlTemplateEngine` | `markdownEngine`, `htmlEngine` (Eleventy's names work too) |
| `setLibrary("md", markdownIt(...).use(...))` | `markdown: { ... }` options, render hooks and containers (below), or keep your markdown-it as it is: `engines: { md }` ([Your own Markdown library](../markdown.md#your-own-markdown-library)) |
| `pathPrefix` | `base: "/repo/"` (`pathPrefix` works too). Links in templates need no `url` filter (it works, and gives the URL back as it is): ssqch adds the base to every URL from the site's root in the HTML it writes, and `withBase()` covers scripts and JSON. |

The config is ESM, though your own CommonJS files (`require`, `module.exports`) load too. ssqch runs on Node, like Eleventy, so a site's packages run as they are: luxon, date-fns, lodash, markdown-it, slugify-style helpers and the libraries Eleventy brought along all work, and so do servers, child processes and native addons.

Where Eleventy's word means the same thing in ssqch, it works as it is: `ssqch dev` and `ssqch build --serve` serve, `--pathprefix` is `--base`, and the config options and front matter keys marked "works too" in these tables do what ssqch's names do, so a site can move first and rename later. Each one says ssqch's name once (`note: pathPrefix works; ssqch calls it base`), and setting both names is an error. Filters too: `url`, and a `slugify` that's the same in every template language.

`ssqch serve` reads the config again when it changes, so there's no restart while you port it.

## Front matter and data

> [!NOTE]
> **Not released yet.** This ships with the next version of ssqch.
>
> Scout flags `---js` headers. The build stops at a closed header so a draft can't slip into the published site. Neither command runs the header. Scout also points out calls to the previous and next filters without a page, and its draft uses the folder above a watch glob.

Move static declarations into YAML. For example, replace `const draft = true` and `const title = "First tracks"` between `---js` and `---` with this header.

```yaml
---
draft: true
title: First tracks
---
```

For a value that needs JavaScript, put a data file next to the post. For `cedar.md`, `cedar.data.js` can say `export default { title: ["Cedar", "Trail"].join(" ") };`. Review the code before moving it. Build in production and check that the draft has no output.

In a post layout, `collections.posts | getPreviousCollectionItem(page)` and `collections.posts | getNextCollectionItem(page)` take the current page explicitly. With the page omitted they now use the page being rendered. In new templates, get both neighbors at once.

```jinja
{% set links = navPager(collections.posts, page.url) %}
{% if links.previous %}<a href="{{ links.previous.url }}">Previous</a>{% endif %}
{% if links.next %}<a href="{{ links.next.url }}">Next</a>{% endif %}
```

Check a middle post as well as the two ends. Scout reads the source. An item can stay in its report after you've checked the output.

| Eleventy | SiteSquatch |
| --- | --- |
| `eleventyComputed` | `computed` (`eleventyComputed` works too) |
| `eleventyExcludeFromCollections` | `excludeFromCollections` (Eleventy's name works too) |
| `templateEngineOverride: md` | `render: md` (or a list, or `false`). `templateEngineOverride` works too, `"njk,md"` included. |
| `permalink`, `layout`, `tags`, `pagination`, `date` | The same |
| `*.11tydata.js`, `*.11tydata.json` | `*.data.js`, `*.data.json` |
| `_data/*.js` and directory data (`posts/posts.json`) | The same |
| `page.url`, `page.fileSlug`, `page.inputPath`, `page.outputPath`, `page.date` | The same, plus `page.headings` and `page.excerpt` in layouts. Dates in file names (`2024-06-01-post.md`) work the same way. |
| `layouts: "_includes/layouts"` and `layout: post` | `dirs: { layouts: "_includes/layouts" }` |
| `addDataExtension("yml", ...)` with js-yaml | Built in: YAML, TOML and JSON data files load as they are, and `readData(path)` from `ssqch` reads one in code |
| `eleventyNavigation` | `nav` front matter with the same `key`, `parent`, `order`, `title` and `url`, turned into a tree with `pagesTree(collections.all)`, and `collections.all \| eleventyNavigation: "Feature"` is `pagesTree(collections.all, { root: "Feature" })` (a `parent` no page has is a heading, and `title` falls back to `key`, as in eleventy-navigation); or a data file such as `_data/nav.yml`. `navTree`, `navPager` and `navBreadcrumbs` mark the current page, and give previous/next and the trail. To keep eleventy-navigation's filter instead, leave the front matter as it is and define the filter with the package's function: `import navigation from "@11ty/eleventy-navigation/eleventy-navigation.js"`, then `filters: { eleventyNavigation: (pages, key) => navigation.findNavigationEntries(pages, key) }` (`ssqch scout` leaves the front matter alone when templates call that filter). |
| `eleventy.env`, `process.env.ELEVENTY_ENV` | The `ssqch` template global (`ssqch.env`, `ssqch.serving`), and `SSQCH_ENV` |

If your site paginates over a list from `_data`, use a data schema to check records before they become pages. See [Validating a catalog](../validating-a-catalog.md).

## Plugins

| Eleventy plugin | SiteSquatch |
| --- | --- |
| `@11ty/eleventy-img` | `imagePlugin()` from `ssqch/image`: every `<img>` becomes a `<picture>`. Its defaults differ ([Images from eleventy-img](#images-from-eleventy-img)). |
| eleventy-img's `Image(src, options)` in a data file or a shortcode | `await image(src, { widths, formats })` from `ssqch/image` ([Images from eleventy-img](#images-from-eleventy-img)) |
| eleventy-plugin-nesting-toc's `toc` filter | `toc(content)`, built in. It writes the list alone, so the element around it is the layout's ([A table of contents](#things-that-work-differently)). |
| The RSS plugin's 1.x names, `rssDate` and `rssLastUpdatedDate` | With `rssPlugin()` they work, and say ssqch's names once: `dateToRfc3339`, and `getNewestCollectionItemDate \| dateToRfc3339` |
| `@11ty/eleventy-plugin-rss` | `rssPlugin()` from `ssqch/rss` for a feed template's filters, or its `feedPlugin({ url })` for the feed itself (v2's `feedPlugin`, with ssqch's names: `type` is `format`, `outputPath` is `output`, `collection: { name, limit }` is `collection` and `limit`, `metadata` is `url`, `title`, `description` and `author`) |
| `@11ty/eleventy-plugin-syntaxhighlight` | `markdown: { highlight: true }`, or `highlight: { classes: "prism", css: false }` to keep your Prism theme's CSS ([Another highlighter's classes](../markdown.md#another-highlighters-classes)) |
| A Prism language added in the plugin's `init({ Prism })`, or its `alias` option | `markdown: { highlight: { languages } }`: a function that returns `[text, kind]` tokens, another language's name (`cho: "chordpro"`), or a `.sublime-syntax` file (`ssqch docs languages`) |
| markdown-it-anchor | Heading IDs are built in; add anchor links with a heading render hook ([Prism and permalink markup](#prism-and-permalink-markup-with-ssqchs-markdown)) |
| markdown-it-footnote | Built in |
| markdown-it-container | Built in: `::: name` |
| markdown-it-attrs | `{#id .class}` on headings |
| markdown-it-implicit-figures | `markdown: { figures: true }` |
| An HTML minifier transform | `minifyPlugin()` from `ssqch/minify` |
| A link checker | `linksPlugin()` from `ssqch/links` |
| A sitemap template | `sitemapPlugin({ url })` from `ssqch/sitemap` |
| Redirect pages made with pagination | `redirectsPlugin()` from `ssqch/redirects`, with `aliases` front matter |

## Images from eleventy-img

`imagePlugin()` takes the place of the eleventy-img transform, and both encode with sharp. With no options, they don't write the same thing (compared with eleventy-img 7.1.1):

| | eleventy-img's transform | `imagePlugin()` |
| --- | --- | --- |
| Formats and widths | WebP and JPEG, at the original's width | WebP and the source's own format, at 300, 600, 900, 1200 and 1500 pixels, never wider than the original |
| An animated GIF | A still WebP and JPEG | The GIF as it is, still moving |
| An SVG | Drawn as WebP and JPEG | The SVG as it is |
| A link to a local image | Left as written | Pointed at a generated copy (`linkedImages: false` leaves it) |
| Added to the `<img>` | `width` and `height` | Those, with `loading="lazy"`, `decoding="async"` and `sizes="auto"` |

For the transform's markup while the move is checked (SVGs are still copied, and that's the difference left):

```js
import { imagePlugin } from "ssqch/image";

export default {
  plugins: [imagePlugin({
    formats: ["webp", "jpeg"],
    widths: ["auto"], // the original's width
    defaultAttributes: {},
    linkedImages: false,
    webpQuality: 80, avifQuality: 50, avifEffort: 4, jpegQuality: 80,
  })],
};
```

**Quality settings:** eleventy-img hands `sharpWebpOptions`, `sharpAvifOptions` and `sharpJpegOptions` to sharp, and `imagePlugin()`'s four quality options are the same sharp numbers, so a number moves across as it is:

| eleventy-img | `imagePlugin()` | Unset in eleventy-img (sharp's default) | Unset in ssqch |
| --- | --- | --- | --- |
| `sharpWebpOptions: { quality }` | `webpQuality` | 80 | 75 |
| `sharpAvifOptions: { quality }` | `avifQuality` | 50 | 41 |
| `sharpAvifOptions: { effort }` | `avifEffort` | 4 | 2 |
| `sharpJpegOptions: { quality }` | `jpegQuality` | 80, without mozjpeg | 89, with mozjpeg |

ssqch's JPEGs are always mozjpeg's, so at the same number they're other bytes, usually fewer. With these settings, one test picture's WebP came out byte for byte the same as eleventy-img's, its AVIF within 0.1% of the size, and its JPEG smaller. sharp's other settings (`lossless`, `sharpPngOptions`, `sharpOptions`) have no option: passing eleventy-img's names is an error that lists ssqch's.

**`Image()` in a data file or a shortcode** is `image()`. The result has eleventy-img's shape, `{ webp: [{ format, width, height, url, sourceType, srcset, filename, outputPath, size }], jpeg: [...] }`, the smallest first:

```js
// src/_data/hero.js
import { image } from "ssqch/image";

export default async function () {
  const files = await image("src/img/ridge.jpg", { widths: [600, "auto"], formats: ["webp", "jpeg"] });
  return files.jpeg.at(-1); // the widest JPEG
}
```

- **Options:** `widths`, `formats` and `name` (a name of your own for the files). The original's width is `"auto"`; eleventy-img's `null` is an error. Quality settings go on `imagePlugin()`, and `outputDir` and `urlPath` too: given to `image()`, they're errors.
- **`formats: ["auto"]`** puts the files under the format they became and under `auto` as well, so a loop over `Object.values(files)` sees them twice.
- **No `generateHTML()`:** write an `<img>` and let the plugin make the `<picture>`, or build the tags from the result ([Another crop on a phone](../images.md#another-crop-on-a-phone) does). Remote URLs aren't taken.

**An `Image()`-made social card** is `imageUrl()`, a template function on every site. It takes the image's address on the site, not its file, and gives one copy, `{ url, width, height, type, format }`:

```jinja
{% set card = imageUrl("/img/ridge.jpg", { width: 1200, format: "png" }) %}
<meta property="og:image" content="{{ absoluteUrl(card.url, site.url) }}">
<meta property="og:image:width" content="{{ card.width }}">
```

## Templates

Nunjucks (`.njk`) renders with Nunjucks, the library Eleventy uses (ssqch's fork of it, which prints values as Nunjucks does: `true`, `a,b`), Liquid with liquidjs, Eleventy's Liquid library, and EJS (`.ejs`) with ejs (`include()` reads from `_includes`, as in Eleventy). Most templates work unchanged, shortcodes included; [Each template language](../template-languages.md) lists what differs (Liquid shortcodes become filters, for one). JavaScript templates (`.11ty.js`) need rewriting in a template language, or an engine of your own for a new extension: `engines: { page: (source, data) => html }` renders `.page` files. WebC isn't supported.

## Things that work differently

- **Templates in a passthrough folder aren't pages.** Eleventy renders a `feed.njk` inside a copied `static/` folder and also copies it. ssqch only copies it. Move templates out, or use a glob for the files to copy (`{ "src/static/*.{png,ico,svg}": "." }`).
- **In Nunjucks, a filter called as a function loses to page data of the same name.** With `image:` in a post's front matter, `image(src)` is that string, not the filter. `src | image` and the tag form (`{% image src %}`) always reach the filter, and Edge's `image(src)` does too.
- **`date: git Last Modified` and `date: Last Modified`** are Eleventy's words, and in ssqch they're a `date` that isn't one (the build stops at its line). Leave `date` out of those pages: an undated page takes its file's time, or with `dateFallback: "git"` its last commit's, which is `git Last Modified`. A post that keeps its published `date` and shows when it changed reads `page.updated` instead ([A post's "updated" line](../templates.md#a-posts-updated-line)). `git Created` and `Created` have no equivalent: write the date.
- **A page without a date has its file's modification time,** not its creation time as in Eleventy. A footer with `{{ page.date.getFullYear() }}` can print a different year on every page, and `ssqch diff` says `differ only in dates or years`. For a copyright year, use the build's time: `{{ now() | dateformat("%Y") }}`. In data files, `dateformat` also saves formatting dates by hand (`toLocaleDateString`). While serving, every save of one renders the pages that show its date (every page that reads collections, when the site's code sorts by dates); `dateFallback: "git"` gives it its last commit's date instead (`ssqch scout` counts the pages that have none).
- **`slugify` isn't Eleventy's `slugify`,** which is the `@sindresorhus/slugify` package. Plain titles come out the same; accents, symbols and curly apostrophes don't. ssqch keeps `thomas-sjögren`, drops the `&` of `Old Growth & Cedar` (`old-growth-cedar`, where Eleventy writes `old-growth-and-cedar`) and joins `Drew’s` as `drews` (Eleventy splits that one, `drew-s`). `slugify(title, { ascii: true })` takes accents off and spells out `&`, though not as Eleventy does every time (`200%` becomes `200-percent`, and Eleventy writes `200`). `apostrophes: "separate"` splits at an apostrophe, the straight one too, and `separator: "_"` changes the dash. `stripTags: true` drops HTML tags before slugging (`Use <code>title</code>` is `use-title`). To keep every URL, keep the filter itself (below, in [Moving with identical output first](#moving-with-identical-output-first)), and run `ssqch diff` before swapping one for the other: a changed URL is a broken link.
- **A table of contents comes without a wrapper.** `toc()` writes the list, `<ul>` (or `<ol>` with `ordered: true`) for `h2` and `h3`, and nothing for a page with no headings, so an element written around the call is left behind empty. Guard it: `{% set list = toc(content, { to: 4, ordered: true }) %}{% if list %}<nav class="toc">{{ list | safe }}</nav>{% endif %}` in Nunjucks, which is eleventy-plugin-nesting-toc's `<nav class="toc">`, ordered lists and `h2` to `h4`. In Liquid: `{% assign list = content | toc: to: 4, ordered: true %}{% if list != "" %}<nav class="toc">{{ list }}</nav>{% endif %}`.
- **Some of Eleventy's built-in filters aren't there:** `log`, `slug`, `getCollectionItem`, `getCollectionItemIndex` and `inputPathToUrl` are errors until you define them (`ssqch scout` writes the first, third and fourth into the draft, and says how to port `slug`). `getPreviousCollectionItem` and `getNextCollectionItem` work.
- **`url` gives the URL back as written.** Eleventy's also tidied it (`a/../b/` became `b/`, `./z` became `z`). A link that counted on that needs writing out.
- **Data strings aren't templates.** With Eleventy's `dataTemplateEngine`, a data file could say `"{{ '/about/' | url }}"`; in ssqch it prints as written. Write `/about/`, or use a `computed` value or a `.data.js` file.
- **Code fences mark lines with braces, counted from 1:** the syntax-highlight plugin's ```` ```js/1 ```` (the second line) is ```` ```js {2} ```` in ssqch. Left as it is, `js/1` is a language ssqch doesn't have, so the block isn't highlighted, and with `highlight` on the build warns (``a `js/1` fence is plain text``). Search the content for fences like it, or convert them as they're read ([below](#prism-and-permalink-markup-with-ssqchs-markdown)).
- **`.length` works in Nunjucks,** on lists and strings, as in Eleventy (`{{ collections.post.length }}`); `| length` is the Jinja way and does the same.
- **A data file can start with a byte-order mark** (SQL Server's and Excel's exports do): ssqch skips it in JSON, YAML, TOML, JavaScript and templates, as Node does.
- **A folder of full-size photos** is what `imagePlugin()` from `ssqch/image` is for: every `<img>` gets sized, modern-format copies in a `<picture>`, and `image()` in a data file gives the URLs and dimensions without markup.
- **A printed date is ISO 8601** (`2024-06-01T00:00:00.000Z`), not JavaScript's `Date.toString()`, which depends on the machine's time zone. Format dates with a filter.
- **Markdown differs from markdown-it in a few places:** bare domains like `example.com` aren't links (only `https://` and `www.` URLs are, as on GitHub) unless `markdown: { autolinks: "fuzzy" }`, and with `indentedCode: false`, indented HTML renders as HTML (markdown-it wraps it in `<p>`). markdown-it's `breaks` and markdown-it-implicit-figures are `markdown: { breaks: true, figures: true }` ([markdown-it's habits](../markdown.md#markdown-its-habits)); `ssqch scout` carries them, `linkify` and `typographer` into the draft config.
- **The layout is chosen before `computed` runs.** A computed `layout` that's plain text (`eleventyComputed: { layout: "article" }`) is used; one that depends on the page is an error. Set it in the front matter or a data file.
- **`computed` doesn't see `collections`.** Build lists that need collections in a filter or a collection instead.
- **Includes come from `_includes`** (and themes), not from the project root as in Eleventy's Nunjucks. To show a source file in a page, read it in a filter: `filters: { readFile: (p) => fs.readFileSync(p, "utf8") }`.
- **Filters get your real objects,** as in Eleventy, not copies: a filter that sorts or changes what it's given changes it for the pages rendered after it. Copy first (`[...posts].sort()`). Data that refers to itself (nav items whose `prev` and `next` point at each other) is fine.
- **`{#id}` at the end of a Markdown line is a heading attribute,** not a Nunjucks comment, even though Markdown runs through Nunjucks or Jinja first.
- **markdown-it-anchor's ids** are `markdown: { headingIds: "markdown-it-anchor" }` (`What’s new?` is `what%E2%80%99s-new%3F`). Its `tabindex="-1"` and permalink are a heading hook's (below).

## Prism and permalink markup with ssqch's Markdown

When you move from markdown-it to ssqch's Markdown and the site's CSS or scripts expect the old markup, two [render hooks](../markdown.md) write the elements around the content. `classes: "prism"` keeps Prism's class names, so its theme still applies. The tokens are cut by ssqch's grammars, so a few spans differ from Prism's: this keeps the look and the structure, not the bytes (for the bytes, [keep markdown-it](#keeping-markdown-it)).

```js
// ssqch.config.js
import { safe } from "ssqch";

export default {
  markdown: {
    headingIds: "markdown-it-anchor",
    highlight: { classes: "prism", css: false },
    // Eleventy's ```js/1,3-4, counted from 0, as ssqch's ```js {2,4-5}, from 1.
    preprocess: (source) => source.replace(/^([ \t]*(?:```+|~~~+)[\w+#-]+)\/([\d,\- ]+)$/gm, (_, fence, lines) => `${fence} {${lines.replace(/\d+/g, (n) => Number(n) + 1).replaceAll(" ", "")}}`),
  },
  // The syntax-highlight plugin's lineSeparator: "<br>".
  filters: { brLines: (html) => safe(String(html).replace(/\n$/, "").replaceAll("\n", "<br>")) },
};
```

The fence hook is where the plugin's `preAttributes` and `codeAttributes` go: write them on the `<pre>` and the `<code>` (here `tabindex="0"`).

```njk
{# _includes/hooks/fence.njk #}
{%- if fence.lang -%}
<pre class="language-{{ fence.lang }}" tabindex="0"><code class="language-{{ fence.lang }}">{{ (fence.highlighted or (fence.code | escape)) | brLines }}</code></pre>
{%- else -%}
<pre><code>{{ fence.code }}</code></pre>
{%- endif %}
```

The heading hook writes markdown-it-anchor's `tabindex` and, here, its `linkInsideHeader` permalink with the `#` after the text. Copy the class and symbol your config gave it:

```njk
{# _includes/hooks/heading.njk #}
<h{{ heading.level }} id="{{ heading.id }}" tabindex="-1">{{ heading.content | safe }} <a class="header-anchor" href="#{{ heading.id }}" aria-hidden="true">#</a></h{{ heading.level }}>
```

- **`aria-hidden="true"`** is the one thing added to the plugin's markup: it keeps the `#` out of `page.headings`, and so out of `toc()`.
- **Without `lineSeparator: "<br>"`** (the plugin's default is a newline), keep `brLines` and take its `.replaceAll(...)` out: it still drops the last newline, as the plugin does.
- **Marked lines:** with `classes: "prism"`, a marked line is the plugin's `<mark class="highlight-line highlight-line-active">`. The plugin also wraps the other lines of such a block in `<span class="highlight-line">`, and ssqch doesn't. Its added and removed lines (`js/1/3`) have no equivalent.
- **The cost:** two templates and a filter of your own to maintain, which keep working until you change your mind about the markup.

## Moving with identical output first

A big site moves most safely in two steps: first the same pages, byte for byte, then ssqch's own features one at a time. For the first step, keep Eleventy's template libraries and let ssqch do the rest (finding pages, the data cascade, pagination, collections, layouts, transforms, writing):

- **Markdown:** your markdown-it as it is, `engines: { md }` (the instance you gave `setLibrary("md", ...)`), and `markdownEngine: "liquid"`, since Eleventy runs Markdown through Liquid first. Indented code blocks depend on the Eleventy version: Eleventy 3 turns them off in every markdown-it, a site's own included (`md.disable("code")` in your instance, for the same output), Eleventy 2 only in its own, and Eleventy 1 leaves them on. `cache: true` keeps what it renders between `ssqch serve`'s rebuilds ([Your own Markdown library](../markdown.md#your-own-markdown-library)).
- **Liquid and Nunjucks:** ssqch's Liquid is liquidjs, as Eleventy's is, and its Nunjucks a fork of Nunjucks, so most pages match as they are. Its Liquid follows Ruby's in a few places, as Jekyll's does (math on text, `split`); `ssqch diff` shows the pages that differ.
- **Front matter strings:** `permalink` and `computed` strings never go through an engine of your own: they render with ssqch's template language (for a `.md` page, the `markdownEngine`), so your markdown-it never sees them.
- **Install what Eleventy brought along:** liquidjs, nunjucks, gray-matter and luxon came with `@11ty/eleventy`, and a site's data files often import them without listing them. Pin the versions Eleventy had (`npm ls liquidjs nunjucks`), since the output depends on them.
- **Plugins' filters, as they were:** the RSS plugin's are its exports (`const rss = require("@11ty/eleventy-plugin-rss")`, then `filters: { absoluteUrl: rss.absoluteUrl, htmlToAbsoluteUrls: (html, base) => (html ? rss.convertHtmlToAbsoluteUrls(html, base, { closingSingleTag: "slash" }) : ""), rssDate: rss.dateToRfc3339 }`), and eleventy-navigation's is `findNavigationEntries` (above). ssqch's own `absoluteUrl(url, base)` is on every site already, with the site's `base` in front, so `rss.absoluteUrl` is only for Eleventy's answer to the letter.
- **Slugs:** keep Eleventy's filters, not just their names. `npm install @sindresorhus/slugify` and `filters: { slugify: (text) => slugify(String(text), { decamelize: false }) }` is Eleventy 3's `slugify`, and takes the built-in's place. Its `slug` is the older `slugify` package, which keeps `.` and spells `200%` as `200percent`: `npm install slugify`, then `import slugifyPackage from "slugify"` and `filters: { slug: (text) => slugifyPackage(String(text), { lower: true }) }`. For heading ids made with that package (a markdown-it-anchor `slugify` option), give it to `headingIds` too: `markdown: { headingIds: (text) => slugifyPackage(text, { lower: true }) }` makes `## 200% More Pine Cones` `#200percent-more-pine-cones`.
- **Unclosed elements and the minifier:** html-minifier-terser closes what a layout left open (`<main><section></main>` comes out with its `</section>`), and `minifyPlugin()` leaves it as written. It leaves out end tags HTML lets you skip too, such as `</p>` and `</li>`, which are harmless but show in `ssqch diff`. Browsers often hide the mistake, so it can be years old. Close the elements in the layout, which `ssqch diff` will point you to, or run html-minifier-terser as a transform until you do ([Packages](#packages)).
- **Dates printed bare:** `{{ date }}` is `Date.toString()` in Eleventy (`Mon Mar 08 2021 00:00:00 GMT+0000 (Coordinated Universal Time)` with `TZ=UTC`) and ISO 8601 in ssqch. To match first, a transform puts Eleventy's text back (below); then format each date in its template (`{{ date | dateformat("iso") }}`), which also stops the page depending on the build machine's time zone, and delete the transform. `ssqch diff` counts the two forms as dates.
- **The same time zone on both sides:** `ssqch baseline` builds Eleventy's copy with `TZ=UTC`, so build with `TZ=UTC ssqch build` too. A site's own `toLocaleDateString`, luxon without a zone and the transform below all read it.
- **Minify last:** compare with both minifiers off until `ssqch diff` says `No differences`, then turn them on and look at what `--exact` shows. What's left is easier to read before every page is one line.
- **Pages with the same date** (every undated page, with `SOURCE_DATE_EPOCH` or a baseline's pinned times) sort by path, folder by folder; Eleventy compares the paths as text, so `about-us.md` comes before `about/index.md` there and after it here. For Eleventy's order in a list that shows it (a sitemap over `collections.all`), sort in the template or define the collection: `collections: { all: (pages) => [...pages.all()].sort((a, b) => a.date - b.date || (a.inputPath < b.inputPath ? -1 : a.inputPath > b.inputPath ? 1 : 0)) }`.
- **Undated pages' dates:** Eleventy gives them the file's creation time, so a sitemap's `<lastmod>` is the checkout's time and changes on every clone. `ssqch baseline` pins file times to the commit's; set `SOURCE_DATE_EPOCH=$(git log -1 --format=%ct)` for `ssqch build`, and the two agree.
- **Compare bytes:** `ssqch diff --exact`. Without `--exact`, whitespace between tags, image ids and how tags are written (attribute order, quotes, entities) are ignored. With it, image names differ wherever ids do (`--ignore '/img/[A-Za-z0-9_-]{10}-'` leaves the ids out), and eleventy-img's transform rewrote every HTML page as it went (`<script defer>` came out as `<script defer="">`), which ssqch doesn't.

The transform for bare dates changes ISO timestamps in the text of HTML pages, and leaves the quoted ones (`datetime="..."`, JSON-LD) alone:

```js
export default {
  transforms: {
    eleventyDates: (content, page) =>
      page.outputPath.endsWith(".html")
        ? content.replace(/(?<!["'=])\b\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z\b(?!["'])/g, (iso) => new Date(iso).toString())
        : content,
  },
};
```

An ISO timestamp a page meant to print as text changes too, and a bare date that Eleventy printed inside an attribute or a script stays ISO. `ssqch diff` shows both.

Then move one feature at a time to ssqch's (Markdown, highlighting, minifying, the table of contents), with `ssqch diff` after each.

### Keeping markdown-it

A site whose markup comes from markdown-it and its plugins can keep all of it. This config gave the same bytes as Eleventy 3.1.8 (`ssqch diff --exact`) for a page with a permalink anchor, a `::: note` container, `breaks`, and Prism fences with marked lines, using markdown-it 14, markdown-it-anchor 9, markdown-it-container 4 and the syntax-highlight plugin 5.0.2:

```js
// ssqch.config.js
import prismHighlighter from "@11ty/eleventy-plugin-syntaxhighlight/src/markdownSyntaxHighlightOptions.js";
import markdownIt from "markdown-it";
import anchor from "markdown-it-anchor";
import container from "markdown-it-container";
import { defineConfig } from "ssqch";

const md = markdownIt({ html: true, breaks: true })
  .use(anchor, { permalink: anchor.permalink.linkInsideHeader({ symbol: "#", class: "bookmark", placement: "after" }) })
  .use(container, "note");

// What Eleventy did to the library you gave setLibrary("md", ...).
md.disable("code"); // Eleventy 3
md.set({ highlight: prismHighlighter({ lineSeparator: "<br>", preAttributes: { tabindex: 0 } }) }); // the plugin's options (below)

export default defineConfig({
  markdownEngine: "liquid",
  engines: { md: { render: (source) => md.render(source), cache: true } },
  filters: { markdown: (text) => md.render(String(text ?? "")) },
});
```

- **Install** what the config imports (`npm install -D markdown-it markdown-it-anchor ...`), at the versions the old site had (`npm ls markdown-it`, before removing `@11ty/eleventy`). Keep `@11ty/eleventy-plugin-syntaxhighlight` installed for its highlighter: it brings Prism with it, and works without Eleventy.
- **The highlighter's options** are the ones you gave the plugin, with one difference: called this way, it joins lines with `<br>`, where the plugin's own default is a newline. If your Eleventy config set no `lineSeparator`, pass `lineSeparator: "\n"`.
- **One line covers every `.md` page:** `engines: { md }` replaces ssqch's Markdown, so no folder needs a `render` of its own. ssqch's `markdown` options, containers and render hooks no longer apply to those pages.
- **The `markdown` filter** stays ssqch's unless you define one, as above, so a front-matter string rendered with it matches the page around it.
- **`env`:** the instance itself (`engines: { md }`) gets the page's data as `env`, as Eleventy gave it. The wrapper with `cache: true` doesn't, and caching is only right when the output depends on the source alone.
- **Speed:** the library runs on Node, as it did. On a generated 500-page site of prose and code (an Apple silicon laptop, Node 26), `ssqch build` took about 0.2 s with markdown-it and Prism. ssqch's own Markdown with `highlight: true` took about 1 s with no `.cache/` yet, and 0.11 s with it.

### Keep the old routes and includes

A post at `content/blog/cedar/cedar.md` can pick up a second `cedar` in its address. Set `permalink: /blog/cedar/` on that post. For many posts sharing the same rule, put the rule in [directory data](../where-values-come-from.md) and check a nested post with `ssqch trace`.

A Nunjucks include such as `{% include "css/base.css" %}` looks under the includes folder. Move the file to `_includes/css/base.css` there. To leave a trusted stylesheet at the project root, put `import { readFileSync } from "node:fs";` in the config and add `watch: ["css"], filters: { baseCss: () => readFileSync("css/base.css", "utf8") }`. The layout can then use `<style>{{ baseCss() | safe }}</style>`. If you stage files before a build, write only the ones whose contents changed. Rewriting a watched file on every build can start another build.

### Match the feed as well as the page

A transform on finished pages is too late to change the post HTML a feed reads. For a single known Markdown link, add this object to `plugins`. For many links, use an HTML parser and a map of source paths to permalinks.

```js
{
  name: "trail-links",
  markdown: {
    after(html) {
      return html.replaceAll('href="/blog/cedar/cedar.md"', 'href="/blog/cedar/"');
    }
  }
}
```

To keep custom Atom elements or the old order, use `import { rssPlugin } from "ssqch/rss";` and `plugins: [rssPlugin()]`. Remove the generated feed at the same path. This `feed.jinja` uses the site's `site.url` and a nonempty `posts` collection. Keep the original feed and entry IDs when you move.

```jinja
---
permalink: /feed/feed.xml
layout: false
---
<feed xmlns="http://www.w3.org/2005/Atom">
  <title>Field Notes</title>
  <id>{{ site.url | escape }}</id>
  <link rel="self" href="{{ absoluteUrl(page.url, site.url) | escape }}"/>
  <author><name>Ranger</name></author>
  <updated>{{ collections.posts | getNewestCollectionItemDate | dateToRfc3339 }}</updated>
  {% for post in collections.posts | reverse %}
  {% set link = absoluteUrl(post.url, site.url) %}
  <entry>
    <title>{{ post.data.title | escape }}</title>
    <link href="{{ link | escape }}"/>
    <id>{{ (post.data.feedId or link) | escape }}</id>
    <updated>{{ post.date | dateToRfc3339 }}</updated>
    <content type="html">{{ post.templateContent | htmlToAbsoluteUrls(link) | escape }}</content>
  </entry>
  {% endfor %}
</feed>
```

With `imagePlugin()`, use `feedHtml(link)` in place of `htmlToAbsoluteUrls(link)` to link the generated pictures. If the old sitemap listed a virtual feed, check for that URL separately. In a sitemap template you can add `<url><loc>{{ absoluteUrl("/feed/feed.xml", site.url) | escape }}</loc></url>` once outside the page loop.

### Where the old tools still matter

- If a selector decides which CSS or JS belongs on each page, keep that bundler for the first comparison. `assetsPlugin()` fingerprints files already on disk. It doesn't collect page bundles.
- Preserve named image URLs by copying the existing generated files and keeping their references. New encoders can change both the bytes and the names. For exact Prism markup, including `diff-js`, keep the old highlighter.
- Markdown heading IDs cover the post. Put IDs on headings in the layout too. If duplicate headings anywhere on the finished page must share a numbering sequence, run the old ID pass on the complete HTML in a transform.

## Packages

ssqch runs a site's JavaScript on Node, so every package that worked with Eleventy works here, at Node's speed, with nothing to port. A few notes:

| Package | On ssqch | Instead |
| --- | --- | --- |
| html-minifier, html-minifier-terser | Works, as a transform of your own (`transforms: { minify: async (content, page) => page.outputPath.endsWith(".html") ? await minify(content, options) : content }`). It gives Eleventy's bytes, which is what you want while the move is checked with `ssqch diff --exact` | `minifyPlugin()` from `ssqch/minify`, several times faster, with bytes of its own; switch when the bytes stop mattering |
| cheerio, @lit-labs/ssr | Work | `page.headings`, `toc()` and transforms on strings are cheaper for a little work |
| Anything that drives a browser (Playwright, Puppeteer) | Works, but a build that opens a browser is slow | A `beforeBuild` `run:` step that renders once, or a small local server your config `fetch`es |

Pages render one at a time on one thread (there are no worker threads), so if a build is much slower than with Eleventy, time the filters and transforms with `console.time`: one slow package is usually most of it.

## Checking the move

Build the old site with Eleventy and the new one with ssqch, and compare the two output folders. `ssqch baseline` makes Eleventy's build from fresh copies three times with file times and `SOURCE_DATE_EPOCH` pinned. It reports any differences between builds.

```sh
ssqch baseline "npx @11ty/eleventy" --commit <the commit before the import>
ssqch build
ssqch diff .cache/ssqch/baseline/ref-1 dist    # or ref-common, when the builds vary
```

### A JavaScript clock for the baseline

Install the old site's dependencies once in its clean checkout (`npm ci` for a package lock). Baseline copies can link to that install, so an install inside the build command can change the original. Invoke the local CLI directly.

`SOURCE_DATE_EPOCH` doesn't change `new Date()` or `Date.now()`. If the footer or a virtual page still changes, save this as `clock.cjs` outside the checkout and use its absolute path in the command below. This pins those two calls only in the Node process that loads it. Keep it out of production.

```js
const RealDate = Date;
const now = Number(process.env.SOURCE_DATE_EPOCH) * 1000;
if (!Number.isFinite(now)) throw Error("Set SOURCE_DATE_EPOCH");
global.Date = class extends RealDate {
  constructor(...args) { super(...(args.length ? args : [now])); }
  static now() { return now; }
};
```

```sh
ssqch baseline "node --require /path/to/clock.cjs node_modules/@11ty/eleventy/cmd.cjs" --commit HEAD
```

Use the old commit for `HEAD`. Run the new build with the same timestamp for any dates it reads from the environment. Compare the feed and sitemap as well as the pages.

If a template disappears after the move, [trace the file](../finding-a-missing-page.md#a-template-went-missing-after-a-move) to see whether a rule copied or ignored it.

If your migration retires URLs and the new host reads `_redirects`, [check redirects and bookmarks](../checking-a-url-move.md) with the same two builds.

It lists the URLs that were added and removed and what changed on each page, ignoring whitespace between tags, fingerprinted file names, eleventy-img's and `imagePlugin()`'s image ids, and markup browsers read the same (attribute order, `defer="defer"`, `<br/>`, `&#39;`); `--ignore <regex>` drops differences you expect (a generator meta tag, say). The link checker (`linksPlugin()`) catches pages and anchors that moved, and a `schemas` entry catches front matter that didn't survive the trip.

**Only dates changed:** a file whose changes are all dates or years is noted `only dates changed (2024 -> 2026)` (a group of pages with the same change lists its lines instead, and `--format json` has `onlyDates: true` for each file), and the summary says `All 3 changed files differ only in dates or years`, or `3 of the 40 changed files` when there's more to look at. In a move from Eleventy it's usually a page with no `date`, which takes its file's time ([above](#things-that-work-differently)): give it one, set `dateFallback: "git"`, or print the build's year for a copyright line. A bare `Date.toString()` against ISO 8601 counts as a date change too ([Dates that changed](../comparing-builds.md)).

If the site has a second build tool (Gulp, webpack, PostCSS) writing into the same folder, keep it for the first step: build with `ssqch build && <the tool>` (ssqch never touches files it didn't write) and give `ssqch baseline` both commands (`ssqch baseline "npx @11ty/eleventy && npx gulp build"`). ssqch needs Node 24 or newer, so a site pinned to an older Node moves its other tools too: build the old site once on the new Node and compare it with the old Node's build, so a difference the new Node makes isn't blamed on ssqch. When `ssqch baseline` says files vary, three builds show that they do, not which version is usual: `--runs 20` (or more) counts each version, and `.cache/ssqch/baseline/ref-common` has each file's most common one to compare with.

`ssqch scout` drafts the mechanical renames above for you; see [Scouting](#scouting). For the whole loop as steps a coding agent can follow (reference builds, the biggest group of differences first, when to stop), see [Moving a site with an agent](../agents.md#moving-a-site-with-an-agent).
