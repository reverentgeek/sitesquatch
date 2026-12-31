---
title: "Benchmarks"
description: "Compare cold builds, cached builds, and peak memory on the sites used to measure ssqch."
---
No blurry footage here: these numbers come from building the ReverentGeek blog (174 HTML pages plus a feed, a sitemap and Netlify files) on an Apple M5 Pro (15 cores), in production mode with HTML minification on, with ssqch 0.23.1 on Node 26.

| Build | Time | Peak memory |
| --- | --- | --- |
| **Cold** (every image encoded: 5,193 files, 291 MB) | **26.1 s** (347 s of CPU) | 2.4 GB |
| **Warm** (images cached, median of 5) | **0.83 s** | 312 MB |

- **Warm builds** are what the dev server and cached CI builds do, and the time includes starting Node.
- **Cold builds** are mostly image encoding, and AVIF is the most expensive format (the blog uses `avifEffort: 3`). They're single runs and vary.
- **One thread renders, the thread pool encodes:** pages render one at a time on one thread (there are no worker threads), written as they render, and image encoding runs on libuv's thread pool, which uses every core. A site with heavy per-page JavaScript uses one core for it.
- Only site generation is measured, not building the CSS and JavaScript. The blog compiles those in a `beforeBuild` hook, and with the hook on, a warm build takes 1.17 s.

The speed check uses a synthetic site of 10,000 pages built on one thread and an exact port of v8.dev from Eleventy. With ssqch 0.25.0 on Node 26.15.1 and the same Apple M5 Pro, the 10,000 pages built in 1.26 s with 391 MB of peak memory. The v8.dev build took 0.64 s. These are the median times of five builds after a warm-up. Run `node packages/ssqch/bench/bench.ts` from the repository root to try it. CI compares each commit with its parent on the same runner and fails a change that makes the 10,000-page build more than 15% slower.

For a bigger site, `scripts/synthetic-site.py <folder> [pages] [engine]` writes a synthetic documentation site: 9,001 Markdown pages by default (about the size of kubernetes.io's English docs) in 60 sections, each page with a 9,000-entry sidebar from a data file, a table of contents, a highlighted code fence, a schema check and the link checker. On the same machine with ssqch 0.23.1 on Node 26, production builds of it take (median of 5):

| Layout in | Build | CPU time | Peak memory |
| --- | --- | --- | --- |
| Edge | 2.93 s | 7.3 s | 442 MB |
| Nunjucks | 2.88 s | 7.3 s | 450 MB |
| Liquid | 4.84 s | 9.6 s | 509 MB |

Each build writes 156 to 159 MB of HTML and checks 1.4 million links. Templates get your real objects, not copies, so handing the whole sidebar to a filter on every page copies nothing in any language.

`scripts/bench.sh [path/to/blog] [warm-runs]` runs the blog's table on macOS (the blog defaults to `../blog`) on a copy-on-write clone in a temporary folder, so your copy is never touched, and writes `results.csv`, `bench.log` and `summary.txt` to `bench-results/<timestamp>/`. It times the npm package, built from your checkout, and runs the blog's `beforeBuild` commands once, before the clock starts. The blog's own packages have to be installed.
