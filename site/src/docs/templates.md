---
title: "Templates and data"
description: "Use layouts, collections, and pagination to turn content and data into pages."
---
A template lets you decide how to show a post once, or reuse a piece of HTML across pages. Give it a title and a date, and it can write the heading for any post. Give it a list of posts, and it can build an archive that stays up to date as you write.

For a first example, [build a home page that lists posts](field-guide.md#step-3-a-post-and-a-home-page). If you already have posts, try [grouping them by tag](#tags-and-tag-pages) or [splitting a long list into pages](#a-page-for-each-group-with-numbered-pages).

**What belongs to a post?** Keep details that change with each post, like its title, at the top of the file. Give a folder of posts shared defaults so you can leave them out of the next one.

- **Front matter:** YAML between `---` lines, TOML between `+++` lines, or JSON after `---json` (`---yaml` and `---toml` work too). `.markdown` files are Markdown, like `.md`. YAML (here and in data files) is YAML 1.2 with YAML 1.1's dates, `<<` merges and digit separators (`1_000`). A quoted value or a `[...]` list that goes on to a line at the left edge, as an export that wraps long descriptions writes it, is read as part of that value, with a warning (`front-matter`, or `data` in a data file) that names the line to indent; YAML 1.2 wants it indented past its key.
- **The data cascade:** a page's data comes from several places, and each one replaces what the ones before it set: global data, the front matter of its layouts, directory data, the page's data file, its front matter, then `computed`. [Where a value comes from](where-values-come-from.md) has the exact order, and `ssqch trace` shows it for any page.
- **Drafts:** `draft: true` builds the page in development (`ssqch serve`, or `--env development`) and leaves it out of production builds, collections included.
- **Excerpts and reading time:** `page.excerpt` is the HTML before a `<!-- more -->` comment, or else the first paragraph, for layouts and collections (`post.page.excerpt` in a list of posts). `readingTime(content)` is the minutes it takes to read some HTML at 200 words a minute (`readingTime(content, 250)` for another pace), at least 1.

**How do readers find the next page?** Use a collection to gather related posts. A short list can fit in a sidebar. When it gets long enough to need a Next link, use pagination.

- **Collections:** tags become collections, sorted by date, plus your custom ones. `excludeFromCollections: true` keeps a page out. A page for each tag: the blog starter (`ssqch init`) has a `tagList` collection in its config (each tag with its posts, newest first) and `src/tag.jinja`, which paginates over it with `size: 1` and `permalink: /tags/{{ tag.name | slugify }}/`, and `src/tags.jinja` lists them all ([Tags and tag pages](#tags-and-tag-pages) has the whole example).
- **Pagination:** one template makes a page for each item, or each group of items, in a list. In its front matter, `pagination: { data: "collections.posts", size: 10, alias: "posts" }` and a `permalink` with the page number (`/blog/{% if pagination.pageNumber > 0 %}{{ pagination.pageNumber + 1 }}/{% endif %}`). `data` names the list: global data (`snacks`), a collection (`collections.posts`, a custom collection included, even one that returns plain objects, so one template can write a page per route of a route table), or `collections` itself, the collections' names, for a page per tag (`filter: [all]` leaves `all` out). `size: 1` gives a page per item, and `alias` names the item (`alias: post`, then `{{ post.data.title }}`). Each page gets `pagination.items` (its items), `pageNumber` (from 0), `pages` (every page's items), `hrefs` (every page's URL), `href.previous`, `href.next`, `href.first` and `href.last`. More options: `reverse`, `filter` (values to leave out) and `addAllPagesToCollections` (every page in the template's collections, not just the first). A `computed` value in a data file beside the template sees the alias, so each page's data can come from its item.
- `permalink` sets a page's address. To rename a source file and keep a reader's bookmark working, put the old address in the renamed file's front matter. For example, `permalink: /posts/i-know-what-i-saw/` still writes `posts/i-know-what-i-saw/index.html` even after you rename the file to `i-know-what-i-probably-saw.md`. Check the address with `ssqch trace src/posts/i-know-what-i-probably-saw.md`. Give each page its own address or the build reports an output conflict. Omit `permalink` to use the site's `urls` setting when no data file supplies an address. Set `permalink: false` to skip writing the page. [Keeping URLs stable](stable-urls.md)
- **Dynamic permalinks.** Set `dynamicPermalink: false` to use the address as written. Otherwise a permalink (or `computed` value) with `{{ }}` renders in the page's own template language, so a Liquid page can write `permalink: "/{{ title | slugify }}/"`; Markdown and HTML pages use their `markdownEngine` or `htmlEngine` (Edge when that's `false`). A permalink or `computed` string is data, not HTML, so nothing in it is escaped as it's worked out: `title: "Tagged {{ tag.name }}"` with a tag `Rock & Roll` is `Tagged Rock & Roll`, and the layout that prints `{{ title }}` escapes it, once.
- **Slugs:** `slugify("Pine Cone Crunch!")` is `pine-cone-crunch`: lowercase letters and digits, with a dash for each run of anything else (apostrophes are dropped, and letters outside ASCII are kept). It's the same function in every template language (`{{ title | slugify }}` in Jinja, Nunjucks and Liquid), and a config filter named `slugify` replaces it. `slugify(title, { separator: "_" })` (or `slugify(title, "_")`, `{{ title | slugify: "_" }}` in Liquid) puts another separator between the words, for URLs like `/recipes/taco_bake/`. Apostrophes are dropped (`Drew's Brownies` is `drews-brownies`); `apostrophes: "separate"` splits words there instead (`drew-s-brownies`), for a site whose URLs were made that way. `ascii: true` takes accents off and spells out a few letters and symbols first, as the `slugify` package (Eleventy's `slug` filter; its `slugify` is another package) does (`Thomas Sjögren` is `thomas-sjogren`, `Straße & 50%` is `strasse-and-50-percent`; other scripts stay as they are), and `stripTags: true` drops HTML tags first (`Use <code>title</code>` is `use-title`). Another option is an error. Before replacing a site's own slug filter with `slugify`, build with both and compare with `ssqch diff`: one changed URL is a broken link. Data files can import it, and `slugger()`, from `ssqch`.
- **Navigation:** `navTree(nav, page.url)` takes a tree from data (`_data/nav.yml`: entries with `title`, `url`, and children under `children`, `items` or `pages`) and marks each entry `current`, `ancestor` or `open`, for a sidebar that highlights where you are. The marks follow the tree, not the URL: an entry is `ancestor` when the page is among its children, so a flat menu's "Snacks" (`/snacks/`) isn't marked on `/snacks/pine-cone-crunch/` unless that page is in the tree under it. For a flat menu, compare the URL in the template instead: `{% if page.url.startswith(item.url) and item.url != "/" %}` (`page.url.startsWith(item.url)` in Edge and EJS). `navPager(nav, page.url)` returns `{ previous, next }` in reading order (a collection works as the tree too: `navPager(collections.posts, page.url).next` is the next post, which is Eleventy's `collections.posts | getNextCollectionItem(page)`, and that and `getPreviousCollectionItem` work as they are), and `navBreadcrumbs(nav, page.url)` the entries from the top down to the page. To build the tree from front matter instead, give pages `nav: { title, parent, order }` (or `nav: true`) and use `pagesTree(collections.docs)`: an entry's key is its `nav.key`, or else its title; `parent` names another entry's key, and a `parent` no page has becomes a heading (an entry with that title and no `url`) holding its children. The title is `nav.title`, the page's `title`, or `nav.key`; `nav.url` replaces the page's URL (a link elsewhere), and any other `nav` key (`excerpt`) is copied onto the entry. `pagesTree(collections.all, { root: "Feature" })` (`{{ collections.all | pagesTree: root: "Feature" }}` in Liquid) is the tree below the key `Feature`, page or heading, which is eleventy-navigation's `eleventyNavigation: "Feature"`; an unknown option is an error. URLs match with or without `index.html` and the last `/`.
- **Components:** if the same signup link appears in a dozen articles, write its HTML once in a [component](#reuse-a-component). Each article can supply its own link text.

**Which date should readers see?** A correction to last year's trail report belongs on the report. You can show when you fixed it and still keep the original publication date in the archive.

- **Dates:** a page's `date` comes from its data, then from the start of its file name (`2024-06-01-post.md`), then from when the file last changed. `computed.date` works too. A date is `2026-11-22`, or with a time, `2026-11-22T09:30:00Z`. These work too: YAML's own dates, a time without a zone (`2026-11-22 09:30`, read as UTC), one with an offset (`2026-11-22 09:30 +01:00`), slashes for dashes (`2026/11/22`, Hexo's way), and a number of milliseconds since 1970. One that isn't (`date: last Tuesday`) fails the build with a `front-matter` error at its line, listed with the page's schema errors. Collections are oldest first; undated pages come after the dated ones, in path order, so a fresh checkout or an edit (which changes file times) doesn't reorder them.
- **`page.updated`:** with `lastModified: "git"`, when a page's file was last changed after it was added: its last commit, when an earlier commit added the file, or its modification time while it has changes that aren't committed (`SOURCE_DATE_EPOCH` pins that). It's unset for a file whose only commit is the one that added it, a file not committed yet, and a project that isn't a repository or has no commits, so the first commit after `ssqch init` doesn't make every post "updated" that day. Show it only when it's after the date: `{% if page.updated and page.updated > page.date %}(updated {{ readableDate(page.updated) }}){% endif %}` in Jinja, as the blog starter's `postDates` filter does. A renamed file's history starts at the rename, and a shallow clone has only the commits it fetched (check out the full history in CI, `fetch-depth: 0`). `page.lastModified` is still the last commit either way, for a sitemap or a "Last updated" line. `lastModified: "file"` gives no `page.updated`: a file's time can't tell an edit from a copy.
- **Equal dates:** pages with the same date are in the order of their files' paths (the tie-break), compared folder by folder from the input folder down, and each name by its bytes, so uppercase comes before lowercase and a folder's pages before a file named like it: `posts/Z.md`, `posts/b.md`, `posts/cedar/a.md`, `posts/cedar-b.md`, `posts/cedar.md`. The pages one template paginates into keep their own order. It's the same on every machine, whatever order the file system lists files in. To order them another way (by an `order` in front matter, say), sort in a config collection: `collections: { posts: (pages) => pages.byTag("posts").sort((a, b) => a.date - b.date || (a.data.order ?? 0) - (b.data.order ?? 0)) }`. (`localeCompare` sorts titles by language, but its answers can change between Node releases.) A config collection named `all` replaces `collections.all` (the tag collections keep their order), and for every template that reads it, so give it another name unless that's what you mean.
- **`SOURCE_DATE_EPOCH`:** set it (whole seconds since 1970, the reproducible-builds convention: `SOURCE_DATE_EPOCH=1767225600 ssqch build`) to pin the build's time, as Jekyll's `time:` does. `now()` in Jinja and Nunjucks, Liquid's `"now"`, Edge's `new Date()`, the date of every page without one and a `page.lastModified` that comes from a file's time become that time, so two builds of the same files write the same pages. A value that isn't a number is an error before the build starts. A site's own JavaScript (`Date.now()` in a filter) isn't changed.

**How does a file become HTML?** Keep the default engine for a new site. If you're bringing templates from another project, check which language they use before you rename any files.

- **Choosing engines:** pages are Jinja (`.jinja`) unless you list other languages in `templateFormats`, and `.md` files run through Jinja first, then Markdown (change that with `markdownEngine` and `htmlEngine`). Layouts follow the same rules, so a `.html` layout is a Jinja template by default. A template's `render` front matter overrides it: `render: md` for Markdown only (handy for a post full of `{{ }}` code samples), `render: [edge, md]` for a chain, or `render: false` to write the body as it is. A layout chain can mix languages (a Markdown post in a Liquid layout that sits in an Edge one). Around here that's called trail mix.
- **Text files with front matter** (Jekyll renders any file that starts with `---`, like a `.js` or `.txt` file): give the extension an engine that hands the text back, `engines: { js: (s) => s }`, add it to `templateFormats`, and in that folder's directory data (`assets/js/js.json`), or in each file's front matter, set `"render": "liquid,js"` (Liquid first, or the engine you use) and `"permalink": "{{ page.filePathStem }}.js"` (`filePathStem` starts with its own `/`), so the file keeps its name instead of becoming `app/index.html`. `ssqch scout` drafts all three for a Jekyll site. The config and the modules it imports are never pages, so `lib/filters.js` stays code. A `.scss` file with front matter needs nothing: `sassPlugin()` blanks it.
- **Everything else:** layout chaining, `page.*`, `templateContent` in collections, and an error when two pages would write the same file. Every template can read `ssqch.version`, `ssqch.env`, `ssqch.serving`, `ssqch.generator` and `ssqch.base` (the site's `base`, `/repo`, or `""` without one). It's global data like any other, so code that gets a page's data has it too: a `computed` function's `data.ssqch.base`, and `this.data.ssqch` in a filter. A script for production only, such as analytics, goes in an `if` on `ssqch.env`, so `ssqch serve` and development builds leave it out: `{% if ssqch.env == "production" %}<script defer src="https://stats.example/script.js"></script>{% endif %}` (`ssqch build --env development` builds without it).

Templates are [Jinja](template-languages.md#jinja-and-nunjucks) by default; [Edge](template-languages.md#edge), [Liquid](template-languages.md#liquid), [Nunjucks](template-languages.md#jinja-and-nunjucks), [Handlebars and Mustache](template-languages.md#handlebars-and-mustache) and [EJS](template-languages.md#ejs) are a `templateFormats` entry away, and one site can use several.

When a template fails, the error names the file and line (counted as the file is, front matter included) and is followed by the lines it's about, with carets under the part the message names when it quotes one:

```text
error: 1 error(s):
  - rendering posts/pine.md with `jinja`: posts/pine.md:8: unknown filter `rnd` (did you mean `round`?)

  --> src/posts/pine.md:8
   6 | Crunchy, foresty, and only slightly sticky.
   7 |
   8 | The count is {{ sightings.total | rnd(1) }} so far.
     |                                   ^^^
```

A Jinja filter, test or function that doesn't exist says which one you probably meant, and so does a layout, a Jinja or Nunjucks template (`include`, `extends`, `import`) or an Edge include that isn't there (``layout `bse` not found: no sightings in src/_includes (did you mean `base`?)``). One that leads back to itself names the loop instead of running out of patience: `we've passed this tree before. Layout loop: base.edge -> wrap.edge -> base.edge`.

## Reuse a component

Use a tag that starts with a capital letter in a page or layout. For example, this link supplies both attributes and text.

```html
<TrailSchoolLink href="https://trails.example/lessons/x" title="Free lesson">Watch it</TrailSchoolLink>
```

SiteSquatch replaces the tag with the output of `_includes/components/TrailSchoolLink.*`. Use the extension for any supported template language. A tag without contents can close itself, like `<Badge type="tip" text="new" />`.

The template gets the page's data and an object called `component`.

- `component.name` is the tag name, such as `TrailSchoolLink`.
- `component.props` holds the attributes. For example, `href="x"` supplies the string `"x"`, and a bare `disabled` supplies `true`. Names in kebab-case also have a camelCase spelling.
- `component.content` is the HTML between the tags, including any nested components already rendered. Use `| safe` to print it as HTML.
- `component.attrs` gives you the plain attributes as written, such as ` class="x" href="y"`, to put on the element you render.

For Vue bindings, `:text="title"` reads the page's title, `:count="3"` gives a number, and `:items="['a', 'b']"` gives a list. Other expressions stay as written. Vue directives and events such as `v-if`, `@click`, and `#title` are absent from both `props` and `attrs`.

### When does a tag become a component?

Only PascalCase names count. HTML names and SVG names like `linearGradient` start with lowercase letters. A custom element like `<trail-map>` has a hyphen. SiteSquatch skips comments and the contents of `<pre>`, `<code>`, `<script>`, `<style>`, and `<textarea>`, so examples stay intact.

Page components render with the body. Layouts and `templateContent` see the resulting HTML. Components in the layouts themselves, such as `<SiteFooter />`, render after the layouts. If there's no matching template or plugin to handle a tag, SiteSquatch leaves it as written and warns you which pages use it. A browser can show the contents without the intended formatting.

### When do you need JavaScript?

A counter that changes when a visitor clicks needs code in the browser. Use a custom element from `ssqch/elements` for the interactive part. For Vue files, `vuePlugin()` from `ssqch/vue` renders tags without a matching template and can run them in the browser with `hydrate`. For JSX or components imported by an MDX page, see [React components](plugins.md#react-components) and `reactPlugin()` from `ssqch/react`.

## Front matter keys

> [!NOTE]
> **Not released yet.** This ships with the next version of ssqch.
>
> A closed `---js` header at the start of a page stops the build. Older releases could publish the header and the body, even for a draft. [Move the fields to YAML or a data file](trailheads/from-eleventy.md#front-matter-and-data). To show the header as an example, put it inside a fenced code block.


### `draft`

`draft: true` builds the page in development (`ssqch serve` or `ssqch build --env development`) and leaves it out of production builds and their collections. Use `draft: false` to publish a page, including one whose folder sets `draft: true`.

Set `draft` directly in front matter or a data file as a boolean. Both environments reject values such as `draft: "false"` and `draft: null`. They also reject `computed.draft` because page selection happens before computed data runs. Move that setting out of `computed` and give `draft` a boolean value. [New pages](new-pages.md) shows the workflow from draft to published page.

A static layout can supply `draft`, and a page's own flag takes precedence. If `computed.layout` chooses a layout after page selection and that layout would supply `draft`, the build stops. Set the flag directly on the page or in its folder data so selection can use it. Choose a pagination alias such as `post` because `pagination.alias` reserves `draft` for publication.

[Trace the source file](where-values-come-from.md#why-a-source-file-was-skipped) to find where a draft flag was set, or add `--env development` to inspect the draft's data.

### `publishDate` and `expiryDate`

Schedule a page with `publishDate`, take one down with `expiryDate`, or set both:

```yaml
---
title: Pine Cone Crunch is back
publishDate: 2027-01-05
expiryDate: 2027-02-01T17:00:00Z
---
```

A production build leaves the page out before its `publishDate` and from its `expiryDate` on. It's out of collections, feeds, the sitemap and search too, as a draft is. `ssqch serve` and `ssqch build --env development` build it, so you can see it while you write.

**A static site only changes when it's built.** Nothing appears or disappears at the hour by itself: the next build after that time does it. Build on a schedule from [Netlify](netlify.md#rebuilding-on-a-schedule) or [GitHub Actions to Cloudflare](cloudflare.md#deploying-from-github-actions), as often as your dates need. An expired page also stays in an output folder that's kept between builds, unless `leaveNoTrace` is on.

The build says what it held back:

```text
  Scheduled  2 left out until published, the next 2027-01-05
  Expired    1 left out
```

`ssqch build --format json` has the counts as `scheduled` and `expired`, and `nextChange`, the next time a page is published or expires (`null` when none is). `ssqch trace src/posts/crunch.md` says why a page was skipped.

- **Times:** a day (`2027-01-05`) starts at midnight in the config's `timeZone`, or UTC without one. A time with no zone is UTC, so write the offset for a local hour: `2027-01-05T09:00:00-05:00`. `SOURCE_DATE_EPOCH` pins the build's time, which is how to try a date: `SOURCE_DATE_EPOCH=1799193600 ssqch build` builds as of January 6, 2027.
- **The page's date:** a page with a `publishDate` and no `date` is dated by it, in `page.date`, lists and feeds. With both, `date` is what readers see, and `publishDate` decides when.
- **Where to set them:** in front matter, a page's data file, or its folder's. The site's global data doesn't count, so an `expiryDate` in `_data/` is only a value. A date that can't be read stops the build, and so does one in `computed`, which runs after pages are chosen. An empty one is no date.
- **With `draft: true`,** the page stays a draft whatever its dates say.
- **Links:** `linksPlugin()` reports a published page's link to one that's held back, since a reader would get a 404.

To hold back every page whose `date` is still to come, without a `publishDate`, set [`holdFutureDates`](configuring.md) in the config.

### `nav`

`nav: { key: Packing, parent: Guide, order: 2 }` puts a page under `Guide` when you build a navigation tree with `pagesTree(collections.docs)`. The `key` defaults to the page title. `parent` names another entry's key or creates a heading if no page has that key. `order` sorts siblings. Use `nav: true` to include a page with its title and URL, or set `nav.title` and `nav.url` to override them. [A sidebar from front matter](#a-sidebar-from-front-matter) shows how to render the result, and `ssqch docs navTree` covers navigation written in a data file.

### `aliases`

`aliases: [/snacks/moss-mix/]` lists a page's old URLs. Add `redirectsPlugin()` from `ssqch/redirects` to `ssqch.config.js` to redirect each old URL to the page's current URL. The plugin writes redirect pages by default. With `hostFile: true`, it writes 301 entries in `_redirects` for Netlify and Cloudflare. [Moving a page](new-pages.md#moving-a-page) shows how to verify the move.

### `render`

`render` sets a template's engines in the order they run. `render: md` uses Markdown alone, `render: [edge, md]` runs Edge before Markdown, and `render: false` writes the body as it is. You can also give a comma-separated string such as `render: "liquid, md"`. See [Template languages](template-languages.md) for the available engines and their syntax.

### `date`

`date: 2026-11-22` sets `page.date` and the date used to sort collections. A page without a date in its data takes the date at the start of its filename (`2024-06-01-post.md`) or falls back to the file's time. With `dateFallback: "git"`, the fallback uses the last commit that changed the file when available. `computed.date` can set the date after the cascade, as in [A default date that a page's own beats](#a-default-date-that-a-pages-own-beats).

Accepted values include a calendar day, a timestamp such as `2026-11-22T09:30:00Z`, a timestamp with an offset, or milliseconds since 1970. A time without a zone is read as UTC. An invalid value such as `date: last Tuesday` fails the build at the field's line.

## A sidebar from front matter

`pagesTree` builds the sidebar from the pages themselves, so a new page shows up in it by saying where it goes. Each page names its parent in `nav`, and `order` sorts the entries under each parent:

```yaml
# guide/index.md
title: Guide
nav: { key: Guide, order: 1 }

# guide/packing.md
title: Packing
nav: { parent: Guide, order: 2 }

# trails/cedar.md: no page has the key "Trails", so it's a heading
title: Cedar Trail
nav: { parent: Trails, order: 1 }
```

A Jinja macro prints the tree, calling itself for each entry's `children`. An entry without a `url` is a heading:

```jinja
{% macro tree(entries) %}<ul>
{% for e in entries %}<li>{% if e.url %}<a href="{{ e.url }}"{% if e.url == page.url %} aria-current="page"{% endif %}>{{ e.title }}</a>{% else %}<span>{{ e.title }}</span>{% endif %}{% if e.children %}{{ tree(e.children) }}{% endif %}</li>
{% endfor %}</ul>{% endmacro %}
<nav class="sidebar">{{ tree(collections.all | pagesTree) }}</nav>
<nav class="section">{{ tree(collections.all | pagesTree({ root: "Guide" })) }}</nav>
```

The first is the whole site: Guide (with Getting there and Packing under it), then the Trails heading with the Cedar and Old Growth trails. The second, with `root`, is what's below Guide only, for a sidebar that shows one section. A page without `nav` isn't in either. For a sidebar you'd rather write out by hand, `_data/nav.yml` and `navTree` do the same from data (the [`docs-sidebar` example](https://github.com/reverentgeek/sitesquatch/tree/main/examples/sites/docs-sidebar/)).

## A photo album from a folder

A page for each album, with every photo in the album's folder, sized for the screen. Three pieces: a data file that lists the albums and their photos, a template that paginates over them, and `imagePlugin()` for the sizes.

The photos live in a folder each, `src/photos/2025-summer/` and the rest, and `data/albums.json` names them. Two albums can have the same name:

```json
[
	{ "name": "Camp Photos", "folder": "2025-summer" },
	{ "name": "Camp Photos", "folder": "2026-spring" },
	{ "name": "The Cedar Trail", "folder": "cedar-trail" }
]
```

`src/_data/albums.js` adds each album's photos, with [`files()`](data-files.md), and a slug that's different for each album, with `slugger()`:

```js
import { files, readData, slugger } from "ssqch";

const slug = slugger();

export default readData( "data/albums.json" ).map( album => ( {
	...album,
	slug: slug( album.name ),
	photos: files( `src/photos/${ album.folder }/*.{jpg,jpeg,png}` ).sort( ( a, b ) => a.date - b.date )
} ) );
```

`src/album.jinja` is a page for each album:

```jinja
---
pagination: { data: albums, size: 1, alias: album }
permalink: "/photos/{{ album.slug }}/"
---
<h1>{{ album.name }}</h1>
{% for photo in album.photos %}
<figure>
  <img src="{{ photo.url }}" alt="">
  {% if photo.dateFrom == "name" %}<figcaption>{{ photo.date | dateformat("%B %-d, %Y") }}</figcaption>{% endif %}
</figure>
{% endfor %}
```

And the index links each one, with the same slug: `{% for album in albums %}<a href="/photos/{{ album.slug }}/">{{ album.name }}</a> ({{ album.photos | length }} photos){% endfor %}`. The config turns the photos into sizes:

```js
import { imagePlugin } from "ssqch/image";

export default {
	plugins: [ imagePlugin( { widths: [ 400, 800 ], formats: [ "webp", "jpeg" ] } ) ],
};
```

- **The addresses:** the albums are `/photos/camp-photos/`, `/photos/camp-photos-1/` and `/photos/the-cedar-trail/`. With `slugify` in the permalink instead of `slugger()` in the data, the two "Camp Photos" would both be `/photos/camp-photos/`, and the build stops with `output conflicts`: `album.jinja makes 2 pages that write to ./dist/photos/camp-photos/index.html`. `slugger({ separator: "_" })` makes `camp_photos` and `camp_photos_1`.
- **The photos:** each `<img>` becomes a `<picture>` with a WebP and a JPEG at 400 and 800 pixels, and its `width` and `height`. Don't write a `width` on the `<img>`: that pins it to one size. The originals aren't copied to the output, only the sizes the pages use.
- **The dates:** `20250704_01.jpg` and `2026-04-12-stump.jpg` have a date in their names, which `files()` reads (`dateFrom: "name"`); `bench.jpg` doesn't, so its date is when the file last changed, and the template leaves its caption out. The sort puts each album's photos oldest first.
- **A new album** is a folder and a line in `albums.json`. A new photo is a file in the folder: `files()` reads the folders again on every build, and `ssqch serve` rebuilds when a file in `src/` changes.

## A page per item when titles repeat

If people bookmark these pages, [store a stable slug on each record](stable-urls.md). The suffixes in the example below depend on the order of the sightings. Inserting a sighting at the front can send an old bookmark to a different sighting.

Pagination over a list with repeated titles (two sightings are both a "Footprint by the creek") can't take its permalink from the title: with `permalink: "/sightings/{{ sighting.title | slugify }}/"`, the two are one address, and the build stops with `output conflicts`: `sighting.jinja makes 2 pages that write to ./dist/sightings/footprint-by-the-creek/index.html`. `slugger()` is `slugify` with a memory: it numbers a slug it has made before. Give each item its slug in a data file, so the page's permalink and every link to it agree:

```js
// src/_data/sightings.js
import { readData, slugger } from "ssqch";

const slug = slugger();

export default readData( "data/sightings.json" ).map( sighting => ( { ...sighting, slug: slug( sighting.title ) } ) );
```

```jinja
---
pagination: { data: sightings, size: 1, alias: sighting }
permalink: "/sightings/{{ sighting.slug }}/"
---
<h1>{{ sighting.title }}</h1>
<p>{{ sighting.trail }} Trail</p>
```

A list of them links the same slug: `{% for sighting in sightings %}<a href="/sightings/{{ sighting.slug }}/">{{ sighting.title }}</a>{% endfor %}`.

- **The addresses:** `/sightings/footprint-by-the-creek/`, and `/sightings/footprint-by-the-creek-1/` for the second.
- **Another separator:** `slugger({ separator: "_" })` makes `footprint_by_the_creek` and `footprint_by_the_creek_1`. It's `slugify`'s own `separator` (`slugify(title, { separator: "_" })` is `footprint_by_the_creek`), and `slugger` takes `slugify`'s other options too (`ascii`, `apostrophes`, `stripTags`).
- **The order is part of the address:** the first item with a title gets the plain slug. Add a repeat at the end of the list and the others keep their URLs; add it at the top and they all move along by one. For a list that grows at the top, put something of the item's own in the slug: `` slug(`${sighting.title} ${sighting.trail}`) ``.
- **One per list:** two lists that each need their own numbering get a `slugger()` each. In a data file that exports a function, make it inside the function (`export default () => { const slug = slugger(); return ...; }`), so each call counts from the start. One made outside starts over with each build too, keeping what it gave while the file loaded, so the URLs `ssqch serve` gives are the ones `ssqch build` writes.

[A photo album from a folder](#a-photo-album-from-a-folder) does the same for albums with the same name.

## Tags and tag pages

A post's `tags` (`tags: [sightings, trails]` in its front matter, or in a directory data file such as `src/posts/posts.json`, which gives every post the `posts` tag) put it in a collection for each tag: `collections.sightings` is every page tagged `sightings`, oldest first. The blog starter (`ssqch init`) builds a page for each tag and one that lists them all from three pieces, ready to copy.

**The list of tags,** a collection in `ssqch.config.js`: each tag on a post, with its posts newest first, sorted by name. `posts` is left out, since every post has it.

```js
collections: {
  tagList: (pages) => {
    const tags = new Map();
    for (const post of [...pages.byTag("posts")].reverse()) {
      for (const name of post.data.tags) if (name !== "posts") tags.set(name, [...(tags.get(name) ?? []), post]);
    }
    return [...tags.keys()].sort().map((name) => ({ name, posts: tags.get(name) }));
  },
},
```

**A page for each tag,** `src/tag.jinja`: pagination over that list with `size: 1` writes one page per tag, `alias: tag` names the one a page is for, and the permalink and title come from it.

```jinja
---
layout: layout.jinja
pagination:
  data: collections.tagList
  size: 1
  alias: tag
permalink: /tags/{{ tag.name | slugify }}/
computed:
  title: "Tagged {{ tag.name }}"
---
<ul>
  {% for post in tag.posts %}
    <li><a href="{{ post.url }}">{{ post.data.title }}</a></li>
  {% endfor %}
</ul>
```

**Every tag,** `src/tags.jinja`, at `/tags/`:

```jinja
---
layout: layout.jinja
title: Tags
---
<ul>
  {% for tag in collections.tagList %}
    <li><a href="/tags/{{ tag.name | slugify }}/">{{ tag.name }}</a> ({{ tag.posts | length }})</li>
  {% endfor %}
</ul>
```

A post links its own tags the same way. The starter's layout has `ownTags(tags)`, a function in its config that leaves out `posts`: `{% for name in ownTags(tags) %}<a href="/tags/{{ name | slugify }}/">{{ name }}</a>{% endfor %}`. With `slugify` in every URL, a tag with spaces or capitals (`Old Growth`) gets a clean address (`/tags/old-growth/`). Use it in all three places (the permalink, `tags.jinja` and the layout): a link without it fails the production build's link check with `/tags/Old Growth/ (not found; did you mean /tags/old-growth/?)`. Two tags that slugify alike (`Old Growth` and `old-growth`) would write the same page, which fails the build with `output conflicts` and `tag.jinja makes 2 pages that write to .../tags/old-growth/index.html`. The sitemap lists every tag page (`exclude: ["/tags/**"]` leaves them out).

Without a config collection, pagination over `collections` itself makes a page per tag too: `pagination: { data: "collections", size: 1, alias: "tag", filter: ["all", "posts"] }`, then `collections[tag]` for its pages, oldest first. `collections` has the config's own collections in it as well (the starter's `newestPosts` and `tagList`), so add those to `filter`. The `tagList` collection above is what gives newest first and the counts, in one place.

## A page for each group, with numbered pages

A catalog's category pages are pagination in two levels: a page for each category, and in it 24 products to a page, with page numbers. `pagination` pages through one list, so a data file makes that list: one entry for each page of each category, with its products and its neighbours' addresses. The template, `src/categories/category.jinja`, pages through it one entry at a time:

```js
// src/_data/categoryPages.js
import { slugify } from "ssqch";
import products from "./products.js";

const SIZE = 24;
const byCategory = Map.groupBy(products, (p) => p.category);
export default [...byCategory].flatMap(([category, items]) => {
  const slug = slugify(category);
  const count = Math.ceil(items.length / SIZE);
  const hrefs = Array.from({ length: count }, (_, n) => (n === 0 ? `/categories/${slug}/` : `/categories/${slug}/${n + 1}/`));
  return hrefs.map((href, n) => ({ category, href, number: n + 1, hrefs, items: items.slice(n * SIZE, (n + 1) * SIZE) }));
});
```

```jinja
---
pagination: { data: categoryPages, size: 1, alias: listing }
permalink: "{{ listing.href }}"
---
<h1>{{ listing.category }}{% if listing.number > 1 %}, page {{ listing.number }}{% endif %}</h1>
<ul>{% for p in listing.items %}<li>{{ p.name }}</li>{% endfor %}</ul>
<nav aria-label="Pages">{% for href in listing.hrefs %}<a href="{{ href }}"{% if href == listing.href %} aria-current="page"{% endif %}>{{ loop.index }}</a> {% endfor %}</nav>
```

With 40 packs, that's `/categories/packs/` with 24 and `/categories/packs/2/` with 16, each with the numbers 1 and 2, and a brand's pages are the same file with `p.brand`. The link checker checks every one of them, as it does any page. A link to a category's first page elsewhere (a product's breadcrumb) is `/categories/{{ product.category | slugify }}/`.

For a magazine, make the same list in a collection. Start with `pages.byTag("posts")` so drafts and scheduled posts follow the build's visibility rules. Group by `post.data.section`, slice each group as above and return the combined list as `sectionPages`. Paginate over `collections.sectionPages` and link each post with `{{ p.url }}` and `{{ p.data.title }}`.

## Money and units

Prices and weights print the same on every machine when they're spelled out by a filter of the site's own, as ssqch's date filters are, rather than with `Intl` or `toLocaleString`, whose answers can change between Node releases:

```js
// ssqch.config.js
export default {
  filters: {
    // $1,234.50, with the thousands marked by hand.
    money: (n) => {
      const [whole, cents] = Number(n).toFixed(2).split(".");
      return `$${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",")}.${cents}`;
    },
    // 1,250 g is 44.1 oz.
    ounces: (grams) => `${(Number(grams) / 28.349523125).toFixed(1)} oz`,
  },
};
```

`{{ product.price | money }}` and `{{ product.grams }} g ({{ product.grams | ounces }})`. Another currency is another symbol and separators in the same few lines; a site in several languages passes the language and picks them by it.

## A default date that a page's own beats

A page with no `date` of its own takes its file's time, or its last commit's with `dateFallback: "git"`. A file's time is when a checkout or an editor last wrote it, so it differs from one checkout to the next, and while serving, a save moves it: the pages that show its date render again, and every page that reads collections when the site's code sorts by dates ([Which pages render again?](local-preview.md#which-pages-render-again)). With `dateFallback: "git"` (the starters set it), a save doesn't move it. A group of pages that should take another date when they have none (a guide, the newest product's day) gets it from `computed` in the folder's directory data, which sees the page's own `date` first:

```js
// src/guides/guides.data.js
import products from "../_data/products.js";

const newest = products.map((p) => p.added).sort().at(-1);
export default { computed: { date: (data) => data.date ?? newest } };
```

A guide with `date: 2026-10-05` keeps it, and one without gets the newest product's. A layout's `computed: { date: ... }` that returns a value without looking at `data.date` replaces every page's own, so a page that sets one, and even one with a date that isn't one, shows the layout's instead (The North Fake study's first guide showed the wrong day).

## A post's "updated" line

A post that changed after it went up can say so: "Posted January 5, 2026, updated February 10, 2026". The date comes from front matter when the post writes one (`updated: 2026-03-01`, as Hexo's posts and many Jekyll ones do), and otherwise from git: with `lastModified: "git"` (the starters set it), `page.updated` (above) is the last commit that changed the post's file, and it's unset until a commit after the one that added it, so a new site's first commit doesn't make every post "updated" that day.

A filter in the config works the same in every template language, and keeps the rule in one place:

```js
// ssqch.config.js
const day = (d) => d.toISOString().slice(0, 10);

export default defineConfig({
  lastModified: "git",
  filters: {
    // "2026-01-05", or "2026-01-05, updated 2026-02-10" once it changed on a later day.
    postDates: (page, updated) => {
      const changed = updated ?? page.updated;
      return changed && day(changed) > day(page.date) ? `${day(page.date)}, updated ${day(changed)}` : day(page.date);
    },
  },
});
```

Call it as `{{ postDates(page, updated) }}` in Jinja, Nunjucks and Edge, and `{{ page | postDates: updated }}` in Liquid. The blog starter's `postDates` filter does the same with its `readableDate`. Without a filter, in the layout itself:

```jinja
{# Jinja and Nunjucks #}
{% set changed = updated or page.updated %}
<p>Posted {{ page.date | dateformat("%B %-d, %Y") }}{% if changed %}, updated <time datetime="{{ changed | dateformat("iso") }}">{{ changed | dateformat("%B %-d, %Y") }}</time>{% endif %}</p>
```

```liquid
{% assign changed = updated | default: page.updated %}
<p>Posted {{ page.date | date: "%B %-d, %Y" }}{% if changed %}, updated {{ changed | date: "%B %-d, %Y" }}{% endif %}</p>
```

```edge
@let(changed = updated || page.updated)
<p>Posted {{ page.date.toISOString().slice(0, 10) }}{{ changed ? `, updated ${changed.toISOString().slice(0, 10)}` : "" }}</p>
```

- **Where git's date comes from:** the last commit that changed the file, so fixing a typo counts as an update. To say "updated" only for changes that matter, write `updated:` in front matter when you make one, and leave `page.updated` out of the line.
- **In CI,** check out the whole history (`fetch-depth: 0` in GitHub Actions), or every post looks as if its only commit added it, and none says "updated". A file renamed in a commit starts its history there.
- **A "Last updated" line on every page** (a docs site's footer) is `page.lastModified`, which is there from the first commit: `page.updated` is for a post whose first version is its date.
- **For search engines and agents,** the same date is JSON-LD's `dateModified` (`"dateModified": "{{ changed | dateformat("iso") }}"`). `sitemapPlugin()`'s `<lastmod>` is the page's date, not this one.
