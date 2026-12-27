---
title: "Gear up: install"
navTitle: "Install"
description: "Try SiteSquatch with npx or install it in an existing project."
---
<img align="right" src="../../../docs/assets/stickers/backpack.svg" alt="" width="110">

You'll need [Node.js](https://nodejs.org) 24 or newer. If you're trying SiteSquatch for the first time, [start a blog with `npx`](field-guide.md). It comes with npm and can run SiteSquatch without a separate installation.

## Add SiteSquatch to a project

From the folder containing `package.json`, run these commands.

```sh
npm install --save-dev ssqch
npx ssqch --version
```

The second command prints the version you installed. Commit your lockfile so other people building the site get the same version.

Using another package manager? Install with `pnpm add -D ssqch` or `yarn add -D ssqch`. Check the version with `pnpm exec ssqch --version` or `yarn ssqch --version`.

Run `npx ssqch build` to build the site. Inside a `package.json` script, use `ssqch build`. If you ran `npx ssqch init` in a project with a `package.json`, it adds missing scripts for `npm run serve` and `npm run build`.

## Install for all projects

If you want the `ssqch` command available in any folder, run `npm install --global ssqch`. On macOS or Linux, [Homebrew](https://brew.sh) can also install it with `brew install reverentgeek/tap/ssqch`. Homebrew brings Node along if you need it.

Confirm the sighting with `ssqch --version`.

For Tab completion, run `ssqch completions --help` to find out where to save the script for your shell. Run `ssqch completions zsh` to print it, or replace `zsh` with `bash`, `fish`, `powershell`, or `elvish`.

## Trouble installing or building?

**npm reports `ETARGET No matching version found`.** Check whether your project's `.npmrc` requires a waiting period for new releases. With `min-release-age=2`, for example, a new version becomes available after two days. Wait or install the previous version.

**pnpm's release age:** pnpm 11 and newer hold a version back for a day after it's published (`minimumReleaseAge`). If `pnpm add -D ssqch` fails on a release day or installs the previous version, you can wait or list `ssqch` under `minimumReleaseAgeExclude` in `pnpm-workspace.yaml`.

**Install scripts are disabled.** You can keep `ignore-scripts=true`. SiteSquatch runs no install script, and its dependency sharp comes with prebuilt binaries.

**Node warns `Failed to load the ES module: ... ssqch.config.js`.** The build still works. If your `package.json` says `"type": "commonjs"`, name the config `ssqch.config.mjs`. If the whole project uses ES modules, you can instead run `npm pkg set type=module`. A project with no `type` works as it is.
