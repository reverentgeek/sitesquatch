---
title: "Has the stump moved? Comparing two builds"
navTitle: "Compare two builds"
description: "See which pages changed, moved, or disappeared after an edit or upgrade."
---
<img align="right" src="../../../docs/assets/stickers/footprint.svg" alt="" width="96">

A build that succeeds isn't proof that an upgrade, a refactor or a migration left the site alone. `ssqch diff` compares two output folders and says what changed, which is better evidence than most sightings get:

```sh
ssqch build --output dist-before   # before the change
# upgrade ssqch, edit a layout, move to another template language...
ssqch build
ssqch diff dist-before dist
```

```text
Comparing dist-before with dist
Ignoring asset fingerprints, image ids, integrity hashes, the generator's version, Vue's and Astro's scope ids and fragment markers, whitespace between tags, and how tags are written where browsers read them the same (attribute order, quotes, entities, percent-encoding in URLs, `<br/>`) (--exact compares bytes).

Added (1)
  + /trails/cedar/

Removed (1)
  - /trails/old-growth/

Changed (2)
  ~ /assets/index.css  (index.3f2a1b4c.css -> index.9d8e7f6a.css)
      - body { color: #222 }
      + body { color: #111 }
  ~ /trails/  (text and markup)
      ids removed (links to them break): #old-growth
      - <h2 id="old-growth">
      - Old growth
      + <h2 id="cedar">
      + Cedar

If a folder held an earlier build, its leftover files are among the added and removed: to rule that out, build each side into an empty folder.

Changes found: 3 pages and 1 other file (2 changed, 1 added, 1 removed); 148 pages and 4,730 other files are the same. The stump has moved.
```

- **What's ignored:** differences that don't change what a visitor gets. A fingerprinted file (`index.3f2a1b4c.css`: eight hex digits before the extension, unless they read as a date; or Vite's and Rollup's eight base64url characters, `style.Bfpn8qS8.css` and `index-D_xVD091.js`) is matched with its counterpart and compared by content, `integrity` hashes, the generator's version, Vue's scoped-style attributes (`data-v-ba3e0d0a`) and server-rendering markers (`<!--[-->`, `<!--]-->`, `<!---->`) and Astro's `data-astro-cid-*` are left out, and HTML is compared as a list of tags and text, so whitespace between block tags doesn't count. A space next to an inline tag (`a <b>b</b>`) does, and so does whitespace inside `<pre>`, `<script>`, `<style>` and `<textarea>` (blank lines and indents included) and inside an attribute's value. `--exact` compares bytes instead.
- **What each page says:** whether its text, its markup or both changed, a changed `<title>`, any `id`s it no longer has (links to those anchors break), a changed canonical link (`canonical link: https://example.com/a/ -> https://example.com/a`) or refresh redirect (`redirects to: /new/ -> /newer/`), where search engines and readers end up, and `only dates changed (2025 -> 2026)` when every change on it is a date or a year. A feed (RSS or Atom) says which entries went and came, by their `<guid>` or `<id>` (else their link), since readers' apps track them by it: `feed entries removed (readers see them go): tag:a`.
- **Removed, and redirected:** a matching rule in the second build's `_redirects` appears beside the removed URL (`- /old/ (redirected to /new/)`). The JSON's `redirects` maps each removed URL to the destination as written in the rule. Use the redirect check below to see where the rule actually leads in the new build.
- **Dates that changed:** when changed files differ only in dates or years, the summary says how many (`All 94 changed files differ only in dates or years`), and the JSON has `onlyDates: true` for each. The usual cause is a page with no `date` of its own (none in front matter or the file name): its date is the file's modification time, which a fresh checkout, a copy or another generator sets differently (Eleventy uses the file's creation time), so a footer with `{{ page.date.getFullYear() }}` changes on every page. Give pages that print it a `date`, use `{{ now() | dateformat("%Y") }}` for a copyright year, or `--ignore` the pattern while comparing.
- **Your own noise:** `--ignore <regex>` leaves matching text out of both sides, like a build date in the footer: `--ignore 'Built on [^<]+'`. The pattern is Rust's regex syntax, close to JavaScript's but without look-ahead, look-behind and backreferences. Repeat it for more patterns. It works with `--exact` too, for "byte for byte, but this": `--exact --ignore 'object at 0x[0-9a-f]+'` checks every byte except a Python memory address. As in Rust, `\d` and `\w` take any script's digits and letters, flags at the start (`(?i)`) work, and so do named groups; a pattern it can't take is refused with the spot under a caret.
- **Part of the site:** `--only '**/*.html'` compares only matching files, and `--exclude 'img/**'` leaves matching files out (both repeatable; `--exclude` applies after `--only`). A glob that ends in `/` is that folder (`--only /posts/pine/`, as the page's URL is written), and `--only` that matches no file in either build is an error. A file left in an output folder by an earlier build is an added or removed file too, so build each side into an empty folder.
- **Where on the page:** a page's changes say which heading they're under, `@ under #its-id` (or its text in quotes when it has no id), when that's another heading than the change before's; the JSON has it as each hunk's `at`. A change on more than one file says so only when it's under the same heading on every one of them (a footer under "Visit"); under each page's own heading, it has no place.
- **Longer diffs:** each file shows 10 changed lines; `--lines 0` shows them all.
- **Nothing to report:** `No differences: 148 pages and 4,730 other files are the same. The stump has not moved.`
- **Scripts and agents:** `--format json` prints the same report as JSON (`schemaVersion: 1`), and the exit code is 0 when the builds are the same, 1 when they differ and 2 on an error, like `diff`.

It works on any two folders of HTML, so it can also compare another generator's output with ssqch's while you move a site over.

**Expected in a move:** a group whose change every move from a component framework has is named under it: the old generator's client app (VitePress's, Astro's islands, Next.js's, Gatsby's scripts and page data), which ssqch doesn't write since its pages are HTML, and Shiki's inline colors where ssqch's highlighter writes classes. They're not mistakes in the port; `--format json` gives such a group `known`, what it is.

**Article text:** `ssqch diff ref dist --text` says how much of each page's article text is the same in the two builds, word by word: the text in `<main>` (or else `<article>`, or `<body>`), without its scripts, styles and comments, compared with the same edit script as the rest of `ssqch diff`. It's the number for a move that can't be byte for byte, from a framework whose client app is in every page or whose highlighter colors code its own way: `Identical: 99 of 109; at least 99%: 106; at least 95%: 109`, `All the words together: 99.9% of 125,249 match` (a real-world move from VitePress), then the least alike pages first with their percentages (`--lines` says how many; `0` for all), the pages the second build doesn't have, and the ones with no text. `--only`, `--exclude` and `--ignore` work as above. It exits with 0 when the text matches on every page and 1 when it doesn't; `--format json` has `summary` (`pages`, `identical`, `atLeast99`, `atLeast95`, `words` and `match`, a share from 0 to 1) and `pages` (each one's `url`, the words `before` and `after`, `null` for a page the second build doesn't have, and its `match`).

**Several builds:** give it three or more folders and it lists what varies between them instead: `ssqch diff ref-1 ref-2 ref-3`. Build the same site the same way into each (from fresh copies: `ssqch baseline`, below, does that for another generator's build), and it names each file that isn't the same in all of them, which builds agree (`ref-1, ref-2 agree; ref-3 differs`, or `only in ref-2`), and the lines that differ between the most common version and the next. "The same" is what a diff of two calls the same, so fingerprints and whitespace between tags don't count (`--exact`, `--ignore` and `--only` work as above). Do it first when moving a site from another generator: if its own build changes by itself (Jekyll printing the build's time, ids from `Math.random()`), pin that or `--ignore` it before comparing its output with ssqch's. The exit code is 0 when every build is the same and 1 when something varies; `--format json` has `runs`, `same`, `summary` (`varies`, `steadyPages`, `steadyFiles`) and `varies` (each file's `url`, `path`, `kind`, `versions` with their `runs` and `missing`, `changedLines` and `hunks`).

## `--check-redirects`

> [!NOTE]
> **Not released yet.** This ships with the next version of ssqch.

- `--check-redirects` follows local redirects for removed URLs that match a rule in the second build's `_redirects`. Run `ssqch diff dist-before dist --check-redirects` after moving a page. If `/old/` redirects to `/new/` and the page at `/new/` exists with the anchors readers could link to on `/old/`, the check reports `/old/ -> /new/ (ok)`. It follows chains, expands named placeholders and splats, and follows HTML meta refresh on a landing page. An existing file takes priority over an ordinary rule. A forced rule (`301!`, for example) takes priority over a file. `--only` and `--exclude` choose which removed URLs to check. Destinations are checked against the entire second build. The flag works with `--exact`. Use it with two output folders. Combining it with `--text` or passing three or more folders exits with 2. For a worked example with a broken bookmark and a CI script, run `ssqch docs "Checking a URL move" --all`. [Checking a URL move](checking-a-url-move.md)

- `--check-redirects` reports `missing` for a destination absent from the new build, `loop` for a redirect cycle, `not-found` for a rule serving a 4xx response, and `missing-anchor` when a landing page lacks the destination fragment or, with no explicit fragment, IDs from the removed page. External URLs, conditional rules, unsupported rules such as rewrites, chains longer than 32 hops, and redirect destinations that exceed 16,384 characters after expansion or resolution are `unverified`. The check reads up to 32 MiB per file. A redirect is `unverified` if a required old or new HTML page is unreadable, resolves outside its build, or exceeds that limit. The diff exits with 2 if `_redirects` exists but is unreadable, resolves outside the second build, exceeds that limit, or is something other than a regular file. The check uses files on disk and makes no network requests. For host-specific behavior, check the deployed site.

- `--check-redirects` can infer a base path when the rules share a literal first folder that is absent from both builds. For example, if the base is `/repo/`, a rule from `/repo/old/` to `/repo/new/` can land on `new/index.html` in the second build. A hop outside the inferred base is `unverified`. With `--format json`, `redirectChecks` is empty when no selected removed URL matches a rule. Each entry has `from` (the removed URL), `to` (the last destination reached or attempted), `chain` and `status`. `chain[0]` is the starting URL with any inferred base and can include a fingerprint from the actual filename. The remaining elements show the redirect hops. Some entries also have `reason` and `missingIds`. The `redirects` field still records the raw destinations and uses only the second build to infer a base. Redirect statuses do not affect the usual diff exit codes.

## Reference builds

**Reference builds:** before comparing a move's output with the site its old generator built, make that build trustworthy: `ssqch baseline "<command>"` runs the old generator's build command in fresh copies of the site, three times, and compares the builds, so what changes by itself (the build's time, ids from `Math.random()`) is known before anything is compared with ssqch's:

[A move, step by step](agents.md#a-move-step-by-step) has `baseline`'s output for builds that agree and for builds that vary, with `ref-common` and the `--ignore` that goes with it.

```sh
ssqch baseline "npx @11ty/eleventy"                        # .cache/ssqch/baseline/ref-1 to ref-3
ssqch baseline "bundle exec jekyll build" --commit main    # the commit before the move
ssqch build && ssqch diff .cache/ssqch/baseline/ref-1 dist
```

**Does my build repeat?** On an ssqch site, the same command checks that a build comes out the same from a fresh copy, three times, with the clock pinned: `ssqch baseline "npx ssqch build" --from dist` ends `Every build is the same` or lists what differs between them (a date read from the clock, a random id), before a deploy or a cache depends on it.

- **The copies:** each build runs in a copy of its own in `.cache/ssqch/baseline-copies/` (removed afterwards): the files git would commit (tracked files, and new ones it doesn't ignore), or with `--commit <rev>`, that commit, checked out as a worktree. `--patch <file>` applies a patch (as `git diff > fix.patch` writes it) to each copy before it's built, for a commit that needs a fix to build at all (a dependency that moved, a script that broke); a patch that doesn't apply stops the run, with git's reason. Outside git, every file but `node_modules`, `.cache` and the output. What the site has installed, which git ignores, is linked into each copy, not installed again: `node_modules`, Bundler's `.bundle` and the folder its config gives gems (`BUNDLE_PATH`, or `vendor/bundle`), and a Python `.venv`; `--link <path>` (repeatable) links another folder of the site. A tool that won't follow a link out of its folder gets copies instead: Hugo's `js.Build` refuses a `node_modules` that resolves outside the project, so for a `hugo` command they're copied, and `--copy-installs` copies them for any other. The copy is copy-on-write where the file system has it (APFS, Btrfs, XFS), so it's quick even for a large `node_modules`. The command runs with the `PATH` ssqch has, so put the version of a language the installs were made with first on it (gems installed for Ruby 3.3 don't load in Ruby 4: `PATH=<ruby 3.3's bin>:$PATH ssqch baseline "bundle exec jekyll build"`).
- **The pinned clock:** every file's time is set to the commit's (2026-01-01 outside git), so pages dated by their file's time agree, and the command runs with `TZ=UTC` and `SOURCE_DATE_EPOCH` set to that time. A generator that reads its own clock doesn't see those: Jekyll's `site.time` is pinned for it (`jekyll build` gets `--config _config.yml,<a time: file>`, or the time file last in the `--config` list it gives, and the summary says so; and when its build has GitHub Pages' placeholder `https://github.com/pages/...` URLs, which jekyll-github-metadata writes when it can't tell which repository the site is, `baseline` warns: give it `PAGES_REPO_NWO=owner/repo`); for another, set the time in its config and give the command. On Linux, a file's creation time can't be set, so a generator that dates an undated page by when its file was created (Eleventy does) gives it the copy's time: give those pages a `date`, or let `ssqch diff` say `only dates changed`.
- **The builds:** `--from <dir>` is the folder the command writes, `_site` unless you say (Eleventy's and Jekyll's; Hugo writes `public` and Astro `dist`), and each is moved to `.cache/ssqch/baseline/ref-1`, `-2` and `-3`, where neither generator reads them as pages (`--to .refs/jekyll` makes `.refs/jekyll-1` and so on, and the folder it needs). `--runs 1` makes one build and compares nothing; a build of that name an earlier, longer run left is removed. The command's own output goes to standard error, and `--quiet` leaves it out.
- **`ref-common`, the most common version of each file:** with three builds or more and something that varies, `baseline` also writes `.cache/ssqch/baseline/ref-common` (beside the builds, named after `--to`): the build most like the others, with each varying file's most common version put in (and a file most builds lack left out). The `Next:` line compares with it, and so should you: a race (one real-world site's style guide needed 170 builds to settle) has no one build to trust. `--runs 20` or more counts the versions better.
- **The comparison:** the builds are compared as `ssqch diff a b c` compares them (**Several builds**, above), grouped: three Jekyll builds of one real-world site vary on 380 files, all of them one group, the build's time in each page's `article:published_time` and JSON-LD. With more than four builds in a version, the list is a count (`34 of 50 builds (ref-1, ref-2, ref-4, ...) agree`), so `--runs 50` shows how often a race comes out each way, and the summary names the build most like the others (the most common version of the most files that vary; `ssqch diff a b c --format json` has it as `typical`), and the files no two builds agree on. The exit code is 0 when they're the same, 1 when something varies, and 2 when a build couldn't be made: the command failed (with its exit code) or wrote no `--from` folder, the commit isn't there, or the patch didn't apply.

## Comparing another generator's output

**Markup browsers read the same:** two generators write the same page in different ways, and a browser reads them alike, so the diff doesn't list them. Each tag is compared in one form: element and attribute names in lower case, attributes in alphabetical order (the first of two with one name, as a browser keeps it), values with their entities decoded and in double quotes, a boolean attribute without a value (`defer`, `defer=""` and `defer="defer"`), no `/` before the `>` (`<br/>` is `<br>`), and in an SVG or MathML, `<path/>` as `<path></path>`. Spacing inside `class`, `rel`, `srcset` and `sizes` doesn't count (`a.jpg 1x,b.jpg 2x` is `a.jpg 1x, b.jpg 2x`). In text, and inside `<pre>` and `<textarea>`, an entity and its character are the same (`&#39;` and `'`, `&gt;` and `>`, `&amp;` and a lone `&`), apart from `&nbsp;`, which stays different from a space. What a browser reads differently still counts: an attribute's value, the order of `class` names, `<div/>` in HTML (which doesn't close the `div`), and entities in a `<script>` or `<style>`. The ReverentGeek blog's comparison with its Eleventy build went from 24,659 changed lines to 225 with it, and from 161 changed pages to 14.

**Image ids:** `imagePlugin()` and eleventy-img name an image by an id from a hash and its width (`/img/LeC3bj9CzE-256.webp`), and two builds that hash differently (another generator, other image settings) name every image differently. In pages and feeds the id reads as `{id}` (`/img/{id}-256.webp`), so a page compares by its widths and formats; the files keep their own names, so a replaced image is still a removed and an added file. More than five such images in the Added or Removed list are one counted line (`4,689 images named by an id`); `--format json` lists each. An id is ten letters, digits, `-` and `_` before `-<width>.<ext>`, and not a plain lower-case word or a number, so `screenshot-1200.png` keeps its name.

**Feeds and sitemaps:** an XML file is compared as tags and text too, with its names' case kept, and the HTML a feed carries in `<content>`, `<description>` or `<summary>`, escaped (`&lt;p&gt;`) or in CDATA, is compared as HTML. A file whose changes are only dates says `only dates changed`, as a page does, and one whose lines only moved says `the same lines, in another order` (a sitemap that lists its pages in another order).

**Groups.** Change one link in a shared layout and you might see the same change on 102 pages. Start with the largest group. Fixing the layout once could take care of all 102.

`ssqch diff` lists each repeated change once, largest group first. It shows the number of files, the first three paths, and the changed lines from the first file. For example, `~ 102 pages, the same but for attribute values: /ar/building-community/, ... and 99 more` means the text matches across pages, but attribute values such as link destinations vary.

- `the same tags with other attributes` groups runs of at least three changed lines with matching tags. One `<picture>` might have two widths and another three. Single lines don't qualify because one changed `<meta>` tag looks much like another.
- `the same dates in other text` groups changes to dates of the same form. A build timestamp in each page's JSON-LD can form one group even when the surrounding descriptions differ. Feed timestamps a few milliseconds apart can group too. A different date format such as `19 Nov 2026` gets its own group.

After the groups, each file appears only if it has changes left to show. Comparing several builds works the same way, with each file's versions alongside its remaining changes. Use `--ungrouped` to see every change under its own file.

With `--format json`, each entry in `groups` includes `files` (the count), `urls`, `same`, `match` (`lines`, `values`, `tags`, or `dates`), `kind` (`dates`, `order`, `markup`, `text`, or `markup and text`), and `hunk`. Each changed file's `groups` lists positions in that array.

**Links:** a symbolic link is compared by where it points, not by what's there (that file is compared on its own): two links to the same target are the same, a link that points elsewhere shows `- -> old.html` and `+ -> new.html` (`a link, to somewhere else`), and a link in one build that's a file in the other says so.
