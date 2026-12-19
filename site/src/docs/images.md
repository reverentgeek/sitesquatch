---
title: "Images"
description: "Choose responsive widths, image formats, and quality settings for local images."
---
> [!NOTE]
> **Not released yet.** This ships with the next version of ssqch.

A phone showing a small photo can download the same large file as a desktop. Add `imagePlugin()` to make several sizes and let the browser choose.

`imagePlugin(options)`, from `ssqch/image`, turns every local `<img>` in HTML output into a `<picture>`: a `<source>` for each format, each at several widths, with the `<img>` as the fallback. Images are encoded with [sharp](https://sharp.pixelplumbing.com) and kept in a cache, so a later build encodes only what's new. `[ssqch] Encoded ...` lines come as each image's files are done, while pages go on rendering; the build waits for every file before the link checker, the other plugins' files, `afterBuild` hooks and the summary.

```js
// ssqch.config.js
import { imagePlugin } from "ssqch/image";

export default {
  plugins: [imagePlugin({ formats: ["avif", "webp", "auto"], widths: [400, 800, 1600] })],
};
```

A page then writes a plain `<img src="/img/ridge.jpg" alt="The ridge">`, and gets AVIF and WebP copies at 400, 800 and 1600 pixels wide (never wider than the original), with a JPEG `<img>` for the browsers that take neither.

| Option | Default | What it does |
|---|---|---|
| `formats` | `["webp", "auto"]` | The formats to write, as `<source>`s in this order; the last is the `<img>`'s. `avif`, `webp`, `jpeg`, `png`, and `auto`, the source's own format (a GIF keeps its animation, and an SVG is copied as it is). |
| `widths` | `[300, 600, 900, 1200, 1500]` | The widths to make, never wider than the original; `"auto"` is the original's own width. |
| `defaultAttributes` | `{ loading: "lazy", decoding: "async", sizes: "auto" }` | The attributes every `<img>` gets unless it has its own. An image above the fold (a banner, the first row of a grid) needs `loading="eager"` written on it, or `ssqch:preload` on the largest one (below). |
| `outputDir` | `"img"` | The folder in the output for the copies. |
| `urlPath` | `"/img/"` | The URL path they're served from. |
| `webpQuality` | `75` | sharp's WebP quality, a whole number from 1 to 100. |
| `avifQuality` | `41` | sharp's AVIF quality, from 1 to 100. |
| `avifEffort` | `2` | sharp's AVIF effort, from 0 (fastest) to 9 (slowest, with the smallest files). |
| `jpegQuality` | `89` | sharp's JPEG quality (mozjpeg), from 1 to 100. |
| `minimumThreshold` | `1.25` | A width larger than the original is clamped to it only when the width before it is this many times smaller. |
| `prune` | `false` | After a full build, delete every file in the image folder the build didn't use (below). |
| `hashCache` | `true` | Remember image ids between builds, in `.cache/ssqch`. |
| `linkedImages` | `true` | Point a link to a local image at a generated copy (below). |
| `cacheDir` | `".cache/ssqch/img"` | Where images are encoded and kept between builds, from the project root, with links to them in the output; `false` encodes straight into the output. See [Keep the image cache between builds](deploying.md#keep-the-image-cache-between-builds). |

**Quality:** the quality options are sharp's own numbers, so `webpQuality` 75, `avifQuality` 41 and `jpegQuality` 89 are what sharp means by them, and `avifEffort` 2 trades a little size for speed ([what it costs](#what-avif-effort-costs); a site from 0.7 [converts its numbers](#quality-numbers-from-07)). A number out of range fails the build and says what to use. PNGs are written at zlib's level 6. A copy's name is a hash of its source and its format's own settings, so changing `jpegQuality` renames the JPEG copies (browsers download them again once) and leaves the AVIF and WebP ones as they were. Whatever renames a copy (a changed setting, or a release that changes how copies are named, as 0.15.0 did for every one) encodes it again on the next build, so that build takes as long as a build with no cache: the blog's first build on 0.15.0 took 5 minutes on Netlify, where it usually takes 37 seconds, and the builds after it were fast again.

**Old copies:** the config's `leaveNoTrace` removes the copies an earlier build used and this one didn't (a picture taken off its page, a width you dropped), as it does a deleted page: they're on its list. `prune: true` goes further, after a full build: it deletes every file in the image folder the build didn't use, copies from before an ssqch that listed them and files no build of ssqch wrote included, so don't keep files of your own there.

**One image's own settings:** on an `<img>`, `ssqch:widths="300,600"` picks that image's widths, a plain `width` attribute pins it to one width, and `ssqch:ignore` leaves it alone. Watch for that `width`: written to reserve the picture's space (`<img width="800" height="600">`, as speed guides advise), it gets one 800-pixel copy and the config's `widths` aren't used for it, so a phone fetches the big one; add `ssqch:widths` to keep `width` and `height` as the space it takes and still get the copies. With `ssqch:widths`, the `<img>`'s own `width` and `height` stay as written, as the size it's shown at (`<img src="/img/logo.png" width="36" height="36" ssqch:widths="36,72" sizes="36px">`, a logo with a copy for sharp screens, stays 36 by 36); with only one of them, the other follows the picture's shape, and with neither, they're the largest copy's.

**The largest paint:** `ssqch:preload` is for the image that's the page's largest paint (a banner): a `<link rel="preload" as="image">` with its `imagesrcset` and `imagesizes` goes in `<head>` before the first stylesheet, for the first of `formats`, and the image loads eagerly with `fetchpriority="high"` (`sizes="auto"` only works for lazy images, so `auto` is left out of its `sizes`). The preload is for the `<img>`'s picture on every screen, so leave it off an `<img>` whose `<picture>` has a `<source media>`.

**A `<picture>` of your own:** one the page wrote itself, for another crop on a phone (art direction: `<picture><source media="(max-width: 40rem)" srcset="/img/tall.jpg"><img src="/img/wide.jpg" alt="The ridge"></picture>`), stays the page's: its `<img>` gets its formats as `<source>`s after the page's own, with no second `<picture>` around them, and each local picture a `<source srcset>` names is published as one copy in its own format and at its own size, with its descriptor (`2x`, `800w`) as written. A candidate that isn't a picture in the input folder stays as it is. For the phone's crop in modern formats and several widths too, write its `<source>`s with `image()`: [Another crop on a phone](#another-crop-on-a-phone), below, has the filter. `ssqch:ignore` is for the tag it's on, so to leave a whole `<picture>` alone, put it on each `<source>` and on the `<img>`.

**Colors:** images with a color profile other than sRGB (Display P3, Adobe RGB) are converted to sRGB first, so their colors stay true. HDR photos can't be yet ([known gaps](known-gaps.md)).

**Linked images:** a link to a local image (`<a href="/photos/big.jpg">`, the click-to-enlarge pattern) is pointed at a generated copy in the image's own format, at its own width capped at the largest of `widths`, so the link works without publishing the source file; `ssqch:ignore` on the `<a>`, or `linkedImages: false`, leaves links alone.

**In templates and data files:** `image()` and `imageUrl()` make copies with the same settings and cache, for what isn't an `<img>`. They take different paths: `image()` a file from the project (`image("src/img/hero.jpg")`, as code reads files), and `imageUrl()` the image's address on the site (`imageUrl("/img/hero.jpg")`, as a page links it). Given the other kind, each says so and names the path it meant (`image(): file not found: /img/hero.jpg (looked for /img/hero.jpg; that's a path from the site's root, which imageUrl() takes: image() takes one from the project, "src/img/hero.jpg")`).

- `image(src, { widths, formats })` makes one image's files, returning `{ webp: [{ url, width, height, srcset, sourceType, ... }] }`; with `"auto"` in `formats`, the files are under `auto` too, next to the format it became (`png`). Its files are named after a hash of the source; `name` gives them a name and folder of your own, for URLs other things link to (`image("logos/acme.png", { widths: [200], name: "/assets/sponsors/acme" })` writes `/assets/sponsors/acme-200.webp`, and a name without a leading `/` is inside the image folder). Data files can call it even without the plugin.
- `imageUrl(src, { width, format })` is one generated copy, for URLs outside an `<img>` (`og:image`, JSON-LD, a feed): `{{ imageUrl(site.logo, { width: 1200 }).url }}` gives `{ url, width, height, type, format }`, at most `width` pixels wide (`"auto"`, the default, is the original's) in `format` (default `"auto"`, the source's own, which every reader can show). `src` is a site path, from the input folder, the way an `<img src>` starting with `/` is, and a remote URL comes back as `{ url }`. It's a template function on every site, and a named export of `ssqch/image` for data files.

**A picture a stylesheet names:** the plugin reaches a page's `<img>`s, not a stylesheet's `url()`s. For a background, make its file with `image()` and a `name` of its own in a data file, so the file's address is one the stylesheet can write. The data file runs on every build, whether a template reads it or not, and `prune` keeps the file:

```js
// src/_data/backgrounds.js: the hero's background, at /img/bg/cedar-1200.jpeg
import { image } from "ssqch/image";

export default async () => image("src/img/cedar.jpg", { widths: [1200], formats: ["jpeg"], name: "/img/bg/cedar" });
```

```css
.hero { background-image: url(/img/bg/cedar-1200.jpeg); }
```

Ask for a width no wider than the picture: a narrower one is named by its own width (`cedar-900.jpeg`). With `assetsPlugin()` listing the stylesheet, the `url()` points at a fingerprinted copy too.

**`image()`'s own encoder settings:** `webpQuality`, `avifQuality`, `avifEffort` and `jpegQuality` encode one picture with numbers of its own instead of the plugin's (the options above, with the same ranges), for a picture that can take less, like a background under a dark wash: `image("src/img/bg.jpg", { widths: [1600], formats: ["avif", "jpeg"], jpegQuality: 55 })`. A hashed name changes with them, so the site's own copies of the same picture stay as they are, and a call with the site's numbers shares its files. A number out of range fails the build with what it takes (`image(): jpegQuality must be a whole number from 1 to 100 (sharp's quality), got 0`).

**Named images:** `name` keeps the public URL stable for each width and format. The next build refreshes the file when the source contents or effective encoder settings change, including when a replacement source has an older modification time. Touching an unchanged source reuses the cached copy. With `cacheDir: false`, each build encodes named images straight into the output.

**When an image fails:** images are encoded as many at once as there are cores, each on one thread, so a file's bytes don't depend on the machine (set `UV_THREADPOOL_SIZE` to change how many threads the pool has). A file that can't be made after a page that points at it was written (sharp failing on a source that read well, a full disk) fails the build with an `images` error that names the source and the pages, rather than publish markup for a file that isn't there; a source ssqch can't decode is found before any page points at it, and is a warning that leaves its tag as written.

## Another crop on a phone

A hand-written `<picture>` keeps its crop, and the image plugin publishes each picture a `<source srcset>` names as one copy, in its own format. For the phone's crop in modern formats and several widths too, write its `<source>`s with `image()`, in a filter of the config's (an async filter is waited for), and the plugin adds the `<img>`'s formats after them:

```js
// ssqch.config.js
import { safe } from "ssqch";
import { image, imagePlugin } from "ssqch/image";

export default {
  plugins: [imagePlugin({ formats: ["avif", "webp", "auto"] })],
  filters: {
    // The <source>s for another crop of a picture, in every format, at two widths.
    crop: async (src, media, sizes) => {
      const files = await image(src, { widths: [450, 900], formats: ["avif", "webp", "jpeg"] });
      return safe(Object.values(files).map((copies) => `<source media="${media}" type="${copies[0].sourceType}" srcset="${copies.map((c) => c.srcset).join(", ")}" sizes="${sizes}">`).join(""));
    },
  },
};
```

```jinja
<picture>{{ "src/img/ridge-tall.jpg" | crop("(max-width: 40rem)", "100vw") }}<img src="/img/ridge-wide.jpg" alt="The ridge"></picture>
```

The `<source>`s point at files `image()` wrote, so the plugin leaves them as they are. `image()` takes a path from the project (`src/img/...`), and the `<img>` a path on the site (`/img/...`). Call it from a filter, a data function or a hook, which run during the build: called while the config file itself loads (at its top level), the build hasn't started, and it's an error.

## What AVIF effort costs

`avifEffort` matters on a cold build, the one that encodes everything; a later build takes the copies from the cache. Against the default of `2`, `0` builds in a little over half the time and writes AVIF files 17 to 47% bigger, `3` takes 1.5 times as long to save 2 to 3%, and `4` takes 4 to 5 times as long to save 6%. Above the default, each step costs much more time than it saves bytes, and `4` is where the time jumps.

Measured on an Apple M5 Pro (15 cores) with `formats: ["avif"]`, `avifQuality` left at 41 and the default widths, no output folder and no `.cache`, the median of three builds: 11 JPEG photos (53 AVIF files) and 25 PNG pictures (124 files).

| `avifEffort` | JPEG: build time | JPEG: AVIF bytes | PNG: build time | PNG: AVIF bytes |
| --- | --- | --- | --- | --- |
| `0` | 0.40 s | 1,553 KB (17% more) | 0.93 s | 3,094 KB (47% more) |
| `2` (the default) | 0.72 s | 1,329 KB | 1.65 s | 2,104 KB |
| `3` | 1.09 s | 1,287 KB (3% less) | 2.45 s | 2,072 KB (2% less) |
| `4` | 3.73 s | 1,246 KB (6% less) | 6.84 s | 1,978 KB (6% less) |
| `6` | 10.1 s | 1,219 KB (8% less) | not measured | not measured |
| `9` | 34.7 s | 1,210 KB (9% less) | not measured | not measured |

Your pictures and machine will give other numbers, so to choose for a site, build it cold with each value and compare the time and [`ssqch footprint`](footprint.md). The sizes are compared at the same `avifQuality`, not at the same measured picture quality. Changing `avifEffort` renames the AVIF copies, so the next build encodes them again.

## Quality numbers from 0.7

0.7's numbers were its own encoders', and sharp reads them differently. A site that set `avifQuality`, `jpegQuality` or `avifSpeed` converts them, to keep its pictures looking as they did.

**The speed setting:** 0.7's `avifSpeed` 7 or 8 (its default) becomes `avifEffort: 2`; 4, 5 or 6 becomes 3; 2 or 3 becomes 4; 1 becomes 5; 9 becomes 1; and 10 becomes 0. A build with `avifSpeed` stops and says what to use.

**The quality numbers** convert with this table, `avifQuality` and `jpegQuality` each by its own column, reading between rows along the line and rounding to a whole number. `webpQuality` stays as it is. Nothing warns about a number you leave as it was: it's in range, and now means sharp's (an AVIF quality of 60 written for 0.7 is now a higher quality than it was, and a JPEG quality of 70 a lower one).

| 0.7's number | `avifQuality` | `jpegQuality` |
| --- | --- | --- |
| 30 | `28` | `54` |
| 40 | `34` | `60` |
| 45 | `38` | `63` |
| 50 | `41` (the default) | `66` |
| 55 | `45` | `69` |
| 60 | `48` | `72` |
| 65 | `52` | `76` |
| 70 | `55` | `80` |
| 75 | `58` | `85` |
| 80 | `61` | `89` (the default) |
| 85 | `74` | `93` |
| 90 | `86` | `97` |
| 92 | `90` | `100` |
| 95 | `96` | `100` |
| 98 and up | `100` | `100` |

So 0.7's `imagePlugin({ avifQuality: 60, avifSpeed: 4, jpegQuality: 70 })` is now `imagePlugin({ avifQuality: 48, avifEffort: 3, jpegQuality: 80 })`. Look at a few pictures afterwards. At the top of the scale (JPEG 92 and AVIF 98 up) sharp's best is a little below what 0.7 made.

**The cache:** expect the first build to encode every image again, converted or not. 0.15.0 changed how every copy is named, so 0.7's cache doesn't carry over. Add `prune: true` for one full build afterwards to delete 0.7's copies from the cache and the output, which nothing uses now.
