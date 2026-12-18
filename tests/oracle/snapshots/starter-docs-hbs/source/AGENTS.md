# A SiteSquatch site

This site is built with SiteSquatch (`ssqch`), a static site generator. `ssqch.config.js` is the config. `src/docs/` has the Markdown pages, `src/_includes/` the Handlebars templates, `src/_data/` the data and `src/_blueprints/` the blueprints. Don't edit `dist/`.

- How to use something: `ssqch docs <name>` (a config option, template function, command or topic) answers for the installed version, and `ssqch docs` lists everything.
- What this ssqch supports: `ssqch capabilities --format json`.
- Check a change: `ssqch build --format json`. `ok` is the result, and each problem has a `code` and a `message`, and a `file` and `line` when it's about one place.
- What agents and crawlers find in the build (robots.txt, the sitemap, llms.txt, each page's Markdown copy): `ssqch patrol --format json` after `ssqch build`, and with `--url <address>` on a deploy.
- Why a page's value is what it is: `ssqch trace <url or file> --format json`.
- Before changing layouts or the config: `ssqch build --output dist-before` into a folder that isn't there yet, and afterwards `ssqch build` and `ssqch diff dist-before dist`.
- That a fresh copy builds the same: `ssqch baseline "npx ssqch build" --from dist`.
- A new page: `ssqch new docs/guides --title "..."` (then list it once in `src/_data/nav.yml` or set `sidebar: false` in front matter).
- `ssqch serve` is for a person watching the browser. Check with `ssqch build`.
- A `note:` or hint naming another generator's word (`pathPrefix`): use ssqch's name.
