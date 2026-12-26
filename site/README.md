# sitesquatch.dev

ssqch's own website, built with the ssqch in this repository (`packages/ssqch`), so a change to ssqch that breaks its own site shows up here first. The plan is in the roadmap (`research/TODO.md`, "The website", gitignored). So far: the landing page, the docs, the blog, the changelog, the live examples, what agents read, the 404 page and the Cloudflare deploy.

From this folder, with `npm ci` already run in `packages/ssqch`:

- `node build.ts` builds it for production into `dist/`, and fails on any warning as well as any error: a broken link, or a file over its budget (`budgets` in `ssqch.config.js`: no page gets JavaScript it doesn't need).
- `node ../packages/ssqch/bin/ssqch.ts serve --root .` serves it with live reload.
- `node --test "tests/*.test.ts"` checks it: every pair of text and background in both modes has enough contrast (`tests/contrast.test.ts`, from the tokens in `src/styles/site.scss`), the docs back every number on the landing page (`tests/numbers.test.ts`), every font size, gap, and corner comes from the stylesheet's short lists (`tests/scale.test.ts`), and the docs pages are all in `nav.yml` and answer `ssqch docs` (`tests/docs.test.ts`, below).
- `../packages/ssqch/node_modules/.bin/tsc -p tsconfig.json` type-checks the build script and the tests.

`.github/workflows/site.yml` runs all four on every pull request and push to `main`, and deploys what it built.

## Deploying

The site is one Cloudflare Worker with static assets (`wrangler.jsonc`), whose one script (`worker.js`) serves Markdown to agents on the home page, docs, blog and changelog. Cloudflare serves the files in `dist/`, with `404.html` for any address that isn't there (`not_found_handling: "404-page"`), and `src/_headers` caching the fingerprinted CSS and JavaScript for a year.

- **A pull request** gets a Worker Preview, `pr-<number>`, at its own `workers.dev` address, posted in a comment on the pull request and deleted when it closes. A pull request from a fork gets none, since it gets no secrets. The comment also has what `ssqch diff` found between main's last deploy (its run's artifact) and the pull request's build, with the changed pages linked on the preview (`lib/preview-comment.ts`, tested in `tests/preview-comment.test.ts`).
- **A push to `main`** is deployed to production. A fix to the site doesn't wait for a release, so the site can describe a feature that isn't on npm yet: that feature's documentation starts with a "Not released yet" note (AGENTS.md has the wording), which the release commit takes out. `node ../scripts/unreleased-notes.mjs` lists the notes, and the release workflow refuses a tag while one is left.
- **The secrets:** `CLOUDFLARE_API_TOKEN` (made from the "Edit Cloudflare Workers" template) and `CLOUDFLARE_ACCOUNT_ID`. Until both are set, the preview and deploy jobs say so and skip, and the checks still run.
- **Wrangler** is pinned in the workflow (`WRANGLER`). `wrangler.jsonc`'s `compatibility_date` can't be newer than that version's runtime supports, so move them together.

To see the build as Cloudflare serves it, without an account: `node build.ts`, then `npx wrangler@4.157.0 dev` (it serves `dist/` at http://localhost:8787/ with the 404 handling and `_headers` applied).

## The docs

The docs pages in `src/docs/` are the documentation's one source: the site renders them, ssqch's package carries them for `ssqch docs` (`packages/ssqch/src/bundled.ts`), and GitHub shows them as files. `src/docs/nav.yml` gives their order: the sidebar's groups and pages, and the order `ssqch docs` reads them in (the first page as its top section, each other page as a `##` section with its headings one level down). `lib/docs.ts` reads them for the site.

- **A page** is plain Markdown with front matter: `title` (and `navTitle` for a shorter sidebar name, `description`, and `command` when the `ssqch docs` command that prints it isn't `ssqch docs "<title>"`). No template language runs in it (`render: md`, from `src/docs/docs.data.js`), and callouts are GitHub's `> [!NOTE]` alerts, so GitHub, `ssqch docs` and the site show the same text.
- **Links** between pages are relative `.md` links (`content-schemas.md#types`), which GitHub follows; `markdown: { sourceLinks: true }` turns them into page URLs, and the build's link checker checks every one, anchors included. A sticker's `src` is a relative path into `docs/assets/`, which the config's `stickers` transform points at the site's copy.
- **Each page says where else it is:** the `ssqch docs` command that prints it (tested to print that page), "View as Markdown", and "Edit on GitHub" at its file.
- **The reference** (`/docs/reference/`) is every name `ssqch docs` lists with its one line and the page that explains it, from `ssqch docs`'s own module (`src/_data/reference.js`), so the two can't disagree.
- **Search** is Pagefind, pinned in `build.ts`, which indexes the home page, docs, blog and changelog after ssqch's build (`SEARCH=0` skips it). The header's `<site-search>` (`src/elements/site-search.js`, by `elementsPlugin()`) loads Pagefind's script and index the first time someone opens it, with the button or <kbd>/</kbd>. Without JavaScript it's a link to the reference. If the Pagefind script fails to load, the dialog offers the same link. Run `node build.ts` in `site/` with search enabled to build the local index. A name typed as it is (`base`, `imagePlugin()`, `ssqch diff`) comes first, above Pagefind's results, with its one line and its page, from `/docs/names.json` (`src/docs-names.jinja`, the reference's names).
- **Tests** (`tests/docs.test.ts`): `nav.yml` lists every page once, each page's `ssqch docs` command prints it, `ssqch docs --from` prints each trailhead, every name `ssqch capabilities` lists is on the reference, and the README's links to the docs go to pages that exist.

## The blog

Add a Markdown file to `src/blog/`. Give it a title, a short description for the list and feed, the publication date and the author's name.

```yaml
---
title: I Know What I Saw
description: A ranger takes a second look at the photograph.
date: 2026-12-19
author: David Neal
permalink: /blog/i-know-what-i-saw/
---
```

Keep the permalink when you rename the file. For a post that ran elsewhere, put its original Atom entry ID in `feedId` and redirect the old page to the new one. You can also set `authorUrl`, a separate `metaDescription` for search engines and a `cover` with `coverAlt`. Put cover images and videos in `src/assets/blog/` and link to them under `/assets/blog/`.

The list at `/blog/` and the Atom feed at `/blog/feed.xml` show the newest post first. Run `node build.ts` and check both, the post itself and its Markdown copy at `index.md`.

## The changelog

`/changelog/` is the site's own writing, not `CHANGELOG.md` rendered: one entry for each minor release in `src/changelog/` (`0.9.md`), short and conversational, with the headlines, "What you might need to change" for every Breaking item, and a link to the release's section of `CHANGELOG.md`, which stays the complete record. A patch release adds its version to its minor's `releases` and a dated paragraph. `/changelog/feed.xml` is its Atom feed.

An entry's front matter is its `title`, `release` (the version it starts with), `releases` (every version it covers) and `date` (`release`'s date), and `lastRelease` and `lastDate` when it covers more than one. `tests/changelog.test.ts` keeps the entries in step with `CHANGELOG.md`: the package's version has an entry (so a release can't ship without one), every release is in exactly one entry with its date, an entry whose releases have a Breaking heading has "What you might need to change", and every number in an entry is in its releases' sections.

## What agents read

`llmsPlugin()` (in `ssqch.config.js`) writes what agents read: each docs page as Markdown at `/docs/<page>/index.md` (llms.txt's v2 address for a page without a file name), `/llms.txt` and `/llms-full.txt`, in the sidebar's groups and order. A copy is the page's Markdown, its title as a heading and its links to docs pages pointing at their copies, with nothing of the page's chrome; the reference page is Markdown too (`src/docs-reference.md`, from `src/_data/reference.js`), so its copy is the same text. Each docs page's `<head>` links its copy (`markdownCopy(page.url)`) and `/llms.txt`, and "View as Markdown" is in the strip under its title. On Cloudflare, `worker.js` runs for the home page, docs, blog and changelog. It answers a request that asks for `text/markdown` (ranked at least as high as `text/html`) with the copy, and `Vary: Accept`. `tests/agents.test.ts` reads the built site: every docs page has its copy, `/llms.txt` lists every docs page, and each copy, rendered, has the same text as its page.

## The examples

`build.ts` builds every site in `examples/sites/` with `--base /examples/<name>/` into `dist/examples/<name>/`, before the site, so the site's link checker finds them. Each is held to its own build (a warning in one fails the site's), gets a trail marker (a pill in a corner of each page: its name, "What it shows" in the gallery, its source, and all the examples), and has its `_redirects` rules moved into the site's own under its path, since Cloudflare reads only the root's. `docs-sidebar` gets its own Pagefind index in its folder. The gallery (`/examples/`), the landing page's campsites and the "See it working" box under a docs page all come from `src/_data/examples.yml`, which `tests/examples.test.ts` keeps in step with `examples/sites/`.

## What's where

- `src/index.jinja` is the landing page, `src/404.jinja` the 404 page, and `src/docs-reference.jinja` the reference. `src/_includes/base.jinja` is the layout, and `src/_includes/doc.jinja` the docs pages' (the sidebar, the table of contents, the strip under the title, previous and next).
- `src/_data/` holds what the pages list, so a list has one source: `examples.yml` (the example sites, and `seeIt.js` from it: which examples show which docs page), `trailheads.yml`, `benchmarks.js` (the mileage boards, each with the docs' words for it), `links.yml` (where the landing page's links to the docs go), `latest.js` (the latest release and the Node it needs, from `packages/ssqch/package.json`) and `drawings.js` (each drawing's size, from its viewBox).
- The drawings aren't copied in: `passthrough` takes them from `docs/assets/`, where the README's are.
- Every terminal on the landing page is ssqch's own output from a real run, with `...` where lines were left out. The `init` and `serve` samples are a run of the starter with ssqch 0.9.0; the schema error and the "No differences" line are the docs'.

## The look

[docs/design-system.md](../docs/design-system.md) has the rules: which part to use, how to name one, and a checklist for a new screen.

- **The scales** are at the top of `src/styles/site.scss`: `--space-1` to `--space-16` for gaps, `--radius-sm`, `--radius-md`, and `--radius-lg` for corners, and `--control` (44px) for the least height of anything you press or type in. Use a step from the list. If none fits, add one there and in `tests/scale.test.ts`, which fails on any other value.
- **The stylesheets** are plain CSS in `src/styles/`, with the `.scss` ending so `sassPlugin()` compresses them in production.
- **Icons** are the SVG files in `src/assets/icons/`, on a 24px grid. The stylesheet uses each as a mask, so an icon takes the color of the text beside it. To add one, save the file there and give it a rule beside `.icon-search`.
- **`src/styles/field-report.scss`** has the styles only the field report uses. A page asks for a stylesheet of its own with `stylesheet:` in its front matter. The production build compresses both, and warns when one passes 40 KB.

## The fonts

Caprasimo (headings) and National Park (labels and navigation), both under the [SIL Open Font License 1.1](https://openfontlicense.org), with no reserved font names. Their licences are beside them in `src/assets/fonts/`. They're served from the site, not from Google Fonts, as Latin subsets in WOFF2: 44 KB together.

They came from the [google/fonts](https://github.com/google/fonts) repository (`ofl/caprasimo/Caprasimo-Regular.ttf` and `ofl/nationalpark/NationalPark[wght].ttf`) and were made with [fonttools](https://github.com/fonttools/fonttools) (`pip install fonttools brotli`):

```sh
# National Park is variable; the site uses weights 400 to 700.
fonttools varLib.instancer "NationalPark[wght].ttf" wght=400:700 -o national-park.ttf
latin="U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+2000-206F,U+20AC,U+2122,U+2190-2193,U+2212,U+2215"
pyftsubset Caprasimo-Regular.ttf --unicodes="$latin" --flavor=woff2 --layout-features=kern,liga,calt --output-file=caprasimo-latin.woff2
pyftsubset national-park.ttf --unicodes="$latin" --flavor=woff2 --layout-features=kern,liga,calt --output-file=national-park-latin.woff2
```

## The tab icon

`src/favicon.svg` is the header's patch as an SVG of its own: `docs/assets/footprint.svg` in map paper on a pine circle, placed as `.patch` places it. `lib/favicon.ts` writes it from the drawing, so after editing the footprint, run `node lib/favicon.ts` here; `tests/favicon.test.ts` fails until the icon matches.
