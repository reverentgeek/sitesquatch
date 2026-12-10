# Releasing: why each piece is as it is

Moved from AGENTS.md ("Releasing") so it loads only when a release is under way. The steps, in order, are in `../SKILL.md`; this page says why. When one changes, change the other.


A release is ssqch's npm package, from `packages/ssqch/`, built and published by
`.github/workflows/release.yml` (written by hand) from a version tag, and a Homebrew formula that
installs it. ssqch ships through npm only: there's no standalone executable and no installer
script (the owner's call, 2026-11-18). dist, which built the Rust binaries, is retired, and so
are the npm wrapper and its platform packages (`npm/ssqch`, `@ssqch/<platform>`,
`scripts/npm-packages.mjs`) and `setup-ssqch`: the package is JavaScript, the same on every
platform. `docs/node-migration.md` ("Stage 8") says why each piece is as it is.

- **The npm package:** `node scripts/build.ts` in `packages/ssqch/` builds it in `dist/` (esbuild
  bundles the code and the template libraries; sharp is the one dependency), and `npm pack
  ./dist` packs it. It's private until `--release`, which the release workflow passes.
- **The check:** `node scripts/check-package.ts` (or `--tarball <tgz>`) installs it in an empty
  folder outside the repository, builds every example, a starter, and a site with images,
  Markdown, minify, Sass and the example Rust plugin, and compares the output with the source's,
  byte for byte. `--oracle` runs the oracle with it too. CI runs it with the oracle on Node 22.18
  on Linux, macOS and Windows (the `node` job), without it on Linux on 24 and 26 (`package`), and
  the release on Linux on the same three, without the oracle.
- **The Homebrew formula:** `scripts/release-files.mjs` writes it (`ssqch.rb`) and `sha256.sum`
  from the packed tarball. The formula is Homebrew's pattern for an npm package: `depends_on
  "node"`, `npm install` with `std_npm_args` from the registry's tarball URL and the tarball's
  SHA-256 (`npm publish` uploads the tarball as it is), and a link to `ssqch` in `bin`. Its test
  builds a page.

To release (CI runs once: on the pull request; its merge commit's run sees the same tree and
skips, see `already-tested` in `ci.yml`):

1. On the pull request's branch, as its last commit (`Release <version>`), or on a branch of its
   own: in `CHANGELOG.md`, rename `## Unreleased` to `## <version> - <YYYY-MM-DD>` (semver;
   while 0.x, a breaking change bumps the minor version). The workflow refuses a tag whose
   version has no section, which becomes the release's notes.
2. Set `version` in `packages/ssqch/package.json` to match (and run `npm install` there, so
   `package-lock.json` has it), and the workspace's `version` in `Cargo.toml` (`ssqch-plugin` is
   published at ssqch's version). Update the pinned versions in the docs too
   (`site/src/docs/netlify.md`'s `ssqch@<version>` and `SSQCH_VERSION`, and any other
   `ssqch@<version>`: `git grep -n "ssqch@0\." site/src/docs`). Take out the "Not released
   yet" notes the release ships (`node scripts/unreleased-notes.mjs` lists them); the workflow
   refuses a tag while one is left. Write the release's entry for the site's changelog, which is
   for people:
   for a minor release, `site/src/changelog/<major>.<minor>.md` (the headlines, "What you might
   need to change" for every Breaking item, about 250 words, numbers only from `CHANGELOG.md`; a
   first draft with the `write` skill, for the owner to edit), and for a patch release, its
   version in its minor's entry's `releases` and a dated paragraph about it.
   `site/tests/changelog.test.ts` fails until the package's version has an entry.
3. Bring the branch up to date with `main` if it isn't (a merge commit with a tree the pull
   request didn't test runs all of CI again), wait for its CI to pass, and merge it.
4. Wait for CI on the merge commit (it skips in a minute when its tree passed on the pull
   request), then tag that commit and push: `git tag v<version> && git push origin
   v<version>`. The release workflow refuses a tag that isn't the package's version; builds and
   packs the package; checks the tarball on Linux on Node 22.18, 24 and 26 (`check-package.ts`,
   without the oracle, which CI ran on the commit); waits for CI to pass on the tagged commit
   (`check-ci.yml`); and
   only then publishes the GitHub release, with the npm tarball and its checksum. Then it
   publishes the package to npm (`publish-npm.yml`) and, once npm serves it (npm validates a
   new version first, which takes minutes, and the `homebrew` job waits until `npm view` lists
   it and its tarball downloads), the formula to `reverentgeek/homebrew-tap` (not for a
   prerelease, which goes to npm's `next` tag). If npm hasn't served it when that job times out,
   no formula goes out: rerun the job. If
   anything fails before the GitHub release, nothing is published: fix it and tag the fixed
   commit with the same version (delete the old tag first). The job that publishes names every
   job before it in `needs` and has no `always()`, on purpose: dist's published when its builds
   were skipped, and a red commit got an empty release marked Latest (0.3.4). Keep it so.
5. Publish `ssqch-plugin` to crates.io from the tag (`cargo publish -p ssqch-plugin`, below).
   It's part of every release, by hand, since no workflow does it (the owner, 2026-11-23; 0.13.6
   went out without it).

The 0.7 line is released from `release/0.7` (cut before these workflows), with dist, as it
always was; see "One last 0.7.x" in `docs/node-migration.md`. The `sitesquatch` crates and the
`ssqch` crate end at 0.7: `ssqch` 0.7.2 (2026-11-29, not from `release/0.7`) is only a README and a
binary that point at npm and sitesquatch.dev, because agents searching for ssqch landed on its
docs.rs page and installed from what 0.7.1 said. From `main`, only `ssqch-plugin` goes to crates.io: with 0.8.0, set
the workspace's version in `Cargo.toml` to the release's, remove `publish = false` from
`crates/ssqch-plugin/Cargo.toml`, and `cargo publish -p ssqch-plugin` from the tag with every
release (step 5 above; by hand, since no workflow does it).

## npm

`ssqch` is one package, published with npm's trusted publishing (OIDC, no token), which adds
provenance. Its trusted publisher on npmjs.com is GitHub Actions, repository
`reverentgeek/sitesquatch`, workflow `release.yml` (npm checks the calling workflow, not
`publish-npm.yml`), no environment; it's set already. A trusted publisher that hasn't
published within two days of being added expires; if it has, revoke it and add it again
shortly before the release: `npm trust github ssqch --repo reverentgeek/sitesquatch --file
release.yml --allow-publish --yes`, and `npm trust list ssqch` checks it. In the package's
settings, publishing requires two-factor authentication and disallows tokens. A version that's
already on npm is skipped, so a failed run can be rerun.

The `@ssqch/<platform>` packages (`darwin-arm64`, `darwin-x64`, `linux-x64`, `win32-x64`) get no
new versions. Every version of each is deprecated (2026-11-18), so an old lockfile says why: "ssqch
0.8 is JavaScript and needs no platform package".

## Homebrew

The `homebrew` job pushes `Formula/ssqch.rb` to `reverentgeek/homebrew-tap` with the
`HOMEBREW_TAP_TOKEN` repository secret (`gh secret set HOMEBREW_TAP_TOKEN`): a fine-grained
personal access token with Contents read and write access to that repository. The `release` job
checks that it's set before it publishes anything. Homebrew installs a formula's npm
dependencies with `--min-release-age`, so a dependency (sharp) published within the last day
holds an install back until it's a day old; ssqch itself comes from the formula's URL and isn't
held back.
