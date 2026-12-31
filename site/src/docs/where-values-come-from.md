---
title: "Following the tracks: where a value comes from"
navTitle: "Trace a page or value"
description: "Trace a value to its source, find out why a page was skipped, or check where it appears in a build."
---
If a page shows the wrong value, use `ssqch trace` to find the file that set it. For example, a guide lists a hike as `hard` even though the folder sets `level` to `easy`.

Use `--field` with the name of the setting to see every place it was set.

```sh
ssqch trace src/guides/2024-03-02-pine.md --field level
```

```text
level = "hard"

Set by (the last one wins):
    src/guides/guides.json                    "easy"
    src/guides/2024-03-02-pine.json           "medium"
  > front matter                              "hard"
```

The page's data file changed the difficulty to `medium`. The setting at the top of the page itself (its **front matter**) changed it to `hard`. That last value wins.

## Which value wins?

SiteSquatch reads settings in this order, called the **data cascade**.

1. **Global data:** files in a theme's `_data/`, then the site's `_data/` (`site.json` is `site`), then the config's `data`. A `layout` there (`data: { layout: "base.jinja" }`) is every page's that doesn't set one lower down: in directory data or front matter, where `layout: false` turns it off.
2. **Layouts:** the front matter of the page's layouts, the outermost layout first.
3. **Directory data:** `posts/posts.json` (or `.yaml`, `.toml`, `posts.data.js`) applies to everything in `posts/` and below it. The outermost folder goes first.
4. **The page's data file:** `pine.json` or `pine.data.js` next to `pine.md`.
5. **Front matter.**
6. **`computed`:** worked out last, from everything above. A computed value that reads `collections` sees them as they are without the pages that wait for them, the way a page paginated over a collection does. A computed `layout` can depend on the page (`layout: (data) => data.wide ? "wide.html" : "post.html"`): each page then gets the layouts its value names, with their front matter below the page's data, and `""` or `false` for none. It can't set `page` (ssqch's own: a computed `page` is an error, which names the file).

A higher level replaces what a lower one set. Objects merge key by key and lists are joined (a post's `tags` add to its folder's), unless `deepMerge` is off. `ssqch trace` says `joined with` for a list that was joined, and `over` for a value that was replaced. `page` and `ssqch` are built in.

That includes a list in `_data/`. With people in `_data/authors.yml` and `authors: [ada]` in a post, the post's `authors` is everyone in the file, and then `ada`. Give the file a name no page uses (`_data/people.yml`), and look each author up in it. A build prints a note when a page's list of names is joined to a list of records.

## See all the settings for a page

Give `ssqch trace` a page's URL or the path to its template. Leave off `--field` to see all the values together.

```sh
ssqch trace /guides/pine/
```

```text
/guides/pine/
  From        src/guides/2024-03-02-pine.md (jinja, md)
  Writes      dist/guides/pine/index.html
  Layouts     _includes/guide.jinja > _includes/base.jinja
  Date        2024-03-02T00:00:00Z (from the file's name)
  Collections all, guides

  Data (name, value, and the level of the cascade that set it)
    site       {name, author}                                        src/_data/site.json
    ssqch      {version, generator, env, serving, …}                 built in
    section    "guides"                                              layout _includes/guide.jinja (over layout _includes/base.jinja)
    layout     "guide.jinja"                                         src/guides/guides.json
    tags       [1 item]                                              src/guides/guides.json
    level      "hard"                                                front matter (over src/guides/guides.json, src/guides/2024-03-02-pine.json)
    permalink  "/guides/{{ page.fileSlug }}/"                        src/guides/guides.json
    computed   {label}                                               src/guides/guides.json
    title      "Pine"                                                front matter
    page       {url, outputPath, inputPath, fileSlug, …}             built in
    label      "Pine (hard)"                                         computed
```

- **Inside a value:** a dotted path reaches into objects (`--field site.author.name`, `--field hero.alt`).
- **Dates from git:** with `lastModified` set, a `Modified` row says where `page.lastModified` came from (`git: the last commit to src/privacy.md`), and when git had nothing, why it's the file's time instead (`` `lastModified: "git"`, but the project isn't in a git repository ``, or `but it has changes that aren't committed`); a production build says the project's reason in a note (a development build, like `ssqch serve`'s, doesn't) and a file's own reason quietly, so this is where to look. `Date` says the same with `dateFallback: "git"`, and `--field page.lastModified` and the JSON (`lastModified: { value, from }`) do too.
- **Pages made by pagination:** a template that makes many pages needs the URL of one of them. `ssqch trace src/tags.jinja` lists them.
- **Scripts and agents:** `--format json` prints the report as JSON (`schemaVersion: 1`), with `value`, `from` and `setBy` for each field.
- **No page is built:** it reads the site as a build does, up to the point of rendering. `beforeBuild` hooks run, since data can depend on them (a command that writes a data file, a plugin that sets itself up there), but no page is rendered or written, and `afterBuild` doesn't run. Standard output is only the report; anything a hook or `console.log` prints goes to standard error.

## Why a source file was skipped

For a step-by-step example, [compare a draft in preview and production](finding-a-missing-page.md).

If a page is missing, run `ssqch trace` with the existing source file's path relative to the project root or the input folder. A lookup by a guessed output URL can't identify the skipped file. A skip explanation exits with status `1`, including when you also pass `--field`.

For example, in a project with `dirs.input` set to `src`, save this as `src/guides/pine.md`:

```markdown
---
draft: true
---

# Pine Trail
```

```sh
ssqch trace src/guides/pine.md --env production
ssqch trace src/guides/pine.md --env development
```

The production trace explains the draft flag and gives its source location when available. The development trace shows the page's data, as it would be used by `ssqch serve`. Tracing the skipped draft doesn't evaluate its computed values or permalink. Set `draft: false` on the page when it's ready to publish, including when a data file or layout sets `draft: true`.

- **Ignored (`ignore`)**. Change the matching `ignore` glob if the file should be a page. These globs are relative to the input folder.
- **Copied (`passthrough`)**. Narrow or remove the matching `passthrough` entry if the file should be rendered. A literal file, a folder or a glob can match it. Passthrough can copy the source as-is, including a file with `draft: true` in its front matter.
- **Disabled extension (`template-formats`)**. Add the extension to `templateFormats` to render it, or list the file in `ignore` to leave it out intentionally. With `strict` on, an existing `template-formats` warning still stops the build.

Errors encountered while loading the site still take precedence. A page with `permalink: false` can still be traced by its source path. See [Configuring ssqch](configuring.md) for the `ignore`, `passthrough` and `templateFormats` settings.

`ssqch trace <source> --format json` reports a skip as `schemaVersion: 1`, `ok: false`, an `error` message and a `skipped` object. `skipped.inputPath` is the project-relative source path and `skipped.reason` is `draft`, `ignore`, `passthrough` or `template-formats`. A draft can include `skipped.file` and `skipped.line` for the declaration when known. The ignore and passthrough reasons include the matching `skipped.pattern`. A disabled extension includes `skipped.format` without a leading dot. Other trace failures can omit `skipped`.

## `--in-output`

- `--in-output` shows where a page appears in an existing build. If you're following along with Pine Trail, set `draft: false` in the example project. From the project root, run `ssqch build` and then `ssqch trace /guides/pine/ --in-output --format json`. Look for `pagePresent: true` in the report. For a real unpublished draft, use the development trace in [Why a source file was skipped](#why-a-source-file-was-skipped). A source path works too. Use the same configuration, environment, and base path as the build, with `--output` if you built to a different directory. Trace resolves the page as usual, including running `beforeBuild` hooks, then reads the output folder. The output inspection reads only local files. Build again before tracing if the files could be stale.
- `--in-output` exits with status `1` if the output folder is missing, the source was skipped, no page resolves, or the page has `permalink: false`. If the folder exists but the expected page file is missing, the report still shows where the URL appears. Combining `--field` and `--in-output` exits with status `2`.
- `--in-output --format json` prints a report with `schemaVersion: 1`. Paths for the files found are relative to the output directory.
  - `inputPath` and `outputPath` are the source and expected output paths. They are relative to the project for files inside it and absolute for files outside it. `output` is the output directory relative to the project. `url` is the page's URL, and `pagePresent` says whether the expected page file exists.
  - `linkedFrom` lists other `.html` and `.htm` files with an `<a href>` link to the page. `navigationFrom` lists the subset with a link inside a `<nav>`. An absolute link counts if trace can determine the site's address and the link matches it.
  - `sitemaps` lists files with a URL entry for the page. `feeds` lists files with an RSS item or Atom entry whose permalink is the page. Trace checks `.xml`, `.atom` and `.rss` files for these entries.
  - `llmsLists` lists the `llms.txt` files that list the page or its Markdown copy. `markdownCopy` is the conventional copy's path if it exists, or `null`. `markdownLinkedFrom` lists other `.md` files or `llms-full.txt` with a link to the page or copy. `llmsFullCopy` says whether `llms-full.txt` has its own entry for the page.
  - `--in-output` describes its limits in `unknown`, which lists `custom search indexes` and `scripts`.

A post with `sitemap: false` and `llms: false` can still be in the feed and linked from the home page and its Markdown copy. A guide omitted from the docs starter's sidebar can still have a page, sitemap entry and Markdown copy, even with no incoming HTML links. [Try both examples in the starters](finding-a-missing-page.md#where-can-readers-find-my-page).
