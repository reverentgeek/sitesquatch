# Introduction

Welcome! This is a documentation site built with [SiteSquatch](https://github.com/reverentgeek/sitesquatch). It's yours to change: every file is in this folder, and there's no theme to fight.

## Where things live

| Path | What it is |
| --- | --- |
| `src/docs/` | The pages, in Markdown. A folder is a section of the URL. |
| `src/_data/nav.yml` | The sidebar, which also gives each page its breadcrumbs and previous and next links. |
| `src/_data/site.json` | The site's name and description. |
| `src/_includes/` | The layouts (`base.liquid`, `doc.liquid`), and the templates behind headings, tabs and details. |
| `src/assets/` | The stylesheet (its colors are custom properties at the top), and a small script for tabs, search, copying a heading's link and the light and dark switch. |
| `ssqch.config.js` | The config: highlighting, the link checker, the schema for front matter. |

## Add a page

1. Create `src/docs/guides/my-page.md` with a `title` in its front matter.
2. List it once in `src/_data/nav.yml` with its URL, `/docs/guides/my-page/`.

That's it. Run `ssqch serve` and it's at `/docs/guides/my-page/`.

If you forget the sidebar entry or list the same URL twice, the build warns and the page still builds. To leave a page off the sidebar on purpose, set `sidebar: false` in its front matter.

:::tip[Owl's field guide]
Owl reads the sidebar from the top: install first, then [Writing pages](https://example.com/docs/guides/writing/index.md), whose source uses every kind of block once, so it doubles as a cheat sheet.
:::

Next: [install ssqch](https://example.com/docs/install/index.md), or see [what a page can do](https://example.com/docs/guides/writing/index.md).
