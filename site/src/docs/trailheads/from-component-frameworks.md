---
title: "Trailhead: moving from Astro, Next.js or Gatsby"
navTitle: "From Astro, Next.js, Gatsby"
description: "These are component frameworks."
command: "ssqch docs --from astro"
---
These are component frameworks: a page is a tree of components, rendered on a server or at build time and, for some of them, run again in the browser. ssqch is a template-and-Markdown generator that ships HTML and only the JavaScript you write. So this move isn't a port of the framework. It's a sort of what you have into three piles:

1. **Content** (Markdown, front matter, data files): moves as it is.
2. **Presentational components** (cards, callouts, layouts, navigation): become templates, with no JavaScript in the browser.
3. **Interactive components** (a search box, tabs with state, a live editor): stay JavaScript, as custom elements that load on the pages that use them, or as an app that lives beside the site.

On the sites studied for this guide, most components were in the second pile: about 80% of getbootstrap.com's (Astro). A site whose pages are mostly the third pile (react.dev, with a live editor in most pages) is an app, and should stay one.

The [`component-docs`](https://github.com/reverentgeek/sitesquatch/tree/main/examples/sites/component-docs/) example is distilled from getbootstrap.com: components in place of MDX, live examples with their source, and values read from Sass files. [`islands`](https://github.com/reverentgeek/sitesquatch/tree/main/examples/sites/islands/) shows interactive parts as custom elements.

## Is ssqch a fit?

| The site is | Then |
| --- | --- |
| A blog, docs or marketing site with a few interactive widgets | Yes: content and templates in ssqch, widgets as React islands with `reactPlugin()` or as custom elements |
| Docs where every page embeds a live playground | Partly: the prose pages, with the playground as its own bundle that pages load |
| Server-rendered per request (auth, personalization, API routes, ISR) | No: ssqch only builds static files. Keep those routes where they are and move the static section. |
| A framework's own docs (react.dev) | No: they exist to show the framework |

Moving one section at a time works: build the docs or blog with ssqch into a folder, and let the host serve it under its path (`base: "/docs/"`).

## Content

| Astro, Next.js, Gatsby | SiteSquatch |
| --- | --- |
| Markdown with YAML front matter | The same. `title`, `description`, `date`, `tags` are read as they are. |
| A page with no date of its own | Its file's time in ssqch, which a checkout or a save moves: dates and the order of lists change from one build to the next, and on each save `ssqch serve` renders the pages that show it (every page that reads collections, when the site's code sorts by dates). `dateFallback: "git"` gives it its last commit's date (`ssqch scout` counts the pages that have none) |
| Content collections with a Zod schema (`src/content/config.ts`) | `schemas` in the config: `{ posts: { fields: { title: "string", date: "date", tags: "string[]" } } }`, checked on every build, with types from `ssqch types` |
| `getCollection("blog")`, GraphQL page queries, `getStaticProps` | `collections.<tag>` in templates, custom `collections` in the config, and `_data/*.js` files that fetch or read whatever the query did |
| `getStaticPaths`, `[slug].astro`, `createPages` | Pagination over data with a `permalink` per item: one template, one page per entry |
| Remote data at build time | `fetch()` in a data file, with `{ cache: "1h" }` so rebuilds don't refetch |
| File-based routing (`src/pages/about.astro`) | The same idea: `src/about.md` is `/about/`. `permalink` overrides it. |
| `:::tip` containers (Starlight) | The same syntax, built in |
| `{#custom-id}` on headings, `[[toc]]` | `{#custom-id}` works; the table of contents is `toc(page.headings)` in the layout |
| Code blocks with Shiki, line highlighting `{1,3}`, titles | `markdown: { highlight: true }`, `{1,3}` in the fence's info string; a `fence` render hook for titles and copy buttons |
| Extra Shiki languages (Astro `shikiConfig.langs`) | `markdown: { highlight: { languages } }`: an alias (`mdx: "markdown"`), a function that returns tokens, or a `.sublime-syntax` file. Shiki's TextMate JSON grammars don't load as they are (`ssqch docs languages`) |
| Twoslash, or anything that needs a compiler at build time | A `beforeBuild` command that writes HTML or JSON for templates to include |
| `<Image>` / `gatsby-plugin-image` | `imagePlugin()`: every `<img>`, including Markdown images, becomes a responsive `<picture>` |
| `@astrojs/rss`, `gatsby-plugin-feed` | `feedPlugin({ url })` from `ssqch/rss`: an Atom or RSS feed of a collection, no template ([A feed for a blog](../plugins.md#a-feed-for-a-blog)) |
| i18n routing | Not built in: a folder per language, as [Multilingual sites](../multilingual.md) does, with the `multilingual` example to copy |

## MDX and components

MDX mixes Markdown with JSX. A site whose components are React keeps them: `reactPlugin()` from `ssqch/react` renders the components a `.md` page imports (`import Callout from "../components/Callout.jsx"`, then `<Callout type="warning">`), with JSX props and children, using the site's own React, react-dom and esbuild, and `hydrate` runs the interactive ones in the browser as islands ([React components](../plugins.md#react-components)). Rename `.mdx` pages to `.md`; MDX's other syntax (`{expressions}` in text, `export`) needs MDX itself, as an engine ([MDX as written](from-docusaurus.md#mdx-as-written)).

Without React, a component call sits in the Markdown the same way, since Markdown runs through a template language first (Jinja by default). With `markdownEngine: "edge"`, an Edge component reads most like MDX:

```mdx
<Callout type="warning" title="Careful">
  This **cannot** be undone.
</Callout>
```

```md
@component('components/callout', { type: 'warning', title: 'Careful' })
This **cannot** be undone.
@end
```

or, for block content, a container, which keeps the page plain Markdown:

```md
:::warning[Careful]
This **cannot** be undone.
:::
```

| Component | Becomes |
| --- | --- |
| A layout (`<BaseLayout>`, `layout.tsx`) | A layout in `_includes/`, chosen by `layout` in front matter or directory data |
| A presentational component with props (`<Card title>`) | A Jinja macro (`{% macro card(title) %}`, with `caller()` for its body), an Edge component (`_includes/components/card.edge`, with `$props` and slots), or a Handlebars partial |
| A component that wraps Markdown (`<Aside>`, `<Tabs>`) | A container: `_includes/containers/aside.jinja` gets the rendered body as `container.content` |
| Something that changes how Markdown elements render (`components={{ a, h2, pre }}`) | Render hooks: `_includes/hooks/link.*`, `heading.*`, `fence.*` |
| A component that reads data (`Astro.glob`, a `useData()` composable) | The template reads the same data: `collections`, `_data`, front matter |
| `import` of a JSON or YAML file in a page | A file in `_data/`, available by name |
| Styles scoped to a component | A class and a stylesheet; `sassPlugin()` if you use Sass |
| A React component with state or effects | The same component, as an island: `reactPlugin({ hydrate: { Counter: "visible" } })` |
| A Vue component | `vuePlugin()` from `ssqch/vue`, the same way |
| A Svelte, Solid or other component with state or effects | A custom element (below) |

A codemod is worth writing when one component is used hundreds of times: the JSX call maps to one line of template.

## Interactive parts

React components run in the browser with `reactPlugin()`'s `hydrate` (`"load"`, `"idle"` or `"visible"`, for all of them or by name), as `client:load`, `client:idle` and `client:visible` did. For other frameworks, or none, write each one as a custom element, with what a visitor sees before (or without) JavaScript inside the tag:

```html
<like-button count="3"><a href="/likes/">3 likes</a></like-button>
```

`elementsPlugin()` from `ssqch/elements` loads `src/elements/like-button.js` on the pages that have the tag, and on no others, which is what `client:load` did. The other loading directives map too:

| Astro | SiteSquatch |
| --- | --- |
| `client:load` | The default: the script loads with the page |
| `client:idle` | `ssqch:load="idle"` on the tag |
| `client:visible` | `ssqch:load="visible"` |
| `client:only`, a component with no server-rendered HTML | An element with a fallback inside it (a link, a static version, or nothing) |
| `dynamic(() => ..., { ssr: false })` (Next.js) | The same |

An element's script can import your existing framework code: a Preact, Lit or Vue component mounted inside `connectedCallback` is still an island, bundled by your own esbuild or Vite step into the elements folder (`beforeBuild: { run: "esbuild ..." }`). What goes away is hydrating the whole page.

What doesn't have an equivalent: client-side routing between pages (links are ordinary page loads; the browser's View Transitions cover the animation), state shared across pages in memory (use `localStorage`, as the tabs in `ssqch init --starter docs` do), and server components.

## Per framework

- **Astro:** `.astro` components are the closest to templates: the frontmatter script becomes data (front matter, `_data`, or a filter) and the template below it becomes Jinja or Edge. Starlight sites map onto `ssqch init --starter docs`. An `.mdx` page with React components keeps them: rename it to `.md`, keep its imports, and take the `client:*` directives off the tags, since `hydrate` says which components run in the browser. A `client:visible` left on a tag is ignored without a word, and the component is HTML only. Before:

  ```mdx
  ---
  title: Cedar Trail
  layout: ../layouts/Trail.astro
  ---
  import Counter from "../components/Counter.jsx";

  <Counter client:visible start={3} label="Pine cones" />
  ```

  After, as `src/trails/cedar.md`, with `layout: trail.jinja` (the `.astro` layout as a template) and the config:

  ```md
  import Counter from "../components/Counter.jsx";

  <Counter start={3} label="Pine cones" />
  ```

  ```js
  import { reactPlugin } from "ssqch/react";

  export default defineConfig({ plugins: [reactPlugin({ hydrate: { Counter: "visible" } })] });
  ```

  The page gets the button as HTML, wrapped in `<ssqch-react data-hydrate="visible">`, and one script that runs it when it scrolls into view. `client:load` and `client:idle` are `"load"` and `"idle"`; `client:only` has no equivalent, since every component renders on the server first.
- **Next.js:** only statically exported pages (`output: "export"`) move. `next/link` and `next/image` become `<a>` and `<img>`; `getStaticProps` becomes a data file, and `generateStaticParams` pagination. `public/` is `passthrough: [{ public: "/" }]`. `ssqch scout` lists the route files and each of these with counts. A route's page (`app/trails/page.jsx`) becomes a template, and the components it renders stay React: `components` makes them tags in every page and layout without an import, and a `"use client"` component is one to hydrate:

  ```js
  // ssqch.config.js
  import { reactPlugin } from "ssqch/react";

  export default defineConfig({
    plugins: [reactPlugin({ components: { Counter: "src/components/Counter.jsx" }, hydrate: { Counter: "visible" } })],
  });
  ```

  ```jinja
  {# src/trails/index.jinja, from app/trails/page.jsx #}
  <main>
    <h1>{{ title }}</h1>
    <Counter start={3} label="Trails hiked" />
  </main>
  ```
- **Gatsby:** source plugins become data files (`fetch`, or reading files with `node:fs`), page queries become collections, and `gatsby-node.js` `createPages` becomes pagination. `ssqch scout` lists them with counts, and each `gatsby-*` plugin with ssqch's way. The usual remark plugins:

| Gatsby | SiteSquatch |
| --- | --- |
| `static/` | `passthrough: [{ static: "/" }]`; `imagePlugin()` finds the pictures there by their URL |
| `gatsby-remark-prismjs` | `markdown: { highlight: { classes: "prism" } }` and the site's Prism theme; a `fence` render hook for the `<div class="gatsby-highlight">` around each block |
| `gatsby-remark-katex` | `markdown: { math: true }`, with `render: "katex"` to render at build time ([Math](../markdown.md#math-with-katex-or-mathjax)) |
| `gatsby-remark-autolink-headers` | Heading ids are built in; the link inside each heading is a `heading` render hook |
| `gatsby-remark-images` | `imagePlugin()`. It encoded at `quality: 50` unless the site set one, which is lower than ssqch's defaults, so the bytes differ: set `imagePlugin()`'s qualities to match while comparing |
| `gatsby-remark-smartypants` | `markdown: { smartPunctuation: true }` |
| `gatsby-remark-responsive-iframe` | CSS (`aspect-ratio`) on the embeds, or a transform |
| `gatsby-plugin-offline` | A service worker of the site's own, written by Workbox's CLI in `afterBuild` |

Gatsby's own builds vary: its feed has the build's time and posts with the same date in no fixed order, and its sitemap's order changes from build to build. Build the reference with `ssqch baseline "npm run build" --from public --runs 20` and compare with `.cache/ssqch/baseline/ref-common`.

## Checking the move

Build both and compare the output:

```sh
ssqch diff dist-old dist --ignore 'data-astro-[\w-]+(="[^"]*")?' --ignore '<!--\[?-->'
```

For Gatsby, its own markup: `--ignore ' data-react-helmet="true"' --ignore ' id="gatsby-[\w-]+"' --ignore '<style data-href="[^"]*"[^>]*>'` (each checked on a Gatsby 5 build), and `ssqch diff --text` to compare the words while the markup is a different theme's.

`ssqch diff` compares tags and text, so framework noise shows up as markup-only differences: scoped-style attributes, hydration markers, inlined state. `--ignore` takes patterns for those. What's left is what a visitor would notice: the text of each page, its headings and ids, and its links.
