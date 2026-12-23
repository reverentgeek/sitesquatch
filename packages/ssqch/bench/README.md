# The dev server's benchmarks

Run these from `packages/ssqch/`. `bench/bench.ts`, which times builds, is in `AGENTS.md`
("Commands").

## Time a save

`node bench/serve.ts` times the dev server: from a save to the browser hearing of it, step by step
(the watcher, the debounce, the build and its phases, the output's comparison), on a copy of the
10,000-page site or of `--site <folder> --edit <file>`. `--check` also runs
`SSQCH_CHECK_REBUILDS=1`, which builds each rebuild's files again in a new process and says whether
the rebuild wrote the same, byte for byte (`src/serve/check.ts`); a change that makes rebuilds skip
work runs under it. `SSQCH_SERVE_TIMELINE=<file>` is what the script reads
(`src/serve/timeline.ts`). Both are for ssqch's own measurements and tests, not the docs.

## What a rebuild skips

While serving, rebuilds keep templates and render only the pages an edit can reach (the dev server's
stage 3, `incremental` in `src/site.ts`; on by default since 2026-11-25, the owner's call).
`SSQCH_INCREMENTAL=0` renders every page, as before: the docs give it to builders for a page that
looks out of date.

A change that lets rebuilds skip more runs `node bench/rebuilds.ts` (a sequence of cross-page edits,
each rebuild checked against a clean build) across the examples, the starters' frozen sources and
the frozen sites. Each step says how many pages it rendered and, when it rendered all of them, why
(a plugin, a hook, data it can't compare), so a pass that skipped nothing is told apart from one
that skipped pages.
