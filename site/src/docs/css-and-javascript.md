---
title: "CSS and JavaScript"
description: "Add a stylesheet or script and run the tools you already use."
---
Already have a stylesheet and a script? Copy them into the finished site with `passthrough`. If you use Sass or another build tool, choose the instructions for that tool below. ssqch doesn't bundle CSS or JavaScript. It gets them into a site in one of four ways, and the tools you already use stay in charge of the rest:

[Browser code](browser-code.md) walks through bundling a TypeScript custom element, checking it while you edit, and passing public build settings to it.

- **Plain CSS and ES modules:** copy them with `passthrough` (`passthrough: [{ "src/assets": "assets" }]`). Browsers load modules and `@import` without a bundler, which is often all a small site needs.
- **Sass:** `sassPlugin()` from `ssqch/sass` compiles it on each build, with a compiler built into ssqch ([Built-in plugins](plugins.md)).
- **Any other tool, for builds:** run it in `beforeBuild` (`{ run: "npx esbuild src/app.js --bundle --outfile=dist/app.js" }`), so `ssqch build` writes the CSS and JavaScript before it checks links and fingerprints them.
- **Other tools while serving.** Add the tool's watch command to `serve.run`. `ssqch serve` starts the watcher, shows its output, and stops it with the server. When the watcher writes a stylesheet, the browser swaps it in without reloading the page.

`serve.ignore` lists the files only a watcher reads, so saving one doesn't rebuild the site: `serve: { run: ["npx postcss src/_css/main.css -o dist/main.css --watch"], ignore: ["src/_css/**"] }`. A glob (or a list of them) from the project root, as `passthrough`'s globs are; a folder covers what's in it (`src/_css` is `src/_css/**`). Without it, `ssqch serve` rebuilds for any change in the input folder, since a filter or a data file of the site's might read the file, and a rebuild for a stylesheet the build never reads renders every page and changes none (1.6 s on a large real-world site). With it, the watcher's new CSS still reaches the browser: the server sees the output change and swaps the stylesheet in. List only what the build doesn't read: a page, a partial or a data file in it would be left stale until the next rebuild. Two kinds of file rebuild even when a glob matches them: the config and the modules it loads, and a file the last build said it read, like a Sass partial `sassPlugin()` compiled, for which the server warns once (`serve.ignore lists src/_css/_vars.scss, but the last build read it`). A glob that isn't valid is the config's error. In `sitesquatch.toml`, `ignore = [...]` under `[serve]`.

`assetsPlugin()` from `ssqch/assets` then fingerprints what the tools wrote, for production builds (`app.css` becomes `app.3dc88db1.css`, and every link to it is rewritten).

Tailwind, for example, built once for `ssqch build` and watched for `ssqch serve`:

```js
import { defineConfig } from "ssqch";
import { assetsPlugin } from "ssqch/assets";

// $SSQCH_OUTPUT is the output folder, wherever --output or --base puts it (on Windows too).
const tailwind = "npx @tailwindcss/cli -i src/app.css -o $SSQCH_OUTPUT/assets/app.css";

export default defineConfig(({ serving }) => ({
  dirs: { input: "src", output: "dist" },
  // A build runs it once; the server keeps it watching instead of running it on every rebuild.
  beforeBuild: serving ? [] : { run: `${tailwind} --minify` },
  // Tailwind's watcher reads src/app.css, and the build never does: saving it needs no rebuild.
  serve: { run: [`${tailwind} --watch`], ignore: ["src/app.css"] },
  plugins: [assetsPlugin({ files: ["/assets/app.css"] })],
}));
```

The command writes into `$SSQCH_OUTPUT`, the output folder ssqch is building, rather than `dist/` by name: with `--output` or `--base` the build goes to another folder, and a stylesheet written to `dist/` isn't in it (the link checker then fails the build). In `src/app.css`, tell Tailwind where the class names are and nowhere else, so it doesn't scan the site's notes and scripts and ship classes no page uses:

```css
@import "tailwindcss" source(none);
@source "../src";
```

The layout links `/assets/app.css`. With `ignore`, saving `src/app.css` while serving rebuilds nothing: Tailwind writes the new stylesheet, and the server swaps it into the page. Without it, the save also starts a build that renders every page and changes none. A template you edit still rebuilds, and Tailwind's watcher sees it too, so a new class is one reload with its CSS.

**On startup**, the server waits up to two seconds for the watchers to write their first files. If the output folder already contains CSS or JavaScript, the server can start sooner. Each watcher must print something of its own and then go quiet for 0.3 seconds. Package runner messages like `npm notice` and `> script` don't count. Tailwind can print `Done` without writing anything when its stylesheet is current.

If nothing arrives in time, the server says so and builds anyway. It picks up the files when they're ready. While a watcher is running, the server gives linked stylesheets up to 30 seconds to appear before warning that they're missing.

**After an edit**, the server waits for 150 ms of quiet after the watchers write. Add a Tailwind class and the browser reloads once with the new CSS. After three rebuilds without a write, the server stops waiting until the watcher writes after a rebuild again. If another build deletes the generated files, the server restarts the watchers and rebuilds.

**On shutdown**, the server closes the watchers' standard input. Use esbuild's `--watch` so it exits when that happens. With `--watch=forever`, Ctrl-C still stops it cleanly, but killing the parent process can leave esbuild running.

PostCSS, the same way, with its stylesheets in a folder of their own (`src/_css/`, which holds only CSS: the build doesn't read a `.css` file in the input folder, or copy it, unless `passthrough` says to):

```js
import { defineConfig } from "ssqch";

const postcss = "npx postcss src/_css/main.css -o $SSQCH_OUTPUT/main.css";

export default defineConfig(({ serving }) => ({
  dirs: { input: "src", output: "dist" },
  beforeBuild: serving ? [] : { run: postcss },
  // The folder covers every file in it, so a partial that main.css imports doesn't rebuild either.
  serve: { run: [`${postcss} --watch`], ignore: ["src/_css"] },
}));
```

List only what the build never reads. A Sass partial that `sassPlugin()` compiles is the build's, so it rebuilds anyway, and the server says so once (`serve.ignore lists src/_css/_vars.scss, but the last build read it`); a data file or a template in an ignored folder would be left stale until something else rebuilds. [Eleventy's](trailheads/from-eleventy.md) `watchIgnores` is the same idea.

When a page links a stylesheet or script that isn't in the output, `ssqch serve` says so instead of leaving an unstyled page to explain itself: a note in the corner of the page, and a warning in the terminal that names the `serve.run` tool that should have written it (or suggests one), repeated after each build until the file turns up. For the first 30 seconds of a tool that's still running, the note says it hasn't written the file yet instead (`/assets/index.css isn't in dist yet: serve.run's tailwindcss is still running and hasn't written it`), and the warning comes only if the file still isn't there after that, or once none of them is running. So a stylesheet that's linked wrong waits those 30 seconds for its warning.

## Follow the reader’s color preference

**Dark mode:** the starters follow the reader's setting with CSS alone: colors are custom properties on `:root`, set again under `@media (prefers-color-scheme: dark)`. The docs starter adds a switch: `docs.js` sets `data-theme="light"` or `"dark"` on `<html>` and remembers it, and its dark colors apply under `:root:not([data-theme="light"])` in that media query and under `:root[data-theme="dark"]` always. Nothing in ssqch is involved, so the same works in any site's stylesheet.
