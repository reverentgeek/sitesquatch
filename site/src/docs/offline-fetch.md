---
title: "Use fetched data in offline builds"
description: "Save a remote JSON response during an online build and reuse it offline, even when the request follows a redirect."
---

A trail bulletin publishes each issue at a dated URL. Its `/latest` endpoint redirects to the current issue, and the JSON names a cover image relative to that issue. Fetch the JSON with a cache duration so that ssqch can reuse the issue and resolve the same cover URL in later builds.

## Fetch the latest issue

For a new project, set the input and output folders in `ssqch.config.js`. In an existing project, use the paths from your config.

```js
// ssqch.config.js
export default { dirs: { input: "src", output: "dist" } };
```

Create `src/_data/issue.js`. Replace the example URL with your feed. For this example, `/latest` redirects to `/issues/2026-12-18/issue.json`, which returns `{"title":"Winter trail bulletin","cover":"cover.jpg"}`.

```js
// src/_data/issue.js
export default async function () {
	const url = "https://bulletin.example.org/latest";
	const response = await fetch(url, { cache: "1h" });
	if (!response.ok) {
		throw new Error(`Couldn't fetch the trail bulletin at ${url} (HTTP ${response.status})`);
	}
	const issue = await response.json();
	return {
		title: issue.title,
		cover: new URL(issue.cover, response.url).href,
	};
}
```

Use the data in a page such as `src/index.jinja`.

```jinja
<h1>{{ issue.title }}</h1>
<img src="{{ issue.cover }}" alt="">
```

`response.url` is the final URL after following the redirect, including on a cache hit and on a cloned response. The page points to `/issues/2026-12-18/cover.jpg` on the bulletin's origin in both builds. The JSON is the only resource this data file fetches. The browser still loads the cover from the bulletin's origin when someone visits the page.

## Warm the cache

Build online once, then run an offline build from the same project.

```sh
ssqch build
ssqch build --offline --output dist-offline
```

Keep the project's `.cache/ssqch/fetch/` folder between the two builds, including when you restore the cache in CI. An ordinary build reuses a copy less than an hour old. With `--offline` (or `SSQCH_OFFLINE=1`), ssqch's `fetch()` uses a saved copy of any age and fails if the request has none. The build summary reports how many requests came from the cache, and `response.headers.get("x-ssqch-cache")` returns `"hit"` on a cache hit.

The cache key includes the method, request URL, headers and body. Use the same request in both builds, even when a token is supplied through a header. Keep the cache private if response bodies, headers or URL paths contain sensitive data.

## When an offline build misses

- If the final redirect URL contains credentials, a query or a fragment, ssqch keeps the redirected response in memory for the current build only. An online refresh to such a destination also clears any earlier saved copy for that request. For example, a redirect to an issue URL with a signature in the query can succeed online and still leave the next offline build without a copy. If the provider offers a stable endpoint that serves the JSON directly, point the data file there and run an online build again.
- A saved response that followed a redirect can answer another request that follows redirects. With `redirect: "manual"` or `redirect: "error"` it counts as a miss. An older redirected copy with no final URL also counts as missing. Run an online build to replace it.
- If the connection drops during a download or a cache write is interrupted, the last complete saved copy is still usable. When there's no complete copy, or the saved body and metadata disagree, the next offline build reports a miss. Run an online build to refill the cache.
- ssqch 0.20.0 introduced a new disk layout. Earlier versions fetch entries written in that layout again online and report a miss offline. Warm the cache with the version your offline build will use.
