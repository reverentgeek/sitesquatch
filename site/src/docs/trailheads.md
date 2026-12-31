---
title: "Trailheads: moving from another generator"
navTitle: "Move an existing site"
description: "Find out what you can keep and what needs work before moving a site."
---
Start with the guide for the tool you use today, or [check your site first](#scouting-a-site) to see how much work the move involves.

## Choose your current tool

- [Astro, Next.js, or Gatsby](trailheads/from-component-frameworks.md)
- [Docusaurus](trailheads/from-docusaurus.md)
- [Eleventy](trailheads/from-eleventy.md)
- [Hexo](trailheads/from-hexo.md)
- [Hugo](trailheads/from-hugo.md)
- [Jekyll](trailheads/from-jekyll.md)
- [MkDocs](trailheads/from-mkdocs.md)
- [VitePress](trailheads/from-vitepress.md)
- [Zola](trailheads/from-zola.md)

Starting with a folder of web pages? [Use an HTML template](html-templates.md). You can also [browse working examples](https://sitesquatch.dev/examples/) or open a guide in your terminal with `ssqch docs --from <generator>`.

## Scouting a site

Run `ssqch scout` in the existing site's folder. It reports what needs attention and leaves your files alone. Run it again as you work to see what's left. You can also pass the path to the folder.

```sh
ssqch scout ../old-site
```

Scout recognizes files such as `_config.yml`, `hugo.toml`, `mkdocs.yml`, and Eleventy's config. If it finds no match or more than one, it asks you to specify the tool. You can also correct a wrong guess with `--from <generator>`.

### Read the report

Start with the summary. It counts the pages affected and estimates how much work remains. The to-do list groups repeated findings, with the most affected files first. Each entry gives a count and the first file and line to check.

| Mark | What to do |
| --- | --- |
| No mark | SiteSquatch already handles this. |
| `[option]` | Check the setting in the draft configuration. |
| `[port]` | Adapt your site's code, such as a template, plugin, or hook. |
| `[not yet]` | Check the migration guide for a workaround. |

### Save a copy of the old site

The **reference build** is what you'll compare your work against. Scout suggests an `ssqch baseline` command using the build it finds in `netlify.toml` or a project script that runs the generator once. It lists prerequisites such as `PAGES_REPO_NWO` for GitHub Pages, `npm install` for Tailwind, or the Node version in `.nvmrc`.

For Eleventy, scout uses the configured output folder (for example, `--from dist`). It changes `eleventy & gulp` to `eleventy && gulp` so the copy waits for gulp to finish. It also accounts for a `gulpfile.js` that no script runs. If a patch already changed the script to `ssqch build`, scout still uses the old tool for the reference build.

### Try the suggested edits

`--write-draft` creates missing files, such as `ssqch.config.js`, shared settings for a folder of posts, and templates for work a plugin used to do. It leaves existing files alone.

`--patch move.patch` saves suggested edits to existing files, such as renaming a data file, changing an image attribute, replacing `{% seo %}` with an include, or updating a script in `package.json`. Scout leaves the decision to apply the patch to you.

```sh
ssqch scout --write-draft --patch move.patch
# Read the draft and move.patch before applying the changes.
git apply move.patch
ssqch scout
```

Scout doesn't rewrite whole templates. Where possible, the draft uses a module like `fromJekyll()` or an existing alias for an Eleventy front matter key. Check the remaining tasks for anything that needs a rewrite.

### Check progress

Run `ssqch scout` after each change. It marks draft files as present, drops edits you've applied, and checks the settings in `ssqch.config.js`. A setting marked `[option]` counts as done when the required values match. An option involving a plugin call or a list stays on the report for you to check. If the config can't load, scout explains why and counts nothing as done.

For Eleventy, scout recognizes matching names in `filters` (including shortcodes and tags), `collections`, and `transforms`. It recognizes `rssPlugin()` for RSS and its filters, `minifyPlugin()` for an `htmlmin` transform, and `engines: { md }` or `markdown` settings for a Markdown library. It also recognizes the old package imported in the config for an identical first build. Those imports don't become new tasks. Only data inside the input folder counts, so a saved report elsewhere stays out of the way.

### Compare the builds

`ssqch scout --compare` builds your site and groups the differences from the reference build. Start with the largest group. The report shows the first file and what changed. Fix it and run the command again.

The reference defaults to `ssqch baseline`'s `ref-common` or `ref-1`. Use `--reference <dir>` to pick another folder. Scout uses the same clock as the baseline so changing dates don't clutter the report. It sets `TZ=UTC` and uses the HEAD commit's time for `SOURCE_DATE_EPOCH`, or the last baseline's time outside Git. A value you set takes precedence.

The comparison follows the usual [`ssqch diff` rules](comparing-builds.md). Use `ssqch diff --exact` to check every byte.

**Does your script combine several builds?** Scout runs one `ssqch build`. If it builds English alone, every French page will look missing. `--reference` changes the old side of the comparison. To check the site visitors will get, run your full script with the same clock as the baseline and compare the finished folders. For a script that writes to `dist`, run the following from the project root.

```sh
npm run build
ssqch diff --exact .cache/ssqch/baseline/ref-1 dist
```

### What can scout read?

| Tool | What scout checks |
| --- | --- |
| Eleventy | Config and imported modules, filters, shortcodes, plugins, data files, and `package.json`. |
| Jekyll | `_config.yml`, Gemfile plugins, collections, `_plugins/*.rb`, and templates that use `page` and `site`. |
| Zola | `config.toml`, sections, Tera templates, and shortcodes. |
| Hugo | Shortcodes and their calls, sections, `cascade`, render hooks, Go templates, and Hugo Pipes. The draft enables `fromHugo()` and gives you a container template to adapt for each shortcode. |
| MkDocs | Navigation, theme, plugins, Markdown extensions, admonitions, tabs, `.md` links, and icons. The draft writes `_data/nav.yml` and enables the matching Markdown options. |
| VitePress | `srcDir`, `srcExclude`, `cleanUrls`, sitemap, `head`, and markdown-it plugins in `.vitepress/config.ts`. See the component checks below. |

For VitePress, scout also looks for `<script setup>`, containers (including Prettier's indented `:::`), theme front matter, data loaders, and dynamic routes. It lists components by name with their `.vue` files and whether they have state. The draft sets up `fromVitepress()`, `urls`, `ignore` for loaders, and the sitemap. A component counts as done when it has a template.

Scout can report on these sites without writing a draft yet.

- **Docusaurus** covers MDX and imports, `<Tabs>`, admonitions, the sidebar, versions, and plugins.
- **Astro** covers `.astro` and framework components, content collections, and integrations.
- **Hexo** covers tag plugins, the theme, scaffolds, and plugins.

### Read the report in a script

`ssqch scout --format json` returns the report with these fields.

- `generator` includes `name` (for example, `"Jekyll"`). `detectedBy` tells you what scout recognized.
- `underWay` tells you whether `ssqch.config.js` exists. `configError` gives a reason it couldn't load, or `null`.
- `summary` counts `pages`, tasks by category (`ssqch`, `option`, `notYet`, `site`), and tasks already `done`.
- `build` gives the `command`, `output`, `baseline`, and `needs`.
- `todo` entries have `at`, `what`, a stable `code` such as `hugo-shortcode` or `mkdocs-admonitions`, and `status` (`ssqch`, `option`, `not-yet`, or `site`). Counted items include `count` and `files`. Look for `option` for a setting and `docs` for a lookup.
- `done` lists completed tasks with `at`, `what`, `code`, and `option`.
- `draft` lists `path`, `from`, and `there`. `edits` lists `path`, `changes`, and `to` for a rename. The report also includes `wroteDraft`, `patch`, and `trailhead`.
- `compare` appears with `--compare`. It includes `reference`, `output`, `built`, `errors`, `same`, and `summary`. Each entry in `groups` has `files`, `kind`, `first`, `removed`, and `added`. The `files` object lists up to 20 paths each for `changed`, `added`, and `removed`. Check `problem` if there was nothing to compare.

If the folder doesn't exist or scout can't identify a supported tool, it reports `"ok": false` and an `error` message, prints the message on standard error, and exits with status 1.

## Words you bring with you

Habits come along too. Where another generator's word means the same thing in ssqch, it works, and says ssqch's name once (`--quiet` hides it):

```text
$ ssqch dev
note: dev works; ssqch calls it serve (ssqch docs serve)
```

The words that work: the commands `dev`, `start`, `server` and `watch` (for `ssqch serve`), `preview` (`ssqch serve --built`) and `generate` (`ssqch build`); the flags `--watch` and `--serve` (`ssqch serve`), `-d` and `--destination` (`--output`) and `--pathprefix` (`--base`); the config options `pathPrefix` (`base`), `dir` (`dirs`), `publishDir` and `outDir` (`dirs.output`), and `markdownTemplateEngine` and `htmlTemplateEngine` (`markdownEngine` and `htmlEngine`); the front-matter keys `eleventyComputed` (`computed`), `eleventyExcludeFromCollections` (`excludeFromCollections`), `redirect_from` (`aliases`) and `templateEngineOverride` (`render`, its `"njk,md"` string included); and the filters `url` and `relative_url` (they give the URL back as it is, since the build adds `base` itself) and `markdownify` (`markdown`), in every template language (in Edge as calls, `{{ url("/about/") }}`, since `{{ url }}` there is the page's data). An alias and ssqch's name for the same thing together are an error (`pathPrefix and base are two names for one option`). The docs, starters and messages use ssqch's names, and `ssqch build --format json` lists the aliases a site used in `aliases` rather than in `warnings`.

A word that would mean something else in ssqch is refused, with ssqch's name for it and where to read more:

```text
$ ssqch check
error: unrecognized subcommand 'check'

  `ssqch build` checks as it builds: content schemas on every build, and internal links with `linksPlugin()`. `ssqch patrol` checks a build for what agents and crawlers read.
  More: ssqch docs "Content schemas"
```

Hugo's `baseURL` (a full URL, where `base` is a path), `--drafts` and `-D` (ssqch builds drafts in development, not with a flag), `addPassthroughCopy` and the other `add*` calls (an ssqch config is an object), `{{ eleventy.generator }}`, Jekyll's `site.posts` and `published: false`, and `eleventyNavigation` (ssqch's own navigation reads `nav`; templates that call eleventy-navigation's filter still read it) get ssqch's name and where to read more too: the flags and config options are refused (every unknown config option is listed in one go), and the front matter and template data are warned about, since the page still builds. `ssqch build --format json` carries the answer as data, in a `hint` with `use` (ssqch's name) and `more`. A folder that has another generator's config and no ssqch config builds with ssqch's defaults, with a warning that says so and names `ssqch scout` (which drafts a config) and `ssqch docs --from`. `ssqch docs --from eleventy` (or `hugo`, `jekyll`, `zola`, ...) lists that generator's words with ssqch's for each, marking the ones that work, then prints its trailhead, and `ssqch docs pathPrefix` answers for one word.

Whichever generator you're leaving, build the site with it and with ssqch and run [`ssqch diff`](comparing-builds.md) on the two output folders: it shows which pages differ and how, so you know when the move is done.

Missing a page after the move? [Trace its source file](finding-a-missing-page.md#a-template-went-missing-after-a-move) to check for a matching rule. If the URL works, [check which pages link to it](finding-a-missing-page.md#where-can-readers-find-my-page).

If your migration retires URLs and the new host reads `_redirects`, [check the old URLs and bookmarks](checking-a-url-move.md) with the same two builds.
