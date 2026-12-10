// What browsers hear from the dev server (crates/sitesquatch/src/serve.rs).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import { setTimeout as sleep } from "node:timers/promises";
import * as diagnostics from "../diagnostics.ts";
import { Live, compilingMessage, missingMessage } from "./live.ts";

function tempDir(name: string): string {
	return fs.mkdtempSync(path.join(os.tmpdir(), `ssqch-${name}-`));
}

/** Removes a test's folder. On Windows a process that's ending can hold a file a moment longer: tried again, then left for the system to clear. */
function remove(dir: string): void {
	try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }); } catch { /* left in the temporary folder */ }
}

test("browsers_hear_what_changed", async () => {
	const dir = tempDir("serve-live");
	const write = (rel: string, text: string) => {
		fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
		fs.writeFileSync(path.join(dir, rel), text);
	};
	try {
		write("index.html", "home");
		write("about/index.html", "about");
		write("assets/index.css", "body{}");
		write("assets/index.js", "1");
		write("feed.xml", "<feed/>");
		const live = new Live(0);
		await live.changed(dir);
		const answer = (since: number | undefined, page: string) => JSON.stringify(live.answer(since, page, "/repo"));
		// A browser that has just arrived only learns where things stand.
		assert.equal(answer(undefined, "index.html"), "{\"id\":1,\"error\":null,\"reload\":false,\"css\":[]}");
		assert.equal(answer(1, "index.html"), "{\"id\":1,\"error\":null,\"reload\":false,\"css\":[]}");

		// Another page (and the feed) changed: this one stays. Its own page reloads.
		write("about/index.html", "about us");
		write("feed.xml", "<feed>more</feed>");
		await live.changed(dir);
		assert.equal(answer(1, "index.html"), "{\"id\":2,\"error\":null,\"reload\":false,\"css\":[]}");
		assert.equal(answer(1, "about/index.html"), "{\"id\":2,\"error\":null,\"reload\":true,\"css\":[]}");
		// A page that isn't there yet reloads, in case it is now.
		assert.equal(answer(1, "contact/index.html"), "{\"id\":2,\"error\":null,\"reload\":true,\"css\":[]}");

		// A stylesheet is swapped, under the site's base; a script reloads.
		write("assets/index.css", "body{color:red}");
		await live.changed(dir);
		assert.equal(answer(2, "index.html"), "{\"id\":3,\"error\":null,\"reload\":false,\"css\":[\"/repo/assets/index.css\"]}");
		// A browser that missed a build hears about both.
		assert.equal(answer(1, "about/index.html"), "{\"id\":3,\"error\":null,\"reload\":true,\"css\":[\"/repo/assets/index.css\"]}");
		write("assets/index.js", "22");
		await live.changed(dir);
		assert.equal(answer(3, "index.html"), "{\"id\":4,\"error\":null,\"reload\":true,\"css\":[]}");

		// A failed build changes nothing but says so, until one works.
		live.failed("in index.md: nope");
		assert.equal(answer(4, "index.html"), "{\"id\":5,\"error\":\"in index.md: nope\",\"reload\":false,\"css\":[]}");
		await live.changed(dir);
		assert.equal(answer(5, "index.html"), "{\"id\":6,\"error\":null,\"reload\":false,\"css\":[]}");
		// A page that went away, and a server that started again.
		fs.rmSync(path.join(dir, "about/index.html"));
		await live.changed(dir);
		assert.equal(answer(6, "about/index.html"), "{\"id\":7,\"error\":null,\"reload\":true,\"css\":[]}");
		assert.equal(answer(40, "index.html"), "{\"id\":7,\"error\":null,\"reload\":true,\"css\":[]}");

		// A stylesheet a tool empties and then writes (as PostCSS does) is heard about once it's
		// written: browsers don't fetch it empty. Looking again with nothing new says nothing.
		write("assets/index.css", "");
		const writer = sleep(150).then(() => write("assets/index.css", "body{color:green}"));
		assert.deepEqual(await live.changed(dir), ["assets/index.css"]);
		await writer;
		assert.equal(live.sizeSeen("assets/index.css"), 17);
		assert.deepEqual(await live.changed(dir), []);
		assert.equal(answer(7, "index.html"), "{\"id\":8,\"error\":null,\"reload\":false,\"css\":[\"/repo/assets/index.css\"]}");
	} finally {
		remove(dir);
	}
});

test("a_tools_write_keeps_a_failed_builds_error", async () => {
	// A `beforeBuild` hook that writes the stylesheet into the output, while its build fails: the
	// browser kept showing the last good build and never the error (the Stump Café study).
	const dir = tempDir("serve-tool-error");
	try {
		fs.writeFileSync(path.join(dir, "index.html"), "home");
		fs.writeFileSync(path.join(dir, "app.css"), "body{}");
		const live = new Live(0);
		await live.changed(dir);
		live.failed("in index.md: `date` isn't a date");
		const failed = live.answer(undefined, "index.html", "").id;
		// The same bytes again, and then new ones: the error stays either way.
		fs.writeFileSync(path.join(dir, "app.css"), "body{}");
		assert.deepEqual(await live.toolWrote(dir), []);
		assert.equal(live.answer(failed, "index.html", "").error, "in index.md: `date` isn't a date");
		assert.equal(live.answer(failed, "index.html", "").id, failed);
		fs.writeFileSync(path.join(dir, "app.css"), "body{color:#123}");
		assert.deepEqual(await live.toolWrote(dir), ["app.css"]);
		const answer = live.answer(failed, "index.html", "");
		assert.equal(answer.error, "in index.md: `date` isn't a date");
		assert.deepEqual(answer.css, ["/app.css"]);
		// A build that works clears it, though it wrote nothing new.
		await live.changed(dir);
		assert.equal(live.answer(failed, "index.html", "").error, null);
	} finally {
		remove(dir);
	}
});

test("a_browser_from_an_earlier_server_reloads_once_this_one_builds", async () => {
	const dir = tempDir("serve-restart");
	try {
		fs.writeFileSync(path.join(dir, "index.html"), "home");
		// The earlier server had made one update; so has this one.
		const earlier = new Live();
		await earlier.changed(dir);
		const seen = earlier.answer(undefined, "index.html", "").id;
		await sleep(5);
		const live = new Live();
		// Before the first build is told (it waits for the tools), nothing to do yet.
		assert.equal(live.answer(seen, "index.html", "").reload, false);
		await live.changed(dir);
		assert.equal(live.answer(seen, "index.html", "").reload, true);
		const now = live.answer(undefined, "index.html", "").id;
		assert.equal(live.answer(now, "index.html", "").reload, false);
	} finally {
		remove(dir);
	}
});

test("a_missing_file_names_who_could_have_written_it", () => {
	assert.equal(missingMessage("/app.css", [], "dist"), "/app.css is linked but nothing wrote it to dist. If a tool makes it, run its watcher with `serve.run` (`ssqch docs \"CSS and JavaScript\"`)");
	assert.equal(missingMessage("/app.css", ["postcss"], "dist"), "/app.css is linked but isn't in dist: serve.run's postcss hasn't written it (its output is in the terminal)");
	assert.equal(missingMessage("/app.css", ["postcss", "esbuild", "tsc"], "dist"), "/app.css is linked but isn't in dist: none of serve.run's postcss, esbuild or tsc has written it (their output is in the terminal)");
});

// Blog #14: Tailwind's first compile took longer than the first build's wait, and the page's
// stylesheet was warned about as missing, though it turned up a moment later. DELIBERATE (0.13.6):
// while the tools are on their first compile, a missing file isn't warned about; once that's
// over (the time is up, or none is running), the ones still missing are, and browsers hear so.
test("a_file_the_tools_are_still_compiling_isnt_warned_about", () => {
	const dir = tempDir("live-compiling");
	diagnostics.capture();
	try {
		const live = new Live(1);
		live.setSite(["tailwindcss"], "dist");
		let running = true;
		live.startFirstCompile(dir, 60_000, () => running);
		assert.equal(live.missing("assets/index.css", "/assets/index.css"), compilingMessage("/assets/index.css", ["tailwindcss"], "dist"));
		assert.equal(compilingMessage("/assets/index.css", ["tailwindcss"], "dist"), "/assets/index.css isn't in dist yet: serve.run's tailwindcss is still running and hasn't written it. The page gets it when it's written");
		live.missing("assets/app.js", "/assets/app.js");
		assert.deepEqual(diagnostics.takeWarnings(), []);
		// One turned up; the other didn't, and is warned about when the compile is over.
		fs.mkdirSync(path.join(dir, "assets"));
		fs.writeFileSync(path.join(dir, "assets/index.css"), "body {}");
		const before = live.answer(undefined, "index.html", "").id;
		live.endFirstCompile(dir);
		assert.deepEqual(diagnostics.takeWarnings().map((w) => w.message), [missingMessage("/assets/app.js", ["tailwindcss"], "dist")]);
		// The page asks again, without reloading, and now hears the plain message.
		const answer = live.answer(before, "index.html", "");
		assert.ok(answer.id > before && !answer.reload, JSON.stringify(answer));
		assert.equal(live.missing("assets/app.js", "/assets/app.js"), missingMessage("/assets/app.js", ["tailwindcss"], "dist"));
		// A tool that's no longer running isn't compiling anything: warned about at once.
		live.startFirstCompile(dir, 60_000, () => running);
		running = false;
		live.missing("assets/print.css", "/assets/print.css");
		assert.equal(diagnostics.takeWarnings().length, 1);
		live.endFirstCompile(dir);
		// Without tools, at once too.
		const plain = new Live(1);
		plain.setSite([], "dist");
		plain.startFirstCompile(dir, 60_000, () => true);
		plain.missing("app.css", "/app.css");
		assert.equal(diagnostics.takeWarnings().length, 1);
		plain.endFirstCompile(dir);
	} finally {
		diagnostics.capture(false);
		diagnostics.takeWarnings();
		remove(dir);
	}
});

// The new-docs run: once the server stopped, the page asked every 0.7 s forever, and the console
// had 184 errors in two minutes. It asks less and less often (up to every 10 s), says so once, and
// goes back to its pace when the server answers.
// A rebuild that finished before the page's first poll (they take 40 ms; the poll is at 0.7 s)
// reloads it: the page says which build it was sent from, and the first poll asks since then.
// The script took the server's first answer as its start, and missed an edit saved in the first
// 0.7 s after a page loaded (Pack Mule: 5 of 5 at 50 ms and at 300 ms).
test("a_page_hears_a_rebuild_that_finished_before_its_first_poll", async () => {
	const timers: Array<() => Promise<void>> = [];
	const asked: string[] = [];
	let reloaded = 0;
	const context = vm.createContext({
		URL,
		console: { log: () => {} },
		document: { title: "", querySelectorAll: () => [], currentScript: { dataset: { build: "41" } } },
		location: { pathname: "/", href: "http://localhost/", origin: "http://localhost", reload: () => { reloaded += 1; } },
		setTimeout: (fn: () => Promise<void>) => timers.push(fn),
		fetch: async (url: string) => {
			asked.push(url);
			return { ok: true, json: async () => ({ id: 42, error: null, reload: true, css: [] }) };
		},
	});
	vm.runInContext(fs.readFileSync(new URL("./live.js", import.meta.url), "utf8"), context);
	await timers.shift()!();
	assert.deepEqual([asked, reloaded], [["/__ssqch/build?v=41&p=%2F"], 1]);
});

test("a_page_asks_less_often_once_the_server_stops", async () => {
	const timers: Array<[() => Promise<void>, number]> = [];
	const logged: string[] = [];
	let answering = false;
	const context = vm.createContext({
		URL,
		console: { log: (line: string) => logged.push(line) },
		document: { title: "", querySelectorAll: () => [] },
		location: { pathname: "/", href: "http://localhost/", origin: "http://localhost" },
		setTimeout: (fn: () => Promise<void>, ms: number) => timers.push([fn, ms]),
		fetch: async () => {
			if (!answering) throw new TypeError("Failed to fetch");
			return { ok: true, json: async () => ({ id: 1, error: null, css: [] }) };
		},
	});
	vm.runInContext(fs.readFileSync(new URL("./live.js", import.meta.url), "utf8"), context);
	const waits: number[] = [];
	const step = async () => {
		const [fn, ms] = timers.shift()!;
		waits.push(ms);
		await fn();
	};
	for (let i = 0; i < 6; i++) await step();
	answering = true;
	await step();
	await step();
	assert.deepEqual(waits, [700, 1400, 2800, 5600, 10_000, 10_000, 10_000, 700]);
	assert.deepEqual(logged, ["[ssqch] The server isn't answering (stopped?). Checking now and then.", "[ssqch] The server's back."]);
});

// The server pushes each change on `/__ssqch/events`, so a page hears a rebuild at once, not at
// its next ask (every 0.7 s, 0.35 s late on average). A stream that says nothing (a proxy holding
// it back) falls back to asking, and so does one that closes, until the server's back.
function pushed() {
	const streams: Array<{ url: string; closed: boolean; onmessage?: (e: { data: string }) => void; onerror?: () => void; close(): void }> = [];
	const timers: Array<[() => unknown, number]> = [];
	const asked: string[] = [];
	let reloaded = 0;
	class EventSource {
		url: string;
		closed = false;
		onmessage?: (e: { data: string }) => void;
		onerror?: () => void;
		constructor(url: string) { this.url = url; streams.push(this); }
		close() { this.closed = true; }
	}
	const context = vm.createContext({
		URL, EventSource,
		console: { log: () => {} },
		document: { title: "", querySelectorAll: () => [], currentScript: { dataset: { build: "41" } } },
		location: { pathname: "/", href: "http://localhost/", origin: "http://localhost", reload: () => { reloaded += 1; } },
		setTimeout: (fn: () => unknown, ms: number) => { timers.push([fn, ms]); return timers.length; },
		clearTimeout: () => {},
		fetch: async (url: string) => {
			asked.push(url);
			return { ok: true, json: async () => ({ id: 41, error: null, reload: false, css: [] }) };
		},
	});
	vm.runInContext(fs.readFileSync(new URL("./live.js", import.meta.url), "utf8"), context);
	return { streams, timers, asked, reloaded: () => reloaded };
}

test("a_page_hears_a_rebuild_pushed_at_once", () => {
	const page = pushed();
	assert.equal(page.streams.length, 1);
	assert.equal(page.streams[0].url, "/__ssqch/events?v=41&p=%2F");
	assert.deepEqual(page.asked, [], "no asking while the stream is open");
	page.streams[0].onmessage!({ data: JSON.stringify({ id: 41, error: null, reload: false, css: [] }) });
	page.streams[0].onmessage!({ data: JSON.stringify({ id: 42, error: null, reload: true, css: [] }) });
	assert.equal(page.reloaded(), 1);
});

test("a_stream_that_says_nothing_or_closes_falls_back_to_asking", async () => {
	const quiet = pushed();
	const [watchdog, ms] = quiet.timers.find(([, ms]) => ms === 2000)!;
	assert.equal(ms, 2000);
	watchdog();
	assert.ok(quiet.streams[0].closed);
	await quiet.timers.at(-1)![0]();
	assert.deepEqual(quiet.asked, ["/__ssqch/build?v=41&p=%2F"]);
	assert.equal(quiet.streams.length, 1, "a stream held back isn't tried again");

	const closed = pushed();
	closed.streams[0].onmessage!({ data: JSON.stringify({ id: 41, error: null, reload: false, css: [] }) });
	closed.streams[0].onerror!();
	assert.ok(closed.streams[0].closed);
	await closed.timers.at(-1)![0]();
	assert.equal(closed.asked.length, 1);
	assert.equal(closed.streams.length, 2, "listening again once the server answers");
});

// A stream keeps one of the six connections a browser gives a site, and a seventh tab couldn't
// load at all (tried in Chromium). One tab holds the lock and the stream, and says each new id on
// a channel; the others ask for their own page's answer then, and open no stream.
test("one_tab_holds_the_stream_and_the_others_hear_from_it", async () => {
	// Every channel on the site's name, as a browser keeps them: a message goes to each but its sender.
	const channels: Array<{ onmessage: ((e: { data: unknown }) => void) | null }> = [];
	class BroadcastChannel {
		onmessage: ((e: { data: unknown }) => void) | null = null;
		constructor() { channels.push(this); }
		postMessage(data: unknown) { for (const other of channels) if (other !== this) other.onmessage?.({ data }); }
	}
	let granted = false;
	const tab = (page: string) => {
		const streams: string[] = [];
		const asked: string[] = [];
		const timers: Array<() => unknown> = [];
		let reloaded = 0;
		const context = vm.createContext({
			URL,
			BroadcastChannel,
			EventSource: class { onmessage?: (e: { data: string }) => void; constructor(url: string) { streams.push(url); stream = this; } close() {} },
			navigator: { locks: { request: (_name: string, fn: () => unknown) => { if (!granted) { granted = true; fn(); } } } },
			console: { log: () => {} },
			document: { title: "", querySelectorAll: () => [], currentScript: { dataset: { build: "41" } } },
			location: { pathname: page, href: `http://localhost${page}`, origin: "http://localhost", reload: () => { reloaded += 1; } },
			setTimeout: (fn: () => unknown) => { timers.push(fn); return timers.length; },
			clearTimeout: () => {},
			fetch: async (url: string) => {
				asked.push(url);
				return { ok: true, json: async () => ({ id: answering, error: null, reload: answering > 41, css: [] }) };
			},
		});
		let stream: { onmessage?: (e: { data: string }) => void } | undefined;
		vm.runInContext(fs.readFileSync(new URL("./live.js", import.meta.url), "utf8"), context);
		return { streams, asked, reloaded: () => reloaded, stream: () => stream };
	};
	let answering = 41;
	const first = tab("/a/");
	const second = tab("/b/");
	await new Promise((r) => setImmediate(r));
	assert.deepEqual([first.streams.length, second.streams.length], [1, 0], "one stream for the site");
	assert.deepEqual(second.asked, ["/__ssqch/build?v=41&p=%2Fb%2F"], "one look of its own on load");
	// A rebuild: the stream says it, and the other tab asks for its own page.
	answering = 42;
	first.stream()!.onmessage!({ data: JSON.stringify({ id: 42, error: null, reload: true, css: [] }) });
	await new Promise((r) => setImmediate(r));
	assert.equal(first.reloaded(), 1);
	assert.deepEqual(second.asked.at(-1), "/__ssqch/build?v=41&p=%2Fb%2F");
	assert.equal(second.reloaded(), 1);
});

test("a_stylesheet_another_build_renamed_away_isnt_told", async () => {
	// A production build into the output renames the stylesheet to a fingerprinted copy and
	// rewrites the pages. Told, browsers reloaded into a page whose stylesheet answered 404 and
	// drew it unstyled until the server had put it back (the blog, while drafting a post).
	const dir = tempDir("serve-renamed-away");
	try {
		fs.mkdirSync(path.join(dir, "assets"));
		fs.writeFileSync(path.join(dir, "index.html"), "<link rel=\"stylesheet\" href=\"/assets/app.css\">");
		fs.writeFileSync(path.join(dir, "assets/app.css"), "body{}");
		const live = new Live(0);
		await live.changed(dir);
		const id = live.id;
		assert.deepEqual(live.goneAssets(dir), []);
		assert.ok(live.hadAsset("assets/app.css"));
		fs.renameSync(path.join(dir, "assets/app.css"), path.join(dir, "assets/app.0123abcd.css"));
		fs.writeFileSync(path.join(dir, "index.html"), "<link rel=\"stylesheet\" href=\"/assets/app.0123abcd.css\">");
		assert.deepEqual(live.goneAssets(dir), ["assets/app.css"]);
		// Nothing told: not a tool's write.
		assert.equal(await live.toolWrote(dir), undefined);
		assert.equal(live.id, id);
		assert.ok(live.hadAsset("assets/app.css"));
		// The server puts it back and rebuilds: told once, with the stylesheet there.
		fs.writeFileSync(path.join(dir, "assets/app.css"), "body{}");
		fs.writeFileSync(path.join(dir, "index.html"), "<link rel=\"stylesheet\" href=\"/assets/app.css\">");
		// The page, and the copy the other build left (a production build's, which `leaveNoTrace` removes).
		assert.deepEqual((await live.changed(dir)).sort(), ["assets/app.0123abcd.css", "index.html"]);
		assert.equal(live.id, id + 1);
		// A build without it says it's gone for good.
		fs.rmSync(path.join(dir, "assets/app.css"));
		await live.changed(dir);
		assert.ok(!live.hadAsset("assets/app.css"));
		assert.deepEqual(live.goneAssets(dir), []);
	} finally {
		remove(dir);
	}
});
