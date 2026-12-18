---
title: "Browser code"
description: "Bundle and type-check a custom element, load it only where it's used, and pass it a public build setting."
---
Add an interactive distance display to the Cedar Loop trail page. The page shows the distance in kilometres without JavaScript. With JavaScript, a button lets visitors switch between kilometres and miles. The About page ships without a script. Run `ssqch docs "Browser code" --all` to read this guide in your terminal.

## Set up the project

In an empty project folder with Node 24 or newer, add these files. Run the commands from that folder.

Create `package.json`.

```json
{
	"private": true,
	"type": "module",
	"scripts": {
		"build": "ssqch build",
		"predev": "npm run types && npm run bundle -- --outfile=.build/serve-elements/trail-distance.js",
		"dev": "ssqch serve",
		"types": "ssqch types --schemas-only --quiet",
		"bundle": "esbuild browser/trail-distance.ts --bundle --platform=browser --format=esm"
	}
}
```

Install the build tools and commit `package-lock.json` so a host can install the same versions.

```sh
npm install --save-dev ssqch esbuild typescript
```

Create `ssqch.config.js`.

```js
import { defineConfig } from "ssqch";
import { elementsPlugin } from "ssqch/elements";

export default defineConfig(({ serving }) => ({
	dirs: { input: "src", output: "dist" },
	data: { trailUnit: process.env.PUBLIC_TRAIL_UNIT ?? "km" },
	schemas: {
		trails: { files: "index.jinja", fields: { distanceKm: "number" } },
	},
	beforeBuild: serving ? [] : [
		{ run: "npm run types" },
		{ run: "tsc" },
		{ run: "npm run bundle -- --outfile=.build/elements/trail-distance.js" },
	],
	serve: {
		run: [
			"npm run bundle -- --outfile=.build/serve-elements/trail-distance.js --watch",
			"tsc --watch",
		],
	},
	plugins: [elementsPlugin({ dir: serving ? ".build/serve-elements" : ".build/elements" })],
}));
```

`elementsPlugin({ dir })` reads a folder relative to the project root and copies it to `/elements/` in the current output. The filename `trail-distance.js` matches the tag `<trail-distance>`, so ssqch adds a module script only to pages using that tag. Keep these generated folders for browser bundles alone. The plugin copies the whole folder, including files a page never requests.

## TypeScript

Create `tsconfig.json`.

```json
{
	"compilerOptions": {
		"target": "ES2022",
		"lib": ["ES2022", "DOM"],
		"module": "ESNext",
		"moduleResolution": "Bundler",
		"strict": true,
		"noEmit": true,
		"types": [],
		"paths": { "ssqch": ["./ssqch-schemas.d.ts"] }
	},
	"include": ["browser/**/*.ts", "ssqch-schemas.d.ts"]
}
```

`ssqch types --schemas-only` writes the page schema to `ssqch-schemas.d.ts`, which the browser project uses for `import type { Schemas } from "ssqch"`. The `paths` entry resolves that import to the generated declaration instead of the installed package's declarations, which include Node globals such as `process`. Keep `ssqch.d.ts` and the site's Node code outside this browser project. esbuild strips the types when it bundles, and `tsc` checks those types without emitting JavaScript. Run `npm run types` after editing a schema while the server is running.

## Write the page and its enhancement

Create `src/index.jinja`.

```jinja
---
distanceKm: 5
---
<!doctype html>
<html lang="en">
<head>
	<meta charset="utf-8">
	<title>Cedar Loop</title>
	<meta name="trail-unit" content="{{ trailUnit | escape }}">
</head>
<body>
	<main>
		<h1>Cedar Loop</h1>
		<trail-distance data-distance-km="{{ distanceKm }}">
			<p>Round trip <span aria-live="polite">{{ distanceKm }} km</span></p>
			<button type="button" hidden>Show miles</button>
		</trail-distance>
	</main>
</body>
</html>
```

Create `browser/trail-distance.ts`.

```ts
import type { Schemas } from "ssqch";

class TrailDistance extends HTMLElement {
	connectedCallback() {
		const kilometres: Schemas["trails"]["distanceKm"] = Number(this.dataset.distanceKm);
		const distance = this.querySelector("span");
		const button = this.querySelector("button");
		if (!Number.isFinite(kilometres) || !distance || !button) return;

		let miles = document.querySelector<HTMLMetaElement>('meta[name="trail-unit"]')?.content === "mi";
		const showDistance = () => {
			distance.textContent = miles ? `${(kilometres / 1.609344).toFixed(1)} mi` : `${kilometres} km`;
			button.textContent = miles ? "Show kilometres" : "Show miles";
		};
		button.onclick = () => {
			miles = !miles;
			showDistance();
		};
		showDistance();
		button.hidden = false;
	}
}

customElements.define("trail-distance", TrailDistance);
```

The build checks `distanceKm` against the [content schema](content-schemas.md), and TypeScript checks the browser's use of that field. In HTML, a data attribute arrives as text, so the element converts it to a number. The distance in the built HTML stays visible even if the script fails or JavaScript is disabled. The button becomes available once it works.

Create `src/about.html`.

```html
<!doctype html>
<html lang="en">
<head>
	<meta charset="utf-8">
	<title>About the trails</title>
</head>
<body>
	<main><h1>About the trails</h1></main>
</body>
</html>
```

## Environment variables

`PUBLIC_TRAIL_UNIT` can be set in the shell or the host's build environment. Set it to `mi` to start the enhanced page in miles. Read `process.env.PUBLIC_TRAIL_UNIT` in the config and expose it as `trailUnit`. The template escapes it with `{{ trailUnit | escape }}` in the quoted `content` attribute of `<meta name="trail-unit">`. Browser code reads the value through the DOM and picks a unit from the two it supports. Anything printed into HTML or bundled into JavaScript is public. Keep private environment variables in build or function code and pass only the individual public values a page needs.

## Build and serve

```sh
npm run build
npm run dev -- --output .build/dev
```

The build runs type generation, type-checking and bundling before ssqch renders pages. The dev server writes to `.build/dev` so it keeps the deployable build in `dist` available. Open the printed address and try the distance button. Use `npm run dev` so the `predev` script writes types and a fresh bundle before the server starts, including on a clean checkout. When calling `ssqch serve` directly, run `npm run predev` first. While serving, esbuild watches the TypeScript and ssqch picks up the changed bundle from the elements folder. `tsc --watch` reports type errors in the terminal while esbuild continues to compile browser code. Use esbuild's normal `--watch` so it exits when the server closes its input.

To build or serve under a path prefix, pass the usual ssqch flags through npm.

```sh
npm run build -- --output publish --base /trails/
npm run dev -- --output .build/dev --base /trails/
```

The bundler still writes to its project-relative folders. ssqch copies the script to `elements/trail-distance.js` inside the selected output folder and writes `/trails/elements/trail-distance.js` in the page. While serving with that base, open the printed address under `/trails/`. Add `.build/`, `dist/` and `ssqch-schemas.d.ts` to your project's ignore list. Deploy with `npm ci` including dev dependencies, followed by `npm run build`, and publish `dist` for the default build. Restart the dev server after changing a setting in its environment.

If TypeScript can't find `Schemas`, run `npm run types` and check that the generated file is included in `tsconfig.json`. If the dev server says its tools wrote no CSS or JavaScript in 2 seconds, check for `.build/serve-elements/trail-distance.js`, where `predev` writes the bundle before the server starts. If the trail page only shows the fallback, check the esbuild output in the terminal and verify that the generated filename and the custom tag match. The About page should have no `trail-distance.js` script tag. If you rename the element or change its output filename, remove the old bundle from the generated folders so the plugin doesn't copy it into new builds.

## Host functions and rewrites

When a page calls a host function or uses routes the host rewrites, run the host's dev server in front of `ssqch serve`. Open the host's port to test pages, live reload and same-origin function calls together. Plain `ssqch serve` and `ssqch serve --built` serve ssqch's files without the host's routing and header rules.

For Netlify, add this to `netlify.toml` and run `netlify dev` from the project root. Open `http://localhost:8888`. Netlify proxies to ssqch on port 8080 and reads host files from `.build/dev`. The deploy still runs `npm run build` and publishes `dist`. See [Netlify Dev configuration](https://docs.netlify.com/build/configure-builds/file-based-configuration/#netlify-dev).

```toml
[build]
  command = "npm run build"
  publish = "dist"

[dev]
  framework = "#custom"
  command = "npm run dev -- --output .build/dev --port 8080"
  targetPort = 8080
  port = 8888
  publish = ".build/dev"
```

For a browser route such as `/lists/cedar`, create `src/_redirects.jinja` to serve the home page at that URL. Your browser code can read the list ID from `location.pathname`. Behind Netlify Dev, use `200!` so its proxy applies the rewrite. Netlify also forces it over matching static files on the deploy, so keep the pattern limited to routes your script owns. See [Netlify rewrites and proxies](https://docs.netlify.com/manage/routing/redirects/rewrites-proxies/).

```jinja
---
permalink: /_redirects
---
/lists/*  /index.html  200!
```

Netlify Dev applies `_headers` too. With separate output folders, a local rebuild can generate its own headers without picking up the deployed build's rules from `dist`. A template can check `ssqch.serving` to emit different headers for local development. See [Netlify local development](https://docs.netlify.com/api-and-cli-guides/cli-guides/local-development/) and [Netlify headers](netlify.md#headers).

## Service workers

For a site at the root of its origin, this worker makes the example's home page and its element available offline after one online visit. It fetches from the network first and falls back to a short list of public static files when a request fails. Keep private pages, personalized responses, function results, and files the page doesn't need off that list. The example covers `/`, the element's script and the worker registration script. It leaves browser routes such as `/lists/cedar`, URLs with query strings, and other pages to the network.

The config's `afterBuild` runs after the plugins have copied, fingerprinted, or pruned their files. Read the public files from `dirs.output`, which also follows `--output`. The hook's `written` list covers pages and generated files and omits passthrough copies such as the element bundle. The offline files' paths and contents version the cache, and a missing file fails the build.

Create `build-service-worker.js`.

```js
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

export async function buildServiceWorker({ env, serving, dirs }) {
	if (env !== "production" || serving) return;

	const files = [
		["/", "index.html"],
		["/elements/trail-distance.js", "elements/trail-distance.js"],
		["/assets/register-worker.js", "assets/register-worker.js"],
	];
	const hash = createHash("sha256").update(JSON.stringify(files));
	for (const [, file] of files) {
		hash.update(createHash("sha256").update(await readFile(join(dirs.output, file))).digest());
	}

	await writeFile(join(dirs.output, "service-worker.js"), `
const PREFIX = "cedar-trail-offline-";
const CACHE = PREFIX + "${hash.digest("hex")}";
const URLS = ${JSON.stringify(files.map(([url]) => url))};

self.addEventListener("install", (event) => {
	event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(
		URLS.map((url) => new Request(url, { cache: "reload", credentials: "omit", redirect: "error" })),
	)));
});

self.addEventListener("activate", (event) => {
	event.waitUntil(caches.keys().then((keys) => Promise.all(
		keys.filter((key) => key.startsWith(PREFIX) && key !== CACHE).map((key) => caches.delete(key)),
	)));
});

self.addEventListener("fetch", (event) => {
	const { request } = event;
	const url = new URL(request.url);
	if (request.method !== "GET" || url.origin !== self.location.origin || url.search || !URLS.includes(url.pathname)) return;

	event.respondWith(fetch(request).catch(async () => {
		const cache = await caches.open(CACHE);
		return (await cache.match(url.pathname)) ?? Response.error();
	}));
});
`);
}
```

Add `import { buildServiceWorker } from "./build-service-worker.js";` to `ssqch.config.js` and add `afterBuild: buildServiceWorker` and `passthrough: { "src/assets": "assets" }` to the config. If you already have hooks or copies there, add to their lists.

Create `src/assets/register-worker.js`.

```js
if ("serviceWorker" in navigator) {
	navigator.serviceWorker.register("/service-worker.js").catch(console.error);
}
```

Add this to `src/index.jinja`. The external script registers the worker only on pages from a production build. Use these root-relative URLs for a root deployment. A site under `base` needs the worker URL and every cached URL under that path, and a cache name unique to the app on that origin. Keep the worker URL stable and give it a revalidating header such as `Cache-Control: no-cache` on the host. See [service worker registration and scope](https://developer.mozilla.org/en-US/docs/Web/API/ServiceWorkerContainer/register).

```jinja
{% if ssqch.env == "production" and not ssqch.serving %}
<script type="module" src="/assets/register-worker.js"></script>
{% endif %}
```

Test with `npm run build` and `npx ssqch serve --built --port 4173` on `http://localhost:4173`, away from your usual dev port. Visit online, wait for the worker to activate, then reload once online so the page is controlled. Switch DevTools offline and reload to check the page and element. On a real host, use HTTPS. On an update, close tabs controlled by the old worker so the new one can activate and clear this app's older caches. To reset a local test, unregister the worker and delete its Cache Storage entries in DevTools. Test host rewrites and headers on a deploy preview. See [the service worker lifecycle](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Tutorials/CycleTracker/Service_workers).

## Content Security Policy

Set your Content Security Policy (CSP) on the host. Start with a `Content-Security-Policy-Report-Only` header and check violations on a deploy preview before enforcing it. Same-origin external scripts and styles can use `script-src 'self'` and `style-src 'self'`. The service worker's registration also needs `worker-src 'self'` or a directive it falls back to that allows the worker. See [CSP directives and report-only policies](https://w3c.github.io/webappsec-csp/).

- **Custom elements.** The default `eager` loader emits an external module and links a stylesheet if it exists. The `idle` and `visible` loaders emit an inline module whose contents depend on the page's elements. Use eager loading for an external-only policy, or allow each final inline module by its CSP hash.
- **Redirects.** The HTML pages from `redirectsPlugin()` use inline JavaScript to carry the old URL fragment to the destination, plus a meta refresh and a link. On a host that handles `_redirects`, `redirectsPlugin({ hostFile: true })` writes host rules instead of HTML pages by default.
- **Markdown and components.** Markdown tables with aligned columns get inline style attributes by default. Set `markdown.tableAlign` to a map of CSS class names and define the classes in an external stylesheet. React and Vue hydration entries are external modules, and component markup, templates, raw Markdown HTML and plugins can supply their own inline styles or scripts.
- **Live reload.** `ssqch serve` uses the external `/__ssqch/live.js` script, an external stylesheet for its overlay, and a same-origin event stream at `/__ssqch/events`. Allow those with `script-src`, `style-src` and `connect-src` respectively when developing under an enforced policy. The built-in development 404 page also has an inline stylesheet. Production builds and `serve --built` have no live-reload injection.

A site's own inline scripts can use CSP hashes of their final contents after all transforms. A host or third-party integration can add script or styles after ssqch builds, so inspect the response and check the browser console on the deploy as well. See [CSP hashes and inline scripts](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/script-src).
