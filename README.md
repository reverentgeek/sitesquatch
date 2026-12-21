# SiteSquatch

[![CI](https://github.com/reverentgeek/sitesquatch/actions/workflows/ci.yml/badge.svg)](https://github.com/reverentgeek/sitesquatch/actions/workflows/ci.yml)
[![Latest release](https://img.shields.io/github/v/release/reverentgeek/sitesquatch)](https://github.com/reverentgeek/sitesquatch/releases/latest)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)
[![Docs: sitesquatch.dev](https://img.shields.io/badge/docs-sitesquatch.dev-233b2b)](https://sitesquatch.dev/docs/)

<img align="right" src="docs/assets/stickers/sitesquatch-head-shoulders.svg" alt="SiteSquatch, a Sasquatch with a deadpan stare" width="180">

**Build your site. Spot the surprises.**

SiteSquatch (`ssqch`) is a website builder that shows what each edit changed: removed pages, broken links, and other unexpected changes. Build a blog, a docs site, or a directory with Markdown, templates, and Node.js.

Write a post in Markdown. The starter blog gives it a page, lists it on the home page, and adds it to the feed. Correct the title in one file and the next build fixes it everywhere. This comes in handy when the photograph turns out to be a stump.

What if you or your coding agent rename the file, too? Every link on the site can work while a reader's bookmark breaks. [Try three edits to the same post](https://sitesquatch.dev/field-reports/the-missing-bookmark/) and see what happens to the old address and the feed.

Run `ssqch build` and publish the `dist/` folder. Your host serves finished HTML, so it doesn't need to run Node.js to answer each request. [How does SiteSquatch work?](https://sitesquatch.dev/docs/)

## See what changed on your current site

With Node.js 24 or newer, save two builds in separate, empty folders called `before` and `after`. Any tool that writes HTML will do. From their parent folder, run this command.

```sh
npx ssqch diff before after
```

Look for removed pages, missing heading IDs, and changes to feed entries. [Comparing builds](https://sitesquatch.dev/docs/comparing-builds/) explains what ssqch checks. It exits with 0 for a match, 1 for differences, and 2 for an error.

## Your first site

You'll need [Node.js](https://nodejs.org) 24 or newer.

```sh
npx ssqch init my-site
cd my-site
npx ssqch serve
```

Open the address the server prints. In `src/posts/i-know-what-i-saw.md`, change the title and save. Look for the new title on the home page. The [field guide](https://sitesquatch.dev/docs/field-guide/) shows where else it appears and why.

Want visitors to filter a list or explore a map? Use JavaScript in the browser. Try [finding a campground that welcomes dogs](https://sitesquatch.dev/examples/searchable-directory/).

## Working on an existing site

In a project with a `package.json`, run `npm install --save-dev ssqch` so the lockfile pins the version you build with. See [Install](https://sitesquatch.dev/docs/install/) for other ways to run it.

Moving an existing website? [Run `ssqch scout`](https://sitesquatch.dev/docs/trailheads/) to find out what you can keep. Save the old site's output with `ssqch baseline`, then [compare the builds](https://sitesquatch.dev/docs/comparing-builds/) to see what changed before you switch.

## Where to look next

The [documentation](https://sitesquatch.dev/docs/) ships with ssqch. Try `ssqch docs layout` in your project to read the answer for the version you installed. If you'd rather start with a working site, [browse the examples](https://sitesquatch.dev/examples/) and [open their source](examples/sites/).

SiteSquatch is a young one (0.x), so expect some breaking changes between minor versions. Each is listed in the [changelog](CHANGELOG.md) with what you'd need to change, and [sitesquatch.dev/changelog](https://sitesquatch.dev/changelog/) says what's new in each release.

## Working on SiteSquatch

[`CONTRIBUTING.md`](CONTRIBUTING.md) has how the repository fits together, how to run ssqch from its source and how to test a change, and [`AGENTS.md`](AGENTS.md) the rules. Found a bug, or have an idea? [Open an issue](https://github.com/reverentgeek/sitesquatch/issues). Happy building, and may your pages load faster than a Squatch sighting disappears.

SiteSquatch is [MIT licensed](LICENSE).
