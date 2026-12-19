# A SiteSquatch site

SiteSquatch (`ssqch`) builds this site. `ssqch.config.js` is the config. `src/posts/` has the posts and `src/` the other pages (Markdown), `src/_includes/` the layouts and templates (Handlebars), `src/_data/` the global data and `src/_blueprints/` the blueprints for new pages. `dist/` is the build: don't edit it.

- Ask `ssqch docs <name>` about a command, option, function or topic. `ssqch docs` lists the names.
- Available features: `ssqch capabilities --format json`.
- Check a change: `ssqch build --format json`. `ok` is the result, and each problem has a `code` and a `message`, and a `file` and `line` when it's about one place.
- After a build, check robots.txt, sitemaps, llms.txt and copies with `ssqch patrol --format json`. Add `--url <address>` for a deploy.
- Trace a value with `ssqch trace <url or file> --format json`.
- Check links with `ssqch trace <page> --in-output`. See [Find a missing page](https://sitesquatch.dev/docs/finding-a-missing-page/) or run `ssqch docs finding-a-missing-page --all`.
- Before changing layouts or the config: `ssqch build --output dist-before` into a folder that isn't there yet, and afterwards `ssqch build` and `ssqch diff dist-before dist`.
- That a fresh copy builds the same: `ssqch baseline "npx ssqch build" --from dist`.
- A new page: `ssqch new posts --title "..."`.
- `ssqch serve` is for a person watching the browser. Check with `ssqch build`.
- A `note:` or hint naming another generator's word (`pathPrefix`): use ssqch's name.
