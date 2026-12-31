---
title: "Previewing your site"
navTitle: "Preview and troubleshooting"
description: "See edits in the browser, try your site on a phone, and find out why a page didn't update."
---
Run `npx ssqch serve` in your project and open the address it prints. Leave the terminal running while you edit. Press Ctrl+C to stop the server. [Saved a change and nothing happened?](#a-page-that-looks-out-of-date)

The examples below use the shorter `ssqch` command. If SiteSquatch is installed in your project, use `npx ssqch` instead. To see what visitors will get when you publish, [preview the production build](#preview-the-production-build).

## What happens when you save?

```text
First confirmed sighting. Built in 2.75 ms (development)
  ...
dist holds a development build now: run ssqch build again before you deploy it.
Serving dist at http://localhost:8080/. Squatch Watch is on.
Fresh tracks in src/posts/pine-cone-crunch.md
Built in 1.92 ms (development)
  ...
Serving dist at http://localhost:8080/. Squatch Watch is on.
```

The address comes after each build's report, so it's on the last line however long the build was. With `--quiet`, the server prints the address once, without its name, and then only warnings and errors.

`ssqch serve` (it answers to Squatch Watch) rebuilds when your sources change, and it's careful about what it disturbs:

- **Only the page you're on reloads,** and only if it came out different. Edit another post, and the tab you're looking at stays where it is. The summary says how many pages changed: `Pages  168 written from 140 templates, 6.83 MB (1 changed)`.
- **A stylesheet is swapped in place,** without a reload, so the page keeps its scroll position and a half-filled form. That goes for CSS another tool writes into the output folder too (a PostCSS watcher, say): the browser hears about it without a rebuild, once the tool has finished writing it, so a page never reloads before its new CSS is there. The old stylesheet stays until the new one has loaded, so the page is never unstyled in between, and a new one that doesn't load (or comes back empty) leaves the old one in place. A changed script or image reloads the page.
- **A build that fails shows up in the browser,** over the page, with the error and the lines it's about. The tab's title and icon say so too, which is how you find out from another window. "Copy diagnostic" copies the error to paste into an issue or a chat, and Escape (or "Hide") puts it away until the error changes. The page underneath is from the last build that worked, and the next good build clears the error and says so in the terminal: `Build recovered. Back on the trail.`
- **A URL that isn't there** gets the site's `404.html`, or, when the site has none, a page of the server's own that says where the trail went cold and suggests the closest URL.
- **A site without a `favicon.ico`** gets a map-paper footprint on a pine circle in the tab. While the build is broken, the circle turns burnt orange.

The server adds the preview tools as it sends pages to your browser. They stay out of the published files. The preview and production builds both write to `dist/` by default. Run `ssqch build` again before publishing or checking the production files.

## Which pages render again?

**What a rebuild renders:** the pages your edit can affect. The server recalculates page data, collections, and pagination each time. Other pages keep their last output files, and the server repeats their warnings. To check a page that looks out of date, run `SSQCH_INCREMENTAL=0 ssqch serve`. This renders every page on every rebuild.

- **Edit the body of a post.** The post and pages that show its text, such as a feed, render again.
- **Edit front matter, or add, rename, or delete a page.** Along with the changed page, ssqch renders every page that read `collections` last time. That includes tag pages, previous and next links, and pages that used a filter to read a collection.
- **Save an undated file.** Its modification time changes. Pages that show that date render again. A list of titles can stay as it is. If your code read the date before rendering, perhaps to sort a collection or copy the date into computed data, the server renders all collection readers and explains why once. The starters use `dateFallback: "git"`, so saving a committed file doesn't change its date.
- **Change a file another page reads.** A page that includes it with EJS's `include("./part.ejs")` or Liquid's `include_relative` renders again. So does a page whose code read the file (`fs.readFileSync` or `readFile` from `fs/promises`) or checked for it (`existsSync` or `stat`). If your code listed a folder with `readdirSync`, adding or removing a page in that folder also triggers a render.

## When does everything rebuild?

A change to a layout, shared include, data file, picture, or config renders every page. So does the first rebuild after a failure. Sites with `locales`, a custom transform, `fromJekyll()`, or `fromMkdocs()` render all pages on every rebuild.

A custom `afterBuild` hook also causes a full render unless you use `{ run, reads: "output" }`. Use that only when the hook needs the output folder, its event (`written` and `dirs`), and the site's files and data. For example, use `afterBuild: { run: "npx -y pagefind --site dist", reads: "output" }` or `afterBuild: { run: (event) => writeSitemap(event), reads: "output" }`.

If the hook relies on a list a filter builds in memory as pages render, leave off `reads: "output"`. Otherwise the list could be missing every page the server skipped.

While serving, ssqch tracks reads through Node's `fs`. It can't see reads through file handles (`fs.open`), native modules, or commands your code runs. See [A page that looks out of date](#a-page-that-looks-out-of-date) if an edit doesn't show up.

## What does the server watch?

The server starts watching before the first build. If you save a file while that build runs, the server picks it up on the next build.

- The server watches the input folder, your theme's folder, the config and its imports, and paths in `watch`. It also watches files that plugins read, such as a Sass partial outside the input folder.
- A change to a file loaded with `readData()` reloads the config because the config may use its values. This works even outside the input folder, as with `readData("data/snacks.yml")` beside `input: "src"`. If a `beforeBuild` hook wrote the file just before the build read it, the build already has the new values.
- To catch *new* files that match a glob outside the watched folders, add their folder to `watch`. The server already watches individual paths matched by `files()` or passed to `image()`.
- The server ignores editor files such as backups (`post.md~`), Emacs locks (`.#post.md`), Vim's `.post.md.swp` and `4913`, JetBrains' `___jb_tmp___` files, and temporary files from `sed -i` (`.!12345!post.md`).

Editing the config or a module it imports reloads both, so your updated filters run on the next build. Builds run in a separate process. Even if the site's code crashes or calls `process.exit()`, the server keeps answering requests. It stops [a build that stops making progress](#a-build-that-stops-making-progress) and tries again on the next edit.

> [!NOTE]
> **Not released yet.** This ships with the next version of ssqch.
>
> If the system refuses a watch on an existing root folder, `ssqch serve` reports the failure once and polls the folder for changes. This works even if you started with `SSQCH_WATCH=events`. A drive that accepts the watch but silently drops events still needs explicit polling.

**When changes aren't seen.** Some Docker bind mounts, network shares, and Windows drives opened from WSL (`/mnt/c/...`) can miss file events. Under WSL, the server automatically polls sites on Windows drives. Elsewhere, try `SSQCH_WATCH=poll ssqch serve`. On Linux, if the system runs out of watches (`can't watch ...`), raise `fs.inotify.max_user_watches` or use polling.

Polling checks the size and modification time of every watched file. The interval is a quarter of a second or four times the duration of a check, whichever is longer. On one laptop, checking 10,000 pages took 44 ms per pass, about a sixth of one CPU core while serving. The server tells you when it's polling. Set `SSQCH_WATCH=events` to turn polling off.

## A page that looks out of date

If you saved a watched file and the terminal stayed quiet, your workspace may have missed the file event. Stop the server and restart it with `SSQCH_WATCH=poll npx ssqch serve`. Polling checks the files directly.

In PowerShell, run these commands in a new terminal. Close it when you're done so the setting only applies to this session.

```powershell
$env:SSQCH_WATCH = "poll"
npx ssqch serve
```

When a page in the browser doesn't show an edit you saved, find out which step missed it:

1. **Did a rebuild start?** With `--quiet` off, look for `Fresh tracks in <file>`. If it never appears, check for a file outside every watched folder (add its folder to `watch`), a file in `serve.ignore`, or a place that sends no file events ("When changes aren't seen", above).
2. **Did it render the page?** `ssqch serve --verbose` lists each page a rebuild renders, `[ssqch] Writing ./dist/posts/cedar/index.html from ./src/posts/cedar.md`. Edit a post and you'll see the post and the pages that show it, such as the home page. A page that isn't listed kept its previous output. [Which pages render again?](#which-pages-render-again) explains how the server tracks dependencies. For example, a page that showed what you edited through something the server can't see (a command your code runs, a native module, a file read through `fs.open`) isn't listed.
3. **Is it the rebuild, or the page?** Serve again with every page rendered on every rebuild: `SSQCH_INCREMENTAL=0 ssqch serve`. If the page is right with it and wrong without, that's a bug in ssqch: please report it, with the file you edited and the page that didn't change. If it's wrong both ways, the build itself makes it that way: `ssqch trace <page>` says where each of its values came from.

If the page is missing, see [Why a source file was skipped](where-values-come-from.md#why-a-source-file-was-skipped).

## On your phone

The dev server listens on `127.0.0.1`, so only this machine can open the site. To look at it on a phone or a tablet (a real touch screen, the real small screen, a browser you don't have on your laptop), give it `--host`:

```sh
ssqch serve --host 0.0.0.0
```

```text
Serving dist at http://localhost:8080/. Squatch Watch is on.
On your network: http://192.168.1.20:8080/ (anyone on it can see the site)
```

Open the second address on the phone, on the same Wi-Fi as the machine. It's the same server: an edit reloads the page on the phone as it does on the laptop, a stylesheet swaps in place, and a failed build shows its error over the page. `0.0.0.0` listens on every network the machine is on, so anyone on that network can see the site while the server runs, as the line says: use it at home or the office, not on a café's Wi-Fi. `--host 192.168.1.20` listens on that one address. `ssqch serve --built --host 0.0.0.0` does the same for a production build.

- **The phone can't open it:** the machine's firewall may be refusing the connection (on macOS, allow incoming connections for `node` when it asks), or the phone is on another network (a guest network, or mobile data).
- **`On your network: no network address found (is this machine on one?)`:** the machine isn't on a network; connect it and start the server again.
- **Wrong:** a name isn't an address (`` "example.com" isn't an IP address: use 0.0.0.0 for every network this machine is on, or one of its addresses (192.168.1.20) ``), and neither is an address the machine doesn't have (`can't listen on 10.9.9.9: it isn't one of this machine's addresses`).

The ready file's `url` stays `localhost`'s, for the tools on this machine that read it.

## Stopping a server in the background

If another session can't send a signal to the server, return to the terminal that started `ssqch serve` and press Ctrl+C. For a background process, start the server with `--ready-file` and stop it from the same session using the `pid` in that file.

```sh
ssqch serve --port 0 --ready-file .cache/ready.json &
# ... read the url from .cache/ready.json, look at the site ...
kill $(node -p 'require("./.cache/ready.json").pid')
```

On Windows, `taskkill /PID <pid>` stops it, and a server whose starting process is gone (`npx`, a closed terminal) stops by itself within a couple of seconds. The ready file's other fields are in [Scripts and coding agents](agents.md). `serve --help` says the same.

## A build that stops making progress

A build that stops making progress for a minute (no page written, no image encoded, none of your code starting or finishing) is ended by the dev server, and the error says what it was waiting on. There are two messages, each with what it looks like:

- **`the build stopped making progress: for 60 s nothing happened, and it was waiting on ...`:** your code started something that never finished, while something else kept Node running. A promise that never settles is the usual one, with a `setInterval` or an open connection keeping the process alive. The message names what the build was waiting on, and the page it was rendering, which is where the error points:

  ```text
  Build failed: in src/index.jinja: the build stopped making progress: for 60 s nothing happened, and it was waiting on filter `latest` (rendering src/index.jinja). A promise in the site's code that never settles, while something else keeps Node running (a setInterval, an open connection), looks like this. ssqch ended that build; the next change builds again. ...
  ```

  Look at that filter (or hook, or data file) for a promise that never resolves: a `fetch` with no timeout to a server that never answers, a `new Promise` whose `resolve` is never called, an event that never fires.
- **`the build stopped answering for 60 s`:** code that never returns, so the build couldn't even say what it was doing: a loop that doesn't end, in a filter, a `computed` function or a collection. When the build was waiting on something of yours before it, the message names that too (`, last waiting on ...`).

The minute counts from the last thing the build did, so a long build that's still writing pages isn't cut short, and a `{ run: "..." }` command (Pagefind, a CSS tool) is never counted: it takes as long as it takes. The ended build stays failed, with its error in the terminal and over the page; it isn't tried again by itself, since the same code would most likely wait the same way. Fix the code, save, and the next build runs. Something that waits a minute on purpose (a hook that runs a long tool through its API, not as a command) is ended too: make it a `{ run: "..." }` command, or skip it while serving (a hook gets `serving`: `if (serving) return;`). `ssqch build` has no such limit; there, a promise that can never settle (nothing left to resolve it) fails the build when Node is about to exit, naming the code it was waiting on.

## Preview the production build

Check the files you'll publish without starting another development build. Run these commands from your project folder.

```sh
ssqch build
ssqch serve --built
```

`ssqch serve --built` (also called `ssqch preview`) serves the output folder as it stands. It compresses text with gzip. It doesn't rebuild, watch files, or add anything to the pages. Use this mode for a last look or a Lighthouse check.

A host may also handle redirects, headers, forms, and functions. This server serves the HTML redirect pages that `redirectsPlugin()` writes, but it doesn't interpret `_redirects`, `_headers`, or `netlify.toml` rules such as `[[redirects]]` and `[[headers]]`. To test those features, use your host's tools.

- **Netlify** runs locally with `npx netlify-cli dev --dir dist`.
- **Cloudflare Pages** runs locally with `npx wrangler pages dev dist`.

To validate the HTML of a whole site, install Java and the Nu Html Checker (`npm install -D vnu-jar`). The public validator at validator.w3.org can turn you away after about 60 consecutive pages. Run `java -jar node_modules/vnu-jar/build/dist/vnu.jar --skip-non-html dist` to check the folder locally.

## Build and preview options

`ssqch build` uses production mode. `ssqch serve` uses development mode. You can choose a mode with `--env development` or `--env production`, or set `SSQCH_ENV` or `NODE_ENV`.

- `--output DIR` writes files to a different folder.
- `--base /path/` serves a site [under a path](deploying.md#serving-a-site-under-a-path).
- `--offline` limits SiteSquatch's `fetch()` to saved responses.
- `--port N` selects the server port. Use `0` for a free port.
- `--host 0.0.0.0` lets other devices on your network reach the server. See [On your phone](#on-your-phone).
- `--quiet` limits output to warnings and errors. The server still prints its address once.
- `--verbose` lists each page as it's written (`[ssqch] Writing ./dist/index.html from ./src/index.jinja (jinja)`), the slowest images to encode, and the templates nothing used.

Errors appear in red in the terminal. They stay plain in a pipe, a log, or anywhere `NO_COLOR` is set. For a report your code can read, see [Scripts and coding agents](agents.md).
