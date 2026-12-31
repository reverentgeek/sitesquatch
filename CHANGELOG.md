# Changelog

SiteSquatch follows [semantic versioning](https://semver.org). While it's at 0.x, a release that
breaks existing sites bumps the minor version (0.2.0 to 0.3.0), and everything else bumps the
patch version (0.2.0 to 0.2.1). Breaking changes are listed under **Breaking**, with what a site
has to change.

The version is `version` in `packages/ssqch/package.json` (up to 0.7, `[workspace.package]
version` in `Cargo.toml`, shared by every crate). A release is a `v<version>` tag on a commit
where that version matches.

## 0.25.2 - 2027-01-01

### Security

- `striptags(true)`, which keeps line breaks, no longer slows down on tags that never close. In
  `.njk` and `.jinja` templates, 200 KB of `<a<a<a` held up a build for about 7 seconds. Sites that
  run text from other people through `striptags(true)` should update. The other forms of
  `striptags` weren't affected. The fix comes from nunjucks 3.2.5 (GHSA-gqg2-3498-j733).

### Fixed

- Liquid's `where_exp` and `reject_exp` work with a bare name, as in
  `{{ trails | where_exp: "trail", "trail.open" }}`. They returned an empty list. As elsewhere in
  Liquid, only `false` and `nil` are false, so `find_exp` and `find_index_exp` now match a `0`.
- Liquid's `compact` takes a property to check, `replace` with an empty pattern keeps emoji whole,
  and `list.-1` reads the last item again.
- A string's `size` in Liquid counts characters, so an emoji that JavaScript counts as 2 is 1.
- YAML keeps the blank lines after an escaped line break in a double-quoted value.

### Changed

- ssqch now includes liquidjs 10.31.2 and js-yaml 5.6.2.

## 0.25.1 - 2026-12-31

- The site's search and reference now link commands to their guides. You can type while search
  loads, clear all the results at once, and browse the reference if search fails. Long names wrap
  on a phone.

- `ssqch docs imagePlugin` now shows how to configure the plugin, including an example. The site's
  search and reference link to the Images guide. The same fix points `robotsPlugin` and
  `redirectsPlugin` to their own instructions. The CLI also accepts function names with parentheses,
  as in `ssqch docs "imagePlugin()"`.

- The homepage shows how coding agents can compare builds and how to check a migration.
  `ssqch docs benchmarks` includes the 10,000-page and v8.dev results for 0.25.0.

## 0.25.0 - 2026-12-31

### Breaking

- A page starting with a closed `---js` header stops the build. Previously the header and body
  could go live, even for a draft. Move static fields to YAML, including `draft: true`, and
  computed values to a `.data.js` file. Fence a literal example as code. Scout lists the files.

### Added

- `feedPlugin` takes `atomId`, an absolute URI that stays with the feed when its URL changes.
  The first Atom feed keeps the home URL as its ID. Further feeds sharing that ID now use their
  own full URLs. Keep the original first or set its ID explicitly. A repeated ID, a relative
  path or `atomId` on an RSS feed stops the build. `feedId` still identifies an entry.
- `ssqch init --help` points to the multilingual example. Starting a docs site also points to
  the search test. The field guide shows how to put a guide on the homepage.
- `ssqch docs ics` and `ssqch docs podcast` show how to build calendar files and a podcast feed.
  The Eleventy trailhead covers routes, includes, feed markup and a repeatable reference build.

### Fixed

- If the system refuses file events for a folder the server starts watching, `ssqch serve`
  reports the failure and polls the affected root. It still handles a deleted folder separately.
- Scout drafts folders for Eleventy's wildcard watch targets. It points out page bundles, built-in
  plugins and pager calls that rely on the current page. A browser script copied as a file no
  longer gets a build-time date warning. A lockfile naming only `@11ty/eleventy-img` or another
  plugin no longer counts as an Eleventy install.
- `getPreviousCollectionItem` and `getNextCollectionItem` use the current page when called without
  one. Layouts that lost both links now show them. A site that supplies its own `eleventy` data
  no longer gets a warning that the variable is empty.
- Strict front matter schemas accept `feedId`. A missing image in a passed-through folder gets
  one search path per location in the feed warning.
- Patrol suggests checks for short confirmations and related links on brief posts. The blog
  starter counts all nine generated images, including AVIF.

## 0.24.3 - 2026-12-31

### Added

- `files()` takes a list of globs: `files(["photos/*.jpg", "maps/*.png"])` has the files any of them
  matches, each once. A list used to find nothing, with no error.
- A note when a template uses a filter of the site's that replaced one of the template language's
  own. A new site named one `length`, for trail lengths, and every `| length` in its templates
  changed: its language links went missing, and nothing said why.
- A note when a page's list of names is joined to a list of records in `_data/`. With people in
  `_data/authors.yml`, a post with `authors: [ada]` got every author.
- The Zola trailhead covers Zola 0.23's templates and how to keep Zola's addresses.

### Changed

- `ssqch baseline` builds as of today in a folder with no commits, where it was always 2026-01-01. A
  site that holds back future pages lost everything dated later, and the build stopped on a template
  that needed one. It also says which time it used, and a `SOURCE_DATE_EPOCH` you set wins.
- `ssqch trace` says `joined with` for a list that was joined to a lower level's, where it said
  `over`, as if it had been replaced.
- `ssqch scout` says how many of a Zola site's templates have syntax Jinja can't read, and counts
  Zola 0.23's components. It said they all run as they are. It also lists the sections in a site's
  other languages (`_index.ca.md`) and leaves them out of the draft's pages.

### Fixed

- A plugin's `footnotes` hook is called. Any page with a footnote stopped the build, with ``no
  template for `hooks/footnotes` ``.
- `navPager()`, `navTree()`, and `navBreadcrumbs()` on a collection no longer render the pages in it.
  With an async Markdown or template engine, that stopped the build with an error about
  `templateContent`, which the template never used.
- `files("{photos,maps}/*")` looks in those two folders. It went through the whole project,
  `node_modules` included.
- The Docusaurus trailhead puts `authors.yml` in `_data/people.yml`, so it doesn't clash with a
  post's `authors`.

## 0.24.2 - 2026-12-31

### Added

- `<VitePressHead />`, with `vuePlugin({ theme: true })`, writes a VitePress site's `<head>`: each
  page's title, description, and language, the config's `head` tags with the locale's and the page's
  over them, what `transformPageData()` and `transformHead()` add, and the dark mode script. The
  layout `ssqch scout` drafts uses it, where it left every tag to copy by hand, wrote one
  description for every page, and said `en-US` on all of them.

### Changed

- The blog starter checks its posts: one with no `title` or `date` stops the build. A post with no
  date took its file's time and went to the top of the home page. A blog you already have can add
  the same `schemas` to its config.

### Fixed

- `ssqch scout` marks more of a move as done. For Hugo it now sees shortcode and hook templates,
  layouts, collections, plugins, and packages that the config's own modules import, in the folders
  the config names, a theme's included. Its list barely changed from the first run to the last.
- `ssqch scout` no longer counts a VitePress site's `head` as done because the layout has a
  `<head>`. Its tags have to be there. It also counts the tags in every locale's `head`.
- `ssqch scout` leaves out Vue components and VitePress syntax inside HTML comments.
- An input folder outside the project (`dirs: { input: "../content" }`) works with `byGlob`, which
  matched nothing, and `page.inputPath` is `../content/about.md`, where it was the full path on your
  computer. A template that printed it published your folders' names.
- A component in a layout can read `page.headings` and `page.excerpt`, which were empty there.

## 0.24.1 - 2026-12-30

### Fixed

- A build no longer passes with pages missing. When two pages read each other's `templateContent`
  and both failed, each was left for the other to report, so neither was. The build now fails and
  names them.
- `ssqch build --output dist-before` no longer reads the config's own output folder as pages when
  the project's root is the input folder, and later builds leave out what it wrote. A note says how
  many files were left out of which folder.
- A VitePress site keeps its own heading ids. `vuePlugin()` with `fromVitepress()` now uses
  `markdown.anchor.slugify` and `markdown.attrs` from the site's VitePress config, so links to its
  sections still work. When the config can't be read, the build warns about it, and `ssqch scout`
  lists both settings.
- `ssqch scout` reads a config that calls `fetch` with a `cache` time, as a build does.
- `sitemapPlugin()` and `llmsPlugin()` leave out a language's own 404 page (`/fr/404.html`), as they
  do the site's.

## 0.24.0 - 2026-12-30

### Breaking

- `publishDate` and `expiryDate` in front matter or a folder's data now decide whether a production
  build has the page. If your pages use either name for something else, rename it.
- A page with a `publishDate` and no `date` is dated by it, so it can move in lists and feeds that
  sort by date. Give the page a `date` to choose its place.
- With `fromHugo()` or `fromJekyll()`, a page whose `date` is still to come is left out of production
  builds until then, as Hugo and Jekyll do. Set `holdFutureDates: false` to publish it now.

### Added

- Scheduled and expiring pages, for every site. Give a page a
  [`publishDate`](site/src/docs/templates.md#publishdate-and-expirydate), an `expiryDate`, or both,
  and production builds leave it out before the one and after the other. `ssqch serve` still shows
  it. The build says how many pages it held back and when the next one is due, and `--format json`
  has `nextChange`, the time to build again.
- Keep your VitePress theme, the default one included. `vuePlugin({ theme: true })` renders it around
  each page, and `ssqch scout --write-draft` writes the config, the layout, and the 404 page, so a
  site can build before you've changed a line. Dark mode, search, and the menus work in the browser.
  [Keeping your VitePress
  theme](site/src/docs/trailheads/from-vitepress.md#keeping-your-vitepress-theme) has what works.
- `holdFutureDates: true` holds back every page whose `date` is still to come.
- `ssqch scout` lists the Hugo pages with publishing dates, and the ones that spell them in a way
  ssqch doesn't read. Its drafts keep a site's `buildFuture` or `future: true`.

### Fixed

- Vue and React islands work on a site with a `base`. Their script and pictures had the base twice
  (`/trails/trails/assets/...`), so nothing ran in the browser.
- `ssqch serve` rebuilds when you edit a Vue component, a style, or a config that `vuePlugin()` reads
  from outside the input folder, such as `.vitepress/theme/`.
- `ssqch scout` reads a VitePress config that's a folder (`.vitepress/config/index.ts`).
- A Vue component can name a file in a VitePress site's `public/` (`<img src="/logo.svg">`). It used
  to stop the build.
- `components: { Badge: "src/Badge.vue" }` in `vuePlugin()` finds the file without `./` in front.
- `ssqch baseline` no longer breaks a pnpm project's `node_modules`. A command that used `pnpm run`
  could leave your packages linked into a copy that `baseline` had deleted, until you ran
  `pnpm install` again. Each build now gets its own copy of the install.
- The blog starter fits on a phone. Long lines of code and wide tables scroll by themselves, where
  they used to make the whole page scroll sideways. To fix a blog you've already started, add
  `pre, table { overflow-x: auto; }` and `table { display: block; }` to the styles in its layout.
- `minifyPlugin()` leaves hydrated Vue and React components as they were rendered. It used to remove
  the comments and whitespace that hydration checks, and only the browser's console said so.
- With `fromVitepress()`, a component whose tag runs over several lines is read as one tag. It used
  to be wrapped in a paragraph, and a hydrated one showed twice.
- `ssqch serve` no longer rebuilds forever when your config loads Vite's config.

## 0.23.2 - 2026-12-26

### Changed

- The build error `ssqch serve` shows in the browser is easier to read and act on. The error is in
  larger type, and **Copy diagnostic** is the main button, at a size you can press on a phone. The
  sizes no longer depend on the site's own root font size, which could shrink them. The note about
  files missing from the output and the dev server's 404 page match it.

## 0.23.1 - 2026-12-21

### Fixed

- `ssqch docs permalink` shows how to keep a page's address when you rename its source file.
- `ssqch diff` keeps the notes that say what a change costs when every changed line is in a
  group. Rewording a heading that a post, its feed, and its Markdown copy all show used to list
  two groups and nothing else, so `ids removed (links to them break)` went missing. A file left
  with that note, or with a feed's `entries removed` or `entries added`, now appears under "And
  what's left" with only those notes, and files with the same notes are one entry. A title,
  canonical link, or redirect that a group already shows isn't listed again. Comparing three or
  more builds does the same.

### Changed

- ssqch describes itself by what it does for you. `ssqch --help`, the npm package and the
  Homebrew formula now open with "a website builder that shows what each edit changed: removed
  pages, broken links, and other unexpected changes", where they said "a fast, pluggable static
  site generator". The npm package has more keywords to be found by, too.

### Added

- [The missing bookmark](https://sitesquatch.dev/field-reports/the-missing-bookmark/) shows how
  a blog post can move even when every link on the site works. Try three edits, then use
  `ssqch diff` to check a change on your own site.

## 0.23.0 - 2026-12-19

### Breaking

- A custom schema rule on an optional key like `"oldSlug?"` now skips records and pages that
  omit the key. If your function needs to check for absence, remove the `?` so it still receives
  `undefined`. Supplied values, including `null`, still go through the function.

### Fixed

- The docs starter keeps search, navigation and the theme switch within reach on narrow screens.
- `ssqch scout` respects Jekyll collection routes for text records and ignores plugin tags in
  Liquid comments and raw examples. It leaves example SEO tags alone when it writes a patch.
- `ssqch scout --compare` names the output folder it checked and explains how to compare the
  finished site when a script combines several builds.
- `ssqch serve --help` and the preview guide show how to try polling when saves go unnoticed.

### Added

- The [missing page guide](site/src/docs/finding-a-missing-page.md) shows how to trace a draft,
  spot an ignored template, and check links, feeds, and crawler listings in a local build.
  Both starters link to the walkthroughs from `AGENTS.md`.

## 0.22.0 - 2026-12-19

### Breaking

- Use a Boolean for `draft` in development and production. Change `draft: "false"` to
  `draft: false`. Remove `draft: null` if you want to inherit the value.
- Move `computed.draft` to `draft` in front matter or data. ssqch needs the value before it
  selects pages to build.
- If a layout selected by `computed.layout` supplies the draft flag, set `draft: true` or
  `draft: false` on the page or in its data so ssqch knows the value in time.
- If you named a pagination item `draft`, change `pagination.alias` and update the references
  to that item in your templates.

### Added

- `ssqch trace` explains why an existing source path was skipped when a draft, `ignore`,
  `passthrough`, or `templateFormats` kept it from being rendered. It suggests a fix and includes
  a `skipped` object in the JSON error. Use `--env development` to trace a draft's data.
- `ssqch trace <page> --in-output` reports whether a page exists in the local build, which pages
  link to it, where it is listed, and whether it has Markdown copies. It reads the existing files
  without rebuilding. Use `--format json` to read the report from a script. The `AGENTS.md` that
  `ssqch init` generates points agents to the command.
- `ssqch diff --check-redirects` follows local `_redirects` rules for removed URLs and reports the
  destinations, loops, missing targets, and lost anchors. External destinations and unsupported
  rules are unverified. The JSON report adds `redirectChecks` when the flag is used.
- Data schemas validate global objects and lists of records before pagination and computed page
  data. An optional key labels records and checks uniqueness. YAML and JSON errors can point to
  the source field. JavaScript and TypeScript loaders can attach source locations with
  `dataSource()` and throw located errors with `dataError()`. Both forms of `ssqch types` generate
  `DataSchemas` record types. Newly initialized docs starters include the updated declarations.
- New docs starters warn when a published docs page is missing from the sidebar or a URL appears
  more than once. Use `sidebar: false` in front matter to intentionally omit a page.
- The introduction explains when a static site fits and shows how one edit updates several
  pages. Try `ssqch docs "what is a static site generator"` to read it from the terminal.
- Added worked guides for validating a catalog and checking a URL move, with a sidebar check
  walkthrough in the field guide.
- Added a Browser code guide for TypeScript custom elements, public settings, Netlify Dev,
  offline support, and Content Security Policy.
- Added an offline fetch guide that follows a redirected JSON feed, warms the cache and checks
  that builds can reuse the saved response with its final URL.
- Added a CI guide for comparing patrol reports against the base branch's build. The recipe shows
  new, resolved, and persistent warnings by code and file and fails CI on new warnings or errors.
- Configure `locales` to derive `page.lang` from front matter or a source folder and group
  published HTML pages by `translationKey`. Use `page.translations` for language links and get
  automatic sitemap `hreflang` entries. Duplicate languages in a group fail the build. Missing
  translations produce a warning. New docs starters include the updated declarations.
- The stable URLs guide shows how to keep bookmarks tied to the same record. The company-site
  example can save a private map of product URLs and flag addresses reassigned to another SKU.
- The multilingual example uses translation groups for language links and shows how to replace
  an English fallback with a Spanish translation.

### Fixed

- When a watcher recreates a missing stylesheet or script, pending browser requests now wait
  for the file to settle so an empty file doesn't leave the page unstyled.
- `ssqch new` shows the project-relative blueprint folder even when the project root is the input
  folder. It also explains how to keep a new page and its photos together with `pageBundles`.
- `ssqch serve --quiet` still reports deleted assets and how it recovers, without the campsite
  aside.
- Help for `--offline` explains which requests need a saved response. The `baseline` and
  `capabilities` descriptions are clearer in help and shell completions.
- The home page links to the right Markdown copy. If search fails to load, visitors can open
  the command and option reference.
- The guides and docs starter types explain which paths robots.txt asks crawlers to skip.
  The field guide shows how one edit updates three places. The new preview guide covers
  stale pages, testing on a phone, and checking a production build with `ssqch serve --built`.
- The examples now identify fictional install commands and demo forms, retire an outdated
  single-binary build story, and point to `fromJekyll()` in the Jekyll example.
- Strict TypeScript can check the installed npm declarations with either form of generated schema
  declarations.
- Generated config declarations can be type-checked with `@types/node` installed.
- With `leaveNoTrace: true`, the next successful build into the same folder removes stale draft
  pages written by a failed or interrupted development build that had cleanup enabled.
- With `leaveNoTrace: false`, successful production builds report tracked output files left by
  earlier builds. The text summary counts them and shows an example. JSON lists them in `stale`.
- Named images keep their URLs and refresh their bytes when source content or effective encoder
  settings change, even when a replacement source has an older timestamp. With caching enabled,
  touching an unchanged source reuses its cached copy.
- `ssqch docs` answers `draft`, `aliases`, `nav`, `render`, and `date` with their front matter
  definitions first.
- `docs` and `scout` include `schemaVersion: 1` in their JSON successes and failures. Operational
  errors from `trace`, `new`, `patrol`, `diff`, `footprint`, `docs`, and `scout` return a JSON
  report with `ok: false` and an `error` message. Each command keeps its exit codes.

## 0.21.0 - 2026-12-17

### Breaking

- A `passthrough` copy that would overwrite a rendered page stops the build with a `conflict` error
  naming both sources. Remove the copy, change its destination or move the page with `permalink`.
- An overflowing YAML number with digit separators (`1_0e400`) now stays text, just like `10e400`.
  An explicit `!!int` or `!!float` that overflows fails. Use `.inf` or `-.inf` for infinity.

### Fixed

- A passthrough copy takes the current file even when it has the same size and an older date.
  Mapping `src/public` to `.` copies its contents to the output root, as the docs now explain.
- `assetsPlugin()` fingerprints the current passthrough source of a font or picture on the first
  rebuild. Globs and multiple copies to one destination follow the same rules as `passthrough`.
- `ssqch serve` picks up a new data file beside a page and follows changes through every page
  that reads another page's rendered content, however many steps away.
- Markdown copies link to copies at non-ASCII paths. `markdownCopy()` returns an empty string for
  another page that opted out with `llms: false`.
- A cached fetch respects `redirect: "manual"` and `"error"` and cancellation before a cache hit.
  Cloned responses keep their final URL, redirect flag and response type.

## 0.20.0 - 2026-12-16

### Breaking

- A YAML number too large for JavaScript (`1e400`) is now text, where it was `Infinity`, and
  `!!float 1e400` stops the build with js-yaml's "cannot resolve" error. This came with
  js-yaml 4.3.3, and stays with js-yaml 5 (below). Write `.inf` (or `-.inf`) for infinity, which
  still reads as one, or quote the value to keep it as text.

### Changed

- ssqch's libraries are up to date: js-yaml 5, ejs 7, he 2, edge.js 6.5.3, liquidjs 10.31.0
  and sharp 0.35.6. Pages build as they did: front matter and YAML data files are read with
  js-yaml 4's numbers (`0b101`, `-0x1F`), dates, `!!set` and keys, and an empty or
  comments-only document is still no data, so no value changes (checked on 36,000 front matter
  blocks from real sites). Some YAML errors are worded as js-yaml 5 words them (`unknown scalar
  tag`), and an unclosed quote or bracket is pointed at where the text ends. EJS templates see
  the page's data as before.
- A quoted YAML value or `[...]` list that goes on to a line at the left edge (a description an
  export wrapped at 100 columns) now builds with a warning naming the line to indent. js-yaml 5
  holds YAML 1.2 to the letter and refuses it; ssqch reads it as part of the value, as before.

### Fixed

- `base` now prefixes CSS URLs with mixed-case function names or literal query separators.
- Cached fetches keep the final redirect URL so relative links resolve the same way. Redirects
  with credentials, queries or fragments stay in memory for this build only. Refresh older
  redirected copies online once before building offline.
- Cloned requests keep their cache duration and credentials. Interrupted downloads fall back to
  an older copy when available. Explicit cancellation still stops the request.
- A saved fetch is never half new: a refresh cut short (a killed build, a full disk) leaves the
  copy saved before it, so an offline build still has it, and two builds saving the same request
  at once each leave a whole copy. Copies are now saved in a new layout. Copies from 0.19 are
  still read; an older ssqch reading the same `.cache/ssqch` fetches them again instead of
  reading them.
- Update the bundled js-yaml (now 5.6.0, above) to address excessive CPU use when parsing YAML.
  Numbers with digit separators (`1_000`, `0xFF_FF`) still read as numbers, by the same rules as
  before.

## 0.19.0 - 2026-12-10

### Breaking

- ssqch needs Node.js 24 or newer. Node 22 isn't supported any more: ssqch now supports the two
  newest Node lines, 24 and 26 today. A site that pins an older Node moves it to 24 or 26:
  `.nvmrc` or `.node-version`, `NODE_VERSION` on Netlify or Cloudflare, `node-version` in a
  GitHub Actions workflow, and `engines` in `package.json`.

## 0.18.3 - 2026-12-10

### Fixed

- A page open in `ssqch serve` is never drawn without its styles while another build runs into
  the same folder (a production build, which renames the stylesheet to a fingerprinted name).
  The page used to reload into its stylesheet's 404 and show unstyled for a few seconds, until
  the server had put the stylesheet back. Now it hears nothing until the stylesheet is back, and a
  page reloaded by hand meanwhile waits for it. The server is back to the development build in
  about 5 seconds, where it took 18 on the blog: it waited for passthrough scripts that only its
  own rebuild writes.

## 0.18.2 - 2026-12-08

### Changed

- `ssqch serve` says once, after its first build, that the output folder holds a development
  build now (`dist holds a development build now: run ssqch build again before you deploy it.`),
  so nobody deploys what the dev server left there. `serve --help` said it; now the terminal does.
- `image()` takes encoder settings of its own: `webpQuality`, `avifQuality`, `avifEffort` and
  `jpegQuality`, over the plugin's, for one picture that can take less (a background under a dark
  wash) without lowering every picture's. Its files are named by them, so the site's copies stay.

### Added

- How to check search from a script, for a test, CI or a coding agent without a browser
  (`ssqch docs "Checking search from a script"`).
- The docs starter's writing page shows how to keep template code in a code block as it's
  written (GitHub Actions' `${{ }}`), in the site's own template language.
- PowerShell is highlighted: `powershell`, `pwsh`, `posh`, `ps`, `ps1`, `psm1` and `psd1` fences
  were plain text, and a site's Windows steps with them. The grammar is Sublime Text's.
- Every language the highlighter has, with each word a fence can use for it, on a page of its
  own (`ssqch docs "every language"`).
- How to stop a dev server a script or a coding agent started in the background: the ready
  file's `pid` (`ssqch docs "Stopping a server in the background"`, and `serve --help`).
- The docs starter's pages can have a `date`, checked as one.
- The gear shed (`ssqch docs "built-in plugins"`) gives each plugin a section with its options as
  a table, so `ssqch docs <option>` answers with its row, and Images is a page of its own
  (`ssqch docs images`). How to use a picture in a stylesheet: `ssqch docs "A picture a stylesheet
  names"`.

### Fixed

- Under `strict`, a mistyped name that starts with a loop's variable (`post.data.titel` in
  `{% for post in collections.posts %}`) suggests the name from the list's first item
  (`did you mean post.data.title?`) in Jinja, Nunjucks and Liquid, where it named only the line.
  A swap of two letters (`titel`) is preferred to another name as far off (`site`).
- The starters' canonical link left out `base`: a site built under a path
  (`ssqch build --base /repo/`, a GitHub Pages project site) pointed search engines at addresses
  without it, and `linksPlugin()` failed the docs starter's build on them. It's
  `absoluteUrl(page.url, site.url)` now, which adds the base once. A site made from a starter
  before this keeps the old line: change it the same way in its layout if it's served under a
  path.
- A `date` that isn't one, with no date in it to borrow, is told to look like
  `YYYY-MM-DD, like 2026-11-22`: the example alone read as a date from somewhere in the site.
- The docs said `imagePlugin()` writes AVIF, and its default is WebP and the picture's own
  format: they say so now, and that `formats` adds AVIF. The sitemap's `<lastmod>` is a page's
  `page.lastModified` when the site sets `lastModified`, as the docs now say, where they said its
  date. And "Pin it exactly" on the Netlify page gives `-E`, without which npm and pnpm both
  write `^`.

## 0.18.1 - 2026-12-02

### Fixed

- The package on npm shows the same README as the repository, with the new SiteSquatch drawing:
  its README was a shorter copy kept by hand, which had fallen behind. The package's build now
  carries the repository's README, its links and pictures pointing at GitHub at the release's tag.

## 0.18.0 - 2026-12-02

### Breaking

- With `strict` on, which the starters turn on, a template in a language `templateFormats`
  doesn't list stops the build (`template-formats`), where it was a warning: the page was left
  out of a build that passed, and shipped without it. To keep such a file out on purpose, list it
  in `ignore`; to render it, add its language to `templateFormats`.

### Added

- `ssqch patrol` finds a tag missing its `>` (`broken-tag`): `<img alt="" <p>` takes the
  paragraph in as an attribute, and browsers drop it without a word. It quotes the first one with
  its file and line, and checks every HTML file, a 404 and a fetched piece included.
- `ssqch patrol --allow placeholder-url` accepts a warning you know about, by code: still listed,
  in the JSON report as `allowed`, and not counted in the exit code, so a site before its first
  deploy can patrol clear without hiding its placeholder address. A misspelled code is an error.
- `ssqch build --format json` has `notes`: what the terminal says as `note:` (pages dated by
  their files because the project has no commits yet, editor types behind the config, links
  through a redirect), each with its `code` and `message`. An agent reading the report saw `ok`
  and no warnings, and missed them.
- `ssqch init` says when the folder has no commits for the starter's git dates to read, once,
  with both ways out: a first commit, or `"file"` dates. The build's note names `"file"` too.

### Changed

- The starters: the blog's posts all have a description and its home page shows it under each
  title; its blueprint has `tags` and `description`, as its posts do; its pictures are AVIF too,
  the smallest, before WebP; and its tags sort ignoring case. The docs starter's `llms.txt`
  follows the sidebar's groups and order, and its home page links its Markdown copy and
  `llms.txt` for agents.
- `init --help` says what `init` writes, `AGENTS.md` and `CLAUDE.md` included.
- `ssqch docs` says which page a section is from (`ssqch docs "The build"` is Netlify's), and
  `ssqch docs tabs` and `callout` answer with containers.
- A fence in a language ssqch has no grammar for, and no name near it, suggests `"text"` first:
  the example named `"js"`, and an agent mapped every unknown language to JavaScript.
- The docs: git dates on Netlify and Cloudflare (and `git fetch --unshallow` for a shallow
  clone, which the build's warning names now), the PowerShell form of `SEARCH=0`, and the docs
  starter's `netlify.toml` matches `ssqch docs Netlify`.

### Fixed

- `$SSQCH_OUTPUT` in a hook's command works on Windows. Commands run through `cmd` there, which
  passed it on as those letters, so the docs' Pagefind hook failed the build; ssqch now fills in
  its own variables itself, and one line works on every system.
- The docs starter's search follows `--output`: its Pagefind hook named `dist`, so `ssqch build
  --output other` shipped `other/` with no search and indexed `dist/` behind its back. The
  example sites and the docs' Pagefind recipes had the same line.
- `ssqch serve` stops when the `npx` or terminal that started it goes away on Windows, which sends
  it nothing: the server kept its port for hours.
- The docs starter's schema takes no empty title: `title: ""` built a page with an empty heading.
- `ssqch init --root my-site` creates the site in `my-site`, as `ssqch init my-site` does: it
  ignored `--root`, wrote the starter where it ran and said it had worked. Naming two different
  folders is an error, and so are the global options a starter has no use for (`--output`,
  `--base`, `--env`, `--offline`, `--verbose`), which `init` ignored the same way.

## 0.17.1 - 2026-12-01

### Changed

- A new site's first `ssqch serve` opens with the build, not a note about git: the note that a
  project with no commits dates its pages by their files' times is said by a production build
  only. `ssqch trace` still says why a page has its file's time.

### Fixed

- A layout that isn't there names the layouts folder from the project root (`no sightings in
  src/_includes`), as every other message names a file. It printed the folder's whole path.

## 0.17.0 - 2026-11-30

### Breaking

- The `bundles` option is `pageBundles` now (`page_bundles` in `sitesquatch.toml`): an agent new to
  ssqch read `bundles` as CSS and JavaScript bundles and never tried it for a page's photos. A
  config that sets `bundles: true` stops with `"bundles" is gone: it's pageBundles now`; rename
  the key. `ssqch scout` drafts `pageBundles: true` for a Zola site.

### Changed

- A build with no config file checks its links, as `linksPlugin()` does. A downloaded template's
  `about.html` is built as `/about/`, so its relative links (`css/styles.css`, `about.html`) all
  break, and the first build said nothing about it. Broken links are warnings there, never a failed
  build, with a line saying why it checked and how to keep checking once the site has a config.
  A build whose links all work prints nothing more, and a folder with another generator's config
  isn't checked. The warning points at the new page on starting from a template.
- `assetsPlugin()` fingerprints what a listed stylesheet names: each `url()` (a font, a background
  picture) points at a copy named by its contents, made beside the file, which stays for anything
  else that names it. The stylesheet is rewritten before its own hash is taken, so a new font gives
  it a new name too, and a page's `<link rel="preload">` of the font goes to the copy. The
  summary counts them: `Assets  1 fingerprinted (site.1a2b3c4d.css), and 2 files the stylesheets
  name`.
- A `date` that's nearly one says why, with the page's own date as the example: `"2026-11-31":
  November has 30 days. Write it as 2026-11-30`, a month above 12 (the day first), and a date
  written month or day first (`11/22/2026`). Anything else reads as it did.
- `ssqch capabilities` lists the filters Jinja and Nunjucks templates have (`dateformat` and the
  rest), and `--format json` has them as `templateFunctions.jinja`.

### Added

- `markdown: { tableAlign: { left, center, right } }` writes a table column's alignment as those
  class names instead of `style="text-align:..."`, which a Content-Security-Policy without
  `'unsafe-inline'` blocks. A `table.*` hook gets each column's alignment as `table.aligns`.
- `feedId` in a post's front matter keeps its feed entry's id when the post moves, so feed readers
  don't show it again as new. RSS's `<guid>` gets `isPermaLink="false"` when it isn't the address.
- `ssqch docs <topic> --all` prints a topic with every section under it, and `ssqch docs --all`
  the whole documentation as one text.
- A docs page on starting from a downloaded HTML template: its files, root links, the shared
  markup in a layout, fonts served by the site, and what to check (`ssqch docs html-templates`).
- The docs say to run the Nu Html Checker locally (the public one turns a site away after about
  60 pages), what Netlify's badge does under a strict Content-Security-Policy, and what to do when
  Netlify's CLI fetches an x86-64 Deno on arm64 Linux.

## 0.16.5 - 2026-11-30

### Fixed

- `ssqch serve` showed a failed build's error in the browser for a moment, then reloaded the
  last good build, when a `beforeBuild` hook wrote into the output (a stylesheet a CSS tool
  builds, as the docs' PostCSS step does): the hook's write was taken for good news. The error
  stays now until a build works.
- A `beforeBuild` hook that writes into the output folder failed with `ENOENT` on a site's first
  build, before the folder existed. The folder is there for the hooks now.
- With `markdown: { figures: true }`, `llmsPlugin()`'s Markdown copies linked a picture by its
  source path instead of the file `imagePlugin()` published, and `ssqch patrol` said
  `copy-broken` on every such page.
- `minifyPlugin({ xml: true, json: true })` didn't reach the files plugins write: the feed and
  the sitemap kept their whitespace. It minifies them now, as its docs say.
- `ssqch serve` named GNU `sed -i`'s temporary file (`sedDPaDRs`) as the change, and rebuilt for
  it; on Linux, an agent's edits do that all the time. It's ignored now, and a rebuild names a
  file that's still there.
- `linksPlugin()`'s note about links through a redirect printed a pattern's target as written
  (`/news/ -> /dispatches/:splat`); it says where each link lands now (`/news/ ->
  /dispatches/`), with `:splat` and `:name` filled in.
- A front-matter error said "line 3 column 62", counted from inside the front matter, while its
  excerpt and `--format json` pointed at line 4. It counts the file's lines now, in YAML, TOML
  and JSON front matter.
- `ssqch docs "render hooks"` answered with the Hugo trailhead's table, which said table hooks
  weren't in ssqch yet: it answers with the Markdown page's hooks now, and the trailhead lists
  `table.*`. The Markdown page's image hook no longer suggests a `<figure>`, which landed inside
  a `<p>`; it points at `figures: true`.
- The `AGENTS.md` that `ssqch init` writes said every problem in `--format json` has a `file`
  and a `line`; a problem has them when it's about one place.

## 0.16.4 - 2026-11-29

### Fixed

- A fenced code block in a language nothing highlights was plain text with no word, so a
  misspelling (`javscript`) or a name ssqch didn't know left code unhighlighted unseen. With
  `highlight` on, the build now warns once a build for each such language, naming the page, with
  a "did you mean" and how to give it a grammar or keep it plain (`{ mermaid: "text" }`). `text`,
  a fence with no language and one with its own `fence-<lang>` hook don't warn. A site whose own
  build script fails on any warning (in CI, say) stops at such a fence until it's named or kept
  plain: a `mermaid` fence a script draws in the browser, for one.
- `jsx` and `javascriptreact` fences weren't highlighted; they take the `tsx` grammar now, which
  reads JSX. Other highlighters' names for languages ssqch has work too: `jsonc`, `json5`,
  `jsonl`, `mdx`, `csharp`, `fsharp`, `objc`, `golang`, `postgres`, `mysql`, `docker`,
  `terminal`, `shell-session` and `shellscript`.
- `ssqch serve` never rebuilt for an edit in an input folder under `.cache` (a copy a script
  prepares): it took the files for its own. A watched folder's files are the site's now, wherever
  it is.
- With `reactPlugin()`, every rebuild while serving rendered every page (5.9 s an edit on a
  170-page docs site). It renders only the pages an edit reaches now, and still writes the
  islands' script a page it didn't render needs.
- A component in a folder with its own `node_modules` brought a second copy of React into the
  browser's bundle: the build passed and the page threw `Cannot read properties of null (reading
  'useState')`. The islands' bundle takes React and react-dom from the site's root now.
- The Docusaurus trailhead's URL rule left out a page's front-matter `id`, and gave such pages
  (55 of 170 in one move) the wrong address; it has the whole rule now, with relative and
  absolute `slug`s, `README.md` and a file named as its folder.
- `ssqch scout` counted a Docusaurus, Astro or Gatsby page's `import` lines inside code blocks
  (3,093 where 92 were real) and said `@site/` paths weren't in ssqch yet, a line under the
  alias that handles them.
- `ssqch docs fence` answered with the table row only. An answer's paragraph that ends with a
  colon brings the example under it now, as the one that says a fence hook writes its own
  `<pre><code>`.
- A `slugger()` made outside a data file's exported function counted on while `ssqch serve`
  rebuilt, so the numbers in its URLs climbed with each save. Each build starts it over.
- In a `"type": "commonjs"` package (what `npm init` writes), a config or data file that imports
  another `.js` file stops with Node's error about a missing export; ssqch now says why on the end
  of it, and to run `npm pkg set type=module`.
- The docs still said `ssqch diff --ignore` takes a JavaScript regular expression in one sentence
  of a paragraph that said Rust's (it's Rust's).

## 0.16.3 - 2026-11-28

### Fixed

- A `:::` container indented by one to three spaces, or a `:::` line inside raw HTML, an indented
  code block or a paragraph, left ssqch's own `<!--ssqch:container:...-->` comments in the page,
  with no warning. An indented container renders now, and the others keep the line as written,
  as Markdown does. A container closed inside raw HTML says to leave a blank line.
- `ssqch serve` with a Tailwind watcher in `serve.run` started 2 s late on every run after the
  first: Tailwind leaves a stylesheet that's already as it would write it and prints `Done`, and
  the server waited the whole 2 s for a write. When the output already has CSS or JavaScript, a
  first compile is over now once every tool has printed and been quiet for 0.3 s, so a Tailwind
  site serves in about 1 s instead of 2.4 s.
- Astro's `client:visible` (and the other `client:*`) left on a React component's tag rendered it
  as HTML only with no word, and became one of its props. It's left off now, and the build warns
  with the `hydrate` setting that does the same.
- `image()` gave a copied SVG or animated GIF `size: 0` on a first build, its copy still on the
  way; and `imagePlugin({ widths: ["auto"] })` was refused where `image()` takes it.
- Liquid's hint for Jekyll's `page.title` habit no longer fires for `page.updated` and
  `page.lastModified`, which `page` has only sometimes: the "updated" line's `updated | default:
  page.updated` warned on every post with `updated` in its front matter.
- `ssqch scout`: an MkDocs draft offered the retired `mkdocsTemplates: true`, and its theme to-do
  never counted as done; Jekyll's `markdown="1"` to-do stayed with `fromJekyll()` in the config; a
  rescan said `package.json` and the move's patch had been left out of `passthrough`; Astro's MDX
  integration pointed at a line that might not be there; the `npm init` advice now sets `"type":
  "module"`. An Eleventy move lists the pages `.gitignore` hid from Eleventy, which ssqch would
  have published, and puts them in the draft's `ignore`, and lists ```` ```js/1 ```` line marks.
- `ssqch docs markdown` answers with the Markdown page, after the `markdown` option's and
  function's lines, where it gave the option's row and an excerpt and the page came last, under
  "Also in". A name that's a page's title answers with the page.
- `ssqch docs images` answers with the image plugin, which has a section of its own now ("Images",
  in "The gear shed"), its options as a table with their defaults, where it answered with one
  line of the feed how-to: the plugin was one list item of about 6,000 characters.
- `ssqch diff` said "All 1 changed file differ only in dates or years". `ssqch docs` finds a list
  item by its bold label ("ssqch's cache") and a trailhead's heading with or without backticks,
  and answers a plugin option with its own table row before a paragraph that mentions it.
- The docs said `slugify`'s `ascii` matches Eleventy's `slugify` (it matches the `slugify`
  package, Eleventy's `slug`), and that `diff --ignore` takes a JavaScript regex (it's Rust's,
  with no look-around).

### Changed

- What the new-site reruns looked for is in the docs: what `llmsPlugin`'s `section` and `sort`
  get, that `date` is checked without a schema, that a gone page's file stays without
  `leaveNoTrace`, that `dirs` end in `/`, and blueprints in the field guide. `ssqch serve --help`
  says it writes a development build into the output folder. The docs starter's Deploying page
  runs `ssqch patrol` before the first deploy, and its line marks show the list form (`{1,3}`).
- How-tos for a post's "updated" line (front matter's `updated`, or `page.updated`, in Jinja,
  Liquid and Edge) and for a page that looks out of date while serving; Pagefind while serving,
  with `reads: "output"`; `%SSQCH_OUTPUT%` on Windows. The trailheads say what Eleventy's `git
  Last Modified`, Hexo's `updated`, jekyll-last-modified-at and MkDocs' revision date become, how
  Hugo's, MkDocs' and Docusaurus' math settings move (with a `preprocess` for `\(...\)`), and an
  Astro and a Next.js page with `reactPlugin()`.
- The trailheads grew where the moves asked: a worked Jekyll move, an MDX codemod, what to check
  beyond an Astro or Next.js site's pages, Eleventy's markdown-it, Prism and images, `this.page`
  for Hugo and Hexo filters, highlighter and image-quality rows, and what `ssqch diff` says when
  only dates changed. Also a page per item when titles repeat, what `avifEffort` costs, moving
  0.7's quality numbers (every image encodes once again), and caching `.cache/ssqch` on GitHub
  Pages. Examples drawn from real-world sites no longer name them.

## 0.16.2 - 2026-11-27

### Added

- `reactPlugin()` from `ssqch/react` keeps a site's React components: a Markdown page imports
  them as MDX does (`import Counter from "./Counter.jsx"`, then `<Counter start={3} />`), or
  `components` names them for every page, and they render with the site's own React, react-dom
  and esbuild at build time. JSX props read as values, children that are components arrive as
  React elements (a `<Tabs>` reads its `<TabItem>`s), and `hydrate` (for all, or by name) runs
  them in the browser as islands, with one script on only the pages that have one. A component
  that throws, a misspelled tag or a missing import stops the build at the page's line.
- A component's JSX value (`height={500}`, `style={{ color: "red" }}`) is read as a value in any
  page or layout, as Vue's `:height="500"` is; it was the text `"{500}"`.
- Math in Markdown: with `markdown: { math: true }`, TeX between `$` and `$$` reaches the page
  as you wrote it, ready for KaTeX's auto-render or MathJax, where Markdown used to eat its
  backslashes, braces and asterisks. Prices stay prices (`$5 and $10`, `$20-$30`), and `\$` is a
  dollar sign. `math: { render: "katex" }` renders every formula while the site builds, with the
  site's own `katex` package, so pages need only KaTeX's stylesheet, and a formula KaTeX can't
  read stops the build at its page and line. A formula with template code in it (`\frac{{a}}{b}`,
  which Jinja reads first) is a warning at its line. `ssqch docs math` has the details.
- `ssqch patrol` warns when the site's address is still a placeholder (`placeholder-url`): a build
  whose canonical links, sitemap, robots.txt or llms.txt point at example.com, .net or .org, which
  the starters' `url` is until it's changed. A site built from a starter checked all clear.

- `page.updated`, with `lastModified: "git"`: a page's last commit when an earlier commit added
  its file, or its file's time while it has changes that aren't committed, and unset otherwise.
  The blog starter's posts say "(updated ...)" with it, so a new blog no longer marks every post
  updated today: outside a repository, and again after the first commit.
- A note when `lastModified: "git"` (or `dateFallback: "git"`) has no commits to read, once a build
  and once while serving: `the project isn't in a git repository, so 15 pages use their files'
  times for page.lastModified, and none has page.updated`, and what dates them. It was quiet.

### Changed

- `ssqch init` ends with the command that starts the dev server as the project has ssqch: `npm run
  serve` (or the package manager's own, from its lockfile) when ssqch is installed in the project,
  where it said `ssqch serve`, which isn't on the PATH for a local install.
- `ssqch baseline` of a site that builds with ssqch (`ssqch build`, or a package script that runs
  it) ends with how to see what a change does, `ssqch diff <reference> <output>`, instead of a
  move's advice.
- `ssqch build --format json` gives a content error's or warning's `line` when it names a field
  the front matter sets (a `date` that isn't a date, a schema's problem, Jekyll's `published`),
  the line the text output's code frame points at.
- `ssqch scout` reads Gatsby and Next.js sites (lightly, as Astro's): their React pages and
  routes, GraphQL queries, `createPages`, `static/` or `public/`, and each plugin with ssqch's
  way. `ssqch build` in a Gatsby folder sent people to scout, which refused it. `ssqch docs --from
  next` answers too. Scout's Hexo report says what the theme is written in (it said "EJS,
  Nunjucks, Pug" for any), lists the site's `scripts/`, the theme's language files and
  `post_asset_folder`, names `feedPlugin()` for the feed and `ssqch serve` for hexo-server, marks
  the feed, sitemap and minifier done once the config has their plugins, and doesn't count a tag
  written in a code block.
- A date can be written with slashes (`2026/05/08`, `2026/05/08 12:00`), as Hexo writes them, and
  is read as the same date with dashes. The docs list the forms a date can take.
- A computed `render` written as plain text (`computed: { render: "md" }`) chooses the page's
  engines, as a computed `layout` does.

### Fixed

- `minifyPlugin({ css: true })` and `minifyCss()` no longer start CSS that has a character outside
  ASCII with a byte-order mark, which landed inside `<style>` on every page.
- `lastModified: "git"` and `dateFallback: "git"` date pages outside the project's folder by
  their commits too: a content folder beside it (`../docs`), one linked into the input, and one
  in another repository. They had their files' times, and `ssqch trace` said they weren't in a
  commit.
- `ssqch serve` watches an includes, layouts or data folder outside the input folder, and what a
  linked folder in the input leads to: an edit there rebuilt nothing.
- A computed `render` that depends on the page is an error that says where to set it, where it
  was ignored (the engines are chosen before computed runs).
- A page whose layout comes from global data keeps that name as its `layout`: it was the inner
  layout's own `layout`, so a computed `layout` that returned it unchanged lost the page's
  layout, and `ssqch trace` named the wrong place for it.
- Global data named `page` is a warning: ssqch's own `page` replaces it on every page.
- `imagePlugin()` and `feedHtml()` find an image in a folder `passthrough` publishes (a site's
  `static/`), where they said it wasn't found, and a missing image's warning says each place it
  looked.
- A `<Function>` written inside an attribute (`title="value <Function>"`) isn't taken for a
  component, and a template the site's own engine renders isn't told its `site.posts` is
  Jekyll's.
- `ssqch scout`: `--from` for a build Netlify publishes from `/public`, the config's own file
  name ("with ssqch.config.mjs"), a config that calls `readData()` when scouting it from another
  folder, and `--reference` from where scout runs when it isn't in the scouted folder.
- The error for an unknown template format names `templateFormats` in a JavaScript config, where
  it said TOML's `template_formats`. `ssqch capabilities` lists every generator scout reads.

## 0.16.1 - 2026-11-26

### Changed

- `ssqch serve` shows an edit sooner: on v8.dev, 232 ms from the save to the browser hearing of it,
  where it was about 800.
  - The server pushes each change to the browser as it happens (`/__ssqch/events`), where the
    page asked every 0.7 s and heard of a rebuild 0.35 s late on average. One tab of the site holds
    the stream and tells the others, since a browser gives a site about six connections; a page
    whose stream is held back (by a proxy) asks as before.
  - A burst of changes ends after 50 ms of quiet, where it was 120. A save whose file is gone at
    that point (Vim renames it away for its backup and writes it again 40 to 50 ms later) waits up
    to 200 ms more for it, so the page isn't dropped and put back.
  - A `serve.run` tool that hasn't written after three rebuilds in a row isn't waited for (it was
    150 ms after every rebuild); one that has written after a rebuild (Tailwind, when an edit adds
    a class) is waited for from then on.
- `ssqch serve` renders only the pages an edit can reach. An edit to one post's text renders the
  post and the pages that show its text; an edit to its front matter, or a page added or deleted,
  renders the page and the pages that read `collections`. On a 10,000-page site, a saved post
  reaches the browser in 557 ms, where it was about 1,300; on a 174-page blog, 320 ms, where it
  was about 720. A page that another tool wrote over in the output is rendered again, and so is
  one whose own code read a changed page's file with Node's `fs` (a filter that reads a snippet)
  or listed a folder a page came to. A layout, an include, a data file or the config still
  renders every page, and so does every rebuild on a site with a transform or `afterBuild` hook
  of its own.
  `SSQCH_INCREMENTAL=0` renders every page on every rebuild, as before: a page that's right with
  it and out of date without it is a bug to report.
- Behind `netlify dev`, the server says once what `netlify dev` does in front of it: rewrites
  need `200!`, the site's `_headers` apply while serving, and it wants an output folder of its
  own.
- The docs starter has search on every production build: `ssqch build`, `npm run build` and a
  host's build run Pagefind, where before only `SEARCH=1` did, and nothing on a host set it, so a
  docs site deployed as its Deploying page says had no search. `SEARCH=0` skips it, for a build
  with no network. A site made with an earlier starter keeps its own config: to change it, replace
  `Boolean(process.env.SEARCH)` with `env === "production" && process.env.SEARCH !== "0"`.
- The docs starter has `leaveNoTrace` on, as the blog starter has, so a page you delete or
  rename doesn't stay in `dist/` and deploy.
- `ssqch --help` says `init` makes a blog, or a docs site with `--starter docs`.

### Added

- An unknown filter or function that a plugin adds names the plugin: ``unknown filter
  `dateToRfc3339`: it comes with rssPlugin() (import { rssPlugin } from "ssqch/rss"), which this
  config doesn't have``, in every template language.
- A template error on a line inside a Markdown page's code block says how to show the code as
  it's written (`{% raw %}` in Jinja, Nunjucks and Liquid, `@{{` in Edge, `\{{` in Handlebars,
  `<%%` in EJS), for GitHub Actions' `${{ }}` and the like; so does the Markdown page.
- A hook can say it reads only the output: `{ run, reads: "output" }`, with a command or a
  function (`run` takes a function now too). With every `afterBuild` hook of the site's own saying
  so, `ssqch serve` renders only the pages an edit can reach; without, a hook of the site's own
  still renders every page, since it may read what the site's code kept while pages rendered.
- Pages with no date of their own take their file's time, which a checkout or a save moves: `ssqch
  scout` now counts them and suggests `dateFallback: "git"`. While serving, a save to one renders
  the pages that showed its date, and not every page that lists pages: on expressjs.com's port, one
  doc page's edit renders 2 pages of 2,529, where it rendered 2,463. When the site's code read the
  date before the pages rendered (a collection sorted by date), every page that reads collections
  renders, and `ssqch serve` says so once. The trailheads say so beside their date rows.

### Fixed

- In the docs starter's search, the words that match are readable: they were a pale tint on the
  page's own color in the light theme. And a heading's `#` link isn't in the search's excerpts
  ("The huckleberry rule # When ...").
- The blog starter's `.gitignore` has `node_modules/`, as the docs starter's has.
- `ssqch docs Netlify` shows a `netlify.toml` for a site `ssqch init` started. It ended on the
  ReverentGeek blog's, which was a section further on.
- `ssqch serve` sees changes where the system sends no file events: a Windows drive opened from
  WSL (`/mnt/c/...`), some Docker bind mounts, network shares. It built once there and never
  again, without a word. Under WSL a site on a Windows drive is polled on its own, and anywhere
  else `SSQCH_WATCH=poll` does it: every watched file's size and time, every quarter of a second
  or four times as long as a look takes (44 ms for 10,000 files on a laptop). The server says
  when it polls, and `SSQCH_WATCH=events` turns it off. (Lessons from chokidar, which landed on
  the same design: the system's own events, and polling where there are none.)
- When Linux runs out of file watches, or the system out of open files, the warning names the
  setting to raise and says polling needs neither.
- Sublime Text's temporary files (`.subl*.tmp`) don't start a rebuild, as Vim's and JetBrains'
  don't.
- `ssqch serve` doesn't serve a deleted or renamed page. With `leaveNoTrace` off (the default),
  its old file stays in the output, as `ssqch build` leaves it, and the dev server went on
  serving it; it answers it as not found now, and the file stays.

## 0.16.0 - 2026-11-25

### Breaking

- The config's `afterBuild` runs after the plugins' hooks, where it ran before them, so it sees
  the output as they left it: a service worker's list in the Pack Mule study had 122 image copies
  that `imagePlugin({ prune: true })` removed a moment later. Before the build, the config's hooks
  still run first. `linksPlugin()` checks links after every hook, the config's included, so a
  link to what a hook makes (Pagefind's files) resolves as it did. A config hook that relied on
  running before a plugin's moves into a plugin listed before it: `plugins: [{ name: "first",
  afterBuild: myHook }, ...]`.

### Added

- `ssqch types --schemas-only` writes the site's schemas alone, to `ssqch-schemas.d.ts`, for code
  that runs in the browser (`import type { Schemas } from "ssqch"`): browser code that included
  `ssqch.d.ts` for them believed in the config's Node `process` too.
- Every example site comes with the package, in `node_modules/ssqch/bundled/examples/<name>/`,
  where only `multilingual` did: `ssqch docs examples` says what each shows.

### Fixed

- From the Pack Mule study (a small app on a static site, 2026-11-24):
  - `ssqch serve` reloads a page for an edit saved in the first 0.7 seconds after it loaded: the
    page didn't know which build it came from, so a rebuild that finished before its first check
    was never shown. Each page now carries its build's number.
  - Live reload works under a strict Content-Security-Policy (`script-src 'self'`), such as a
    site's `_headers` applied by `netlify dev` in front of `ssqch serve`: the reload script and
    its overlay's styles were inline, so the policy blocked them and reloading stopped without a
    word. They're files now (`/__ssqch/live.js`, `/__ssqch/overlay.css`), never in the output.
  - `imagePlugin()` writes `sizes` as HTML allows: none on a `<source>` with one copy, and no
    `auto` on an image that isn't lazy (`loading="eager"`, as the docs say to write above the
    fold), which the W3C checker rejected. A site's own `sizes` stays, without `auto`.
  - The starters type-check with the `jsconfig.json` they come with, under TypeScript 7, whose
    default is `strict`: the site starter's `readableDate` failed, and the docs starter's
    `docs.js` failed on TypeScript 5 too.
  - `ssqch types --quiet` prints nothing, for a `beforeBuild` command, and without `--quiet` it
    leaves out "List it in jsconfig.json" when the root's `jsconfig.json` or `tsconfig.json`
    names the file already.
  - `ssqch patrol` leaves out HTML pieces a script fetches (a search's result cards): a file with
    no doctype, `<html>`, `<head>`, `<body>` or `<title>` isn't a page. Each was warned about as
    a page with no `<h1>` and no description.
  - What a hook's `written` holds, in `ssqch.d.ts` and the docs: the pages and the files plugins
    make beside them, not passthrough copies, images or assets, and the order hooks run in
    (Breaking, above).
  - A build says when the config's `widths` made no copies because every picture had a plain
    `width` attribute, which pins it to one copy: written to reserve space, it sent 96-pixel
    thumbnails the 800-pixel copy. One picture pinned on purpose (a logo) says nothing.
  - A `ssqch docs` search that finds nothing names the sections that have every word of it, when
    no name does (`topics` in the JSON).
  - `ssqch new`, making the first page in an empty folder of a site with `bundles`, says a page
    with files of its own is a folder, and where.
  - Smaller: `ssqch --help` says each command has options of its own (`ssqch build --help`), and
    `baseline`'s line that it checks a build repeats too; the image docs warn that a plain
    `width` on an `<img>` keeps the config's `widths` from it; the `serve.run` docs say a watcher
    stops when its standard input closes, so esbuild wants `--watch`, not `--watch=forever`; and
    `now()` is Jinja's and Nunjucks', not every engine's; the starters say what `dateFallback:
    "git"` does outside a git repository.

## 0.15.1 - 2026-11-25

### Fixed

- From a code review (2026-11-24):
  - A passthrough copy onto a file a plugin writes is an error naming both: a glob that copied a
    `robots.txt` replaced `robotsPlugin()`'s without a word, `ai.training: false` and all.
  - A page's Markdown copy points a picture at its own published copy, by its source: a layout's
    `<img>` with the same alt text, earlier on the page, took its place.
  - A link with a `%` that starts no escape (`/100%-complete/`) no longer stops a build with
    `llmsPlugin()` (`URI malformed`), or stops `ssqch patrol`, which reports it if it's broken.
  - `ssqch patrol` reads a site built under a base: its `llms.txt` and copies' links were all
    called broken.
  - `ssqch patrol --url` reports `live-page-failed` for a page that answers a browser or an agent
    with an error, though its copy answered; it passed.
  - The link checker counts a link a forced 4xx line answers as broken, though the file is there
    (`/trail/  /404.html  404!`), as 0.15.0's "a 4xx line isn't a redirect" says.
  - `ssqch serve --host` with an IPv6 address puts it in brackets in the banner and the ready file
    (`http://[::ffff:127.0.0.1]:8080/`), which a URL needs.
  - `ssqch diff` matches a removed page with a redirect line under the site's base
    (`/repo/old/  /repo/new/  301`).
  - `feedPlugin()`'s `author: { url }` is the Atom feed's `<uri>`; it was accepted and dropped.
- The docs starter's search, the deploy guide's Pagefind recipe and two examples empty
  `dist/pagefind/` before Pagefind runs: it names its files by their contents and deletes none, so
  every build's index stayed beside the new one, and a fresh copy of a site built something else
  (The North Fake study). A site from the docs starter can add the same first hook:
  ``({ dirs }) => fs.rmSync(`${dirs.output}pagefind`, { recursive: true, force: true })``.
- `ssqch scout --format json` prints `{ "ok": false, "error": "..." }` when it can't scout, where it
  printed nothing on standard output (the message is still on standard error, and it exits 1).
- `ssqch trace` prints a date written without a time as that day, as its data rows and ssqch's
  other printers do: under `timeZone` its date row said `2025-01-31T05:00:00Z` and the page's
  `date` field `2025-01-31T00:00:00.000Z`.
- `ssqch serve` rebuilds when a file the site's code read with `readData()`, `files()` or `image()`
  changes outside the input folder (`readData("data/snacks.yml")` with `input: "src"`), and when
  `mkdocs.yml` or a Markdown grammar file changes: nothing watched them, so the page stayed as it
  was until the server started again. A file `readData()` read reads the configuration again (a
  `beforeBuild` hook's own write before the read isn't a change); a `files()` or `image()` file
  rebuilds. Found writing the dev server's design.
- Five rows of the docs' tables lost the end of their text to a `|` inside code, on the site and
  on GitHub: Hugo's `.Date.Format` and `.TableOfContents` rows, the configuring page's `filters`
  and `jinja` rows, and Eleventy's `eleventyNavigation` row. A site test now counts every row's
  cells.
- The Hexo trailhead said `absoluteUrl` comes from `rssPlugin()`; it's on every site since 0.15.0.

### Changed

- The build summary counts a `fetch()` whose refresh failed as one request, answered from the
  cache: `Fetch 1 request, 1 from the cache (1 out of date: its request failed, so the last copy
  was used)`, where it said 2 requests for one call.
- A schema problem in a nested field (`hero.src`) points at that field's line, not its parent's,
  and a `file` field that names a folder says so (`a folder in the input folder, not a file: name
  the file in it`), where it said there was no such file.
- A broken link that fails a build says whose check it was: `error: after_build hook failed:
  linksPlugin: the trail goes cold on 1 broken link:` ("after_build hook failed" alone sent The
  North Fake study looking for a hook of its own). The JSON's code is `links`, as it was.

### Added

- Docs, from The North Fake study: a spreadsheet's export (CSV) in a data file, with each row
  checked and named, and the searchable-directory example for a catalog (`ssqch docs csv`
  answered with the benchmarks); rebuilding on a schedule on Netlify and Cloudflare; what a
  failed `fetch` with no saved copy means for a deploy; `defaultAttributes`' default
  (`loading="lazy"` on every image unless it has its own); that `shortDoctype` writes a lowercase
  doctype; that `ssqch serve` builds into the output folder a production build used; what
  `dateFallback: "git"` does outside a repository; and what the multilingual fallback pages cost
  a catalog, with the cheaper choice.
- Docs: three how-tos for a catalog in "Templates": a page for each category with numbered pages,
  money and units without `Intl`, and a default date that a page's own beats; and which of
  Pagefind's UIs fits a search page, and what its Default UI needs to pass an accessibility check.
- Docs: the first build after a release that renames encoded images (0.15.0 renamed every one)
  encodes them all again, as with an empty cache: the blog's first build on 0.15.0 took 5 minutes
  on Netlify, where it usually takes 37 seconds. In `imagePlugin()`'s entry and the Netlify
  guide's "Updating ssqch".
- Docs: a data file that builds structured data under a base, with `absoluteUrl` and `withBase`
  from `ssqch`, in "Structured data", from the company-site example.
- Docs: `timezone`'s row in the Jekyll and Hexo trailheads and `timeZone`'s in Hugo's (a date
  without a time is that day, in that zone), Hugo's `.Permalink` and `absURL` as `absoluteUrl`,
  and that Eleventy's `rss.absoluteUrl` is only needed for Eleventy's answer to the letter.

## 0.15.0 - 2026-11-24

### Breaking

- A schema keyed by a tag checks every page a paginated template makes. Before, only the first
  page was checked, since only it joins the tag's collection, so a site's schema on `tags: snack`
  checked one snack of six, and the same goes for `all`. A build that passed with bad data on a
  later page now fails and names the item (`src/snack.jinja (item 4 of snacks, "Moss Mix")`): fix
  the data. The same problem on several pages of one template is one line, naming the others.
- `linksPlugin()` reads `_redirects` as Netlify does. A `4xx` line (a catch-all `/*  /404.html
  404`, a `410`) isn't a redirect, so a link it answers is broken, and a line that isn't forced
  covers only an address with no file. A site with a catch-all used to pass every broken link (and
  0.14.1's note called its working links "redirected to /404.html"); its broken links now fail a
  production build: fix them. `ssqch diff` doesn't call a removed page "redirected" to a 4xx line
  either.

- A date written without a time (`date: 2026-11-02`, a TOML or JSON date, a file name's date) is
  midnight in the config's `timeZone`, not midnight UTC, so a site's own `Date` code prints the
  day as written: west of UTC, `toLocaleDateString()` and `getDate()` printed the day before.
  ssqch's own printers (`dateformat`, Liquid's `date`, the feed filters, the sitemap, a date
  printed as text) print the written day as they did, in every zone. A site with a `timeZone`
  east of UTC whose own code prints such a date with UTC methods (`getUTCDate()`,
  `toISOString().slice(0, 10)`) now gets the day before: use the local methods, as the starters'
  `readableDate` and `isoDay` do now. A site without `timeZone`, or with `"UTC"`, sees no change.

- `absoluteUrl` and `htmlToAbsoluteUrls` from `ssqch/rss`, called from a site's code, put the
  build's `base` in front of a URL from the site's root, as the template functions do. They
  resolved it as `new URL()` does, which dropped a path in the address. Code that added the base
  itself (`withBase` first, or `ssqch.base` by hand) still gets it once.

### Added

- `absoluteUrl` is a template function on every site, and an export of `ssqch`: a canonical link,
  a link-preview card or structured data needed `rssPlugin()` for it, which a site without a feed
  added only for that. `rssPlugin()` still works as it did.
- `redirectsPlugin({ hostFile: true, notFound: "/404.html" })` writes a catch-all to the 404 page
  as the last line of `_redirects`, with the site's `base` in front, for a site served under a
  path on Netlify, which doesn't answer a miss there with the 404 page by itself.
- A schema whose `files` match no page is a warning (``schema `snack` matches no pages``): after a
  folder moved, its checks were off without a word.
- A build notes when `ssqch.d.ts` doesn't have the config's schemas (`run ssqch types`), and the
  docs starter's `ssqch.d.ts` has its schema from `ssqch init`.
- `withBase` is an export of `ssqch` too, for a site's own code: `import { withBase } from "ssqch"`
  in a data file, a filter or `computed`, with the build's base (`--base` included). The feed's
  named exports and whole addresses built by hand (structured data) needed it.
- A new example, `company-site` (Jinja): Squatch Snacks' marketing site, from a new-site study.
  Product pages from a data file checked by a schema, pricing with a custom element and a no-JS
  fallback, a form for the host, careers from Markdown with a blueprint, structured data, and
  another crop of the hero on a phone, in plain CSS.
- The `multilingual` example ships in the package, at
  `node_modules/ssqch/bundled/examples/multilingual/`, where an agent in a site's folder finds it.
- The starters' `AGENTS.md` names `ssqch baseline "npx ssqch build" --from dist`, the check that a
  fresh copy builds the same, and `ssqch patrol --url` for a deploy.
- Docs: where a host's `_redirects` and `_headers` go for a site under a path; "Moving a page"
  (aliases, a folder's line, `ssqch diff` as the proof); structured data with `tojson`, a company
  and a product; scripts for production only (`ssqch.env`); another crop on a phone in modern
  formats, with `image()`; what `timeZone` does to a date without a time; that `patrol --url`
  finds a host answering agents with HTML; and that `ssqch serve` answers a form's `POST`.

### Changed

- `ssqch new` says what to do next: `Created src/careers/trail-cook.md from
  src/_blueprints/careers.md. Fresh tracks: fill in its fields, then build.` (it said "Field notes
  started.", the blog starter's line, on every site).
- Each image format's copies are named from the source and that format's own settings, so
  changing `jpegQuality` renames the JPEG copies and leaves the AVIF and WebP ones. Every
  encoded image's name changes once with this release, and browsers download them again once.

### Fixed

- A filter that calls `image()` (another crop on a phone) is no `slow-call` warning for the time
  ssqch spends encoding the picture: the company-site example warned on a cold build on a slower
  machine. Its own time still counts.
- `leaveNoTrace` keeps a list for each output folder. A build into another one (`ssqch build
  --output dist-before`, `ssqch diff`'s own before-and-after recipe) made the next build into
  `dist` forget its files, so a deleted page stayed there.
- `leaveNoTrace` removes `imagePlugin()`'s copies that no page uses any more, as it does a deleted
  page: a removed photo's 15 copies stayed, and a weight budget failed on them.
- `imagePlugin()` keeps an `<img>`'s own `width` and `height` under `ssqch:widths`: a 36-pixel
  logo with a 72-pixel copy for sharp screens showed at 72. With one of them, the other follows
  the picture's shape.
- `ssqch init` beside a config of the site's own leaves the starter's pages out, since they need
  its config: the starter's `tag.jinja` stopped the build on `collections.tagList`.
- `ssqch scout` reads a config that's a function (`({ env }) => ({...})`) as the build does,
  rather than saying its default export isn't an object.
- An error rendering a paginated page, or working out its `computed`, names the item
  (``rendering snack.jinja with `jinja` (item 2 of snacks, "Moss Mix")``), and the same error on
  several items is still one line, naming the others.
- `assetsPlugin()`'s missing file names the entry in its `files`, not only the hook.
- A misspelled field's code frame points at the misspelling.
- The `leaveNoTrace` entry no longer says `clean` is another name for it (it's refused since
  0.13).

## 0.14.2 - 2026-11-24

### Added

- A new example, `multilingual` (Jinja): a ranger station in English and Spanish, from a folder
  each, with a language switch, hreflang links and the sitemap's alternates, strings that fall
  back to English, and a fallback page for one that isn't translated yet. The multilingual page
  of the docs starts from it, and its fallback recipe is the example's.

### Changed

- The Netlify page says how to write a redirect with another status (`302`, `410`) or a forced
  one beside `redirectsPlugin()`'s lines, with `withBase` on each path, and that
  `netlify.toml`'s `[[headers]]` paths don't follow `--base` where a `_headers` template does.
- `ssqch serve --built` is documented as a plain static server: a host's `_redirects`,
  `_headers` and functions need the host's own CLI, which the docs name.
- `redirectsPlugin()`'s entry says what a strict Content-Security-Policy does to a redirect
  page, and how to keep its script.
- The Netlify page is a full guide: the build with tests in its command, redirects and a
  `_headers` template with cache headers (with `withBase`), deploy previews and branch deploys
  (`CONTEXT`, `DEPLOY_PRIME_URL`), and moving to a new ssqch.
- A new docs page, Cloudflare: a Worker with static assets from a `wrangler.jsonc`, deployed from
  GitHub Actions (with a preview for each pull request) or with Workers Builds, and its
  `_redirects` and `_headers` limits. `ssqch docs cloudflare` answers from it.
- "Moving a site with an agent" has a whole move, step by step, with each command's real output:
  scout's report before, halfway and at the end, `baseline` for builds that agree and builds that
  vary (`ref-common`, `--ignore`), the draft and patch, `diff`'s groups and `@ under`, and the
  JSON each step answers with for an agent's loop. Each trailhead's "Scouting" points at it.
- The Eleventy trailhead says ssqch's `slugify` drops symbols where Eleventy's spells them out
  (`&amp;` is `and`), and that `slugify(title, { ascii: true })` matches it, and has a row for
  `watchIgnores` (`serve.ignore`).
- The docs have a feed how-to, "A feed for a blog": `feedPlugin()` from the posts to the feed it
  writes, with RSS, another collection and its errors. The Jekyll, Hugo, Hexo and component
  frameworks trailheads name `feedPlugin()` for a feed, where they said `rssPlugin()` and a
  template.
- The dev server's page says how to open the site on a phone (`ssqch serve --host 0.0.0.0`, and
  why a phone can't connect), and what each message about a build that stopped making progress
  means and how to fix it.
- The Tailwind example in "CSS and JavaScript" uses `serve.ignore`, and a PostCSS example shows
  it for a folder of stylesheets.
- The docs have worked examples for every site: a Jinja layout with `self`, includes and
  escaping; a table of contents in a layout (`toc(page.headings)` and `toc(content)`); a sidebar
  from front matter with `pagesTree` and `root`; a photo album from a folder (`files()`,
  `slugger()` for albums with the same name, `imagePlugin()`); your own highlighter, step by
  step, with the warnings a wrong one gives; and what a hook and a transform get.
- "Templates and data" says how pages with the same date are ordered (their paths, folder by
  folder), and that a config collection named `all` replaces `collections.all`.

## 0.14.1 - 2026-11-24

### Added

- `ssqch footprint` and a budget's warning name the picture an encoded image came from:
  `/img/P_kN5ULxZN-1600.jpeg (from src/img/snacks/summit-seed-brittle.jpg)`, and `source` in
  the JSON, where the id alone sent people to `.cache/ssqch/image-hashes.json`.
- `ssqch trace` says where `page.lastModified` came from, on a `Modified` row (and
  `lastModified` in the JSON, and with `--field page.lastModified`): `git: the last commit to
  src/privacy.md`, or why it's the file's time (`` `lastModified: "git"`, but the project isn't
  in a git repository ``). The build falls back quietly, and `trace` said "built in".
- `linksPlugin()` notes a link that works through a redirect (a `_redirects` line, or a redirect
  page): `note: 1 link goes through a redirect` with each link, where it ends up, and the pages
  it's on. A note, not a warning, and none for a page's link to its own old address.
- `ssqch diff` says where a removed page goes when the second build's `_redirects` sends it on:
  `- /old/ (redirected to /new/)`, and `redirects` in the JSON.
- `ssqch docs "Parent > Child"` prints a section inside another, for a title two pages share:
  `ssqch docs "On a host > Netlify"` is the edge function for serving Markdown, where `Netlify`
  alone is the deploy page. A section's list of what's in it writes a shared title that way.
- `ssqch docs` answers what Squatch Snacks asked and couldn't find: `forms` (Netlify Forms, on
  the Netlify page), `dark mode` (how the starters do it), and `art direction` (a crop for a
  phone). A query nothing answers, and nothing is spelled like, names up to three names with a
  word of it in them (`nearest names: feedHtml, feedPlugin`, and `nearest` in the JSON).
- `ssqch baseline`'s help and "Comparing builds" say it checks that an ssqch site's own build
  repeats: `ssqch baseline "npx ssqch build" --from dist`.
- One list has every template function: `ssqch docs` adds each plugin's (`imageUrl`,
  `feedHtml`, `markdownCopy`, ... with the plugin that adds it) under "Template functions", and
  says where each language's own are; `ssqch capabilities` lists them all, and its JSON has
  `templateFunctions`.

### Changed

- A link broken on several pages (a sidebar's) is one line in the build's list, with the pages
  it's on: `/a/, /b/, /c/ and 5 more -> /team/ (not found)`, where it was a line for each page.
  On one page it's `page -> link (reason)` as before, and the JSON still has an entry for each.
- The Netlify edge function in "Serving Markdown to agents" is one block to paste, with the
  three functions it uses.
- `navTree`'s entry says its marks follow the tree, not the URL (a flat menu's "Snacks" isn't
  `ancestor` on a snack's page), with the template check for a flat menu.
- The docs say `ssqch.base` is there in every template, and in `data.ssqch` for a `computed`
  function and `this.data.ssqch` in a filter; that `ssqch types` has to run again after a schema
  changes; and the starters' `AGENTS.md` says to build the "before" copy into a folder that
  isn't there yet, so leftovers don't show up as differences.

### Fixed

- `linksPlugin()` no longer reads a path in a feed entry's code (`<code>/snacks/*</code>`, and
  `<kbd>`, `<samp>`, `<pre>` and `<var>`) as a link and fails the build on it. A path in code is
  an example, as it already was on a page. A link in a `<pre>` (`<a href>`) is still checked.
  The summary's `Links` count is lower by those paths (the starter's, 222 to 219).
- `feedHtml()`, and so `feedPlugin()`, takes out a `<picture>`'s `<source srcset>` (a crop for
  phones, say). It pointed at the original file, which the page's images publish under another
  name, so a reader that showed it showed nothing. The `<img>` is the feed's one copy, as it was
  already; `ssqch:ignore` on a `<source>` keeps it as written.
- `linksPlugin()` follows a `_redirects` line with `:name` placeholders (`/news/:year/:slug/`),
  as it did one with a `*`: a link that only such a line covers was reported as broken. Each
  `:name` is one whole segment of the path.
- `llmsPlugin()`'s Markdown copy of a page keeps the headings, lists and paragraphs inside any
  element, as 0.14.0 did for a custom element: a `<search>`, or a `<span>` or a link around a
  card, ran them together into one line. A link around a card makes its first heading or
  paragraph the link (`### [Day Hike](/plans/day/)`).
- `ssqch serve` gives a site without an icon of its own sitesquatch.dev's tab icon, the
  illustrated footprint, instead of the hand-drawn stand-in it replaced. It's still burnt orange
  while the build is broken. The trail patch on its 404 page has the illustrated footprint too.
- A schema rule's message that doesn't go on from the field's name comes after a colon:
  `` `summary`: write the opening's own summary ``, where it read as one sentence. An answer
  that does (`must be lowercase`) still follows the name.
- A schema's `file` field that names a missing file says where it looked, from the project
  (`looked for src/posts/cedar.jpg`), and the nearest name in that folder when one is close
  (`did you mean "photo.jpg"?`).
- `strict` names the value that printed undefined and the nearest name in the page's data:
  `` `t.buttons.allSnaks` is undefined (strict is on; did you mean `t.buttons.allSnacks`?) ``.
  Nunjucks and Jinja said only `printed an undefined value`, and the others named it without a
  suggestion; Liquid keeps 0.7's lines, with the suggestion in the first.
- `strict` works in EJS, as the docs said it did in every language: a `<%= %>` or `<%- %>` that
  printed `undefined` printed nothing. A strict EJS site that prints an undefined value now
  fails its build there, naming it. A name EJS doesn't have at all (`titel is not defined`)
  gets the nearest name too.
- `ssqch trace` said an undated page's date came from `the file's modification time` when
  `dateFallback: "git"` had taken it from git. It says `git: the last commit to <file>`, or why
  git had nothing.
- `image()` takes a path from the project and `imageUrl()` one from the site's root, and each
  given the other kind says where it looked and names the path it meant, where `image()` said
  only `file not found` with a whole path. The docs say which takes which.
- A link with a query in a page's Markdown copy goes to the page (`/contact/?plan=day-hike`),
  which reads it, not to `/contact/index.md?plan=day-hike`.

## 0.14.0 - 2026-11-23

### Breaking

- `page.outputPath` is a path from the project root, written as `page.inputPath` is:
  `./dist/about/index.html`. It was the machine's whole path (`/Users/sam/site/dist/about/
  index.html`), so a page that printed it wasn't the same on two machines, and `ssqch trace
  --format json` had that path in its report. It's the same value everywhere a page has one: a
  template's `page`, a collection's item, `this.page` in a filter, and the `page` a transform
  gets (a plugin in Rust too). What a site has to change: nothing if it compares the value or
  looks at how it ends (`page.outputPath.endsWith(".html")`), which is what the sites ssqch is
  tested with do, and nothing if it opens the file with it, since a site's code runs in the
  project root (with `--root` too). Code that needs the whole path, to compare it with another
  or hand it to a tool that runs somewhere else, resolves it: `path.resolve(page.outputPath)`.
  An `afterBuild` hook's `written` and the
  pages a plugin's function gets (`sitemapPlugin()`'s `alternates`, `llmsPlugin()`'s `section`)
  keep whole paths. An output folder outside the project root is still its whole path.
- `redirectsPlugin({ netlify: true })` is `redirectsPlugin({ hostFile: true })`: Netlify and
  Cloudflare both read `_redirects`, so the option is named for the file it writes. The old name
  stops the build with `netlify is called hostFile now`. And with `hostFile` on, `pages` defaults
  to `false`: a host serves a file that exists before it reads `_redirects`, so with both, an old
  address answered 200 with the redirect page, and the 301 line never ran. What a site has to
  change: `netlify: true` becomes `hostFile: true`, and `pages: false` beside it can go. To keep
  the pages too (a host that doesn't read `_redirects` is also serving the folder), add `pages:
  true`.
- `redirectsPlugin()` stops a build whose `redirects` or `aliases` have a pattern (an old URL
  with a `*` or a `:name` segment, `"/snacks/*": "/provisions/:splat"`) when `hostFile: true`
  isn't set: `/snacks/* is a pattern (a * or a :name), which only a host can match, and a
  redirect page can't. Set hostFile: true, so it's a line in _redirects`. Before, it wrote a
  redirect page at `snacks/*/index.html`, which nobody is ever sent to. What a site has to
  change: set `hostFile: true`, or take the pattern out.

### Added
- `ssqch patrol` says what the site's robots.txt lets AI crawlers do, by purpose: `AI crawlers:
  training refused (7), search allowed (3), fetch allowed (4)`, and `ai` in its JSON. It reads
  the file the way each crawler `robotsPlugin()` knows reads it, so it works on any build's
  robots.txt. Squatch Snacks wrote 35 lines to learn this from its own file.
- The starters (`ssqch init`, both, in every language) set `strict: true`, so a misspelled name
  in a template is an error with its file and line instead of an empty spot on the page;
  `dateFallback: "git"`, so a page with no date of its own, and the sitemap's `<lastmod>`, are
  the same in every clone; and `timeZone: "UTC"`. Their `readableDate` filter spells the month
  out itself instead of calling `toLocaleDateString`, whose answers can change between Node
  releases. Every page they build is the same as before. Squatch Snacks found each of these.
- `budgets` take `fail: true` (`budgets: { pages: "150 KB", fail: true }`): whatever is over
  budget is then an error, and a production build exits 1, so a deploy stops at a page that grew
  too big. A development build and `ssqch serve` still warn, as they do for broken links. Without
  it, a budget warns as it did. Squatch Snacks wrote a 40-line `afterBuild` hook to do this.
- The docs starter (`ssqch init --starter docs`) copies a section's link: clicking the `#` beside
  a heading goes there as before and puts the section's address on the clipboard, with "Link
  copied" beside it for a moment, ready to paste into an issue or a chat. It's in the starter's
  `docs.js` and `docs.css`; without a clipboard the `#` is the plain link it was.
- The blog starter (`ssqch init`) has two more posts, each showing one thing: *The Stump Has a
  Forwarding Address* moved, and its old address still gets readers there (`aliases` in its
  front matter, and `redirectsPlugin()`, now in the starter's config), and *Honey, I Shrunk the
  Site* weighs the build with `ssqch footprint` and sets `budgets`, with the starter's own
  numbers.
- A new example, `searchable-directory` (EJS): twelve campgrounds from one data file, a page for
  each by pagination, a list filtered by region and amenity with a custom element
  (`elementsPlugin()`, the choice kept in the address so a filtered list can be linked), and
  Pagefind search of the campground pages only. It's live at
  sitesquatch.dev/examples/searchable-directory/.

### Changed
- `serve`'s line in `ssqch --help` says `--built serves the last build as it is`, and `ssqch
  serve --help` that a host's own rules (`_redirects`, `_headers`) aren't applied, so its CLI
  (`netlify dev`, `wrangler dev`) is the one to check them with. Squatch Snacks served its builds
  with Python until it found `--built`.
- The docs: the Tailwind recipe writes to `$SSQCH_OUTPUT` (a build with `--output` or `--base`
  goes to another folder than `dist/`) and tells Tailwind where the templates are with
  `source(none)` and `@source`, so it doesn't ship classes from the site's notes; `elementsPlugin()`
  goes before `assetsPlugin()` when an element's script is fingerprinted (the other way round, the
  page keeps the old name); and `leaveNoTrace` leaves encoded images, which `imagePlugin({ prune:
  true })` removes, and which `prune` now says.
- `ssqch docs <word>` weighs a word written as code (`<picture>`) over the same word in prose,
  and searches for a plain word that no entry defines: `picture` answered with `slugger`'s "Misc
  Pictures" and is the responsive images paragraph now, and `feed` was a list about `diff`.
- A schema's problem on a paginated page says which item it's on: `src/snack.jinja (item 4 of
  snacks, "Ridge Runner Jerky"): price is required`, by the item's `title`, `name` or `slug`, or
  `(page 2 of posts)` for a page of several. Six errors from one template all said
  `src/snack.jinja`.
- A misspelled required field is one problem: ``location` is required (a string), and the page
  has `loaction`: did you mean `location`?``. It was two, and the one that said what happened
  came second.
- A value in YAML front matter with a second `: ` in it (`summary: Hours: early mornings`) says
  what to do: `summary's value has a ": " in it, so YAML reads it as another key; put the value in
  quotes: summary: "Hours: early mornings"`, before the parser's own words and place. It's the
  mistake a second author makes first, and the parser's "bad indentation of a mapping entry"
  didn't say.
- `--quiet` holds a `{ run }` hook's own output, as it holds ssqch's, and prints it only when the
  command fails, where it's what says why. A Tailwind build in `beforeBuild` printed its banner on
  every quiet build. `ssqch trace` holds it too, as it holds the build's own lines. The command
  gets `SSQCH_QUIET=true`, as before.

### Fixed
- A `computed` or `permalink` string isn't HTML-escaped as it's worked out, in any template
  language: it's data, and the template that prints it escapes it once. Before, it was escaped
  twice, so the blog starter's page for a tag `Rock & Roll` was titled `Tagged Rock &amp;amp;
  Roll` (in Jinja, Nunjucks, Handlebars, Edge and EJS; Liquid escapes nothing it prints). A site
  that worked around it by printing raw in its `computed` (`<%-`, `{{{ }}}`, `| safe`) gets the
  same output as before.
- Search in the docs starter (`SEARCH=1`) and the `docs-sidebar` example works under a `base`,
  as on a GitHub Pages project site. Pagefind's script is a module, which can't see where it was
  loaded from, so it looked for its index in `/pagefind/` at the root of the domain and found
  nothing (or, on sitesquatch.dev, the site's own docs). The layouts set `<pagefind-config
  bundle-path>` with `withBase("/pagefind/")`, and "Search" in "Deploying" shows it. A site made
  from the docs starter before this adds the same element to its layout.
- `imagePlugin()` leaves a `<picture>` the page wrote itself as one picture. For another crop on
  a phone (`<picture><source media="(max-width: 40rem)" srcset="/img/tall.jpg"><img
  src="/img/wide.jpg"></picture>`), the `<img>` was wrapped in a second `<picture>` inside the
  first, which isn't valid HTML, and `/img/tall.jpg` was never published, so the phone got a
  broken picture (the link checker said `/img/tall.jpg (not found)`). Now the `<img>`'s formats
  are `<source>`s after the page's own, and each local picture a `<source srcset>` names is
  published as one copy in its own format and at its own size, its `2x` or `800w` as written. A
  candidate that isn't a picture in the input folder stays as it is. A site that worked around
  it with `image()` and `ssqch:ignore` on its `<img>` builds as before, since its `<source>`s
  name files that are already copies. One that published its crops itself (a passthrough copy)
  now gets them from the image folder: `ssqch:ignore` is for the tag it's on, so put it on each
  `<source>` as well as the `<img>` to leave a whole `<picture>` alone.
- `sitemapPlugin({ alternates })` writes a page's `<lastmod>` before its `<xhtml:link>` lines,
  the order sitemaps.org's schema checks. With the links first, a validator refused the sitemap
  (`Element lastmod: This element is not expected`). A sitemap without `alternates`, or with
  `lastmod: false`, is byte for byte what it was.
- A page's Markdown copy (`llmsPlugin()`) reads a custom element around headings, lists or
  paragraphs as it reads a `<div>`. What's inside one of `elementsPlugin()`'s elements is the
  page without its script, and the copy ran it together into one line: three pricing plans
  inside `<billing-toggle>` came out as `4 snacks a monthFree shippingSkip any month`. A custom
  element with only text inside (`<x-badge>New</x-badge>`) is still part of its line.
- `redirectsPlugin()` reads an old URL with a `*` or a `:name` segment as a pattern (`redirects:
  { "/snacks/*": "/provisions/:splat" }`). Its line in `_redirects` comes after the exact
  addresses, the pattern with the most fixed in front first: a host takes the first line that
  matches, and sorted with the rest, `/snacks/*` came before `/snacks/pine-cone-crunch/` and
  took its address. A pattern gets no redirect page, either. It got one at `snacks/*/index.html`,
  which answers nobody, isn't a file name Windows takes, and was a broken link to `linksPlugin()`
  (so a pattern needs `hostFile: true`: see "Breaking"). A `_redirects` file without patterns is
  byte for byte what it was.
- `ssqch diff` says where a change on more than one file is (`@ under #visit`, and `at` in the
  JSON) only when it's under the same heading on every one of them. It printed the first file's:
  a footer that changed on 16 pages was "under" the 404 page's heading, which the other 15 don't
  have. A file listed on its own still says where each of its changes is.
- `ssqch capabilities --format json` lists every command that prints JSON in `json`: `new`,
  `footprint`, `patrol` and `scout` were missing from it, and the starters' `AGENTS.md` sends an
  agent there to learn what it can ask for.

## 0.13.6 - 2026-11-23

### Added
- `serve: { ignore: ["src/_css/**"] }` lists files only a `serve.run` tool reads, so saving one
  doesn't rebuild the site (globs from the project root, and a folder covers what's in it; `ignore =
  [...]` under `[serve]` in `sitesquatch.toml`). Saving a stylesheet only PostCSS read rebuilt all
  of v8.dev for nothing (1.6 s, 0 pages changed). The tool's output still reaches the browser. The
  config, its modules and a file the last build read (a Sass partial) rebuild all the same, and for
  the last the server says once that the glob matches a file the build reads. Eleventy's
  `watchIgnores` says ssqch's name.
- "Tags and tag pages" in "Templates and data" is the blog starter's tag pages as a worked example:
  the `tagList` collection, a page for each tag, the page that lists them, and what happens with a
  tag that has a space in it. `ssqch docs tags` answers with it.

### Changed
- `ssqch serve` doesn't warn about a stylesheet or script a page links while a `serve.run` tool is
  still running and hasn't written it, for 30 seconds from the tool's start: the page's note says it
  hasn't written it yet, and the warning comes only if the file still isn't there after that, or
  once none of the tools is running. Tailwind's first compile on the blog took longer than the 2 s
  the first build waits, and the page's stylesheet was warned about as missing a moment before it
  turned up (blog #14). The line the first build prints when the tools haven't written yet says what
  happens next: `serve.run's tools wrote no CSS or JavaScript in 2 s; building now, and what they
  write goes in when it's ready`.
- The blog starter (`ssqch init`) puts its tag pages' addresses through `slugify` (`/tags/{{
  tag.name | slugify }}/`, in its tag page, its list of tags and its layout, in each of its template
  languages), so a tag with a space or a capital (`Old Growth`) gets `/tags/old-growth/` and its
  links work. Before, the first such tag failed the production build's link check. The starter's own
  tags are one lowercase word, so its output doesn't change.
- An unknown `serve` option's error lists `ignore` among the options: `serve: "runs" isn't an option
  (options: run, ignore)`.

### Fixed
- The configuring page's table of options, on sitesquatch.dev and in `ssqch docs`, has `timeZone`,
  `urls`, `layoutAliases` and `plugins` in it again: a blank line the 0.13.5 release left split it,
  and those four rows showed as a line of text.

## 0.13.5 - 2026-11-23

### Added
- `feedPlugin({ url })` from `ssqch/rss` writes the site's feed: Atom (or `format: "rss"`) at
  `/feed.xml`, from the `posts` collection, newest first (`limit`, default 20), each entry's
  content as `feedHtml()` makes it, its title and subtitle from the site's data. A new blog wrote
  its feed by hand in a template (the new-blog fresh run did it from memory). The blog starter
  uses it in place of its feed template.
- `ssqch serve` ends a build that's stopped making progress for a minute (no page written, no
  image encoded, none of the site's code starting or settling), and says what it waited on:
  `in src/index.jinja: the build stopped making progress: for 60 s nothing happened, and it was
  waiting on filter \`latest\` (rendering src/index.jinja)`. A promise that never settled, while a
  `setInterval` kept Node running, wedged every rebuild after it with no word. Code that never
  returns is ended too (`the build stopped answering`). A `run` command isn't counted.
- `ssqch serve --host 0.0.0.0` listens on every network the machine is on, so the site opens on
  a phone, and prints the address for it: `On your network: http://192.168.1.20:8080/ (anyone on
  it can see the site)`. `--host <address>` listens on that one. The default is still
  `127.0.0.1`. `ssqch serve --built` takes it too.

### Changed
- `ssqch init` makes a `package.json` that's there ready for the site: `"type": "module"`, which
  the config's `export default` needs (`npm init -y` on npm 12 writes `"type": "commonjs"`, and
  every command warned `Failed to load the ES module ... ssqch.config.js`), and `build` and
  `serve` scripts that aren't there, said as `updated package.json: ...`. A project with
  JavaScript of its own keeps its `type` and gets `ssqch.config.mjs`. A config that's there under
  any of its names is kept. Without a `package.json`, none is written.
- The blog starter (`ssqch init`) is a blog: its posts have tags, with a page for each tag
  (`/tags/stumps/`) and one listing them (`/tags/`), each post links its tags, and an Atom feed
  is at `/feed.xml` (`feedPlugin()`), linked from every page.
  Code is highlighted (`markdown: { highlight: true }`, and the layout links `/highlight.css`),
  and `leaveNoTrace: true` deletes a removed post's page. The same in every `--engine`.
- The docs starter's search is Pagefind's Component UI (a search button and dialog, Ctrl+K or
  Cmd+K), in the theme's colors in light and dark, with Pagefind pinned to 1.6.0: it was the
  newest Pagefind, whose 1.5 and later print a notice about the old UI. Its install page says
  how to try search locally (`SEARCH=1 npx ssqch build`, then `npx ssqch serve --built`). Both
  starters have a tab icon, the footprint.
- Both starters show a date a reader can see: each docs page ends with "Last updated" (its
  `page.lastModified`, from git), and each post shows its date under the title, with "updated"
  when it last changed on a later day. The starters set `lastModified: "git"`, and the docs
  starter's GitHub Pages workflow checks out the whole history (`fetch-depth: 0`).
- `lastModified: "git"` in a folder that isn't a repository yet uses the files' times quietly; it
  warned on every build (`not a git repository, so pages use their files' times`), which every
  new site met before `git init`. `SOURCE_DATE_EPOCH` pins a `page.lastModified` that comes from
  a file's time, as it does an undated page's date.
- The blog starter's second post has its photo: a blurry one of something tall between the
  birches, which the post insists is the stump. It shows the image plugin on a real picture (a
  `<picture>` in three sizes, and one copy in the feed).

### Fixed
- A Markdown copy (`llmsPlugin()`) keeps picture paths in code as they're written: a code span
  or fenced block showing `![The stump](/img/stump.jpg)` got the published file's name, as the
  page's own picture does.
- A footnote in a page's Markdown copy (`llmsPlugin()`'s `index.md` and `llms-full.txt`) keeps
  its text: `[^1]: Two raccoons agree.` was read as a link definition and written as
  `[^1]: https://example.com/post/Two raccoons agree.`, which `ssqch patrol` then reported as
  `copy-broken`. Patrol doesn't read a footnote as a link either.
- Other generators' filters that work in ssqch (`url`, `relative_url`, `markdownify`) work in
  Edge too, as calls: `{{ url("/about/") }}` was an error (`` `url` is not a function ``) while
  Jinja, Nunjucks and Liquid took it. `{{ url }}` in Edge is still the page's data.
- The build summary's `Pages` size is what's on disk after the `afterBuild` hooks, which can
  minify the pages (it said 4.43 MB for 4.07 MB).
- `ssqch diff` shows text printed unescaped that browsers read as a tag with a name no element
  has (a Python repr, `<httpx._client.UseClientDefault object at 0x10>`) as it's written, not
  lowercased with its words sorted as attributes.
- `ssqch scout`'s config draft says "what it couldn't carry over is listed at the end" only when
  there's a list at the end.
- `ssqch serve` sees an edit made during its first build: the watch began after it, so a page
  edited after the build read it was served as it was until the next edit, with no word why (an
  agent that edits as soon as a page answers lands there).
- `ssqch serve` reads a config saved after its build process loaded it and before the watch
  began (during a reload's first build), where it was missed until the next save.
- An editor's own files start no rebuild while serving: `sed -i`'s `.!12345!post.md`, backups
  (`post.md~`), Emacs' locks, Vim's swap files and JetBrains' safe writes. The server said
  `Fresh tracks in src/posts/.!64277!post.md` and rebuilt for nothing.
- A front matter `date` that isn't one (`date: last Tuesday`) is a `front-matter` error that
  points at its line (`src/t.md: \`date\` isn't a date: "last Tuesday". Write it as
  2026-11-22, ...`), listed with the page's schema errors. It was `in t.md: can't parse date
  "last Tuesday"`, with the code `build`, no line, and the page's other mistakes unsaid.
- A page open in a browser asks a stopped `ssqch serve` less and less often (up to every 10 s),
  and says so once in the console; it asked every 0.7 s, and logged an error each time.
- `ssqch build` and `ssqch serve` print the summary without a line for each page:
  `[ssqch] Writing ./dist/index.html from ./src/index.jinja (jinja)` comes with `--verbose`.
  opensource.guide printed 404 of them on every build, and a dev server every one of its pages on
  every save, which an agent reads as tokens and a person scrolls past. Images still say when
  they're encoded.
- Output conflicts are one line for each pair of templates, with how many paths and the first
  three (a paginated template whose pages share a permalink printed a line for every page), from
  the site's root rather than as absolute paths; a template that conflicts with itself says to
  give its pages a part of their own (`{{ pagination.pageNumber }}`).
- Edge's `$loop` has edge.js's `isFirst` and `isLast` as well as `first` and `last`: `isLast` was
  undefined, with no warning, so `{{ $loop.isLast ? "" : ", " }}` put a comma after every item.

## 0.13.4 - 2026-11-22

### Added
- `ssqch patrol --url https://example.com` asks the deployed site too: up to ten of the build's
  pages with a Markdown copy (the same ten each run), each as an agent (`Accept: text/markdown`)
  and as a browser, and its copy at its own address. New warnings: `live-no-markdown` (the agent
  gets HTML), `live-no-vary` (no `Vary: Accept`), `live-browser-markdown` (people get the copy)
  and `live-copy-missing`. The JSON report adds `live` (`url`, `asked`) when it's given.

### Fixed
- Every named HTML entity is decoded where ssqch reads a page's text: `llmsPlugin()`'s copy of a
  template page and its titles, and a heading's text (`page.headings`, the `toc` filter). Only six
  were (`&amp;`, `&lt;`, `&gt;`, `&quot;`, `&apos;`, `&nbsp;`), so `3 posts &middot;` became
  `3 posts \&middot;` in a copy, which an agent reads as those letters. The table is `he`'s,
  which the package already bundled for Edge.

## 0.13.3 - 2026-11-22

### Changed
- `ssqch patrol`'s `copy-differs` leaves a page's `<nav>` elements out when it compares the page
  with its Markdown copy: breadcrumbs, a pager or a map of the site inside `<main>` is navigation
  the layout adds, not what the page says. A layout's map that isn't in a `<nav>` still counts.
- `copy-differs` compares a copy with the page's own part as `llmsPlugin()` reads it (its one
  `<article>`, so a post's related posts and comments around it don't count), and reads a
  minified page as a browser shows it: `2017</span></li><li>Community` was one word, so a
  minified list's copy looked like it said something else.

### Fixed
- `llmsPlugin()`'s copy of a page with several `<article>`s (a list of posts, each a card) is
  the page's `<main>`, not the first card: a blog's topic pages were copied as their newest post.
- The code on "Serving Markdown" names a folder's page with its slash in the `Link` header
  (`/about` is `/about/`), and is checked on Netlify now (the ReverentGeek blog).

## 0.13.2 - 2026-11-22

### Changed
- Liquid's `where` looks a value up instead of going through the whole list each time, when the
  list's items are plain objects and the values are text, numbers or `nil`: a multilingual layout
  that finds each language's pages (`site.articles | where: "lang", lang` in a loop) builds about
  a third faster (the bench's Liquid case, 1.63 s to 1.07 s; opensource.guide, 1.30 s to 1.05 s,
  with the same output). The answers are liquidjs' own, and each page looks again, so a list a
  site changes between pages is read as it is.
- The starters' layouts link the `llms.txt` that covers each page, `llmsTxt(page.url)`, in
  place of `/llms.txt`, so a starter site that gives a part of itself an `llms.txt` of its own
  (`llmsPlugin({ paths })`) points each page at the right one. Their output is the same until
  then.

### Fixed
- A `%` in a Markdown link or image URL that doesn't start an escape is written `%25`, as
  CommonMark's reference implementation and markdown-it write it:
  `[spec](https://tc39.es/ecma262/#sec-%arrayiteratorprototype%-object)` was an invalid URL. An
  escape (`%2F`, `%C3%A9`) stays as it is, and a link hook's `link.href` is still the URL as the
  page wrote it.
- `ssqch diff` reads a bare `%` and `%25` as the same, where the `%` doesn't start an escape
  (`/100%` and `/100%25`), as it already did the rest of percent-encoding.

## 0.13.1 - 2026-11-21

### Added
- **A big site's `llms.txt`** (llms.txt's v2, August 2026): `llmsPlugin({ paths: ["/docs/"] })`
  gives a part of the site an `llms.txt` of its own, which covers the pages under it and which
  `/llms.txt` lists in their place; a section named "Optional" (links an agent can skip) always
  comes last; and past `budget` characters (default 50,000, where `ssqch patrol` warns), pages
  from the end move into "Optional" without their descriptions. A file that can't fit warns.
  The template function `llmsTxt(page.url)` gives the `llms.txt` that covers a page, for the
  layout's `<link rel="describedby">`.
- `ssqch patrol` checks every `llms.txt` that `/llms.txt` links, and counts their pages for
  `llms-coverage`.

## 0.13.0 - 2026-11-21

### Breaking

- `llmsPlugin()` no longer has `hint`, the hidden `<div>` it wrote at the top of each page's
  `<body>`: hidden text written for models reads as cloaking, and a build adds no markup of its
  own. A config that sets it fails with what to write instead: the plugin's new template function,
  `markdownCopy(page.url)`, in the layout's `<head>`:
  `<link rel="alternate" type="text/markdown" href="{{ markdownCopy(page.url) }}">`.
- `llmsPlugin()`'s copies are what the page says, not the file it came from. A Markdown page's
  copy is its Markdown after its template engine ran, so `{{ site.title }}` is the title and a
  `{% for %}` is the list it wrote (before, a copy had the template code in it). Pages that aren't
  Markdown (a home page in Jinja) are listed now too, with their `<article>`, `<main>` or `<body>`
  as Markdown. Links in a copy are whole addresses, and a link to a page that has a copy goes to
  the copy. Its pictures, and links to them, are the files the page shows (`imagePlugin()`'s
  resized copies, where the source isn't published). A page leaves the list with `llms: false` in its front matter, or with `exclude`.
- `llms-full.txt` starts with `llms.txt`'s heading and description, then the pages.
- `llmsPlugin()` writes a page's copy where llms.txt's v2 proposal (August 2026) puts it: a URL
  without a file name gets `index.md` (`/guide/intro/` is `/guide/intro/index.md`, where it was
  `/guide/intro.md`); one with a file name has its extension replaced (`/guide/intro.html` is
  `/guide/intro.md`, as before). `markdownCopy(page.url)` gives the new address.
- Options that were there only so a move could match another generator's bytes are gone, each
  with an error that says what to do instead:
  - `trimAfterFrontMatter`. The blank lines after a template's front matter are whitespace that
    browsers and `ssqch diff` don't see. Where one matters (a feed that has to start with `<?xml`,
    a text file), take it out of that template; `ssqch scout --patch` does it for a Jekyll site.
  - `markdown.encodeUrls`. Link and image URLs are percent-encoded, as CommonMark writes them;
    browsers go to the same place either way.
  - `sitemapPlugin({ format: "vitepress" })`. The sitemap is ssqch's own, with the same URLs.
- `sitemapPlugin()` needs `url`: a sitemap of paths from the root (what it wrote without one, as
  jekyll-sitemap does) is one search engines can't read. A build without it stops and asks for the
  site's address, where it used to warn on every build. `ssqch scout` leaves the plugin commented
  out in a Jekyll draft until `_config.yml` has a `url`.
- `ssqch inspect` is `ssqch trace`: it follows a page's values back along their tracks through
  the data cascade. The options and the JSON are the same. `ssqch inspect` is refused with the
  new name, and the starters' `AGENTS.md`, the completions and the docs say `trace`.
- "First confirmed siting." is "First confirmed sighting.", spelled as `ssqch sighting` is, and so
  are `ssqch sighting`'s own lines ("Last confirmed sighting", "No confirmed sightings here
  yet"). A script that looked for the old spelling in the build summary needs the new one.
- Another generator's options are modules now, each a plugin documented in its trailhead (the
  audit's plan, step 6), so a site that doesn't move from one never meets them. Each old name is
  refused with its module's:
  - `jekyllTemplates: true` and `markdown: { htmlMarkdown: "kramdown" }`: `fromJekyll()` from
    `ssqch/from-jekyll` (both on by default; `templates: false` or `kramdown: false` for one).
  - `mkdocsTemplates`, and `markdown: { dialect: "python-markdown" }`, `admonitions: "mkdocs"` and
    `tabs: "mkdocs"`: `fromMkdocs()` from `ssqch/from-mkdocs` (`templates: true` for the theme's
    context, `config` for another mkdocs.yml).
  - `markdown: { dialect: "vitepress" }`: `fromVitepress()` from `ssqch/from-vitepress`.
  - `markdown: { shortcodes: "hugo" }`: `fromHugo()` from `ssqch/from-hugo`.

  Add the module to `plugins` and leave the option out; the module's Markdown settings are
  defaults, so the site's own `markdown` still changes one (`headingIds: false`). `ssqch scout`
  drafts the modules. The `jekyll-guides` example uses `fromJekyll()`.
- `markdown: { containers: "markdown-it" }` is what `containers: true` does now: a closing `:::`
  indented less than four spaces closes the innermost open container, so Prettier's `:::` under a
  list closes it. The old value is refused; write `true`, or leave it out. Every site in the oracle
  builds the same.
- `vuePlugin({ vitepress })` is gone, and a `.vitepress` folder no longer turns VitePress's ways on
  by itself: `fromVitepress()` does, before or after `vuePlugin()` in `plugins` (VitePress's
  `useData()` stand-in, `@theme/`, and `./x.data` imports running its data loaders). The vuejs.org
  port builds byte for byte the same with both plugins.
- `clean` is no longer another name for `leaveNoTrace` in `ssqch.config.js` (a rename replaces the
  old name): it's refused with ssqch's name, as the `clean` command is. `sitesquatch.toml` keeps
  it.

### Fixed

- The dev server and `ssqch serve --built` send a `.md` file as `text/markdown; charset=utf-8`,
  where they sent `application/octet-stream`.
- `ssqch diff` reads a URL the same percent-encoded or not (`#كتابة` and `#%D9%83...`, `café.png`
  and `caf%C3%A9.png`), as browsers do. ASCII that means something in a URL (`%2F`) still counts.
- `ssqch docs "<heading>"` answers with a trailhead's section when that's the heading's own page,
  rather than with a page that only mentions the words (`ssqch docs "From jekyll-seo-tag"`).

### Added

- `ssqch patrol [DIR]` checks a build for what agents and crawlers read, in any generator's
  output: the posted signs (`robots.txt`, a sitemap, `llms.txt`, a real `404.html`), each page's
  shape (one `<h1>`, its content in `<main>` or `<article>` and before the navigation, a
  description), and each page's Markdown copy (there when it's linked, saying what its page says,
  under the length an agent's fetch reads, its code fences closed, its links whole, and the site's
  own files it links there). Each warning
  has a code (`ssqch docs "what patrol checks"`), `--format json` gives them with every file, and
  it exits with 0 when it found nothing, 1 when it warned and 2 on an error. On the ReverentGeek
  blog, its first real site, it found two links in the hand-written `llms.txt` to pages that
  aren't there.
- `robotsPlugin()` from `ssqch/robots` writes `robots.txt`: the paths no crawler reads
  (`disallow`), the sitemap's address from `sitemapPlugin()`, and what AI crawlers may do by what
  they're for (`ai: { training, search, fetch }`), from one table of their names, each from its
  company's documentation. A docs page, "Posted signs", lists them.
- The starters are ready for agents: `sitemapPlugin()`, `robotsPlugin()` and `llmsPlugin()` are on
  (with the site's `url` in `src/_data/site.json`), and the layouts link each page's canonical
  address, its Markdown copy and `llms.txt` (`rel="describedby"`). The docs starter's pages have
  "View as Markdown" and a "Copy as Markdown" button, and the blog starter's home page an `<h1>`.
  Their `AGENTS.md` names `ssqch patrol`.
- `ssqch check`, refused with ssqch's word, names `ssqch patrol` too.
- A plugin can add to ssqch's Markdown: `markdown: { before, after, hooks }` (the page's Markdown
  before ssqch's reads it, the HTML after, and render hooks and containers as functions, which a
  site's own template of the same name replaces), and `defaults: { markdown }`, options for any
  key the site's own `markdown` doesn't set. Each step gets the page and the engine's tools
  (`markdown()`, `renderHook()`, `hasHook()`). A new docs page, "Writing a plugin", has a worked
  example.
- `fromVitepress()` from `ssqch/from-vitepress` is VitePress's Markdown as a plugin of that kind:
  the same steps, hooks and defaults as `markdown: { dialect: "vitepress" }`, which it replaces
  (the vuejs.org port builds byte for byte the same with either). `ssqch scout` drafts it.
- `fromMkdocs()` from `ssqch/from-mkdocs` is MkDocs' Markdown as one plugin (Python-Markdown's
  reading, admonitions, tabs, toc's ids and `.md` links from the page, each a default under the
  site's own `markdown`), and with `templates: true` what `mkdocsTemplates` gives an MkDocs
  theme's templates. The httpx docs, with Material's own templates, build byte for byte the same
  with it as with those options and `mkdocsTemplates` written out. `ssqch scout` drafts it.
- `fromJekyll()` from `ssqch/from-jekyll` is what a Jekyll site's templates and Markdown expect,
  as one plugin: Jekyll's `page` and `site` in templates (what `jekyllTemplates` did), and
  kramdown's habits as defaults under the site's own `markdown` (`markdown="1"`, its heading
  ids, smart quotes, no bare-URL links). www.ruby-lang.org's port (7,647 pages) builds the same
  with it as with those options written out, and the `jekyll-guides` example uses it with its
  output unchanged. `ssqch scout` drafts it.
- `fromHugo()` from `ssqch/from-hugo` reads Hugo's shortcodes as containers, as
  `markdown: { shortcodes: "hugo" }` does, as a default under the site's own `markdown`.
  `ssqch scout` drafts it.
- `ssqch serve` and `ssqch serve --built` answer a request for a page with its Markdown copy
  when the request asks for `text/markdown` by name, at a q-value at least HTML's, as Claude Code,
  Cursor and OpenCode do: `text/markdown; charset=utf-8`, with `Vary: Accept` on both of a page's
  answers. A browser's request (and curl's `*/*`) gets the page. A new docs page, "Serving
  Markdown to agents", has the same for Cloudflare (sitesquatch.dev's own Worker), Netlify (an
  edge function) and Vercel (Routing Middleware), ready to paste, and what GitHub Pages does
  instead.
- `llmsPlugin()`: `details` (Markdown after the description: what a model should know first),
  `sort` (the pages' order), and the template function `markdownCopy(page.url)`, the URL of a
  page's copy, or an empty string when it has none.

### Changed

- Options' descriptions say what each does first, and another generator's name for it last
  (`urls`, `jinja`, `layoutAliases`, `breaks`, `figures`, `sassPlugin({ charset })`). The Markdown
  page says why ssqch keeps other generators' heading id styles: an id is part of a URL others
  link to.
- The docs pages have display titles, with their plain words after the theme: "Gear up:
  install", "The gear shed: built-in plugins", "Getting spotted: SEO tags", "Following the tracks:
  where a value comes from", "Has the stump moved? Comparing two builds", "Out of the woods:
  deploying" and "Uncharted territory: known gaps". `ssqch docs` finds each by either, and names
  it by the plain words (`ssqch docs "SEO tags"`). The first group of the docs is "Base camp", and
  sitesquatch.dev's changelog is the "Trail log".
- When builds made the same way differ, the report starts its last line with "The eyewitness
  accounts differ:" (`ssqch diff` with three builds, and `ssqch baseline`).
- `rssDate` and `rssLastUpdatedDate` (the Eleventy RSS plugin's first names, with `rssPlugin()`)
  are aliases: they work as before, and say ssqch's names once (`dateToRfc3339`,
  `getNewestCollectionItemDate`).
- jekyll-seo-tag's include moved from "SEO tags" to the Jekyll trailhead.
- `llmsPlugin()` knows nothing of VitePress: `<script>` and `<style>` blocks are left out of every
  copy (a VitePress page's `<script setup>` among them), and so are pictures with `alt=""`.

## 0.12.0 - 2026-11-21

### Added

- `markdown: { shortcodes: "hugo" }` reads a Hugo shortcode inside a line of text too, through
  the same container template as one on a line of its own: `Added in {{< new-in 0.148 />}}`,
  `[About]({{< ref "about" >}})` and `{{% kbd %}}Ctrl{{% /kbd %}}` render
  `_includes/containers/<name>.*` in place, with `container.inline` true and what's between a
  pair's tags as `container.content`. In a heading, the call leaves the id alone. A call with no
  template is left as written, as before. The gohugo.io move had calls like these in 65 files and
  no way to give them a template, and `ssqch scout` drafts one for each of the site's own.
- With `admonitions: "mkdocs"` and `tabs: "mkdocs"`, a title is inline Markdown, as
  Python-Markdown reads it: `=== "\`base.html\`"` labels its tab with `<code>`, and
  `??? tip "Read [the guide]"` links with the page's reference definition. Before, a title was
  plain text (27 of Material for MkDocs' pages have one with code or a link).

- `urls: "html"` builds a page without a permalink as `/guide/intro.html` instead of
  `/guide/intro/`, as VitePress does without `cleanUrls` (and Hugo with `uglyURLs`); an index
  page is still its folder. vuejs.org's move set a global permalink for it. `uglyURLs` and
  `cleanUrls` in the config say what ssqch calls it.
- `markdown: { autolinks: "email" }` links URLs and email addresses but not bare domains, as
  VitePress's markdown-it does (`fuzzy` made `Dev.to` a link on one of vuejs.org's pages).
- `markdown: { containers: "markdown-it" }` closes a container at a `:::` indented under the
  list it ends, as markdown-it-container does: Prettier writes them that way, and 20 of
  vuejs.org's pages failed on one.
- `markdown: { preprocess: (source, data) => source }` changes a page's Markdown before ssqch
  reads it (Vue's `<script setup>` blocks out, say). The vuejs.org move used an engine for it.
- `_includes/hooks/table.*` writes a Markdown table, with its rows as `table.content`:
  VitePress's `<table tabindex="0">`.
- `sitemapPlugin({ format: "vitepress" })` writes the sitemap VitePress does, byte for byte.
- While serving, `beforeBuild` and `afterBuild` get `changed`, the files whose change started the
  build, so a hook can skip work an edit doesn't touch: vuejs.org's Vite build of its components
  took a rebuild from 343 ms to 867 ms when only Markdown had changed.

- Components as HTML tags: a PascalCase tag in a page or a layout (`<Badge type="tip" />`,
  `<VueSchoolLink href="...">Watch</VueSchoolLink>`) renders `_includes/components/<Name>.*` in
  its place, with `component.props` (Vue's `:bound` attributes read against the page's data),
  `component.content` and `component.attrs`. One with no template is a warning that names its
  pages. VitePress, Astro and MDX pages use components this way: the vuejs.org move rebuilt its
  two presentational ones with 51 lines of a transform.

- `markdown: { dialect: "vitepress" }` reads and writes Markdown as VitePress does: Vue's
  `<script>` and `<style>` blocks and `<ClientOnly>` left out, `-vue` fences, and VitePress's
  markup as built-in render hooks and containers that a site's own templates replace (heading
  anchors, `.html` links and external ones in a new tab, code blocks with the copy button and
  language label, tables, `tip`, `info`, `warning`, `danger`, `details`, `raw` and `code-group`),
  `[[toc]]` in any case, and VitePress's heading ids (`headingIds: "vitepress"`, which works on
  its own too). On vuejs.org it replaces three hooks, six container templates, a preprocess
  engine and about 80 lines of filters.

- `ssqch scout` reads VitePress sites in depth, and drafts their config: `srcDir` and
  `srcExclude` (so it counts the pages VitePress builds: vuejs.org's run counted every `.md` in
  the repository), `cleanUrls`, the sitemap, `head`, markdown-it plugins, and what the pages use,
  each with what ssqch does for it (Vue's `<script setup>`, containers, Prettier's indented `:::`,
  each component by name with its `.vue` file and whether it has state, the front matter the
  theme reads, data loaders named like ssqch's data, dynamic routes). The draft turns on
  `dialect: "vitepress"`, `urls: "html"`, `ignore` for the loaders, `public/` and the sitemap, and
  a component counts as done once it has a template; the reference build uses the site's package
  manager (`pnpm run build`). On vuejs.org, 57 to-dos became 44 with the draft written, and the
  draft built the site first time. A trailhead of its own: `ssqch docs --from vitepress`.

- `llmsPlugin()` from `ssqch/llms` writes the site for language models, as llmstxt.org describes
  it: `/llms.txt` lists the pages that came from Markdown with links to their Markdown, each gets
  a Markdown copy beside its URL (`/guide/intro.md`), and `/llms-full.txt` has them all. A hidden
  link to the copy in each page is opt-in (`hint: true`). vitepress-plugin-llms wrote 96 files
  that the vuejs.org move left out.

- `ssqch diff <before> <after> --text` says how much of each page's article text matches, word
  by word: the number for a move that can't be byte for byte (vuejs.org's: 99.9% of 125,249
  words, 99 of 109 pages identical, which the move measured with a script of its own).
- `ssqch baseline` says, for a site that builds with Vite, that the copies' asset names and Vue's
  scope ids aren't a build in the site's own folder's.

- `ssqch diff` names the groups a move from a component framework always has (the old
  generator's client app, Shiki's inline colors where ssqch writes classes) as expected in a move,
  and its JSON gives such a group `known`.

- `vuePlugin()` from `ssqch/vue` renders the Vue components a site's pages use at build time,
  with the site's own Vite, @vitejs/plugin-vue and Vue: the ones a page's `<script setup>`
  imports and the ones the config names for every page, with bindings read as Vue reads them
  (VitePress's data loaders, a dynamic route's `params`, `useData()`), and with `hydrate`, as
  islands in the browser. A component inside another's slot renders (a layout component that
  holds the page), Vue renders with its production build in a production build, the fonts and
  images the styles point at are copied, and with pnpm, vite is found beside vitepress. On
  vuejs.org, scout's draft and one data file build every page with
  its components (the move wrote 241 lines for that), and the demos run in the browser again.
  Scout drafts it for a VitePress site, and lists the site's data loaders in `ignore` by their
  paths, so the move's own `.data.js` files stay ssqch's.

- `ssqch scout` counts a VitePress to-do as done when the site's templates do it (the layout reads
  the front matter the theme did, has the `<head>`, renders the theme; a heading hook; a dynamic
  route's data file), and drafts `llmsPlugin()` for a site with vitepress-plugin-llms. On the
  vuejs.org rerun's finished port, "what's left" went from 17 (11 of them done) to 8.
- `dialect: "vitepress"` writes a page's raw HTML as Vue's compiler does: a self-closing element
  (`<sup class="vt-badge" />`) gets its end tag, as a browser would leave it open (32 of
  vuejs.org's pages), and `v-pre` and event listeners (`@click`) are left out.
- The VitePress trailhead has the rest as recipes: keeping the site's own theme, rendered by
  `vuePlugin()` around each page (a wrapper component and a layout); Vue in a page's HTML; and
  the known gaps.

### Fixed

- A Hugo shortcode shown with `/* */` (`{{</* note */>}}`) on a line of its own was read as a
  container named `/`; it prints `{{< note >}}`, as in Hugo.
- `ssqch scout`'s list for an Eleventy site shrinks as the move goes. A filter, collection or
  transform the site's `ssqch.config.js` defines under the same name is done, and so is a plugin
  or library the config does (`rssPlugin()`, `engines: { md }`) or imports as it is; the config's
  own imports of Eleventy's packages aren't to-dos any more. The a11yproject.com move listed 29
  to-dos before and 37 when its output was identical, with none done; now it's 6, with 23 done.
  The text says `ssqch.config.js has ...` (it said `sets`), and JSON's `done[].option` names what
  in the config did it (`filters.slugify`, `ssqch/rss`, `import "markdown-it"`).
- `ssqch scout`'s reference build for Eleventy is the site's: the config's output folder
  (`--from dist`, not `_site`), a script that runs Eleventy under any name (not only `build`),
  with a tool beside it run after it (`eleventy & gulp` becomes `eleventy && gulp`), a gulpfile
  no script runs added, and the Node a site pins (`.nvmrc`, `.node-version`, `engines`) named
  when it's older than ssqch's.
- `ignore` keeps a data file beside the templates out too (`ignore: ["**/*.data.ts"]`).
  VitePress names its data loaders the way ssqch names a folder's data (`api/api.data.ts`), and
  the vuejs.org move's first build failed on one with an error about markdown-it, which it had
  to rename to get past. A data file that fails to load now says ssqch read it by its name.
- Front matter `page` (VitePress's `page: true`, on 9 of vuejs.org's pages) is warned about
  (`foreign-key`): ssqch's own `page` replaced it without a word.
- `ssqch diff` takes Vite's and Rollup's base64url hashes for fingerprints
  (`style.Bfpn8qS8.css`, `index-D_xVD091.js`), and leaves out Vue's scoped-style attributes
  (`data-v-ba3e0d0a`), its server renderer's fragment markers (`<!--[-->`) and Astro's
  `data-astro-cid-*`. On vuejs.org, the 20 reference builds looked like 111 varying pages, and
  the first diff had 172 groups of these, until two `--ignore` patterns.
- `ssqch baseline` with 20 builds or more no longer suggests `--runs 20` when every build has its
  own version of a file; it says more builds won't find a common one.
- The same error on several pages is one line, with how many more pages have it: one unknown
  Jinja test in a layout printed 86 times.
- `ssqch scout` rewrote every JSON and YAML file in an Eleventy project as data, its own saved
  reports included; only data in the input folder is. It no longer prints Node's
  `MODULE_TYPELESS_PACKAGE_JSON` warning when it loads a site's config, as `ssqch build` doesn't.
- A heading's `header-anchor` link (VitePress's, markdown-it-anchor's) isn't part of its text in
  `page.headings`: VitePress's zero-width space ended up in every heading's text, and in a
  `<title>` made from it.
- `ssqch diff --text` reads a `<` or `>` inside a quoted attribute as part of it, not as a tag's end
  (one of vuejs.org's pages scored 24% though its text matched).
- `ssqch diff` shows a long changed line around where it differs (`(from character 181,203)`),
  not from its start: a minified stylesheet's two versions showed as identical excerpts.
- `ssqch baseline` doesn't name a build "most like the others" when every build has its own
  version of every file that varies.
- `vuePlugin()`'s `useRoute()` for a dynamic route's page is the page's own path
  (`partners/vehikl.md`), as in VitePress, not its file's (`[partnerId].md`).

## 0.11.0 - 2026-11-20

### Breaking

- `ssqch import <generator> [--write]` is now `ssqch scout [dir]`, with no alias: a report of
  what moving a site takes that's safe to run any time, before and during a move. It finds the
  generator from its files (`--from` chooses), names the reference build for `ssqch baseline`
  and what it needs, and lists what the site uses with file and line, ssqch's way to do each or
  "not in ssqch yet"; run again, it shows what's left. It changes nothing unless asked:
  `--write-draft` writes the new files (the config draft, directory data, includes, hooks) and
  never overwrites one, and `--patch <file>` writes the mechanical edits as a patch to read and
  `git apply`. `--format json` prints the report as data. What `import --write` did is
  `ssqch scout --write-draft --patch move.patch && git apply move.patch`. Besides Eleventy,
  Jekyll and Zola it reads Hugo sites (shortcodes and their calls, sections, render hooks, Go
  templates, Hugo Pipes) and MkDocs sites (the nav, theme, plugins and Markdown extensions, and
  the MkDocs syntax pages use), from the fresh moves of gohugo.io and Material for MkDocs' docs.
  `ssqch capabilities` lists them under "Scout reads" (`importers` in its JSON).
- `.jinja` and `.j2` templates read as Jinja reads them, so a theme written for Jinja (Material
  for MkDocs) prints what it printed there (from the fresh httpx move, where these four cost 45
  minutes): each template loses one newline at its end (Jinja's `keep_trailing_newline=False`;
  0.7 kept it), so an include adds no blank line and a page's output has no final newline, and
  `tojson` writes a dict's keys sorted. A site that wants the blank line back adds an empty line
  at the end of the template. In both flavors, `"\u003c"`, `"\x3c"` and `"\U0001F332"` in a
  string are the characters they name (they were `u003c`), and `in` searches a safe string's
  text (`"<h1" in content` was always false).

### Added

- `mkdocsTemplates: true`: templates see what MkDocs gives a theme's (`config`, with the theme's
  `mkdocs_theme.yml` under it, `nav` with the page active, MkDocs' `page` with `content` and
  `toc`, `base_url`, and the page-relative `url` and `script_tag` filters), each Markdown page
  renders with the theme's `main.html`, its `404.html` makes `/404.html`, and Jinja doesn't
  escape. Material for MkDocs' templates, copied from its package unchanged, built the httpx
  docs with MkDocs' nav, table of contents, header and footer byte for byte; each fresh MkDocs
  move had written this context itself, the httpx one in about 220 lines. `ssqch scout` drafts it for
  an MkDocs site with a theme.
- `jinja: { autoescape: false }` prints `.jinja` values as they are, as MkDocs' Jinja does.
- `markdown: { dialect: "python-markdown" }`: raw HTML blocks run to their closing tag, lists
  nest at four spaces, a line keeps its one space at the end, and the HTML is Python-Markdown's
  (`"` in text, `<hr />`, `<br />`, `<img alt src />`, a tight item's nested list after its
  text). `headingIds: "python-markdown"` gives a repeated heading toc's `_1`. With both, the
  httpx docs' pages matched MkDocs' but for highlighted code and the pages Python writes.
- `this.page` and `this.data` in a config filter written as a `function`: the page being
  rendered and its data, in every template language, in a layout and an async filter too (four
  fresh moves wanted them; MkDocs' `url` filter is relative to the page). And `safe(html)` from
  `ssqch`, which every template language prints as it is.
- `ssqch scout` loads a move's `ssqch.config.js`, so an `[option]` it sets already is done: off
  the list, counted in the summary (`3 done already`), and in `done` and `summary.done` in its
  JSON, with `configError` when the config doesn't load. In the httpx move, "what's left" listed
  the same six items before, halfway and after.
- `ssqch scout` on MkDocs sites, from the fresh httpx move: it finds `search` when `plugins`
  isn't set (MkDocs turns it on), mkautodoc's and mkdocstrings' `::: package.name` blocks (the
  draft sets `markdown: { containers: false }`, since `:::` starts ssqch's containers),
  `theme.custom_dir` (the draft's includes folder), the `404.html` and `sitemap.xml.gz` MkDocs
  writes, and the Python environment the reference build needs (and a `.venv`'s `mkdocs`). The
  draft copies files with no extension (`CNAME`), and its `linksPlugin({ fail: false })` warns
  about broken links, as MkDocs and Hugo do. codehilite is no longer called the same as
  `highlight: { classes: "pygments" }`, and the draft writes its wrapper (or
  pymdownx.highlight's) as a fence hook. `--compare` builds with the clock baseline pins
  (`SOURCE_DATE_EPOCH`), and lists the files that differ (`compare.files`).
- `passthrough`: a file given a folder (`{ "docs/CNAME": "." }`, a `to` ending in `/`, or a
  folder that's there) goes into it by its own name. It was an EISDIR error.
- Other generators' Markdown, read as it's written, so a site's pages move unchanged (from the
  fresh MkDocs and Hugo moves, whose agents wrote 624 and 674 lines to do it):
  `markdown: { admonitions: "mkdocs" }` writes `!!! note "Title"` and `??? note` as
  Python-Markdown's admonition and pymdownx.details do, `tabs: "mkdocs"` writes `=== "Tab"` as
  pymdownx.tabbed's alternate style, `shortcodes: "hugo"` reads a Hugo shortcode on a line of
  its own as a container (`_includes/containers/<name>.*`), and `sourceLinks: true` (or
  `"relative"`, as MkDocs writes them) sends links to `.md` files to the page built from them,
  and reads images and other relative URLs from the Markdown file's folder.
  `headingIds: "python-markdown"` gives MkDocs' ids, and `highlight: { classes: "pygments" }`
  (or `"chroma"`) Pygments' class names, which MkDocs' and Hugo's themes style.
- A Hugo trailhead (`ssqch docs --from hugo`), from the fresh gohugo.io move.
- `ssqch scout`'s report says how big the move is first (how many to-dos ssqch does, an option
  does, aren't in ssqch yet, or are the site's own code), marks each line, and ranks them by the
  files they touch; in JSON each has a stable `code`, its `status`, its counts, the option that
  does it and an `ssqch docs` query. `--compare` builds the site, compares it with the
  `ssqch baseline` reference and lists the biggest groups of differences. Its Hugo and MkDocs
  drafts turn on the options above, write MkDocs' nav as `_data/nav.yml`, `base` from the
  site's URL and its redirects, and a container template to port for each Hugo shortcode; and it
  lists what Docusaurus, Astro, VitePress and Hexo sites use. A fresh clone of Material for
  MkDocs' docs builds every page from scout's draft with no page changed.
- Material for MkDocs' blog dates, `date: { created, updated }`: the page's date is `created`.
- `ssqch docs "<a heading>"` finds headings in the trailheads too (`"moving with identical
  output first"`), which other answers and `ssqch scout` point at.
- A site can replace ssqch's Markdown once: `engines: { md }` renders every `.md` file, and every
  `md` in a `render` chain, with the site's own library, after the `markdownEngine` as before. A
  markdown-it instance works as it is (its `render(source, env)` gets the page's data as `env`,
  as Eleventy's `setLibrary("md", ...)` gave it). Keeping a site's markdown-it took an engine of
  its own and `render` in every folder's data, which reached the folder's `.njk` pages too:
  v8.dev changed nine content files for it. The `markdown` filter stays ssqch's Markdown, and
  `ssqch scout` says how to carry `setLibrary("md", md)` over.
- `cache: true` on a site's engine (`engines: { md: { render, cache: true } }`) keeps the page
  bodies it renders by their source, so a page whose text didn't change isn't rendered again in
  `ssqch serve`'s next build. Layouts and render hooks render each time. It holds the last two
  builds, in memory, and is for an engine whose output depends on the source alone. v8.dev's
  serve rebuild went from 1.8 s to 0.28 s with a cache like it in its config.

- Three of markdown-it's habits as `markdown` options, each writing the bytes markdown-it 13
  writes: `breaks: true` (a single newline in a paragraph is a `<br>`; 374 on a11yproject.com),
  `autolinks: "fuzzy"` (bare domains and email addresses become links, as `linkify` makes them)
  and `figures: true` (an image alone in a paragraph is a `<figure>` with its alt text as the
  `<figcaption>`, as markdown-it-implicit-figures makes it; 74 v8.dev pages). `ssqch
  scout` carries markdown-it's `breaks`, `linkify` and `typographer` and the implicit-figures
  plugin into the draft's `markdown`.
- `markdown: { highlight: { classes } }` names highlighted tokens as another highlighter does,
  so a site keeps its theme's CSS. `classes: "prism"` writes Prism's names (`token keyword`),
  `<pre class="language-js">` and marked lines as `<mark class="highlight-line
  highlight-line-active">`, as Eleventy's syntax-highlight plugin does; an object names some
  kinds (`{ keyword: "tok-keyword" }`, lit.dev's CodeMirror theme). `/highlight.css` uses the
  same names. `ssqch scout` suggests it for the syntax-highlight plugin.
- `ssqch scout` adds the packages that came with `@11ty/eleventy` to `package.json`
  when the site's own code imports them without listing them (`slugify` in a config,
  `browser-sync` in a gulpfile), at the version installed; removing Eleventy used to remove them
  too. It lists the filters and shortcodes the templates use that nothing defines, with how many
  templates use each and the first place, says what Eleventy's and its plugins' become, and ports
  Eleventy's `log` and collection-item filters into the draft. On a11yproject.com it names every
  filter that move found by hand.
- `ssqch scout` follows the config into the site's own modules (a `registerSiteFilters`
  in `lib/`, a plugin of the site's own) and lists what each adds with its file and line, copying
  the self-contained filters into the draft; on the ReverentGeek blog's last Eleventy commit that's
  8 filters, 2 collections and a transform the list didn't have. Data files and other modules that
  use eleventy-img or eleventy-fetch are listed with what replaces them, and a plugin imported
  beside named imports (`import pluginRSS, { dateToRfc3339 } from ...`) is recognized.
- `ssqch scout`'s draft sets the Markdown defaults where Eleventy's Markdown wrote other
  markup, each with a comment: `headingIds: false` without markdown-it-anchor (380 headings on the
  ReverentGeek blog had ids they didn't have before) and `indentedCode: false` for Eleventy 3.
- `minifyPlugin({ css: true, xml: true, json: true })` also compresses each page's `<style>`
  elements (with ssqch's Sass, as html-minifier's `minifyCSS` does; lit.dev inlines 30 to 60 KB a
  page), feeds and sitemaps, and JSON files and manifests. All three are off by default.
  `minifyCss(css)`, from `ssqch/minify`, compresses CSS text for a filter of your own.
- A `code.*` render hook writes inline code spans, given `code.code`: a site from GitHub Pages
  keeps Rouge's `class="language-plaintext highlighter-rouge"` (opensource.guide).
- `ssqch baseline "<command>"` builds the site with its old generator three times, each in a fresh
  copy (the files git would commit, or `--commit <rev>`) with every file's time set to the
  commit's, `TZ=UTC` and `SOURCE_DATE_EPOCH` (and Jekyll's `time:`), into
  `.cache/ssqch/baseline/ref-1` to `-3`, and compares the builds, so
  what changes by itself is known before ssqch's build is compared with them. `--from` is the
  folder the command writes (`_site`), `--runs` and `--to` the builds and their names. The site's
  installs are linked into each copy (`node_modules`, Bundler's `.bundle` and its `BUNDLE_PATH`,
  `vendor/bundle`, `.venv`), and `--link` adds others. Every move wrote a script of its own for
  this (v8.dev's `parity.sh`, lit.dev's `stability.py`). opensource.guide's three Jekyll builds
  take 37 s and vary on 380 files, one group: the build's time.
- `ssqch diff` groups the same change on more than one file: it's listed once, the most files
  first, with how many files have it, and each file is listed after the groups with what's left.
  A group's tags can differ in their attribute values from file to file, and a run of three
  changed lines or more joins a group with the same tags. `--format json` has `groups` (each with
  `files`, `urls`, `same`, `match`, `kind` and `hunk`) and each changed file's `groups`;
  A change that's only dates groups by the form of the dates that changed. `--ungrouped` lists each file with
  all its changes. `ssqch diff a b c` groups what varies the same way on several files (a build's
  time on every page) too. opensource.guide's 172 changed
  pages are 12 groups, one of them on 102 pages; every move found its biggest group by hand.
- `layoutAliases: { post: "layouts/post.njk" }` gives a layout another name, as Eleventy's
  `addLayoutAlias` did; a page's `layout` stays the name it gave. Without it, a moved site's
  `layout: post` quietly found `_includes/post.njk`, a partial (a11yproject.com).
  `ssqch scout` writes it, and carries `.eleventyignore` into `ignore`, lists
  `dataTemplateEngine`, and leaves `eleventy.generator` as it is for Eleventy 1, which printed
  nothing for it.
- `ssqch diff --exclude <glob>` leaves matching files out (repeatable, after `--only`): the blog's
  comparison with its Eleventy build needed nine `--only`s to leave out its images.

- `pagesTree(collections.all, { root: "Feature" })` (or `pagesTree(pages, "Feature")`) is the
  tree below one key, as eleventy-navigation's `eleventyNavigation: "Feature"` was; `nav.url`
  replaces a page's URL, any other `nav` key (`excerpt`) is copied onto its entry, and the title
  falls back to `nav.key`.
- `getPreviousCollectionItem` and `getNextCollectionItem`, Eleventy's filters, work (and say once
  that ssqch's is `navPager(collection, page.url)`), so `ssqch scout` no longer ports
  them into the draft.
- `ssqch docs <page>` answers with the page a file name names (`ssqch docs comparing-builds`,
  `ssqch docs /docs/comparing-builds/`), and a trailhead's as `--from` does (`ssqch docs
  from-eleventy`), where it searched for the words.
- `ssqch baseline --patch <file>` applies a patch to each copy before it's built, for a commit
  that needs a fix to build at all.
- `ssqch baseline` and `ssqch diff a b c` name the build most like the others (the most common
  version of the most files that vary), and `baseline`'s `Next:` compares with it; a version
  more than four builds share is a count (`34 of 50 builds (ref-1, ref-2, ref-4, ...) agree`).
  `--format json` has it as `typical`.
- `markdown(text, "inline")` in config code, as templates call it, where it failed with
  `unknown option "0"`.

- `ssqch scout` reads Jekyll sites: a first `ssqch.config.js` from `_config.yml` (Liquid for pages,
  kramdown's Markdown options, `exclude`, the files Jekyll copies, `site`, the `defaults` for every
  page, the plugins it knows, and `jekyllTemplates`), directory data for `_posts` and each
  collection with their tags and permalinks, and `{% seo %}` as an include it writes; it edits no
  other template, and lists the rest with file and line. opensource.guide goes from a fresh
  checkout to a full build with it.
- `markdown: { htmlMarkdown: "kramdown" }` reads kramdown's Markdown inside HTML: an element with
  `markdown="1"` (or `"block"`, `"span"`) has its content rendered, and kramdown's HTML rules hold
  around it. opensource.guide's 3,791 such elements come out as Jekyll wrote them.
- `headingIds: "kramdown"` (kramdown's GFM ids, emoji dropped, and its ASCII ids for headings
  inside `markdown="1"` HTML) and `headingIds: "markdown-it-anchor"` (that plugin's default,
  percent-encoded). `ssqch scout` writes the second for a site with markdown-it-anchor.
- `trimAfterFrontMatter: true` starts a template's body at its first line with text, as Jekyll
  does.
- `sassPlugin({ charset: false })` leaves out the byte order mark (or `@charset`) that CSS with a
  character outside ASCII starts with, as Dart Sass's `--no-charset` does.
- Jekyll's `xml_escape` (`&apos;`), `normalize_whitespace` and `sort` of a hash (into `[key, value]`
  pairs) write what Jekyll's do.
- `rssPlugin()` has the Eleventy RSS plugin's first names too: `rssDate` and `rssLastUpdatedDate`.
- `slugify(text, { ascii: true, stripTags: true })`: accents off and symbols spelled out, as the
  slugify package does (`Thomas Sjögren` is `thomas-sjogren`), and HTML tags left out first.
- `toc(html)` reads the headings in HTML, for headings a layout adds (`toc(content)` in an outer
  layout).
- `ssqch baseline` writes `ref-common` beside its builds when they vary: each file's most common
  version, which its `Next:` compares with, and it says which files have none yet.
- `ssqch diff` calls out a changed canonical link or refresh redirect on a page, and a feed's
  entries that went or came, by their id.
- `ssqch scout` lists what changes the output before the first diff (a Date printed as
  it is, date code that reads the machine's time zone, `pagination` over `collections`,
  templates in a passed-through folder, `&` beside `ssqch build` in a script, a second build tool
  with ssqch's way for each part), unwraps `{{ '/x/' | url }}` in data files when the site had
  `dataTemplateEngine`, reads `ignores.add()`, and lists a passthrough entry once.
- `sitemapPlugin()` without a `url` (or with `""`) writes paths from the root, as jekyll-sitemap
  does, and warns on each build.
- The SEO docs have an include that writes jekyll-seo-tag's tags.

- `ssqch scout` writes more of what Jekyll's plugins wrote, so the first build matches:
  the SEO include has jekyll-seo-tag's generator tag (Jekyll's version, from `Gemfile.lock`),
  article tags for dated pages, `twitter:site`, `article:publisher` and its JSON-LD;
  jekyll-redirect-from's page for each old URL (a redirect hook); and Rouge's classes on inline
  code for a GitHub Pages site (a code hook). A file with front matter in any extension (`.js`,
  `.xml`, `.txt`) gets an engine and a permalink that keeps its name, and a collection's file
  without front matter is copied as Jekyll copied it. opensource.guide's import matches Jekyll's
  build on 247 of 404 pages, up from 1.
- `ssqch diff` says which heading a page's change is under (`@ under #its-id`), and the JSON has it
  as each hunk's `at`.

- `markdown: { encodeUrls: false }` writes link and image URLs as the page has them,
  HTML-escaped only, as kramdown does, where ssqch percent-encodes them (`#كتابة` as
  `#%D9%83...`); `ssqch scout` turns it on. Browsers go to the same place either way.

- Jekyll's `{% highlight lang %}` (in Jekyll's `<figure>`, with ssqch's highlighter), `{% link path %}`
  and `{% post_url name %}` in Liquid; a path no page has is an error that names it.
- `ssqch scout` lists each `_plugins/*.rb` with what it registers (filters, tags,
  generators, hooks) and ssqch's way to do each, writes directory data for every `_posts` folder
  (`en/news/_posts`, its folders as the first categories), renames a `.rss` or `.xml` layout to
  `.liquid` so it runs Liquid. The Jekyll trailhead has "Porting a site's own plugins".
- `jekyllTemplates: true` gives templates Jekyll's `page` (front matter too: `page.title`, with
  `page.path` and `page.categories`) and `site` (`site.posts`, newest first, each collection,
  `pages`, `categories`, `tags`, `data`, `time`), with items in Jekyll's shape (`post.title`,
  `post.content`, `post.excerpt`), in every template language. A Jekyll site's layouts and
  includes run as written: www.ruby-lang.org imports with 17 edits where it took 1,056.

### Changed

- `ssqch scout` leaves Eleventy's front matter keys as they are (`eleventyComputed`,
  `eleventyExcludeFromCollections`, `templateEngineOverride` work in ssqch), where it renamed them in
  every page, and lists `eleventyNavigation` pages instead of renaming the key to `nav`. The
  importers now list what needs doing and make only edits that are mechanical and clearly right.
- Liquid's `truncate` counts characters and `truncatewords` splits at any whitespace and adds
  the ellipsis from `n` words, as Ruby's Liquid 4 (Jekyll's) does; 0.7 counted bytes, so a
  Cyrillic or CJK text under the limit got a `...`. `truncatewords`' default is 15, as in Ruby.
- A front matter key written twice is the last one, with a warning, as in Jekyll, where it was an
  error.
- A link's or image's hook gets no `title` (null) when it has none, where it got `""`, which
  Liquid counts as true.
- `ssqch scout`, `ssqch diff` and `ssqch baseline` list only the global options that do
  something for them in `--help` (all are still accepted).
- ssqch's smart quotes close an open quote where pulldown-cmark opened a second one (a `"`
  between two letters, as in `比如"进展 ISSUE-123"；`).
- A `_site` folder at the top of the input folder (where Jekyll and Eleventy write) is skipped, so
  the old generator's build isn't read as pages while ssqch writes elsewhere.
- With `classes: "prism"`, a fence in a language with no grammar gets Prism's
  `<pre class="language-x">` too.
- The build summary's `render` time includes layouts, which it counted as `write`.
- The `eleventyNavigation` warning is left out when the site defines a filter of that name.
- `pagesTree`: a `parent` no page has is a heading (an entry with that title and no `url`)
  holding its children, where they went to the top of the tree.
- `ssqch diff` leaves out what browsers read the same. Each tag is compared in one form (names
  in lower case, attributes sorted, values decoded and in double quotes, `defer="defer"` as
  `defer`, no `/` before `>`, and `<path/>` as `<path></path>` in an SVG), and so is text (`&#39;`
  and `'`, `&gt;` and `>`). Images named by an id, as `imagePlugin()` and eleventy-img name them
  (`/img/LeC3bj9CzE-256.webp`), are compared by their widths and formats, and more than five of
  them added or removed are one counted line. A feed's escaped or CDATA HTML is compared as HTML,
  XML files say `only dates changed` and `the same lines, in another order`, and a report with
  added or removed files says to build each side into an empty folder. The ReverentGeek blog's
  comparison with its Eleventy build went from 24,659 changed lines on 161 pages to 225 on 14,
  which are the real differences. `--exact` compares bytes, as before. A symbolic link is compared
  by its target, not by the file it points at, and a link that's a file in the other build is a
  change.
- `ssqch/minify` writes the viewport `<meta>`'s numbers as html-minifier-terser does
  (`initial-scale=1.0` is `initial-scale=1`) and takes all its whitespace out: 309 lit.dev pages
  differed from Eleventy's only in that. A site with a decimal there gets other bytes.
- `markdownify` (Jekyll's and Hugo's name for `markdown`) calls the site's own `markdown` filter
  when it has one. It called ssqch's built-in one whatever the config said.

### Fixed

- Jinja and Nunjucks errors named the wrong place: one after an `{% include %}` was the include's
  line 1, and one in a layout (a template another `{% extends %}`) the page's `{% block %}` line.
  Each names its own file and line now, an error in `{{ }}` or an `{% if %}` included: they
  named the last tag before them that had a filter or a call. (Material's `self.announce()` was
  reported at the site's own layout, line 83, from the theme's `base.html:111`.)
- Jinja's `self`: `{{ self.title() }}` renders a block by name, as the page's templates have it.
  Material for MkDocs' `base.html` calls `self.announce()` and `self.outdated()`.
- A `layout` in global data (the config's `data`, `_data/layout.*`) gave no page a layout, though
  `ssqch inspect` said it did. It's every page's that doesn't set one lower down.
- With `markdown: { sourceLinks }`, a theme that had pages of its own (a 404 page) sent every
  relative image to `../../docs/img/...`: the input folder was the common folder of every page's
  source, which a theme's page moved up to the project's root. It's the site's input folder.
- Includes are read once a build, and images (SVG too), fonts and media in them not at all:
  every file of every include folder was read three times for checks on template code. A
  25-page site with Material for MkDocs' 14,376 icons took 614 ms to build; it takes 46 ms.
- `ssqch diff --exact` ignored `--ignore`: `--exact --ignore 'object at 0x[0-9a-f]+'` checks
  every byte but a Python memory address.
- `ssqch baseline` and `ssqch scout` accepted the global options that do nothing for them, and
  did nothing: `baseline --output x` built into `.cache/ssqch/baseline/` all the same. They're
  refused now, and `--output` says to use `--to`.
- `ssqch baseline` couldn't build a Hugo site that bundles JavaScript: Hugo's `js.Build` refused the
  linked `node_modules` ("outside the project"). For a `hugo` command the installs are copied
  (copy-on-write where the file system has it), and `--copy-installs` copies them for any other.
- Front matter dates in Jekyll's documented form (`2009-12-25 10:41:06 +0000`, a space before a
  zone without a colon, a one-digit hour) were refused.
- `ssqch scout` wrote front matter into `_data` files that start with YAML's `---`, and the
  build failed; it copied `_` folders inside a passed-through folder, which Jekyll skips.
- `ssqch baseline` left Jekyll's `site.time` unpinned when the command gave its own `--config`
  (every article varied): the time goes last in that list. It warns when Jekyll's build has GitHub
  Pages' placeholder `github.com/pages/...` URLs.
- `ssqch scout` takes `site.url` from `CNAME` for a GitHub Pages site, says where Jekyll's
  `excerpt` and `sort` differ, and writes what it only named: `redirects.json`, `robots.txt`, Rouge's
  wrapper for code blocks, and whole URLs in the redirect page. opensource.guide's import matches
  Jekyll's build on 306 of 404 pages with no hand edits.
- `sassPlugin()`'s compressed CSS kept a `;` before `}` when a comment followed the last
  declaration (normalize.css's `-webkit-text-size-adjust: 100%; /* 2 */`).
- With `htmlMarkdown: "kramdown"`, an indented code block inside a `markdown="1"` element lost its
  blank lines.
- `ssqch scout` wrote collection permalinks with `//` in front (`//ar/metrics/`): a
  page's `filePathStem` starts with its own `/`. A build now warns about any page whose URL has
  `//` in it.
- `site.articles` (a Jekyll collection) was empty with no word: with `jekyllTemplates` it's there,
  and without it the build warns about `site.<collection>` as it does about `site.posts`.
- Smart quotes: a closing `"` after a letter came out `“` when it closed an outer quote or had no
  partner (`... p5.js Edition“`).
- `ssqch baseline` says when files git doesn't track go into its copies, and `ssqch scout`
  leaves them out of `passthrough`.
Found by fresh moves of a11yproject.com and opensource.guide, run as if for the first time.

- `{{ date.toString() }}` printed `[object Undefined]`, with no warning: a date's own methods work
  in templates, as in Eleventy (in the site's `timeZone`). Every post's JSON-LD had it.
- A site's own filters got a layout's `content` as a SafeString in Nunjucks and Jinja, so one that
  checks `typeof content === "string"` returned nothing (a table of contents, on 70 pages). They
  get text, as in Eleventy; a filter that gives its argument back unchanged still prints HTML.
- `page.headings` (and `toc()`) left a heading's inline code out of its text: `The <code>toc</code>
  filter` was `The filter`.
- `ssqch diff` didn't read JavaScript's `Date.toString()` (`Mon Mar 08 2021 00:00:00 GMT+0000
  ...`) as a date, so 70 pages whose Eleventy build printed dates that way were listed one by one;
  they're a date change, grouped. `--only /posts/pine/` (a folder, as a URL is written) matches
  what's in it, and `--only` that matches no file in either build is an error, not "No
  differences".
- `ssqch scout` listed `eleventy.generator` in files outside Eleventy's input folder (a
  notes file).
- `url`, Eleventy's filter, normalizes its path as Eleventy did: `""` is `.`, `/a//b/../c/` is
  `/a/c/`.
- `sassPlugin()` didn't find a partial with a dot in its name (`@import "logic/variables.paths"`
  for `_variables.paths.scss`), so a whole stylesheet failed to compile.

## 0.10.1 - 2026-11-19

### Added

- `ssqch build --profile` says where a build's time went. After the summary, it lists the
  slowest pages, templates, layouts, template engines, filters (the site's and ssqch's),
  transforms, data files and data functions, collections and hooks, ten of each, with their
  calls and their total time; `--format json` has every one, under `profile` (a list of
  `{ name, calls, ms, async }` for each kind). A call's time includes the calls it makes, and
  `async` marks one whose promise was timed until it settled: calls that ran at once overlap, so
  their total can pass the build's own time. Every move to ssqch found its slow code by wrapping
  functions by hand, because `Time` named a phase and nothing in it.
- A `slow-call` warning names a filter, transform or collection of the site's own that took a
  second or more in one call, with where it came from (`ssqch.config.js`, or the plugin) and the
  first page it was slow on. They run for every page, so a second each is minutes on a big site
  (an HTML minifier as a transform took 5.2 s a page in a migration). It's timed one call at a
  time in every build; data functions and hooks, which run once, aren't.
- A site's own template engine (`engines`) gets a third argument, `{ kind, path }`: what it's
  rendering (`"body"`, `"layout"`, `"hook"` for a Markdown render hook, `"permalink"` or
  `"computed"`) and the file, as `page.inputPath` names it. An engine that only had `source` and
  `data` had to guess, from what was in them. One that takes two arguments works as before.

### Changed

- The image summary counts GIFs and SVGs copied as they are apart from the files it encoded:
  `0 encoded, 35 copied, 4,950 reused`. A clean build of the ReverentGeek blog said `35 encoded`
  every time, which read as a cache that didn't work. The copies are made on Node's thread pool
  too, while pages go on rendering.

### Fixed

- A page's `permalink` and `computed` strings render with the first of ssqch's template languages
  in its chain, then the `markdownEngine`, then Edge, and never with a site's own engine: a page
  sent through a markdown-it engine (`render: mdit`) had its permalink rendered by markdown-it, as
  `<p>/blog/tags/{{ tag | slug }}/</p>`, and a page written at that path. A permalink that still
  has template tags after rendering, or starts with `<p>`, is an error naming it, rather than a
  URL. Tested on several migrations.

### Faster

- A build into an empty output folder (every CI build, and a local one after deleting it) puts
  the image plugin's cached files there with hard links made on Node's thread pool, while pages
  go on rendering, instead of one at a time on the main thread. On macOS a hard link takes about
  0.2 ms, so the ReverentGeek blog's 4,950 cached files took a second: its build into an empty
  folder went from 1.58 s to 0.86 s. A build whose output has them already is as it was.

## 0.10.0 - 2026-11-19

### Breaking

- `ssqch docs` reads the docs pages, not the README: the documentation moved into pages of its
  own (`site/src/docs/` in the repository, `bundled/docs/` in the package), which sitesquatch.dev
  renders and GitHub shows, and the README is a short front page. Every name still answers with
  the same section and the same text, with three differences. A page that was a `###` section of
  the README (Markdown, Built-in plugins, Netlify and the rest) is a `##` section, so it's a topic
  on `ssqch docs`' card. Links in an answer are the pages' relative `.md` links
  (`content-schemas.md`), not the README's `#anchors`. And "Working on SiteSquatch" isn't in the
  docs: it's `CONTRIBUTING.md`. `ssqch docs --from <generator>` names the trailhead's page on
  sitesquatch.dev (`The trailhead (https://sitesquatch.dev/docs/trailheads/from-eleventy/):`), and
  its JSON's `trailhead.file` is `site/src/docs/trailheads/from-eleventy.md`. The dev server's
  message about a linked file nothing wrote ends with `` (`ssqch docs "CSS and JavaScript"`) ``
  where it said to see the README. No site has to change; a script that reads these does.
- `assetsPlugin()` no longer leaves a passthrough copy's plain file beside its fingerprinted one:
  a listed file that's a passthrough copy was copied in, renamed, and then copied in again by the
  passthrough step, so `site.css` sat next to `site.7d041850.css` (and counted against `budgets`
  twice). Only the fingerprinted file is in the output now. HTML that links the plain path is
  rewritten as before; a reference the plugin doesn't rewrite (an `import` inside another
  JavaScript file, a `url()` in CSS, a JSON file) has to use `assetUrl("/assets/site.css")` or
  leave the file out of `files`.

### Changed

- ssqch has a website: [sitesquatch.dev](https://sitesquatch.dev), with the documentation, the
  example sites running live, a changelog written for people, and every docs page as Markdown
  for coding agents (`/llms.txt`). The npm package's `homepage` is the site.
- The example sites run live on sitesquatch.dev, each under its own path
  (`https://sitesquatch.dev/examples/blog-tags/`), instead of a subdomain each. The six that name
  their address (`blog-tags`, `blog-categories`, `docs-sidebar`, `glossary-docs`,
  `versioned-docs`, `islands`) say `https://sitesquatch.dev`. Their frozen outputs in the oracle
  changed with the address, and nothing else.
- Under a `base`, the feed filters put it in front of a URL from the site's root that doesn't
  have it yet: `absoluteUrl(post.url, site.url)` is `https://example.com/repo/posts/pine/`, with
  or without the path in `site.url`, and `htmlToAbsoluteUrls` and `feedHtml` do the same for
  every URL in the HTML. A feed isn't HTML, so the base wasn't added for it, and `absoluteUrl`
  against an address with a path dropped the path for a URL that starts with `/`: every link in
  a feed under a path went to the domain's root. A URL that has the base already (from
  `withBase()`) keeps one. The named exports, called from a site's own code, resolve as
  `new URL(url, address)` does, as before.
- A computed `layout` can depend on the page (`layout: (data) => data.wide ? "wide.html" :
  "post.html"`, or a string with template tags): each page gets the layouts its value names, with
  their front matter below the page's data, and `""` or `false` for none. It was an error since
  0.7.0, because the layout was chosen before `computed` ran; the chain is chosen after it now,
  page by page. Tested on several migrations.
- `dateFallback: "git"` gives a page with no date of its own the date of the last commit that
  changed its file, the same in every checkout. Its date was the file's time, which is when the
  checkout wrote it, so `page.date` and a sitemap's `<lastmod>` changed from one clone to the
  next. `"file"` (the file's time) is the default. Either way, an undated page sorts after the
  dated ones, by path.

### Fixed

- A page that no template language reads (`render: md`, or a plain `.html` page with
  `htmlEngine: false`) no longer gets a `foreign-global` warning for another generator's globals
  in its text: it prints `{{ eleventy.generator }}` as written, so a page about Eleventy isn't
  using it. Its layouts and includes are still checked. Found building sitesquatch.dev's
  trailheads page.
- A page's `computed` values can read `collections`. Pages were expanded before collections were
  built, so a computed value that read them got nothing, and a list built from it came out empty
  without a word. A page whose `computed` mentions `collections` (in a string, or in a function's
  source) now waits for them, as a page paginated over a collection does, and sees them as they
  are without the pages that wait. Tested on several migrations.
- `redirectsPlugin({ netlify: true })` under a `base` writes the base on both URLs of each
  `_redirects` line (`/repo/old/  /repo/posts/pine/  301`). A host matches a line against the
  request's whole path, so the lines without it redirected nothing. The link checker reads a
  `_redirects` line with the base off, as it reads links, and still reads a line without it.
- `ssqch serve` names a changed file outside the site's root from the root
  (`Fresh tracks in ../docs/guide.md`), as it names one inside, instead of by its absolute path.

## 0.9.0 - 2026-11-18

Found moving opensource.guide (Jekyll) and expressjs.com (Astro) to 0.8.0.

### Breaking

- Liquid follows Ruby's Liquid (Jekyll's) where 0.7 followed the Rust liquid crate, each checked
  against Ruby's Liquid 4.0.4. Math filters read text as Ruby does (`"r>" | times: 1` is 0, not
  an error; jekyll-toc depends on it). `split` drops empty strings at the end (`"a,b,,"` is two)
  and splits `" "` at every run of whitespace. A block that only sets variables writes nothing.
  A site that relied on the old output: `"a,b,," | split` has two items now, and the blank lines
  such blocks wrote are gone.
- Pages without a date sort after the dated ones in a collection, in path order, not by their
  files' times. A fresh clone or an edit gives files new times, so a collection's order changed
  with them (opensource.guide, v8.dev). Their `date` is still the file's time. A site that relied
  on the old order: give those pages dates, or sort the collection itself.
- A `computed` value named `page` is an error (`` `page` in computed isn't applied, because `page`
  is ssqch's ``). It was thrown away without a word, since ssqch sets `page` after `computed` runs.
  A site that has one: give it another name (`computed: { meta: ... }`) and use that in templates.
- `headingIds: "github"` (the default) follows github-slugger 2.0.0 character for character, the
  slugger rehype-slug uses (so Astro's, VitePress's and Docusaurus's anchors) and GitHub's anchors
  match. A heading's id changes when it has a combining accent (`e` + U+0301, which stays), an
  emoji's variation selector or a zero-width joiner (which stay), or a superscript or fraction
  (`x²`, `½`, which go). A site linking to such a heading's old id: link to the new one, or give
  the heading its id (`## x² {#x2}`). expressjs.com had 29 pages linking to ids ssqch wrote
  differently.
- `slot` is ssqch's container name (named slots, below), so `_includes/containers/slot.*` is an
  error. A site that has one: rename the container.

### Added

- A warning when a Liquid template reads front matter through `page` (`page.title`, as Jekyll's
  do): it's empty in ssqch, where front matter is at the top level. Once for each name, naming the
  page, including reads in layouts and includes.
- `ssqch diff` with three or more folders lists what varies between builds made the same way:
  each file that isn't the same in all of them, which builds agree, and the lines that differ. A
  reference build that changes by itself was the first hour of both 2026-11-18 studies.
- `timeZone` (`timeZone: "UTC"`): the time zone the site's own JavaScript runs in, for `Date`'s
  local methods and libraries like luxon, so a laptop and CI build the same pages. v8.dev's dates
  differed on 137 pages between EST and UTC. ssqch's own date filters stay UTC.
- `SOURCE_DATE_EPOCH` pins the build's time: `now()`, Liquid's `"now"`, Edge's `new Date()`, and
  the date of every page without one, as Jekyll's `time:` does. A
  reference build that's the same every time took pinning in both 2026-11-18 studies.
- `sitemapPlugin({ alternates })`: a function that returns a page's translations, written as
  `<xhtml:link rel="alternate" hreflang>` under its `<loc>`, as @astrojs/sitemap and Google list
  them. expressjs.com's port wrote its sitemap in an `afterBuild` hook for them.
- A trailhead for Jekyll (`docs/trailheads/from-jekyll.md`, `ssqch docs --from jekyll`): the config,
  `page` and `site`, includes and plugin tags, Ruby Liquid's differences, the plugins, and kramdown,
  from moving opensource.guide.
- `toc` takes `id`, `class`, `sublistClass`, `itemClass` (`{level}` is the heading's level) and
  `linkClass`, so a table of contents can keep another generator's markup and CSS (jekyll-toc's
  `section-nav` and `toc-entry toc-h2`).
- Containers get `container.props`, their arguments read as a component's attributes
  (`::: card type="tip" open items='["a","b"]'`), and named slots: a `::: slot title` block inside
  a container is its `container.slots.title`, left out of `container.content`, as MDX's
  `<Fragment slot>` is. A slot with no template around it to take it renders where it is.
- The config's functions are Liquid tags, as they are in Nunjucks, so a Jekyll plugin's tag can be a
  function: `{% seo title=false %}` calls `seo({ title: false })` and prints its answer unescaped,
  and `{% callout "tip" %}...{% endcallout %}` passes what's between first. Liquid's own tags keep
  their names.
- Jekyll's `{% include_relative parts/intro.md who="rangers" %}` in Liquid: a file beside the
  template, with `include.who`; `{{ }}` in the name works and `..` is refused, as in Jekyll.
- Config and data files can import the site's own files through `tsconfig.json`'s or
  `jsconfig.json`'s `compilerOptions.paths` (`import { menu } from "@/config/menu"`), as Astro,
  Vite and Next.js codebases do, with TypeScript's rules: the longest matching pattern, its targets
  in order, from `baseUrl` or the tsconfig's folder. An import Node resolves itself is unchanged.
- A warning when a Nunjucks template gives one of the config's filters' names to a macro, an
  import, a `set` or a loop variable and then calls that name as a function
  (`{% from "ui.njk" import postCard %}` … `postCard(post)`): the call means the template's own
  thing, not the filter, and printed `function () { [native code] }` without a word. It names the
  file and line.
- Build hooks get `quiet` and `verbose` (whether the build was run with `--quiet` or
  `--verbose`), and a hook's command and `serve.run` commands get `SSQCH_QUIET`, so their own
  messages can follow `-q`.

### Changed

- `ssqch docs` answers a name with the paragraph that leads with it in bold too (`**Containers:**`),
  not only a table row that points at it. `ssqch docs pagination` explains pagination (it listed
  option names), `data` says a value that's a function is called for that name, and `i18n`,
  `translations`, `hreflang`, `multilingual` and `seo` find new sections: what isn't built in yet,
  and the recipes two migrations used.

### Faster

- Liquid's `where` and `reject` don't run liquidjs' generator and new scope for every item when
  they filter a list by a property (`collections.posts | where: "data.lang", "fr"`), with the same
  answers. A layout that looks pages up in a collection on every page builds 8.6 times faster: the
  benchmark's new Liquid case went from 39.8 s to 4.6 s, and opensource.guide's idiomatic port from
  6.8 s to 1.4 s.

### Fixed

- Two passthrough sources copied to one file raced, so either could be written. The one listed
  later is written every time, with a warning naming both when they differ.

- `url` and `relative_url` on the url of a page with `permalink: false` printed `false` (a sitemap
  got `/false`). They print nothing, with one warning.

- With `"js"` in `templateFormats` (for `.js` files with front matter), the config and the modules
  it imports were built as pages (`_site/ssqch.config/index.html`). They're code, and skipped. The
  README has the recipe for text files with front matter.

- The hint for Jekyll's `jsonify` in a Jinja or Nunjucks template said Liquid's is `json`; it says
  `jsonify` works in Liquid.

- An error that many pages hit at one spot (a broken include in a layout) shows that spot's lines
  once, not up to three times, so a second, different error gets its own.

- `ssqch/sass` finds an `@import`, `@use` or `@forward` that names its extension
  (`"primer-core/index.scss"`) in the load paths, as Dart Sass and Ruby Sass do; it looked only
  beside the importing file, so GitHub's primer, whose files all import that way, didn't compile.
  And a stylesheet that starts with front matter (Jekyll's `---` lines) compiles, the lines left
  blank so error lines still match.
- A folder Bundler installed gems into (`bundle install --path vendor/bundle`, which Jekyll
  sites do) isn't read as the site's pages: its gems' templates were built, and failed.
- A page's `page.headings` read before the page had rendered (from a `computed` value, say) stayed
  an empty list for the rest of the build, so a table of contents built from it later was empty.
  Now an early read is empty and a read after the page renders has its headings.

## 0.8.0 - 2026-11-18

ssqch 0.8 is a TypeScript program on Node (22.18 or newer), installed from npm. The contract is
0.7's: the commands and flags, the config, `ssqch.d.ts`, the JSON reports, the diagnostic codes and
the voice. Rendering, Markdown, minify and Sass give 0.7's output, and the blog, the examples and
the starters build to the same bytes, apart from image bytes (sharp encodes the images now), the
starters' editor types and the docs starter's Install and Deploying pages. Most sites change
nothing. Breaking lists what a site might have to change, by theme: installing, a site's
JavaScript, data, templates, Markdown, images and feeds, builds, `serve.run` tools, `diff` and Rust
plugins. Changed lists what's new, what works now that didn't, and the messages that read
differently.

### Breaking

#### Installing

- **How ssqch is installed: from npm, and only from npm.** The npm package is ssqch itself,
  JavaScript that runs on Node 22.18 or newer, with sharp as its one dependency; the
  `@ssqch/<platform>` packages are gone, so a `pnpm-workspace.yaml` that lists them under
  `minimumReleaseAgeExclude` needs only `ssqch`. There's no standalone executable: no installer
  scripts, no release archives, and no `setup-ssqch` action. In a site, `npm install --save-dev
  ssqch`; outside one, `npm install --global ssqch` or `npx ssqch@<version>`. Homebrew's formula
  (`brew install reverentgeek/tap/ssqch`) installs the npm package with Homebrew's Node, so
  `brew upgrade` moves to 0.8 by itself. In GitHub Actions, replace `setup-ssqch` with
  `actions/setup-node` and `npm ci` (or `npm install --global ssqch@<version>`). On Netlify, run
  ssqch from the site's dev dependency, or `npx --yes ssqch@<version> build`, in place of the
  installer. Once 0.8.0 is the latest release, `releases/latest/download/ssqch-installer.sh` and
  `.ps1` are gone (a pinned `download/v0.7.0/` installer still installs 0.7.0). Delete 0.7's
  binary from `~/.cargo/bin`, where its installer put it, so it doesn't stand in front of the new
  one on your `PATH`. `cargo install ssqch` and `cargo binstall ssqch` end at 0.7.

#### A site's JavaScript

- **A site's JavaScript runs on Node.** The config and data files are loaded by Node, by its
  rules for ES modules and CommonJS, with every package and built-in Node has. What 0.7's own
  runtime did differently goes:
  - A CommonJS package's exports are imported by name only where Node can read the names from
    its source. `import legacy, { twice } from "legacy"` fails for a package that writes
    `module.exports = { name: "legacy", twice }` with other values in it; import the default and
    take it apart (`import legacy from "legacy"; const { twice } = legacy;`).
  - `fs.createReadStream` and the other functions 0.7 only pretended to have are Node's own: a
    stream for a file that isn't there fails later, as an error of the build, where 0.7 threw
    when it was called.
  - `console.log` prints objects as Node prints them, where 0.7 printed JSON.
  - On Windows, paths are Windows' own, as in Node: `node:path` joins with `\`, and
    `process.cwd()`, `__dirname` and `__filename` have drive letters and `\`, where 0.7 gave
    POSIX paths on every system. Code that builds URLs from paths should use `node:path/posix`
    or replace the separators. What ssqch itself hands a site (`page.inputPath`, `page.url`,
    a hook's `dirs`) still has `/` everywhere.
- **`ssqch capabilities` has no stand-in Node modules.** 0.7 listed `node:http`, `node:net`,
  `node:child_process` and 12 more under `nodeModules.stubs`: they loaded and threw when used.
  They are Node's own now, so `nodeModules.available` has all 32 and `stubs` is an empty list
  (the key stays). A script that skips a site's work when a module is a stub should drop the
  check.
- **`fetch` is Node's own, with 0.7's error words and `cache` option on top.** The reason after
  `fetch failed: <url>:` is Node's (`connect ECONNREFUSED 127.0.0.1:9`, `getaddrinfo ENOTFOUND
  ...`), where 0.7 gave its HTTP library's (`io: Connection refused`); a script that matched that
  text should match the `cause` or the URL. Requests go out as 0.7 sent them, where the Fetch
  standard would refuse or change them: credentials in the URL are Basic auth, the user agent is
  `ssqch/<version>`, and a request for a port the standard blocks (6000, 6665 to 6669, 10080 and
  the others) or with a `Host`, `Keep-Alive`, `Transfer-Encoding`, `Upgrade` or `Expect` header
  goes out through `node:http`. Three things are Node's: a response's `statusText` is the server's
  own (`"Pine OK"`), where 0.7 gave the standard words for its status (`"OK"`, and `""` for a
  status without any); a response's `url` has no credentials in it, where 0.7 kept them; and an
  error names the URL without its password. A response saved with `cache` lists its headers in
  name order, with repeated ones joined (`"a, b"`), as Node's `Headers` gives them, where 0.7's
  file had the server's order; a site reads them the same either way.

#### Data

- **Filters and templates get your real objects.** 0.7 handed them copies that kept writes to
  themselves; now a filter that sorts or changes what it's given changes it for the pages
  rendered after it. Copy first (`[...posts].sort()`). Data that refers to itself (`a.self = a`)
  is only data now; 0.7 refused it as "nested too deeply".
- **An object's keys that look like whole numbers come first, in number order**, as JavaScript
  keeps them: paginating over `{ "2024": ..., "b": ..., "2023": ... }` makes the pages for 2023,
  2024, then b, where 0.7 kept the file's order. Use a list where the order matters.
- **YAML dates are dates in every key**, as js-yaml (and so Eleventy) reads them: `updated:
  2026-03-14` is a `Date`, where 0.7 kept it as text for every key but `date`. A template that
  printed the text gets the date printed (ISO 8601 in Jinja and Nunjucks); quote the value to
  keep it as text.
- **YAML numbers and merge keys are js-yaml's too.** `017` is the number 17 and `1_000` is 1000,
  where 0.7 kept both as text, so a value with a leading zero that matters (a ZIP code, `007`)
  needs quotes. `<<: *defaults` merges the anchored mapping in, where 0.7 kept a key named `<<`.

#### Templates

- **Jinja (`.jinja`, `.j2`) and Nunjucks (`.njk`) render with Nunjucks**, ssqch's own fork of
  it, where 0.7 used MiniJinja. Jinja's filters, tests and functions, Python's string, list and
  dict methods, slices, the date filters, tags from your functions and the escaping are kept, so
  most templates render as they did. What doesn't:
  - **`.njk` prints values as Nunjucks does**, as a site from Eleventy expects: `true`, a list as
    `a,b`, an object as `[object Object]` and `none` as nothing, and `dump` is compact JSON
    (`dump(2)` indents it), escaped unless it's followed by `| safe`. 0.7 printed `True`,
    `['a', 'b']` and a spaced, unescaped `dump`, as Jinja does, which `.jinja` still does. A date
    prints as ISO 8601 in both, whatever the machine's time zone.
  - A variable set inside a loop or an `if` keeps its value after it, as in Nunjucks:
    `{% set total = 0 %}{% for x in xs %}{% set total = total + x %}{% endfor %}` ends with the
    sum, where Jinja's scoping left it at 0 (`namespace()` still works).
  - A variable set in an include stays in the include: `{% set shared = "changed" %}` in
    `_includes/i.jinja` doesn't change the page's `shared`, and a name it sets isn't the page's.
    0.7 let both out. Set the value in the page, or have the include print it.
  - `{% break %}`, `{% continue %}`, `{% with %}`, `{% autoescape %}`, the loop filter
    `{% for x in xs if x.ok %}` and recursive loops (`{% for x in xs recursive %}` with
    `loop(...)`) are errors that name their line and say what to write instead. Put an
    `{% if %}` inside the loop, filter the list first (`xs | selectattr("ok")`), or write a
    macro that calls itself for a tree.
  - `loop.previtem`, `loop.nextitem` and `loop.depth` are undefined (`loop.cycle()` and
    `loop.changed()` work).
  - Numbers have no separate float type: `{{ 4 / 2 }}` and `{{ 3.5 | round }}` print `2` and
    `4`, where 0.7 printed `2.0` and `4.0`.
  - `+` and `*` are JavaScript's: `xs + ys` joins two lists as text (use `xs | chain(ys)`), and
    `"ab" * 3` isn't `"ababab"`.
- **Liquid is liquidjs**, the library 0.7's Rust crate followed, with 0.7's own behavior kept where
  the two differ: dates print as 0.7 printed them (`2026-01-02 00:00:00 +0000`, in UTC) in every
  filter; numbers keep the crate's whole numbers and floats (`10 | times: 1.0 | divided_by: 4` is
  2.5, `7 | divided_by: 2` is 3, and a missing or non-numeric operand, or dividing by zero, is an
  error); a missing value reaches a config function as `null`; and `capitalize`, `escape`,
  `escape_once`, `url_encode`, `url_decode`, `split`, `truncate`, `truncatewords`, `map`, `uniq`
  and `size` give 0.7's output. Two of 0.7's answers are Shopify's and Jekyll's now: `"abc" |
  split: ""` is `a`, `b`, `c` (0.7 put an empty string at each end), and `array_to_sentence_string`
  joins two items as `pine and cedar` (0.7 wrote `pine, and cedar`; three or more still have the
  comma). What's liquidjs' own: `{{ some_object }}` prints `[object Object]`, where 0.7 ran its
  keys and values together in no fixed order (`{z: 1, a: "two"}` printed `z1atwo`), so write
  `{{ some_object | json }}`; `{{ some_object.size }}` is its number of keys, where 0.7 printed
  nothing; a string's `size` counts as JavaScript does, where 0.7 counted UTF-8 bytes (`café` is
  4, not 5); and a variable named `empty` or `blank` is Liquid's keyword (`{% if empty %}`), so
  rename it.
- **Edge templates are edge.js 6.5's**, with what 0.7's own Edge did kept around it (an undefined
  value prints nothing, a call reaches the filter beside a page field of the same name,
  `$loop`, `reverse()` and `sort()` giving copies, dates in UTC and as ISO 8601 text, strings
  indexed by character, numbers never in exponent notation). What changes:
  - `{{ safe(html) }}` prints `html` as it is, as edge.js's `html.safe` does. 0.7's `safe()`
    changed nothing, so the value was escaped anyway; drop `safe()` where the escaping was wanted.
  - A variable an include declares with `@let`, that the template including it doesn't have,
    is the include's only, as edge.js scopes it; 0.7 declared it in the including template too.
    Declare it before the `@include` (an `@assign` or `@let` of a variable the including template
    has reaches it, as in 0.7), or make the include a component and pass it as a prop.
  - An async function (an async filter) called inside a callback is awaited in `map`
    (`posts.map(p => cover(p))`), and is an error that says to call it first with `@let` in
    `filter`, `find` and the others, where 0.7 awaited it anywhere.
  - Node's globals are there in expressions (`process`, `URL`), as in any JavaScript; a page's
    value or a config function of the same name still wins, as in 0.7.
  - A parse error is in edge.js's words (`parse error in page.edge: line 2: Unexpected token`),
    with the file and line as before.
- **EJS prints a date at UTC** (`Sun Apr 05 2026 06:07:08 GMT+0000`), in `<%= %>`, `<%- %>`, a list
  and a promise's answer, where 0.7 printed it in the machine's time zone (the two agree on a
  machine set to UTC). Format the date in the template to show it otherwise
  (`date.toLocaleString("en-US", { timeZone: "America/New_York" })`).
- **A Handlebars helper gets a date inside an object as a `Date`.** 0.7 turned the page's data into
  JSON first, so every date was ISO 8601 text; a date passed to a helper itself (`{{year date}}`)
  still arrives as that text, but one inside an object it's given (`{{byline post}}`) is a `Date`
  now.

#### Markdown

- **Markdown is ssqch's own, as in 0.7** (its Rust, built as WebAssembly), so pages come out as
  they did. A page's own Markdown waits for an async `headingIds` function or highlighter in
  `markdown.highlight.languages`, as 0.7 did. Markdown made while a template renders doesn't:
  where such a function answers with a promise, `markdown()` and `highlight()` in a template and
  `markdown()` from `"ssqch"` are errors that name the function, and so is a render hook or
  container template whose engine answers with one (an async filter, function or engine), where
  0.7 waited for them. Make those functions synchronous.

#### Images and feeds

- **`dateToRfc3339` and `dateToRfc822` refuse an invalid date.** An invalid `Date` (`new
  Date("2024-13-45")`) or `NaN` is an error, `dateToRfc3339: not a date: Invalid Date` (or
  `NaN`), as it is for ssqch's other date filters, where 0.7 wrote `1970-01-01T00:00:00Z` into
  the feed without a word. Fix the date, or leave the element out when there's none.
- **The image plugin's quality options are sharp's numbers, and `avifEffort` replaces
  `avifSpeed`.** 0.7's numbers were its own encoders', which read them differently: its AVIF 50
  looks like sharp's 41, and its JPEG 80 like sharp's 89 with mozjpeg. `webpQuality`,
  `avifQuality` and `jpegQuality` now go to sharp as they are, as whole numbers from 1 to 100,
  and `avifEffort` is sharp's AVIF effort, from 0 (fastest) to 9 (slowest, with the smallest
  files). The defaults are 0.7's converted (WebP 75, AVIF 41 at effort 2, JPEG 89), so a site
  that sets none encodes as it did. A site that set one converts it with this table, from the
  calibration at equal SSIMULACRA2 (between rows, along the line; `src/image/quality.ts` has the
  measurements). WebP's numbers are the same in both.

  | 0.7's number | `avifQuality` | `jpegQuality` |
  | --- | --- | --- |
  | 30 | 28 | 54 |
  | 40 | 34 | 60 |
  | 45 | 38 | 63 |
  | 50 | 41 (0.7's AVIF default) | 66 |
  | 55 | 45 | 69 |
  | 60 | 48 | 72 |
  | 65 | 52 | 76 |
  | 70 | 55 | 80 |
  | 75 | 58 | 85 |
  | 80 | 61 | 89 (0.7's JPEG default) |
  | 85 | 74 | 93 |
  | 90 | 86 | 97 |
  | 92 | 90 | 100 |
  | 95 | 96 | 100 |
  | 98 and up | 100 | 100 |

  | 0.7's `avifSpeed` | 1 | 2, 3 | 4, 5, 6 | 7, 8 (the default) | 9 | 10 |
  | --- | --- | --- | --- | --- | --- | --- |
  | `avifEffort` | 5 | 4 | 3 | 2 | 1 | 0 |

  So 0.7's `avifQuality: 60, avifSpeed: 4` is `avifQuality: 48, avifEffort: 3`. A converted
  number keeps 0.7's image names (each file's name holds the settings as the 0.7 number they
  convert from), so the image cache carries over and nothing encodes again. `avifSpeed` fails the
  build with the conversion, and so does a number that isn't whole or is out of range (0.7
  clamped it). At the top of the scale sharp can't match 0.7: from JPEG 92 and AVIF 98 up,
  sharp's best (100) is a little below what 0.7 made there.
- **An image that can't be encoded after its markup is written fails the build.** The image
  plugin writes a page's `<picture>` (and a link's copy, a feed's copy, `imageUrl()`'s URL) from
  the image's header while sharp encodes the files beside the build, so it reads a source through
  before anything points at a file it has to make, and what 0.7 couldn't decode is still a
  warning that leaves the tag as written, in 0.7's words (a file that ends too soon, a damaged
  chunk, a header that doesn't read). What that can't see, such as a PNG whose compressed data is
  damaged under correct checksums, or a cache folder that can't be written, comes to light after
  the pages are written, and the build fails where 0.7 warned, rather than publish markup for a
  file that isn't there: `images: encoding ./dist/img/<id>-300.webp from ./src/hike.png: <why>.
  ./src/posts/hike.md already points at it, so the build stops here rather than publish tracks
  that lead nowhere`. With `--format json` each source is an `images` error, with the source as
  its `file` and the page's address as its `url`. Fix or replace the image, or leave it out with
  `ssqch:ignore`.
- **`files(pattern, { dimensions: true })` reads the sizes of PNG, JPEG, GIF, TIFF, WebP, HEIF and
  AVIF, BMP, PSD, ICO and QOI files.** 0.7 also read EXR, Radiance HDR, JPEG XL, KTX2, DDS, TGA,
  PNM, farbfeld, Aseprite, ILBM and VTF files, whose `width` and `height` are `null` now.

#### Builds and `templateContent`

- **A build that fails can leave pages in the output folder.** Pages are written as they render,
  so the ones rendered before the error are there; 0.7 wrote nothing when any page failed. The
  exit code still says the build failed: don't deploy the folder of a build that failed.
- **A page's `templateContent` is rendered when it's first read.** In 0.7 a page read before it
  had rendered gave an empty string. A page whose own templates are async (an async filter or
  engine) can't be rendered on demand, and reading it too early is an error that names it.

#### `serve.run` tools

- **A `serve.run` tool has no terminal on Linux and macOS, and hears Ctrl-C on Windows.** 0.7
  started each in a process group of its own, so stopping it stopped what it started, and Ctrl-C
  was ssqch's to pass on. Node can only do that by giving the tool a session of its own too
  (Linux, macOS), where nothing opens `/dev/tty`, or a console of its own too (Windows), where
  each program the tool starts opens a window. So on Linux and macOS a tool that asks something
  through the terminal (a password, `npx`'s "Ok to proceed?") can't: give it what it needs on
  its command line (`npx --yes`). On Windows a tool shares ssqch's console and gets Ctrl-C
  itself, as it would from a terminal; what it says once ssqch is stopping isn't shown (cmd.exe's
  "Terminate batch job (Y/N)?"), and ssqch still stops it and what it started.

#### `diff`

- **`ssqch diff --ignore` refuses two kinds of pattern JavaScript can't match.** Patterns are still
  in the syntax of Rust's regex crate, read as 0.7 read them (`\w`, `\d`, `\s` and `\b` in every
  script, `.` up to a `\n` only, flags partway through, `(?x)`, `\A`, `\z`, `[a-z&&[^aeiou]]`, and
  the crate's error messages) and matched by JavaScript. What's refused, with a message that says
  so: the Unicode properties JavaScript doesn't have (`Age`, `Grapheme_Cluster_Break`,
  `Word_Break`, `Sentence_Break`, `Hyphen`, `Grapheme_Link`, `IDS_Unary_Operator`,
  `ID_Compat_Math_Start` and `_Continue`, `Modifier_Combining_Mark`,
  `Prepended_Concatenation_Mark` and the `Other_` ones), and, on Node 22, a property in a
  case-insensitive group that's only part of the pattern (`(?i:\p{Lu})x`). Write the property's
  characters out, or put `(?i)` at the start of the pattern (or use Node 23 or newer).

#### Rust plugins

- **Plugins written in Rust are `.wasm` files.** 0.7's Rust API (a site as its own Rust program,
  `sitesquatch::Plugin`, modules of Rust functions) ends with 0.7. A Rust plugin is now a crate
  built with `ssqch-plugin` for `wasm32-wasip1` (its `Plugin` trait and `export!`), one file that
  runs on every platform, shipped in an npm package whose function returns `{ name, rust: { wasm,
  options } }`. It can have a transform, filters and engines; `crates/ssqch-plugin/README.md`
  and `examples/rust-plugin` show how.
- **The Rust API is gone for good.** The Rust implementation isn't in the repository any more:
  the `sitesquatch`, `sitesquatch-edge` and `sitesquatch-js` crates, the `sitesquatch-plugin-*`
  crates and the `ssqch` crate end at 0.7.x on crates.io, and their source is on the
  `release/0.7` branch. `ssqch-plugin` is the one crate 0.8 publishes. What 0.8 kept of 0.7's
  Rust is built as WebAssembly inside the npm package: the Markdown and highlighter, the minifier
  and Sass (grass), so their output doesn't change.

### Changed

#### The config and a site's JavaScript

- **`import "ssqch"` works from plain Node too.** The npm package's `exports` map names ssqch's
  own modules, which a config, a test or a script can import, where 0.7's package had stubs that
  said to build with ssqch.
- The config can be `ssqch.config.cjs`, `ssqch.config.ts` or `ssqch.config.mts`, besides `.js`
  and `.mjs`.
- A warning a package raises with `process.emitWarning` is one of the build's warnings (`code:
  "console"` in the JSON report), like `console.warn`.
- A stack frame in an error or a warning has the column Node gives: `throw new Error("...")` is
  at `new`, where 0.7 (on QuickJS) pointed at `Error`.

#### Data

- A YAML integer too big for 128 bits (`123456789012345678901234567890`) is a rounded number,
  where 0.7 refused the file. TOML's integers past 2^53 are rounded numbers, as in 0.7.
- A leap second in a page's `date` (`2016-12-31T23:59:60Z`, which TOML can write) is the
  second before it, since a JavaScript date has no 60th second; 0.7 kept it. In any other key a
  TOML date is its text, as 0.7 wrote it, the 60th second included.

#### Templates

- Liquid, Handlebars, Mustache and EJS templates render with liquidjs 10.30, handlebars.js 4.7 (for
  Mustache too, as 0.7 did with its Rust port) and ejs 3.1.10, and their output is 0.7's apart from
  what's under Breaking (the Liquid, Handlebars and EJS starters build to the same bytes). Each
  function a template calls runs once a page, an async one included. Their errors say `file:line` as
  the other engines' do, and the JSON report has the `line` (0.7's Liquid parse errors drew an
  excerpt with a line of their own, its Handlebars errors said `line 2, column 1:`, and its other
  Liquid errors named only the file); an unknown helper or filter gets the closest name ("did you
  mean"), and an error in an include or partial names that file. A function's error starts with its
  name (`boom(): ...`), as in the other languages. `strict` refuses what 0.7 refused: in Liquid a
  missing variable anywhere but `{% if %}` and `{% unless %}` asking whether it's there, and in
  Handlebars a missing argument to `each`, `with`, `lookup` and the comparisons. A Handlebars
  partial named without its extension (`{{> nav}}`) is the Handlebars file when there's one, where
  0.7 took whichever file of that name the folder listed last. What 0.7 refused or got wrong that
  works now: an EJS function's promise that's printed (`<%= later(x) %>`) is awaited where 0.7
  printed `[object Promise]`, and an EJS template can `await`; Liquid's `{% render %}` partials
  print nothing for an unknown variable, where 0.7 failed; Liquid's `date` reads ISO 8601 text
  (`2024-03-04`), Jekyll's `date_to_xmlschema`, `date_to_rfc822`, `date_to_string` and
  `date_to_long_string` are there, and so are liquidjs' other filters and tags (`where_exp`, `sum`,
  `{% liquid %}`, `{% echo %}`); a Mustache-style section in a `.hbs` file (`{{#items}}`) works,
  where 0.7 said "Helper not found"; and `--verbose`'s list of templates nothing used covers Liquid,
  Handlebars and Mustache too.
- Nunjucks' own syntax and filters work in `.jinja` files too (`{% elseif %}`, `===`,
  `{ title: x }`, `forceescape`, `nl2br`, `urlize`, `wordcount`, `center`, `random`), and
  `{% for key, value in object %}` works there. A Jinja or Nunjucks error in an include points
  at the include's own line, where 0.7 pointed at the `{% include %}` in the page.
- Tags from the config's functions (`{% image "/a.png", "A pine" %}`, and paired with `{% endimage
  %}`) work in `.jinja` files too, where 0.7 had them in `.njk` only.
- Edge has what edge.js has: destructuring in `@let`, block-bodied arrow functions, regular
  expressions, the `in` operator, `@eval`, `@inject`, `@stack` and `@pushTo`, and edge.js's
  helpers (`excerpt`, `html.attrs`, and `nl2br`, which gives HTML to print as it is, so escape
  what it's given: `{{{ nl2br(html.escape(text)) }}}`). `await` waits for a promise. A number's
  `toString(16)` uses its radix, which 0.7 ignored; `new Date(2024, 0, 5, 9)` keeps its hours
  (in UTC), where 0.7 dropped everything after the day; and a date's `toLocaleString()` and
  `toLocaleTimeString()`, which 0.7 didn't have, are `Intl`'s, in UTC unless they're given a
  `timeZone`. A function that isn't there says which one was probably meant (``index.edge:2:
  `uper` is not a function (did you mean `upper`?)``), or ssqch's name for another generator's
  (`slug`).

#### Images

- **Images are encoded by sharp** (libvips, with libaom for AVIF, libwebp and mozjpeg), where 0.7
  had encoders of its own, so an image file's bytes aren't 0.7's. The rest is: the markup, the
  files' names, widths and heights, and the cache. At the defaults, which are 0.7's converted
  (Breaking has the table), the files are smaller and quicker to make: AVIF about a quarter
  smaller at effort 2 (11 to 19% at effort 3, 0.7's speed 4) in well under half the time, WebP 1%
  smaller, and JPEG a tenth smaller at 0.7's quality 80. PNG files are compressed at zlib's level
  6, as 0.7's were, without its row-by-row filters (sharp's default): 18% smaller in all on the
  blog's PNGs, and a tenth less CPU time for a cold build, though a few photos from an iPhone are
  up to a fifth bigger. They stay grey or 16 bits when the source is. A JPEG of a transparent
  image keeps the colour under the transparency, as 0.7's did. A site's image cache from 0.7 is
  used as it is, since the names are the same, so the output has 0.7's files next to sharp's
  until the cache goes: delete `.cache/ssqch/img` to encode every file again. AVIF is always
  there, where 0.7 needed its `avif` feature.
- Images are encoded as many at once as there are cores (`os.availableParallelism()`), on libuv's
  thread pool, which the `ssqch` command sizes to the cores plus 4 so page writes keep threads.
  Each file is encoded on one thread, since libaom's AVIF bytes change with the threads it's
  given, so a file comes out the same on every machine, whatever its cores or
  `UV_THREADPOOL_SIZE`.
- `[ssqch] Encoded ...` lines come as each image's files are done, while pages go on rendering,
  so they're among the `Writing` lines, not before the page that shows the image. The build waits
  for every file before the link checker, the other plugins' files, `afterBuild` hooks and the
  summary, and the `Time` line counts the wait under `write`, as 0.7 did.
- A warning about an image that can't be read gives the decoder's reason once, where 0.7 repeated
  it (`reading <file>: Format error decoding Png: Invalid PNG signature.`, without 0.7's second
  `: Invalid PNG signature.`).

#### Builds

- **A glob matches a path by its characters.** `?` is one character and a class's members are
  characters, so `?.jpg` matches `é.jpg` and `[é]` matches `é`; 0.7 matched UTF-8 bytes, where
  neither did. That's every glob: `diff --only`, schemas' `files`, the config's `ignore` and
  `passthrough`, the sitemap's `exclude`, and `files()`. Ignoring case is still for ASCII letters
  only.
- `--output ../public`, an output folder outside the project given from it, builds there. 0.7
  refused it with `permalink Some("/src/") points outside the output directory`, by mistake: its
  check for a permalink that leaves the output folder counted the folder's own `..` (an absolute
  path, `--output /srv/www`, worked).
- **Highlighted code is kept between builds** in `.cache/ssqch/highlight/fences.json`, so a new
  process (`ssqch build`, the first build of `ssqch serve`) takes each fence's HTML from there
  instead of loading syntect's grammars: the blog's build takes 0.64 s instead of 1.0 s. 0.7 kept
  fences in memory only, for the rebuilds of `ssqch serve`, as 0.8 still does. A fence is kept by
  its language, code, marked lines and the site's `languages`, under the highlighter's version (a
  hash of what it's built from), and not when a site's own function highlights it. The file has
  the fences the last build used, is written only when they change, and is ignored and written
  again when it's damaged or another version's. Pages come out the same, byte for byte, with or
  without it.

#### Messages

- Messages that quote a parser are that parser's: YAML, JSON and TOML errors keep `at line N
  column M` (which the JSON report's `line` comes from), with js-yaml's, Node's and smol-toml's
  words before it. The error for a permalink outside the output folder names the permalink
  (`"/../up.html"`, where 0.7 printed `Some("/../up.html")`), and the warning for a data file
  nothing can read says to provide it in the config's `data` (0.7 named the Rust API). A TOML
  date that can't be (`2023-02-30`) says what 0.7 said (`invalid date, expected day between 01
  and 28`), and a number past what 0.7 held says `integer number overflowed` (0.7: `u64 value
  was too large`) or `floating-point number overflowed`. An error in `sitesquatch.toml` names
  the file as 0.7 did (`./sitesquatch.toml`), with its line and the excerpt under the message,
  and says what a key must be (`input must be a string`) where 0.7 quoted its TOML library
  (`invalid type: integer 3, expected path string`). An error from the file system keeps 0.7's
  words for what was being done and has Node's for what went wrong: `creating f: EEXIST: file
  already exists, mkdir 'f'`, where 0.7 said `creating f: File exists (os error 17)` (in `init`,
  `types`, `new`, and the `footprint` and `diff` walks).

#### The dev server

- `ssqch serve` builds in a process of its own, which it starts again when the config changes
  (or a module it imports, a JavaScript data file, or a module that imports). Everything the
  site's JavaScript loaded is read again: ES modules, CommonJS ones and what they `require`, JSON,
  and whatever a module kept in memory. Packages in `node_modules` start over with it, though a
  change to one of their files still isn't watched. The commands, the messages and the ready
  file are 0.7's, and so is the reload script the browser gets.
  - A site whose code ends the process (`process.exit()`, or an error nothing catches in a
    timer) fails that build, shown in the browser like any other, with what was thrown. Another
    process loads the configuration at once, so the server goes on building with the last one
    that loaded, as 0.7 did, unless the config's files changed in that moment: then nothing
    builds until one loads, and the config's error says so. An error thrown after a build has
    reported fails the next build, with that error, as in 0.7 (where timers ran during the next
    build). The server stays up, and Ctrl-C in the middle of a build says nothing about it.
  - A folder renamed away and back again rebuilds both times, and a config file that's deleted
    and put back (or made while the defaults build) is read again. 0.7 missed both.
  - A rebuild compares each page with what the last build found in its file, from memory, and
    reads the file again only when its size, its modification time or its change time is
    different, or it's another file. So a page that something else rewrote is written again
    even when that kept the modification time (`cp -p`, `rsync -a`, `touch -r`), as in 0.7,
    which read every page.
  - On Linux, the server watches each folder itself and leaves out the ones named `.cache`,
    `.git` and `node_modules` (0.7 watched them and ignored what they reported), so a site whose
    input folder is the project root doesn't spend a watch on every folder of its packages.
    When the system has no watches left (`fs.inotify.max_user_watches`), a warning names the
    first folder that wasn't watched, and the server goes on.

#### The importer

- `ssqch import eleventy` and `ssqch import zola` do what 0.7's did, word for word. Two things
  follow from the rest of 0.8: a draft config isn't written where one of the new config names is
  already there, and a date in a Zola site's `[extra]` (`founded = 2019-05-01`) goes into the
  draft as its text, `"2019-05-01"`, where 0.7 wrote an object with a `$__toml_private_datetime`
  key that no template could print. Three things are fixed. `package.json` is edited where it
  changes and kept as it's written everywhere else, where 0.7 printed the whole file again (a
  list on several lines, `1e5` as `100000.0`, escapes written out, the dev dependencies sorted).
  A template literal with `${...}` in it (`` addPassthroughCopy(`${dir}/img`) ``) and a filter
  whose default value reads the config (`(value, format = dateFormat) => ...`) are left for a
  person to port, where 0.7 put them in the draft as they were, a path and a name that don't
  exist and a function that needs a variable the draft doesn't have. A Zola `config.toml` that
  isn't TOML shows its line and the spot, as 0.7's did, with smol-toml's words for what's wrong.

#### The tools

- `ssqch init --starter docs` writes Install and Deploying pages for 0.8: ssqch as a dev
  dependency from npm or pnpm, run with `npx ssqch`; Netlify running `npx ssqch build` with
  `NODE_VERSION`; and a GitHub Pages workflow with `actions/setup-node`. 0.7's pages showed the
  installer script, `cargo install` and `setup-ssqch`, and its Netlify command fetched
  `latest/download/ssqch-installer.sh`, which 0.8.0's release doesn't have.
- `ssqch capabilities` lists `ssqch.config.cjs`, `.ts` and `.mts` under `configFiles`, and says
  `avif` and `sass` only when this build can do them (sharp writes the AVIF files).
- `ssqch inspect` shows a date that isn't one (`new Date(NaN)` in the config's `data`) as `null`,
  as `JSON.stringify` does; 0.7 showed the first moment of 1970, which no page had.
- `ssqch diff` compares every file when a fingerprinted name is another file's name without its
  last fingerprint (`x.11111111.22222222.css` beside `x.11111111.css` and `x.css`). 0.7 lost one
  of the two from the report.
- `ssqch/minify` and `ssqch/sass` are 0.7's minifier and 0.7's Sass compiler (grass 0.13.4),
  built as WebAssembly, so pages and stylesheets come out as 0.7 wrote them. A Sass error's last
  line names the file from the project root (`./styles/blog.scss:1:16`), where 0.7 printed its
  absolute path after `./`; so do the paths in `@warn` and `@debug` lines.
- `base` and the plugins read a page's HTML where 0.7's HTML rewriter (lol_html) read it, except
  where lol_html wasn't the same from one use to the next, and there they read it as browsers
  do: after a tag that ends in `=>` (`<script src=>`), the element's content is text, where some
  of 0.7's plugins read it as markup; and SVG's `<title>`, `<desc>`, `<foreignObject>` and
  `<font>`, and MathML's `<mi>`, `<mo>`, `<mn>`, `<ms>` and `<mtext>`, are seen right after an
  end tag (`<path></path><title id="t">`), where 0.7 skipped them, so the link checker finds an
  `id` there. A `<style>`, `<title>`, `<textarea>` or `<iframe>` inside a `<select>`, or after a
  `<frameset>`, holds text, where 0.7 refused the page ("The parser has encountered a text
  content tag").

## 0.7.1 - 2026-11-18

The last release of the Rust implementation. 0.8 runs on Node: the same sites, commands and
output, built by a TypeScript program with ssqch's own Markdown, highlighter, minifier and Sass
as WebAssembly. Move to it with `npm install --save-dev ssqch` once 0.8.0 is out; its changelog
lists what a site has to change. 0.7.x gets no more releases, and nothing else changed since
0.7.0.

## 0.7.0 - 2026-11-17

Found moving lit.dev from Eleventy.

### Breaking

- A `layout` in `computed` that depends on the page (a function, or a string with template
  tags) is an error: the layout is chosen before `computed` runs, so it was ignored without a
  word, and the page was built without it. Set `layout` in the front matter or a data file. A
  computed `layout` that's plain text (`computed: { layout: "article" }`) is now applied.

### Changed

- Blank lines after the front matter's closing `---` stay in the page's body, as gray-matter
  (and so Eleventy) keeps them; only the fence's own line ending goes. A JSON or text page
  written from a template that starts with a blank line used to lose it. Markdown renders the
  same; an HTML page keeps the blank lines at its top.
- Passthrough copies of a folder follow links (symlinks) and copy the files they point at,
  as globs already did. A link was skipped without a word (lit.dev lost 360 sample files),
  and a link to nothing is now an error that names it.
- `process.versions.node` is `24.0.0` (and `process.version` is `v24.0.0`), the Node version
  the shims follow. Packages that check it when they load, fast-glob among them, crashed.
- `node:fs` has the callback versions of its functions (`fs.readdir(dir, options, callback)`,
  `fs.stat`, `fs.readFile`, `fs.exists`, ...), which older packages and fast-glob's async API
  use; `readlinkSync` and `symlinkSync`; and `createReadStream`, `createWriteStream`,
  `ReadStream`, `WriteStream` and `watch`, which throw when called, so packages that import
  them by name (node-fetch 3, and with it Lit's server rendering) load.
- `import(pathToFileURL(file).href)` works: `import` and `require` take `file:` URLs, as in
  Node.
- `ssqch import eleventy` doesn't read settings or calls from comments (a commented-out
  `markdownTemplateEngine: 'njk'` set the wrong engine); lists `addNunjucksAsyncShortcode`,
  the paired Nunjucks and Liquid shortcodes, `addNunjucksTag`, `addLiquidTag`,
  `addNunjucksGlobal` and `addMarkdownHighlighter`; says when a shortcode's name comes from a
  variable instead of listing the variable as a shortcode; says when a plugin is one ssqch
  doesn't know (the site's own), instead of pointing at a package list it isn't in; rewrites
  `eleventy` in wireit's `command`s; and leaves `eleventyNavigation` front matter alone when
  templates call the `eleventyNavigation` filter, which reads it (renaming it emptied
  lit.dev's navigation), with how to keep that filter.
- The warning for `eleventyNavigation` front matter says that templates and filters that
  read it still can, instead of "it isn't in the navigation".

### Fixed

- `## Install {#setup}` in Markdown no longer starts a Jinja comment: Markdown runs through
  Jinja (or Nunjucks) first by default, and `{#` opened a comment that swallowed the page up
  to the next `#}`. `{#...}` at the end of a line, closed by `}`, is left for the Markdown
  heading attributes ssqch documents.
- `layout: ""` means no layout, as `false` and `null` do (and as in Eleventy). It was an
  error, `layout `` not found`.
- A layout file named only `.html` no longer panics ssqch.
- The Nunjucks and Jinja rewriter no longer panics on a character like `’` or `—` inside a
  tag.

## 0.6.5 - 2026-11-17

### Changed

- The config `ssqch import eleventy` drafts leaves out `// Port each filter and shortcode here`
  when it ported every filter and shortcode, and puts it after the ported ones when some are
  left (the list at the end names them).
- Commands in `beforeBuild`, `afterBuild` and `serve.run` find the tools a site installed: each
  `node_modules/.bin` from the project's folder up goes in front of their `PATH`, as npm, pnpm
  and yarn do for scripts. `{ run: "postcss ..." }` used to work under `npm run build` and fail
  with `postcss: not found` under `ssqch build` (found moving the ReverentGeek blog and v8.dev).
- A page's `render` replaces its folder's instead of joining it: `render: [njk]` over a
  folder's `render: [mdit]` is `njk`, not `mdit, njk`. `render` is an engine chain, so the list
  form now behaves like the string form. `tags` and other lists still join. A site that relied
  on the joined chain lists every engine in the page's `render`.
- `{{ title | slug }}`, Eleventy's filter, is refused with what differs: ssqch's `slugify` turns
  `.` into `-` (`Node.js` is `node-js`, Eleventy's `slug` gives `node.js`), and how to keep the
  old URLs with the `slugify` package. It used to suggest `sum`.

### Fixed

- An apostrophe in a Nunjucks or Jinja comment (`{# we don't #}`) no longer turns off
  ssqch's rewrites for the rest of the file. Below it, `.length` printed nothing, `===` and
  `!==` were syntax errors, and `{% for k, v in obj %}` and config tags weren't rewritten.
  Found moving a11yproject.com, where it removed the table of contents from 35 pages.
- A quoted word in a page's text that names an include (`The "footer" of your page`) no
  longer moves the page to the second render pass when that include reads `collections`.
  Before, that left the page's `templateContent` empty in a feed or any other page that showed
  it. Only names inside template code count now.
- `ssqch import eleventy` leaves script names alone in `package.json`: `npm run eleventy-watch`,
  `npm run eleventy` and `run-s clean build:eleventy` stay as they are (the scripts they name
  keep their names). It turned them into `npm run ssqch build` and the like, which pointed at
  scripts that didn't exist. Only the `eleventy` command itself becomes `ssqch build`.
- Nunjucks escapes `\` as `&#92;`, as Nunjucks does (`.njk` only; Jinja leaves it), so feeds and
  pages with a backslash in escaped text match Eleventy's.
- The link checker matches a `#fragment` as written before decoding it, as browsers do, so
  `#tl%3Bdr` reaches markdown-it-anchor's `id="tl%3Bdr"`. It reported every such link as
  broken (150 on v8.dev).

## 0.6.4 - 2026-11-17

### Added

- `files()` gives each file a `dateFrom`, `"name"` or `"modified"`, so a data file can tell a
  photo's date from its name from a modification time, which only says when the file was copied.
- `slugify(title, { apostrophes: "separate" })` splits words at an apostrophe
  (`drew-s-brownies`) instead of dropping it (`drews-brownies`, still the default), for a site
  whose URLs were made that way. `slugger()` takes it too.

### Changed

- `files(pattern, { dimensions: true })` keeps image sizes in `.cache/ssqch/image-sizes.json` by
  path, size and modification time, so a build reads only new and changed images, and reads
  them on several threads. 1,043 photos: 5 ms with the cache, from about 18 ms (warm) or 110 ms
  (cold) before.
- `ssqch import eleventy` puts ssqch in `devDependencies`, pinned exactly, as the README says,
  instead of where `@11ty/eleventy` was (an emptied `dependencies` goes). For a pnpm 11 site
  without ssqch in `minimumReleaseAgeExclude`, it lists the five names to add.
- The draft config follows the Eleventy config's trailing commas (none if it has none) and
  quotes only the keys that need them (`{ images: "images" }`), unless the config quotes every
  key. Gahlee House's draft passes its own ESLint config apart from `n/no-unpublished-import`,
  which the README covers.
- The README's Install section recommends excluding the five packages from pnpm's release age
  by name, and says how to upgrade when they're excluded by version: add the new version's
  lines beside the old ones, install, then remove the old ones. Swapping them locks every
  install out (`ERR_PNPM_MINIMUM_RELEASE_AGE_VIOLATION`) while the old version is under a day
  old.

## 0.6.3 - 2026-11-17

### Added

- `files(pattern, { dimensions })` from `ssqch` lists the files a glob matches, for data files:
  `{ path, url, name, stem, ext, date, size }` for each, sorted by path, with `width` and
  `height` from the image's header when `dimensions` is on. The glob ignores case (`*.jpg` finds
  `.JPG`), `date` comes from the start of the name (`20011222_08.JPG`, `2001-12-22-camp.jpg`) or
  the modification time, and `url` is from the input folder for a file inside it. It replaces
  `readdirSync`, an extension filter and a date parser in a data file.
- `slugify` takes a separator: `slugify(title, { separator: "_" })` (or `slugify(title, "_")`,
  `{{ title | slugify: "_" }}` in Liquid) is `taco_bake`. Another option is an error. Data files
  can import `slugify` from `ssqch`, and `slugger()`, a `slugify` that counts, so two albums
  called "Misc Pictures" get `misc-pictures` and `misc-pictures-1` in the data, and a paginated
  page's permalink and the links to it agree.
- `ssqch diff` notes a page whose changes are all dates or years (`only dates changed (2025 ->
  2026)`), says how many changed files differ only that way, and has `onlyDates` in the JSON. A
  page with no date of its own gets its file's modification time, which another generator or a
  fresh checkout sets differently; `ssqch docs "dates that changed"` explains.
- `ssqch import eleventy` carries more over:
  - `addPassthroughCopy({ "images": "images" })` with keys and values written out becomes a
    `passthrough` entry; only variables and computed values are left to a person.
  - Filters and shortcodes whose function uses only its own arguments are copied into the
    draft's `filters` as written, instead of being listed.
  - `package.json`: `@11ty/eleventy` becomes `ssqch`, and scripts that run `eleventy` run
    `ssqch build` (`eleventy --serve` is `ssqch serve`; `--port`, `--quiet`, `--output` and
    `--pathprefix` carry over, and other flags are listed). A lockfile from another package
    manager than the one `packageManager` names is listed to delete, and the site's own to
    update.
  - The draft config is written in the Eleventy config's style: its indentation (tabs, or its
    number of spaces) and spaces inside brackets.
- The README's Install section says how to install a release on the day it comes out with
  pnpm 11 and later, which wait a day: list `ssqch` and the four `@ssqch/*` platform packages
  under `minimumReleaseAgeExclude`.
- The `islands` example has a trail cam page: photos listed from a folder with `files()`, in a
  `<photo-gallery>` element, a lightbox with previous and next, the arrow keys, Escape and
  captions.

### Fixed

- `.length` printed nothing in Nunjucks and Jinja templates (`{{ albums.length }}`), with no
  warning. It counts a list's items or a string's characters now, like `| length`, in `.njk`
  and `.jinja` files; `loop.length` and an object's own `length` key keep their meaning.
- A UTF-8 byte-order mark at the start of a file stopped the build (`invalid JSON in
  src/_data/tblPhoto.json: expected value at line 1 column 1`, from SQL Server's JSON exports).
  It's skipped in JSON, YAML and TOML data files, `readData()`, JavaScript and JSON modules,
  and pages and layouts, where it hid the front matter.
- The config `ssqch import eleventy` drafts said `Eleventy's defaults: Markdown and HTML run
  through Liquid first.` above engines that came from the site's own config. It says where
  they came from.

- `ssqch serve` with `serve.run` tools updates the browser once where it used to update it
  twice. The first build waits for the tools' first compile (up to 2 seconds), so its pages link
  the tools' files instead of a production build's fingerprinted ones, and the first page served
  has its CSS. After a rebuild, the browser's update waits until the tools have stopped writing
  (150 ms of quiet), so a template edit that adds Tailwind classes is one reload with the new
  CSS. A tab left open from an earlier `ssqch serve` reloads once, after the new server's first
  build.
- `ssqch serve` says `swapping it in` for a stylesheet another tool wrote, instead of
  `reloading`: the page swaps it without a reload.

## 0.6.2 - 2026-11-16

### Changed

- `ssqch docs` answers a search with the paragraph whose bold label has every word of it
  (`ssqch docs "your own languages"`), and `ssqch docs languages` with the paragraph on adding
  highlighting languages, not only the options table's row.
- The Eleventy, Docusaurus and component-framework trailheads say where a custom highlighting
  language goes (`markdown: { highlight: { languages } }`).
- TOML front matter and `site.toml` are read as TOML 1.1, so an inline table can span lines and
  end with a comma (`snack = { name = "Pine Cone Crunch", count = 3, }`). Everything that read
  before still reads the same.
- Updated dependencies: toml 1, similar 3, sha1, sha2 and md-5 0.11, and ravif 0.13. The blog's
  pages, feed and AVIF images build byte-for-byte the same as with 0.6.1.

## 0.6.1 - 2026-11-15

### Added

- Sites can add highlighting for a language ssqch doesn't have, or replace a built-in one, with
  `markdown: { highlight: { languages } }`. A language is a function, `(code, lang) => tokens`
  (`[text, kind]` pairs or `{ text, kind }` objects, where `kind` is an `hl-*` name like
  `keyword`), another language's name (`cho: "chordpro"`), or a `.sublime-syntax` grammar file.
  A site's languages come before the built-in ones, keep line marking (`{1,4-6}`) and the
  `hl-*` classes, and apply to fences, `highlight(code, lang)` and the fence hook's
  `highlighted`. A highlighter that throws, returns an unknown kind or tokens that aren't the
  code gets a warning naming the page, and that fence is plain text.
- ChordPro is highlighted (`chordpro` and `cho` fences): directive names as keywords, their
  values as strings (comments for `{comment: ...}`), `[G7]` chords anywhere in a lyric line, and
  `#` comment lines. Lyrics stay plain.

### Fixed

- `ssqch serve` kept serving with the last good configuration after a changed one failed to
  load, but without its image processor, so the next rebuild failed in `feedHtml()` and
  `imageUrl()` ("the image processor isn't set up"). The processor is put back too.

## 0.6.0 - 2026-11-14

### Breaking

- The link checker (`linksPlugin()`) reads every URL the build writes on the site, not only
  HTML attributes: `.xml` output (feeds and the sitemap, including the escaped HTML of a feed
  entry's content), `<meta>` values that are URLs (`og:image`, `og:url`, `twitter:image`),
  strings in JSON-LD blocks, `imagesrcset`, and absolute links on the site's own address (the
  new `url` option, or the address `sitemap.xml` uses). A production build that passed before
  can fail on a link it never looked at. Fix the link, or skip its path with `ignore`.
- Generated images are encoded into `.cache/ssqch/img/` and linked (or copied) into the
  output's `img/` folder on each build, so deleting the output folder no longer means encoding
  every image again. Cache `.cache/ssqch` between deploys instead of `<output>/img` (on Netlify,
  `paths = [".cache/ssqch"]` for `netlify-plugin-cache`). Nothing is encoded again on the way:
  a build takes in the files already in `<output>/img` (from before, or a deploy cache) when
  the cache doesn't have them, so keep caching both for the first deploy. `cacheDir` on
  `imagePlugin()` moves the cache, and `cacheDir: false` keeps the old behaviour.

### Added

- `imageUrl(src, { width, format })`, a template function on every site and an export of
  `ssqch/image`: the URL, size and type of one generated copy of an image, for `og:image`,
  JSON-LD and feeds, where the image plugin's `<picture>` doesn't reach. The default is the
  original's width in the source's own format.
- `feedHtml(html, base, { width, format })` from `ssqch/rss` (and a filter with
  `rssPlugin()`): a post's HTML for a feed, with each local image pointing at one generated
  copy (1200 pixels wide at most by default), page-only attributes removed, and every URL
  absolute.
- `ssqch:preload` on an `<img>` adds a `<link rel="preload" as="image">` for it to `<head>`,
  before the first stylesheet, and loads it eagerly with `fetchpriority="high"`.
- `ssqch serve --built` serves the output folder as the last build left it, the way a host
  would: no build, no watching, nothing added to pages, and gzip for text. `ssqch preview`
  (Vite's and Astro's word) is the same command.
- `assetsPlugin()` rewrites imports in inline module scripts (`import { setup } from
  "/assets/pco.js"`), and a listed file can be a passthrough copy: it's copied into the output
  before it's fingerprinted. Listing one used to fail a clean build.
- The npm package has an `exports` map for `ssqch` and the `ssqch/*` modules, with their types,
  so ESLint's `n/no-missing-import` and TypeScript resolve them without `ssqch types`. (Running
  one with plain Node says to build with ssqch instead.)
- `BuildContext::passthrough_source`, for a Rust plugin that needs a passthrough file before
  it's copied.

### Fixed

- `image()` with `formats: ["auto"]` returns the files under `auto` too, next to the format it
  became (`png`), so `derivatives.auto[0]` works.

## 0.5.2 - 2026-11-13

### Added

- ssqch is on npm: `npm install --save-dev ssqch` (or `pnpm add -D ssqch`) pins it in a site's
  lockfile, and `npx ssqch build` runs it. The `ssqch` package runs the binary from an optional
  dependency for the platform (`@ssqch/darwin-arm64`, `@ssqch/darwin-x64`, `@ssqch/linux-x64`,
  `@ssqch/win32-x64`), so installing runs no install scripts and downloads nothing from GitHub.
  On Netlify, a site with ssqch in its `devDependencies` gets it from the install step, with no
  installer in the build command. Each release publishes them after the GitHub release, with
  provenance.

## 0.5.1 - 2026-11-13

### Fixed

- `ssqch serve` no longer leaves pages unstyled after another build writes into its output
  folder (a production build cleans it and renames the CSS and JavaScript to fingerprinted
  names, and a `serve.run` watcher only writes again when a source changes). When a stylesheet
  or script it has seen is deleted by something else, the server waits for the output to go
  quiet, starts the `serve.run` tools again, waits for them to write their files, and rebuilds.

## 0.5.0 - 2026-11-12

### Breaking

- Archetypes are blueprints now: `ssqch new` starts a page from a file in `_blueprints/`
  (`_blueprints/posts.md`), and `--archetype` is `--blueprint`. Rename a site's `_archetypes/`
  folder (and a theme's) to `_blueprints/`. The JSON from `ssqch new --format json` has
  `blueprint` in place of `archetype`. Hugo's `--kind` gets a hint naming `--blueprint`.
- Jinja is the default template language of the `ssqch` command, in place of Edge: the
  defaults are `templateFormats: ["jinja", "md", "html"]`, `markdownEngine: "jinja"` and
  `htmlEngine: "jinja"`. A site in Edge that relied on the defaults keeps working by setting
  them: `templateFormats: ["edge", "md", "html"]` (or the list it uses), `markdownEngine:
  "edge"` and `htmlEngine: "edge"` (`template_formats`, `markdown_engine` and `html_engine` in
  `sitesquatch.toml`). A site that lists `"edge"` in `templateFormats` but not the other two
  only needs `markdownEngine: "edge"`, and `htmlEngine: "edge"` if it has `.html` pages or
  layouts. The Rust library's `Config::new` still defaults to Edge, the engine it has without
  plugins, and so does an `ssqch` built without the `jinja` feature.
- `ssqch init` starts a site in Jinja (`src/_includes/layout.jinja`, `src/index.jinja`), and
  `ssqch init --starter docs` writes its layouts, render hook and containers in Jinja. Pass
  `--engine edge` for the starters as they were.
- Page bundles (`bundles: true`) and themes no longer copy a template the site doesn't render: a
  file in a template language that isn't in `templateFormats` (`private.edge` next to
  `index.md`, or in a theme), or a `.md` file, stays out of the output, since its front matter
  could be a draft. A theme's gets the same warning as the site's own. Copy one on purpose with
  `passthrough`.
- Rust library: `MarkdownEngine::render_html` doesn't take the page's path any more, and a
  layout's or hook template's `RenderContext::input_path` is that file, not the page's.

### Added

- `ssqch init` writes an `AGENTS.md` for coding agents (and a one-line `CLAUDE.md`,
  `@AGENTS.md`): what each file in the starter is, how to look a name up (`ssqch docs`), how to
  check a change (`ssqch build --format json`) and how to compare builds. It never replaces one
  that's there. `ssqch docs agents` prints it for a site that already exists.
- `ssqch docs`: the documentation of the installed version, from the binary, with no network
  or README on disk. Alone, it lists every command, config option, template function and module
  export with one line each. `ssqch docs base` (or `imagePlugin`, `toc`, `serve`, `--starter`)
  prints what the README says about it, `ssqch docs "content schemas"` prints a section, and
  other words search the text. Another generator's word says ssqch's: `ssqch docs pathPrefix`.
  `ssqch docs --from eleventy` (or `hugo`, `jekyll`, `zola`, ...) lists that generator's words
  with ssqch's for each, then its trailhead. `--format json` is for scripts and agents.
- `ssqch init --starter docs` takes `--engine` too: `jinja` (the default), `njk`, `edge`,
  `liquid`, `hbs` or `ejs`. Each one builds the same pages. The site starter gains `--engine jinja`,
  and `--engine njk` writes the Jinja templates as `.njk` files.
- A build warns about files in a template language the site has but doesn't list in
  `templateFormats`, which it leaves out, instead of leaving them out without a word:
  `index.edge isn't rendered: templateFormats is jinja, md, html. Add "edge" to render it, or
  list it in ignore.` (diagnostic code `template-formats`).
- `ssqch capabilities` reports the `defaults` (`templateFormats`, `markdownEngine`,
  `htmlEngine`) and the `starterEngines` that `ssqch init --engine` takes.
- EJS templates (`.ejs`): add `"ejs"` to `templateFormats` (and `markdownEngine: "ejs"` for
  Markdown). They run on the JavaScript engine built into ssqch, so no npm install, with
  EJS 3's tags and output, `include()` from `_includes`, and config filters and ssqch's
  functions in scope by name. `ssqch init --engine ejs` starts either starter in EJS, `ssqch import eleventy`
  carries `.ejs` templates over, and
  ` ```ejs ` fences are highlighted.
- `ssqch footprint [dir]`: what a build weighs, by kind of file (pages, images, CSS,
  JavaScript, fonts, ...), and its largest footprints, the heaviest pages and the heaviest other
  files. It reads the site's output folder or any build folder, with `--top N` and
  `--format json`.
- `budgets: { pages: "150 KB", images: "500 KB", total: "300 MB" }` (`[budgets]` in
  `sitesquatch.toml`): after each build, files over their kind's budget are a warning
  (`over-budget`).
- `serve: { run: [...] }` (`[serve] run` in `sitesquatch.toml`): programs `ssqch serve` starts
  with the server and stops with it, such as `npx @tailwindcss/cli ... --watch`. Their output
  is shown with the tool's name in front (`[tailwindcss] Done in 16ms`), they keep running
  across a config reload that doesn't change them, and stopping the server (Ctrl-C, SIGTERM)
  stops them and whatever they started. One that stops early is a warning. Builds don't run
  them. The README has a new "CSS and JavaScript" section, with a Tailwind example.
- When a page `ssqch serve` sends links a stylesheet or script that isn't in the output, a
  note on the page and a warning in the terminal say so (diagnostic code `missing-asset`),
  naming the `serve.run` tool that should have written it, and the warning repeats after each
  build until the file is there.
- Other generators' words that mean the same thing in ssqch work, as aliases, and say ssqch's
  name once (`note: pathPrefix works; ssqch calls it base (ssqch docs base)`; `--quiet` hides
  it, and a JSON report lists them in `aliases`, not `warnings`): the commands `dev`, `start`,
  `server`, `watch` and `generate`; the flags `--watch` and `--serve` (they serve), `-d`,
  `--destination` and `--pathprefix`; the config options `pathPrefix`, `dir`, `publishDir`,
  `outDir`, `markdownTemplateEngine` and `htmlTemplateEngine`; the front-matter keys
  `eleventyComputed`, `eleventyExcludeFromCollections`, `redirect_from` and
  `templateEngineOverride` (which used to be an error); and the filters `url`, `relative_url`
  and `markdownify` in Jinja, Nunjucks and Liquid. A front-matter alias takes ssqch's key's
  place in the cascade (a page's `computed` is above its folder's `eleventyComputed`), and a
  schema with `unknown: "error"` reads it as that key. Setting an alias and ssqch's name
  together, in one file, is an error. `ssqch docs --from <generator>` marks the ones that work.
- A `slugify` filter in every template language: `{{ "Pine Cone Crunch!" | slugify }}` is
  `pine-cone-crunch`. In Liquid it replaces Jekyll's, which turned an apostrophe into a dash.
- The other words from other generators get ssqch's name for them: a command (`ssqch check`),
  flag (`--drafts`), config option (`baseURL`, `config.addPassthroughCopy()`), filter
  (`absolute_url`, `jsonify`) or front-matter key (`eleventyNavigation`, `published: false`)
  is refused or warned about as before, now with ssqch's name for it and where to read more
  (`More: ssqch docs base`), and a `hint` in the JSON report. Every unknown config option is reported in one run. A folder with
  another generator's config and none of ssqch's gets a warning (`other-generator`) naming
  `ssqch import` (for Eleventy and Zola) and `ssqch docs --from <generator>`.
  Front-matter keys are warnings (`foreign-key`); they used to be ignored without a word. So are
  templates that read `eleventy.*` or Jekyll's `site.posts` (`foreign-global`), which print
  nothing or an empty list.
- Liquid's unknown-filter error names the filter (``unknown filter `upcse` (did you mean
  `upcase`?)``) instead of listing every filter there is.
- `image()` and `minify()` say which option or image format was probably meant
  (``unknown option "removeComment" (did you mean "removeComments"?)``).
- `console.warn` in a config or data file is one of the JSON report's `warnings` (code
  `console`) in `ssqch build --format json`.
- `--verbose`'s `Uninhabited` line covers Jinja, Nunjucks and EJS includes as well as Edge's,
  and says `templates` instead of `Edge templates`.
- Jinja and Nunjucks errors say which name was probably meant: a template that isn't there
  (`include`, `extends`, `import`) suggests a file in the includes folders (``can't include
  `partials/navv.jinja` (did you mean `partials/nav.jinja`?)``), and an unknown filter, test
  or function suggests one that exists, the config's own included. The name is quoted, so the
  lines under the error get carets under it.

### Fixed

- A page bundle copied a template in a language the site doesn't render as it was, front
  matter and all, so a draft beside a page was published (see Breaking).
- A file name that isn't ASCII (`森林步道.md`) crashed the build while looking for a date in it.
- EJS: a variable used only after `...` (`[...animals]`) wasn't defined; EJS tags in
  `permalink` and `computed` strings weren't rendered (`permalink: /<%= title %>/`); and a
  relative include (`./card.ejs`) in a theme's page or in a layout looked in the input folder
  instead of beside the file.
- `sassPlugin`: editing a partial beside a Sass file outside the input folder, or in a
  `loadPaths` folder, didn't rebuild the CSS while serving.
- `ssqch new --set draft=true` from a TOML blueprint with a table (`[extra]`) put the key in
  the table, so the page wasn't a draft. Keys go above the first table now, a key of the same
  name in a table stays the table's, and a value over several lines is replaced whole.
- `ssqch inspect /myindex.html` could show the page at `/my/`: `index.html` only ends a URL
  when it's a whole part of it, and the exact URL wins.
- `ssqch diff` called pages the same when whitespace that shows had changed: in an attribute's
  value (`title="pine  cone"`), or a blank line or indent in `<pre>`, `<textarea>`, `<script>`
  or `<style>`.
- A template error's message gives the file's own line (`posts/pine.md:8:`), as the lines
  printed under it and the JSON report's `line` already did. Template engines count from the
  end of the front matter, so it used to say `posts/pine.md:3:` for the same line.
- `ssqch.d.ts` declares `process` (`env`, `cwd()`, `platform`), so a config that reads
  `process.env` type-checks without `@types/node` (and still does with it). The docs starter's
  `docs.js` type-checks too.
- `ssqch serve` could leave a page unstyled after a CSS change until it was reloaded by hand.
  Swapping a stylesheet dropped the old one before the new one loaded, so a request that got
  an empty or half-written file (PostCSS empties the file before it writes it) left the page
  without CSS. Now the old stylesheet stays until the new one has loaded with rules, and one
  that doesn't load or is empty is tried again. The server also waits for a stylesheet or
  script another tool is writing to stop changing before telling browsers, and no longer
  misses one written while a build was running.
- `--quiet` quiets `ssqch init` (it listed the files and said camp is set up) and `ssqch serve`
  (it said `Squatch Watch is on.` and `Fresh tracks in ...` for every change): `serve --quiet`
  prints the address once, and then only warnings and errors.
- The error overlay in `ssqch serve` has a "Copy diagnostic" button (it says "Copied"), and
  Escape hides it like "Hide" does. It takes the keyboard focus when it opens, so Tab reaches
  its buttons, and gives it back when it goes.
- The docs starter has a "Skip to content" link, the first thing Tab reaches on each page, in
  every engine.

### Changed

- `ssqch serve` says where first: `Serving dist at http://localhost:8080/. Squatch Watch is
  on.` A script that waits for the line can match `Serving ` again, as it could before 0.4 (the
  ready file, `--ready-file`, is still the way to wait).
- A build's report has one themed line at most, the one that matters most: nothing to build, a
  first build (`First confirmed siting.`), files removed (`left no trace`), drafts
  (`unconfirmed`), then unused templates (`Uninhabited:`). The others say it plainly
  (`Drafts  3 left out`, `Unused: 2 templates ...`).
- The migration guides are trailheads, in `docs/trailheads/` ("Trailhead: moving from
  Eleventy"), and `ssqch docs --from <generator>` prints them. `ssqch import` points at
  `ssqch docs --from` instead of a file in the repository. The README's getting-started
  section is "Field guide: build your first site", and `ssqch capabilities` says "What's in
  the pack".
- The starters and examples have forest creatures in them: Owl's field guide, Beaver's build
  notes and Deer's shortcut in the docs starter, Raccoon's cache in the site starter's second
  post, and Owl, Beaver, Raccoon and Squirrel in the examples.
- While serving, the first build that works after one that failed says so: `Build recovered.
  Back on the trail. Built in ...`. It's the build's one themed line.
- `ssqch new` says which blueprint it used, or `the built-in blueprint` when the folder has
  none, and ends with `Field notes started.` (left out with `--quiet`). A page that's already
  there is refused as before: `src/posts/cedar.md already exists. Those tracks are taken;
  choose another file name (the file is left as it is)`.
- `ssqch docs` with words that find nothing suggests a next step when one of them leads
  somewhere: a generator's trailhead (`Try ssqch docs --from eleventy`), or a word that's a
  name or another generator's word (`Try ssqch docs base`). The JSON has it as `tryInstead`.
- `ssqch diff` ends a report that found differences with `Changes found: 3 pages and 1 other
  file (2 changed, 1 added, 1 removed); ... The stump has moved.`, to go with `The stump has
  not moved.`
- The site starter has two more field notes: *Raiders of the Lost Path* (the link checker, an
  old map and a renamed heading) and *The Cache of the Wild* (a data file that fetches with
  `cache`, and `--offline`).
- The examples are in the Ranger Station '76 palette, light and dark, like the starters.
- The `versioned-docs` and `islands` examples are written in Jinja. `component-docs` stays in
  Edge for its components with slots, and sets `markdownEngine: "edge"`.

## 0.4.0 - 2026-11-10

### Breaking

- Markdown turns on GitHub's extensions by default: heading `id`s, `{#id}` heading attributes,
  footnotes, task lists, bare URLs as links, `> [!NOTE]` alerts, and `:::` containers. Most
  sites only gain `id`s on their headings. A site that adds heading `id`s itself (in a transform,
  say) should drop that code or set `markdown: { headingIds: false }`, and one that writes `:::`
  or `[^1]` as plain text can turn `containers` or `footnotes` off the same way.
- `.html` and `.md` layouts run through `htmlEngine` and `markdownEngine` first, as pages do:
  a `.html` layout is now an Edge template by default. A site with `.html` layouts that hold
  literal `{{ }}` can set `htmlEngine: false` or rename them.
- A page without a `date` takes the date at the start of its file name (`2024-06-01-post.md`)
  before the file's modification time.
- A permalink ending in `/index.html` (`/about/index.html`) gives the page the URL `/about/`.
  It still writes the same file.
- A permalink or `computed` string with `{{ }}` (or `{% %}`) renders in the page's own template
  language instead of always in Edge: a `.liquid` page's permalink is Liquid, and a Markdown page's
  uses `markdownEngine`. Pages in Edge, and Markdown with the default `markdownEngine`, are
  unchanged. A Liquid, Nunjucks or Handlebars page whose permalink uses Edge syntax needs it
  rewritten in its own language.

- The `url()` filter that `rssPlugin()` added is gone. It returned its argument, so use the
  path itself (`absoluteUrl(post.url, site.url)`), or `withBase()` with the new `base` setting.
- The text `ssqch` prints has changed in places (below, "The Sasquatch voice"). A script that
  reads it should use `ssqch build --format json` or `ssqch serve --ready-file`, which haven't.
  What it would have matched: `Serving dist at ...` now starts with `Squatch Watch is on.`,
  `Changed: <file>` is `Fresh tracks in <file>`, `<n> broken links:` is `the trail goes cold on
  <n> broken links:`, and a site's first build prints `First confirmed siting.` before `Built
  in`.
- Rust API: `Config::clean` is `Config::leave_no_trace`, and `BuildReport` has new fields
  (`drafts`, `first_build`, `pages_changed`, `pages_new`, `pages_gone`, `unused`), so build one
  with `..Default::default()`. Config files don't have to change: `clean` still works there.
- Errors are red only on a terminal now. A script that matched the colour codes around
  `error:` in piped output should match the plain word.

### Added

- **The Sasquatch voice.** ssqch reports like a deadpan park ranger: what happened comes first,
  and now and then something large walks through the log. The rules are in `CLAUDE.md`: a
  themed line still names the file and what went wrong, JSON output and diagnostic codes stay
  plain, nothing is random, and a build never adds anything of its own to a site's output.
  - `leaveNoTrace: true` is the new name for `clean` (`leave_no_trace` in `sitesquatch.toml`):
    it removes only what earlier builds wrote, and leaves other tools' files alone. `clean`
    stays as another name for it; setting both is an error.
  - `ssqch serve` is Squatch Watch, and says `Fresh tracks in <file>` when a source changes.
  - A layout that leads back to itself names the loop instead of `layout chain is too deep`:
    `in index.md: we've passed this tree before. Layout loop: base.edge -> wrap.edge ->
    base.edge`. So do Edge includes and components (`Include loop: a -> b -> a`), which used
    to print `included from` 64 times.
  - A layout that isn't there says which one you probably meant: ``layout `bse` not found: no
    sightings in src/_includes (did you mean `base`?)``.
  - `ssqch serve` answers a URL that isn't there, in a site with no `404.html`, with a page of
    its own: where the trail went cold, the closest URL in the site, and a way back to the
    trailhead. It's never written to the output.
  - A port that's taken: `can't listen on port 8080: something else is squatting on it (--port
    0 picks a free one)`.
  - A production build counts the drafts it left out (`Drafts  3 unconfirmed (built in
    development only)`, and `drafts` in the JSON report), and a build with no pages says why
    (`Nothing sighted: no file in src matches templateFormats (edge, md).`).
  - The starter site is an amateur investigator's field notes: three short posts that each
    show one thing, a 404 page, and a footer that says `Built with SiteSquatch. Allegedly.`
    The docs starter's 404 page has several eyewitness accounts too.
  - `ssqch serve` reloads a browser only when the page it's showing came out different (a
    rebuild leaves identical pages alone, and the summary says how many changed), and swaps a
    changed stylesheet in place, so the page keeps its scroll position and its forms.
  - A build that fails while serving is shown in the browser, over the page, with the error
    and the lines it's about, and in the tab's title and icon. It only went to the terminal
    before, while the browser kept showing the old page. The next good build clears it.
  - The dev server gives a site without a `favicon.ico` a footprint for its tab, where there
    was a 404 on every page load. Each page links it as an SVG icon, since browsers only take an
    ICO or PNG from `/favicon.ico`.
  - "Did you mean" for a broken link (`/about/ -> /contactt/ (not found; did you mean
    /contact/?)`) and a missing `id`, a config key (`"templateFormat" isn't a config option
    (did you mean "templateFormats"?)`, and `output` at the top level says it goes in `dirs`),
    a plugin or Markdown option, and an Edge include that isn't there.
  - A template or schema error is followed by the lines it's about, numbered as the file is
    (a template engine counts from the end of the front matter), with carets under what the
    message names or under the schema field.
  - The `Pages` row says what's different from the last build to that folder: `(2 new, 1
    gone)`. The JSON report has them as `pages.new` and `pages.gone`.
  - `--verbose` names the Edge templates in the includes folder that nothing used in the
    build: `Uninhabited: 1 Edge template that nothing used in this build (...)`.
  - `ssqch completions <shell>` prints a completion script for bash, zsh, fish, PowerShell or
    elvish.
  - Colour codes are left out of errors when standard error isn't a terminal, or `NO_COLOR` is
    set (`FORCE_COLOR` keeps them).
  - The starters and the dev server's own pages use the Ranger Station '76 palette: soft
    white (or a green charcoal in dark mode) with neutral text, pine headings and navigation,
    burnt orange links and selection markers, avocado for selected navigation and code,
    harvest gold callout borders, a narrow four-color stripe under the header, and focus rings
    to match. The docs
    starter has a light and dark switch (it follows the system until the reader picks one),
    and its code highlighting matches. The dev server's 404 page shows the footprint as a trail
    patch (broad gold and avocado stripes in a pine ring), and a site without an icon gets a
    map-paper footprint on a pine circle in the tab (burnt orange while the build is broken).
  - `ssqch serve` prints the site's address after each build's report, not before the first
    one, so a long build doesn't push it out of sight.
  - Smaller things: `--offline` builds are `living off the cache`, `ssqch diff` with nothing
    to report adds that the stump has not moved, a panic inside the build says that something
    large walked through it and where to report the bug, and the dev server's responses are
    powered by pine cones.

- `base: "/repo/"` (or `ssqch build --base /repo/`) for a site served below the root of its
  domain, like a GitHub Pages project site. Templates and `page.url` stay as they are; ssqch
  puts the base in front of every URL from the site's root in the HTML it writes (attributes,
  `srcset`, meta refreshes, `url()` in styles), in redirect pages and in Sass output. The link
  checker and the sitemap know about it, `ssqch serve` serves the site under it, and
  `withBase(path)` and `ssqch.base` cover scripts, JSON and feeds.
- `ssqch import eleventy` does the mechanical part of moving an Eleventy site: it renames
  `*.11tydata.*` files, rewrites front matter keys and image attributes, drafts
  `ssqch.config.js` from the Eleventy config, and lists what's left to port with file and line.
  `ssqch import zola` does the same for a Zola site: `tags` out of `[taxonomies]`, `path` to
  `permalink`, a config drafted from `config.toml`, and a list for the Tera templates,
  shortcodes and sections. Both are dry runs unless `--write` is given.
- Themes: `theme: "themes/trail"` puts the site on top of a folder of includes, data, pages
  and files, and the site's own file wins at each path, in every template language. A theme
  can be a git repository pinned to a commit or tag (`"https://github.com/you/theme#v1.2.0"`),
  fetched once with `git` into `.cache/ssqch/themes/`: no package manager. Rust:
  `Config::add_theme`.
- `ssqch/elements`: `elementsPlugin()` loads a custom element's script (and stylesheet) only on
  the pages that have its tag. `like-button.js` in `src/elements/` is `<like-button>`, the tag's
  content is its fallback, and `ssqch:load="idle"` or `"visible"` delays the script until the
  browser is idle or the element is in view. The `islands` example uses it.
- `ssqch init --starter docs` creates a documentation site: a sidebar, breadcrumbs and
  previous/next links from `nav.yml`, a table of contents per page, notes, tabs, highlighted
  code, a front matter schema, the link checker, and optional Pagefind search. It reads without
  JavaScript, in light and dark.
- Nunjucks: a config filter is a tag too. `{% image "/a.png", "Alt" %}` prints what the
  function returns, and `{% callout "tip" %}...{% endcallout %}` passes it the content first
  (`{% markdown %}...{% endmarkdown %}` works the same way).
- Jinja and Nunjucks: `dateformat`, `timeformat` and `datetimeformat` filters (named formats or
  a `strftime` pattern), `now()`, `strftime()` and `isoformat()` on dates, and `pluralize`,
  `filesizeformat`, `striptags`, `cycler()` and `joiner()`.
- Highlighting for `edge`, `liquid`, `hbs`/`handlebars` and `mustache` fences: the template
  tags (keywords, filters, strings, comments) over highlighted HTML.
- More render hooks: `_includes/hooks/footnote-ref.*` and `footnotes.*` write footnote
  references and the notes in a site's own markup, and `hooks/redirect.*` writes the redirect
  pages of `ssqch/redirects`.
- `image(src, { name: "/assets/sponsors/acme" })` names an image's files and folder
  (`/assets/sponsors/acme-200.webp`) instead of using a hash of the source. A named file is
  encoded again when its source is newer.
- `smartPunctuation` leaves a `--` in front of a word alone, so command-line flags in running
  text (`--fix`) aren't turned into dashes.
- `ssqch serve` reads the configuration again when `ssqch.config.js` (or `sitesquatch.toml`)
  changes, or a module the config or a data file imports, so there's no need to restart it. A
  config that doesn't load is reported, and the last good one keeps serving. `--port 0` picks
  a free port. Rust: `cli::try_run_with` (a `configure` that can fail), `serve::serve_reloading`
  and `Config::add_config_file`.
- `fetch(url, { cache: "1h" })` saves a successful response in `.cache/ssqch/fetch/` and reuses
  it until it's that old, so rebuilds (and `ssqch serve`) don't ask the API every time. When a
  refresh fails and an older copy is there, the build uses it and warns. `"force-cache"`,
  `"reload"` and `"only-if-cached"` work, `ssqch build --offline` (or `SSQCH_OFFLINE=1`) answers
  only from saved copies, and the build summary has a `Fetch` line.
- Content schemas: `schemas: { posts: { fields: { title: "string", date: "date", status:
  "'draft' | 'published'", hero: { src: "file", alt: "string" } } } }` checks the data of every
  page tagged `posts` (or matching `files` globs) on each build, and reports every problem with
  its file and field. Types are short strings (`string?`, `string[]`, unions and literals,
  `file` for a path that has to exist), nested objects, or functions; `unknown: "error"` catches
  misspelled front matter keys. `ssqch types` adds the schemas to `ssqch.d.ts`, so
  `pages.byTag("posts")` is typed. Rust: `Config::add_schema`.
- `ssqch new` creates a page from an archetype: a file in `_archetypes/` (in the input folder
  or a theme) named after the folder its pages go in, such as `_archetypes/posts.md`, then
  `default`. Only front matter is filled in (`title`, `date` when the archetype has the key,
  and `--set key=value`); the body is copied as it is. `ssqch new posts --title "Pine cones"`
  names the file as the folder's other pages are named (a date in front, or a folder with an
  index file). Both `ssqch init` starters come with an archetype. A folder named
  `_archetypes` at the top of the input folder is no longer rendered as pages.
- For scripts and coding agents: `ssqch build --format json` prints one JSON report on standard
  output, with what the build wrote and its warnings and errors as data: each has a `code`, the
  `message`, the `file` and `line` when they're known (the line of the file, front matter
  included), the `field` for a schema problem and the `url` for a broken link. Progress lines,
  `console.log` and the output of `beforeBuild` commands go to standard error.
  `ssqch capabilities` (`--format json`) says what the binary supports: commands, optional
  features, template languages, config options, built-in modules and their exports, Node
  modules and globals. `ssqch serve --ready-file <file>` writes the URL, port and output folder
  once the first build is done. Rust: `sitesquatch::diagnostics` (`warn`, `Diagnostic`,
  `Diagnostics`) for plugins, and `serve::serve_reloading` takes a `ServeOptions`.
- `ssqch inspect <url or file>` shows where a page comes from: its template, layouts, date and
  collections, and for each value in its data, which level of the data cascade set it and
  which levels it replaced. `--field level` shows one value in full with every level that set
  it (`--field hero.alt` reaches inside), and `--format json` is for scripts. The site is read
  as a build reads it, up to rendering: `beforeBuild` hooks run, but no page is rendered or
  written. The README's "Where a value comes from" now gives the cascade's exact order.
- `pagination: { data: collections }` goes over the collections' names, for a page per tag
  without a custom collection. It used to fail with "pagination data `collections` is
  undefined".
- `ssqch diff <before> <after>` compares two builds: URLs added and removed, and for each
  changed page whether its text or markup changed, a changed title, and `id`s that are gone.
  Asset fingerprints, `integrity` hashes, the generator's version and whitespace between tags
  are ignored (`--exact` compares bytes), `--ignore <regex>` drops a site's own noise, and
  `--format json` is for scripts. Exits with 1 when the builds differ. Rust: `sitesquatch::diff`.
- npm packages: `import` and `require` find packages in `node_modules` the way Node does
  (`exports` with `import`, `require`, `node` and `default` conditions, `imports`, `main`,
  folders above the site, pnpm's symlinks). luxon, date-fns, lodash, markdown-it, highlight.js,
  prismjs, nunjucks, sanitize-html, html-minifier-terser and a dozen more were checked.
- CommonJS: `.cjs` files, `.js` files in packages without `"type": "module"`, and the site's own
  `.js` files that don't use `import` or `export` run with `require`, `module.exports`,
  `__dirname` and `__filename`. `_data/*.cjs` and `*.data.cjs` are data files.
  `createRequire` from `node:module`.
- `fetch()`, with `Headers`, `Request`, `Response`, `AbortController` and
  `AbortSignal.timeout()`. Requests run in parallel (up to 8 at once). A `fetch` cargo feature,
  on by default, about 2.3 MB.
- Timers (`setTimeout`, `setInterval`, `setImmediate`, `node:timers/promises`), which wait for
  real while a promise is waiting, as in Node.
- `URL` and `URLSearchParams` (WHATWG, from the `url` crate), `TextEncoder`, `TextDecoder`,
  `EventTarget`, and the Node built-ins `module`, `util`, `events`, `os`, `assert`, `timers`
  and `string_decoder`. `http`, `https`, `stream`, `child_process` and other server modules load
  (so packages that require them at the top work) but throw when used.
- A `markdown` config key (`[markdown]` in `sitesquatch.toml`): `headingIds` (`"github"`, the
  default, `"blackfriday"` to match Hugo's older anchors, or `false`), `headingAttributes`,
  `footnotes`, `taskLists`, `autolinks`, `alerts`, `containers`, `definitionLists`,
  `smartPunctuation` and `highlight`.
- Build-time syntax highlighting: `markdown: { highlight: true }` highlights fenced code with
  about 200 Sublime Text and TextMate grammars, as `hl-keyword`, `hl-string` and similar classes,
  and writes a stylesheet with GitHub's light and dark colors to `/highlight.css`. `{1,4-6}` in a
  fence's info string marks lines. It adds about 1.7 MB to the binary; build without the
  `highlight` feature of `sitesquatch` to leave it out.
- Render hooks: templates in `_includes/hooks/` (`heading`, `link`, `image`, `fence`, or
  `fence-<lang>` for one language), in any engine, decide how those parts of Markdown render.
  A fence hook gets the whole info string (`js {1,3} title="app.js"`), not just the language.
- Containers: `::: name args` blocks render through `_includes/containers/name.*` with the
  block's rendered Markdown as `container.content`, or as `<div class="name">` without a
  template. Alerts use a container template with their name when there is one.
- `page.headings` (`level`, `id` and `text`), for layouts and collections, and a `toc` filter that
  turns it into nested links: `{{{ toc(page.headings, { from: 2, to: 3 }) }}}`.
- A `markdown` filter (`{{{ markdown(summary) }}}`, or `markdown(title, "inline")` without the
  `<p>`), and `markdown(text, { inline })` from `ssqch` for config and data files.
- `ssqch/sitemap`: `sitemapPlugin({ url })` writes `sitemap.xml` from the pages the build wrote,
  leaving out `sitemap: false` pages, 404 pages, pages 2 and on of a split list, and `exclude`
  globs. On the blog it matches the hand-written `sitemap.edge` URL for URL.
- `ssqch/redirects`: `aliases` front matter and a `redirects` option, as redirect pages (meta
  refresh, canonical link, `noindex`), Netlify `_redirects` lines (`netlify: true`, added after the
  site's own `_redirects` template), or both.
- `assetsPlugin({ integrity: true })` adds `integrity="sha384-..."` to the `<link>` and `<script>`
  elements that load a fingerprinted file.
- TOML front matter between `+++` lines, and JSON or TOML after `---json` or `---toml`. `.md` sites
  also render `.markdown` files.
- `ignore` (globs of files that aren't pages), `draft: true` (built in development only),
  `bundles: true` (a folder's `index` page gets its other files copied next to it), and globs in
  `passthrough` (`{ "assets/**/*.png": "images" }`).
- `page.excerpt` (the HTML before `<!-- more -->`, or else the first paragraph) and a
  `readingTime(content)` filter.
- `strict: true`: printing an undefined value is an error, in Edge, Liquid, Nunjucks, Jinja,
  Handlebars and Mustache. Conditionals and defaults on missing values still work.
- Rust: `Config::add_generator` adds files made from the list of written pages (the sitemap and
  redirects plugins use it); the build writes them, records them for `clean`, and reports
  collisions with pages.
- `markdown.headingIds` also takes `"ascii"` (Unicode transliterated: `🦀` is `crab`, as Zola's
  anchors are) or a function of the heading's text, for a site's own slugs.
- `markdown: { indentedCode: false }`: lines indented four spaces are Markdown, not code.
- `dirs.layouts`: layouts in their own folder (`_includes/layouts`), so `layout: post` finds
  `_includes/layouts/post.njk`.
- `readData(path)` from `ssqch` reads a JSON, YAML or TOML file in config and data code.
- `Intl.Collator` and `String.prototype.localeCompare`, with `sensitivity`, `numeric` and
  `ignorePunctuation`, matching Node's order for English text.
- Nunjucks templates can use object literals (`{ title: x }`), properties that start with a
  digit (`site.404_page`), `===` and `!==`, macros with defaults before other parameters, string
  methods in JavaScript's or Python's spelling (`title.startsWith("A")`), and JavaScript `Date`
  methods (`page.date.toISOString()`). Jinja templates get the Python string methods.
- `ssqch build --verbose` lists every broken link instead of the first 20.
- `ssqch/sass`: `sassPlugin({ files: { "src/scss": "/css" } })` compiles Sass with grass (pure
  Rust), at the start of each build so fingerprinting and the link checker see the CSS. About
  2.7 MB; the `sass` feature of `ssqch` (on by default).
- Navigation helpers for templates: `navTree(nav, page.url)` marks the current page and its
  sections in a tree from data, `navPager` gives previous and next, `navBreadcrumbs` the trail,
  and `pagesTree(collection)` builds a tree from `nav` front matter.
- `lastModified: "git"` (or `"file"`) sets `page.lastModified` from the last commit that changed
  each page's file, with one `git log` per build. The sitemap uses it for `<lastmod>`.
- `beforeBuild` and `afterBuild` can run programs: `{ run: "npx -y pagefind --site dist" }`
  (and `before_build`/`after_build` lists in `sitesquatch.toml`). The README's Search section
  uses it for Pagefind.
- A `highlight(code, lang)` filter, and `container.source` (a container's lines as written) for
  container templates. `:::tip[Title]` gives the arguments `Title`.
- Rust: `Config::add_file_builder` for files built from their own sources at the start of a
  build, and `Config::run_before_build`/`run_after_build`.
- Examples in `examples/sites/` (`blog-tags`, `blog-categories`, `docs-sidebar`,
  `glossary-docs`, `versioned-docs`, `component-docs`, `reference-pages` and `islands`), each
  built in CI with the link checker, and guides in `docs/guides/` for moving from Zola,
  Eleventy, Docusaurus, MkDocs, Hexo and component frameworks (Astro, VitePress, Next.js,
  Gatsby).

### Faster

- `navTree`, `navPager` and `navBreadcrumbs` index a tree once instead of walking all of it
  for every page. A 9,000-page site with a 9,000-entry sidebar went from 5.2 s to 1.5 s.
- The link checker looks each target up on disk once, not once per link (1.6 s to 0.5 s for
  1.4 million links).
- Liquid: a config filter no longer tries to parse every string it's given as a date, which
  compiled a regular expression each time. The same site in Liquid went from over 7 minutes
  to 12 s, and any Liquid site that calls config filters gains.

### Fixed

- A version tag on a commit whose CI failed no longer publishes a GitHub release with no
  binaries, marked Latest (which broke the install scripts' `latest` links, as 0.3.4 did for
  a while). The CI check now runs after the builds, where its failure stops the release.
- `AbortSignal.timeout(Infinity)` (or any huge number) no longer stops the build with a panic.
- A TOML date written without quotes (`date = 2024-01-02`, in `+++` front matter or a `.toml`
  data file) is read as a date. It failed with "can't parse date".
- In Edge, `{{ image(src) }}` calls the `image` filter on a page whose data has an `image`
  field. The field shadowed the filter, and the call failed with "is not a function".
- `computed.date` is the page's date (in collections, feeds and `page.date`).
- Redirect pages keep the old URL's `#fragment`, `aliases` without a leading `/` are from the
  site's root, and an alias like `/releases/1.85.0` is a folder, not a file.
- Page bundles don't copy ignored files or templates.
- A `link` render hook gets `mailto:` in `link.href` for `<user@example.com>`.

- Pages paginated over a collection (`pagination: { data: collections.categoryPages }`) see each
  item's `content` and `page.excerpt`. They rendered before any page's content existed.
- A page that includes or imports a template that reads `collections` (a macro in
  `_includes/macros.njk`, say) renders after the collections are complete, as a page that reads
  them itself does. Only the page's own body counted before.

## 0.3.4 - 2026-11-10

- **Security:** `ssqch serve` could be asked for any file on the machine: `/%2Fetc/hosts`
  decoded to a path that replaced the output folder. Request paths are decoded first and have
  to stay inside the output folder now. The server only listens on localhost, but a web page
  open in the same browser could have made the request.
- `ssqch serve` no longer rebuilds in a loop when the input folder is the project root (the
  default `dirs`). Each build rewrote `.cache/ssqch/output-files.json`, which is inside the
  watched folder, and that counted as a change. Changes under `.cache`, `.git` and
  `node_modules` are ignored, the list is only written when it changes, and a source written
  again with the same contents (by a `beforeBuild` hook, say) isn't a change either.
- `ssqch serve` on Linux no longer counts reading a file as a change to it. In a site whose
  input folder is the project root, files that were read all the time (by the server, an
  editor or an indexer) could hold a rebuild back for as long as the reads went on. A burst of
  changes is also waited on for a second at most.
- Liquid: `{% include "nav.html" %}` with the name in quotes finds the file. Only the unquoted
  form (`{% include nav.html %}`) did.
- Liquid: a config filter no longer tries to parse every string it's given as a date, which
  compiled a regular expression each time. Sites that call config filters from Liquid build
  much faster.
- A date written without quotes in a `.toml` data file (`updated = 2024-01-02`) is its text
  (`2024-01-02`) in templates, not an object.

## 0.3.3 - 2026-11-09

- A mistake in `ssqch.config.js` names the file once (`ssqch.config.js: dirs.ouput isn't
  supported`), not twice, and `ssqch.config.mjs` errors name that file.
- `ssqch --help` describes `--quiet` (only warnings and errors) and `--verbose` (also list the
  slowest images to encode) correctly.
- README: the tutorial's code blocks no longer start with a filename comment, which put text
  before the front matter and broke the build when copied as they were. The Liquid example
  imports `defineConfig`, and the Netlify example pins a current release.

## 0.3.2 - 2026-11-09

- Fix unstyled pages when running `ssqch serve` after a production build without the CSS and JS
  watchers. A production build renames `index.css` to `index.<hash>.css`, and development
  pages linked the plain name, which no longer existed. `ssqch/assets` now links to the
  fingerprinted copy in that case, with a warning that names it.

## 0.3.1 - 2026-11-09

- `ssqch init --engine liquid` (or `njk`, `hbs`) starts the site with a layout and home page in
  that template language, and a config that lists it in `templateFormats` and uses it for
  Markdown. The default is still Edge.
- Homebrew: releases publish a formula to `reverentgeek/homebrew-tap`, so
  `brew install reverentgeek/tap/ssqch` works on macOS and Linux.
- GitHub Actions: `reverentgeek/setup-ssqch` installs a prebuilt ssqch on Linux, macOS and
  Windows runners.

## 0.3.0 - 2026-11-09

### Breaking

- The `templateEngineOverride` front-matter key is now `render`. Rename it in your templates
  (`render: md`). A build that finds the old key stops with an error that says so. `render` also
  takes a list (`render: [edge, md]`) and `false`, which writes the body without processing it.

### Added

- The macOS binaries are signed with a Developer ID and notarized by Apple, so a binary
  downloaded with a browser runs without a Gatekeeper warning.
- `clean: true` in the config (or `clean = true` in `sitesquatch.toml`) deletes stale files from
  the output: pages and passthrough files an earlier build wrote that this one didn't, like a
  deleted post, and the folders they leave empty. Each build lists what it wrote in
  `.cache/ssqch/output-files.json`, so files other tools write into the output are never touched.
  Off by default.
- `cargo binstall ssqch` installs the release binary instead of compiling (with
  [cargo-binstall](https://github.com/cargo-bins/cargo-binstall)).
- Template engines in the config: `engines: { ext: (source, data) => html }` (or an object with a
  `render` method, sync or async). Add the extension to `templateFormats` to render those files,
  use it for layouts, or name it in `markdownEngine`.
- Liquid templates: add `"liquid"` to `templateFormats` to render `.liquid` pages and layouts, or
  use `markdownEngine: "liquid"`. Config filters work as Liquid filters, `include` and `render`
  read from `_includes`, and Jekyll's filters and `include` parameters are there too. Liquid adds
  about 2 MB to the binary; Rust builds can leave it out with `--no-default-features`.
- Nunjucks and Jinja templates (`.njk`, `.jinja`, `.j2`) with minijinja: config filters work as
  filters and functions, `include`, `extends`, `import` and `from` read from `_includes`, output is
  HTML-escaped (a layout's `content` is safe), and errors name the line. In `.njk` files,
  Nunjucks' `elseif` and `for key, value in object` work too.
- Handlebars and Mustache templates (`.hbs`, `.handlebars`, `.mustache`): config filters are
  helpers, every file in `_includes` is a partial, and Mustache sections, inverted sections and
  `{{.}}` work. Data is converted to JSON per page, so dates are ISO strings.

### Changed

- Markdown escapes `"` in text and inline code as `&quot;`, like the CommonMark reference
  renderer. Raw HTML in Markdown is left as written.
- The minifier shortens attributes (`shortenAttributes`, on by default): boolean attributes lose
  their values (`defer="defer"` becomes `defer`), and whitespace that doesn't matter comes out of
  `class`, `srcset`, `sizes`, URL attributes and the viewport `<meta>`. On the blog, quote
  escaping adds about 10 KB of HTML and the attribute changes save about 4 KB.

## 0.2.7 - 2026-11-09

### Added

- `ssqch init [dir]` creates a starter site: `ssqch.config.js`, a layout, a home page, a post
  with directory data, a data file, editor types and a `.gitignore`. It never overwrites an
  existing file.
- `ssqch types` writes `ssqch.d.ts`, type definitions for `ssqch.config.js` and the `ssqch/*`
  modules, so editors autocomplete and check configs (with `checkJs` in `jsconfig.json`).
- Rust: `sitesquatch::cli::run_with` lets a binary add its own subcommands
  (`ExtraCommand`), and `sitesquatch::cli::clap` re-exports the clap it uses.

## 0.2.6 - 2026-11-08

### Fixed

- Windows: relative paths handed to templates and JavaScript (`page.inputPath`, a transform's
  `inputPath`, the hook event's `dirs`, the build log) use `/`, so `byGlob()` matches. Paths
  are canonicalized without the `\\?\` prefix, so `image()` finds its files, and
  `import.meta.url`, `pathToFileURL` and `fileURLToPath` handle `file:///C:/...` URLs.

### Added

- The crates are on crates.io: `cargo install ssqch --locked --features avif`.
- Prebuilt binaries for macOS (Apple Silicon and Intel) and Windows (x86_64), alongside Linux,
  with a PowerShell installer for Windows. Each one runs a smoke test on its own platform
  before a release is published.
- CI runs the tests on Windows too.

## 0.2.5 - 2026-11-08

### Added

- Links to local images (`<a href="/photos/big.jpg">`, the click-to-enlarge pattern) point at a
  generated copy: the image's own format (JPEG, PNG), at its own width capped at the largest of
  `widths`. Before, they pointed at the source file, which isn't published, so they were broken.
  Copies are cached and named like the rest; a copy the `<picture>` already uses is reused. Turn
  it off with `linkedImages: false`, or per link with `ssqch:ignore` on the `<a>`.

## 0.2.4 - 2026-11-08

### Added

- A link checker: `linksPlugin(options)` from `ssqch/links`. After each build, every internal
  `href`, `src` and `srcset` URL in the HTML has to point at something in the output, and a
  `#fragment` at an `id` on that page. External links, and paths a Netlify `_redirects` file
  covers, aren't checked. Broken links fail production builds and are warnings in `ssqch serve`.
  Options: `anchors`, `ignore` and `fail`.
- `node:crypto` in configs and data files: `createHash` (`md5`, `sha1`, `sha256`, `sha384`,
  `sha512`) with Node's `update()` and `digest()`, and `getHashes()`.

### Fixed

- `ssqch serve` reloads the browser when another tool (a PostCSS or esbuild watcher) writes a
  CSS or JavaScript file into the output folder. Before, a CSS edit could reload the page before
  the new CSS was written, leaving the old styles until the next change.

## 0.2.3 - 2026-11-08

### Fixed

- `ssqch --version` and `--help` name the binary (`ssqch 0.2.2`), not the library crate
  (`sitesquatch 0.2.2`). A site's own Rust binary shows its own name.

### Added

- Asset fingerprinting: `assetsPlugin({ files })` from `ssqch/assets`. Templates link plain
  paths like `/assets/index.css`; production builds rename each listed file in the output to
  `index.<hash>.css` (8 hex characters of a content hash), delete older fingerprinted copies,
  and rewrite every `href` and `src` that points at it. `ssqch serve` keeps the plain paths.
  `assetUrl(path)` returns the URL to use elsewhere.
- Releases run a smoke test before publishing: the Linux binary has to be static, report its
  version, and build a small site with AVIF and WebP images.

## 0.2.2 - 2026-11-08

### Fixed

- Images with a color profile other than sRGB (Display P3 from iPhones and Macs, Adobe RGB,
  Generic RGB, display profiles) are converted to sRGB before encoding, instead of having the
  profile dropped. Their colors no longer look washed out. Against macOS ColorSync's conversion,
  the result is within about one level (0-255) on average. Images without a profile, or with an
  sRGB one, are unchanged, and only converted images get new file names, so an upgrade
  re-encodes just those. The build summary counts them ("converted to sRGB").
- Profiles that can't be converted, such as the HDR (PQ, gain map) profiles of newer iPhone
  photos, no longer stop the image from being processed: it's encoded as before, with a warning
  that suggests converting the source to sRGB.

## 0.2.1 - 2026-11-08

### Changed

- The static Linux build (`x86_64-unknown-linux-musl`) uses mimalloc instead of musl's
  allocator, which was slow under a build's many threads. A warm build of the ReverentGeek blog
  on a GitHub runner went from 0.73 s to 0.30 s, the same as a glibc build; a cold build (every
  image encoded) went from 301 s to 283 s. Peak memory during a cold build is higher: about
  700 MB, up from 368 MB.

## 0.2.0 - 2026-11-08

The first release.

### Breaking

Eleventy compatibility is gone. Sites configured like Eleventy need these changes:

- **The config.** `ssqch.config.js` exports `defineConfig({ ... })` from `ssqch`: an object, or a
  function that gets `{ env, serving }` and returns one. Instead of calling `config.addFilter()`,
  `addCollection()` and the rest, set `filters`, `data`, `collections`, `transforms`,
  `passthrough`, `watch`, `beforeBuild`, `afterBuild` and `plugins`. Directories are `dirs`
  (not a returned `dir`); `markdownTemplateEngine` and `htmlTemplateEngine` are `markdownEngine`
  and `htmlEngine`; `setDataDeepMerge()` is `deepMerge`. Shortcodes are filters.
- **Plugins** are pieces of config (or functions that return one) in `plugins`, not functions
  that receive the config. Two plugins defining the same filter, data or collection name is an
  error.
- **Collections** get `pages.all()`, `byTag()`, `byTags()` and `byGlob()` instead of `getAll()`,
  `getFilteredByTag()` and so on. **Transforms** are `(content, page) => content`, with `url`,
  `inputPath` and `outputPath` on `page` instead of `this`.
- **Hooks** are `beforeBuild` and `afterBuild` (were `eleventy.before` and `eleventy.after`), and
  get `{ env, serving, dirs }`, plus `written` (a list of paths) after the build.
- **Built-in modules** are `ssqch/image`, `ssqch/rss` and `ssqch/minify`. The Eleventy package
  names (`@11ty/eleventy-img`, `@11ty/eleventy-plugin-rss`, `eleventy-plugin-edgejs`,
  `eleventy-plugin-broken-links`, `html-minifier-terser`) no longer resolve.
  - `imagePlugin(options)` replaces `eleventyImageTransformPlugin`, and `image(src, { widths,
    formats })` replaces `Image()`. Encoder settings (`webpQuality`, `avifQuality`, `avifSpeed`,
    ...) go on `imagePlugin()`; sharp options (`sharpWebpOptions`, `effort`, `transform`) and
    `image()`'s `outputDir` and `urlPath` are errors.
  - `rssPlugin()` adds the feed filters; `convertHtmlToAbsoluteUrls` is `htmlToAbsoluteUrls`.
  - `minifyPlugin(options)` minifies HTML output. `minify(html, options)` takes
    `collapseWhitespace`, `removeComments` and `shortDoctype`, all on by default.
- **Templates and data:** the template global is `ssqch` (was `eleventy`); front matter uses
  `computed` (was `eleventyComputed`) and `excludeFromCollections` (was
  `eleventyExcludeFromCollections`); template and directory data files are `*.data.js` and
  `*.data.json` (were `*.11tydata.*`); image attributes are `ssqch:widths` and `ssqch:ignore`
  (were `eleventy:widths` and `eleventy:ignore`).
- **Environment:** `ELEVENTY_ENV` is no longer read. Use `--env`, `SSQCH_ENV` or `NODE_ENV`.
- **Rust API:** `Config::markdown_template_engine` and `html_template_engine` are `markdown_engine`
  and `html_engine` (also the `sitesquatch.toml` keys); `CollectionApi::get_all`,
  `get_filtered_by_tag` and `get_filtered_by_tags` are `all`, `by_tag` and `by_tags`;
  `add_shortcode` is gone (use `add_filter`).

### Added

- A summary after every build: pages written, files copied, images encoded and reused, the
  output folder's size, and how long each phase took. Plugins add lines with
  `Config::add_summary`.
- CI: tests with and without AVIF on Linux and macOS, and clippy.
