import assert from "node:assert/strict";
import { execFile, execFileSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import zlib from "node:zlib";
import { takeWarnings, capture } from "./diagnostics.ts";
import { installFetch, pauseSavesForTest, summary } from "./fetch.ts";
import { VERSION } from "./version.ts";

let server: http.Server;
let base = "";
let count = 0;
let flaky = 0;
let interrupted = false;
let hanging = false;
let signing = false;
let cancel: AbortController | undefined;
let active = 0;
let mostActive = 0;
const root = fs.mkdtempSync(path.join(os.tmpdir(), "ssqch-fetch-"));
const cacheDir = path.join(root, ".cache/ssqch/fetch");

before(async () => {
	server = http.createServer((req, res) => {
		if (req.url === "/signing" && !signing) {
			res.writeHead(200, { connection: "close", "content-length": "6" });
			res.end("public");
			return;
		}
		if (req.url === "/latest" || req.url === "/signed" || req.url === "/signing") {
			res.writeHead(302, { location: req.url === "/latest" ? "/issues/42/data" : "/data?key=private-signature" });
			res.end();
			return;
		}
		if (hanging && req.url!.startsWith("/issues/")) {
			// Headers and part of the body, then nothing: the request's own timeout ends it.
			res.writeHead(200, { "content-length": "100" });
			res.write("partial");
			return;
		}
		if (interrupted && req.url!.startsWith("/issues/")) {
			res.writeHead(200, { connection: "close", "content-length": "100" });
			res.write("partial", () => setTimeout(() => {
				if (cancel) cancel.abort(new Error("stop reading"));
				else res.destroy();
			}, 30));
			return;
		}
		if (req.url!.startsWith("/slow")) {
			active++;
			mostActive = Math.max(mostActive, active);
			setTimeout(() => { active--; res.end("slow"); }, req.url === "/slow" ? 500 : 40).unref();
			return;
		}
		if (req.url!.startsWith("/echo")) {
			// What arrived: the method, the headers as they were sent, and the body.
			const chunks: Buffer[] = [];
			req.on("data", (c) => chunks.push(c));
			req.on("end", () => {
				res.writeHead(200, { connection: "close", "content-type": "application/json" });
				res.end(JSON.stringify({ method: req.method, headers: req.headers, body: Buffer.concat(chunks).toString() }));
			});
			return;
		}
		if (req.url === "/gzip") {
			const zipped = zlib.gzipSync("zipped pine cones");
			res.writeHead(200, { connection: "close", "content-encoding": "gzip", "content-length": zipped.length, "set-cookie": ["c=1", "d=2"] });
			res.end(zipped);
			return;
		}
		let status = 200, text = "ok";
		const headers: Record<string, string | string[]> = { connection: "close" };
		if (req.url!.startsWith("/count")) { text = String(++count); headers["set-cookie"] = "a=1"; }
		else if (req.url === "/flaky") { if (flaky++ > 0) { status = 503; text = "down"; } }
		else if (req.url === "/gone") { status = 404; text = "nope"; }
		else if (req.url === "/empty") { status = 204; text = ""; }
		else if (req.url === "/moved") { status = 302; headers.location = "/count?moved"; text = ""; }
		headers["content-length"] = String(Buffer.byteLength(text));
		res.writeHead(status, headers);
		res.end(status === 204 ? undefined : text);
	});
	await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
	base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
	installFetch(root);
	capture();
});

after(() => {
	server.close();
	fs.rmSync(root, { recursive: true, force: true });
	delete process.env.SSQCH_OFFLINE;
});

const get = async (url: string, init?: object) => {
	const r = await fetch(base + url, init);
	return `${await r.text()}:${r.headers.get("x-ssqch-cache") ?? "network"}`;
};
const fails = async (url: string, init?: object) => {
	try { await fetch(url.startsWith("http") || url.startsWith("file") ? url : base + url, init); } catch (e) { return e as Error; }
	assert.fail("it should have rejected");
};

test("a request without a cache option is Node's own, and saves nothing", async () => {
	const n = count;
	assert.equal(await get("/count"), `${n + 1}:network`);
	assert.equal(await get("/count"), `${n + 2}:network`);
	assert.equal(fs.existsSync(cacheDir), false);
	const r = await fetch(`${base}/gone`);
	assert.deepEqual([r.status, r.ok, r.url], [404, false, `${base}/gone`]);
});

test("a failed request rejects with a TypeError in 0.7's words", async () => {
	const e = await fails("http://127.0.0.1:1/");
	assert.ok(e instanceof TypeError);
	assert.match(e.message, /^fetch failed: http:\/\/127\.0\.0\.1:1\/: \S/);
	assert.ok((e as { cause?: unknown }).cause);
	const f = await fails("file:///etc/hosts");
	assert.ok(f instanceof TypeError);
	assert.equal(f.message, "fetch failed: file:///etc/hosts: only http: and https: URLs can be fetched");
	// Not a failed request: a bad argument keeps Node's own error.
	assert.match((await fails("not a url")).message, /URL/);
});

test("a timeout stays a TimeoutError", async () => {
	const e = await fails("/slow", { signal: AbortSignal.timeout(30) });
	assert.equal(e.name, "TimeoutError");
});

test("cache saves a response and reuses it, keyed by the whole request", async () => {
	const n = count;
	assert.equal(await get("/count?k=1", { cache: "1h" }), `${n + 1}:network`);
	assert.equal(await get("/count?k=1", { cache: "1h" }), `${n + 1}:hit`);
	assert.equal(await get("/count?k=1", { cache: 3600 }), `${n + 1}:hit`);
	assert.equal(await get("/count?k=1", { cache: Infinity }), `${n + 1}:hit`);
	assert.equal(await get("/count?k=1", { cache: "force-cache" }), `${n + 1}:hit`);
	assert.equal(await get("/count?k=1", { cache: "reload" }), `${n + 2}:network`);
	assert.equal(await get("/count?k=2", { cache: "1h" }), `${n + 3}:network`);
	assert.equal(await get("/count?k=1", { cache: "1h", headers: { "X-Token": "SECRETTOKEN" } }), `${n + 4}:network`);
	const r = await fetch(`${base}/count?k=1&api_key=SUPERSECRET`, { cache: "1h" } as object);
	assert.ok(r.url.endsWith("api_key=SUPERSECRET"));
	const hit = await fetch(`${base}/count?k=1&api_key=SUPERSECRET`, { cache: "1h" } as object);
	assert.equal(hit.headers.get("x-ssqch-cache"), "hit");
	assert.ok(hit.url.endsWith("api_key=SUPERSECRET"));
	// Nothing an API key could be in is written: not the URL, request headers or cookies.
	const files = fs.readdirSync(cacheDir);
	const onDisk = files.map((name) => `${name} ${fs.readFileSync(path.join(cacheDir, name), "utf8")}`).join("");
	assert.ok(!onDisk.includes("SUPERSECRET") && !onDisk.includes("api_key") && !onDisk.toLowerCase().includes("x-token") && !onDisk.includes("set-cookie"), onDisk);
	assert.ok(onDisk.includes("\"savedAt\""));
	assert.equal(files.filter((name) => name.endsWith(".tmp")).length, 0);
	assert.match(summary()!, /^\d+ requests, \d+ from the cache$/);
	assert.equal(summary(), undefined);
});

test("a response with no body comes back from the cache", async () => {
	assert.equal(await get("/empty", { cache: "1h" }), ":network");
	assert.equal(await get("/empty", { cache: "1h" }), ":hit");
});

test("a failed refresh uses the older copy, and warns", async () => {
	takeWarnings();
	assert.equal(await get("/flaky", { cache: "0s" }), "ok:network");
	await new Promise((resolve) => setTimeout(resolve, 1100));
	summary();
	assert.equal(await get("/flaky", { cache: "0s" }), "ok:stale");
	const [warning] = takeWarnings();
	assert.match(warning.message, /^fetch: .*\/flaky answered 503; using the copy saved \d+ seconds? ago$/);
	assert.equal(warning.code, "fetch");
	// One call, so one request: the failed attempt and the copy it fell back on aren't two.
	assert.equal(summary(), "1 request, 1 from the cache (1 out of date: its request failed, so the last copy was used)");
	// Without a copy, the failure is the answer.
	assert.equal(await get("/flaky"), "down:network");
});

test("only-if-cached without a copy, and a bad cache value", async () => {
	assert.equal((await fails("/never", { cache: "only-if-cached" })).message, `fetch failed: ${base}/never: no saved copy (cache: "only-if-cached")`);
	const bad = await fails("/count", { cache: "soon" });
	assert.ok(bad instanceof TypeError);
	assert.equal(bad.message, "fetch: cache \"soon\" isn't a duration like \"1h\" (s, m, h, d or w), or \"force-cache\", \"reload\", \"only-if-cached\" or \"no-store\"");
	assert.ok((await fails("/count", { cache: -1 })).message.startsWith("fetch: cache -1 isn't"));
});

test("offline: saved copies of any age answer, nothing else does", async () => {
	process.env.SSQCH_OFFLINE = "1";
	try {
		const n = count;
		assert.match(await get("/count?k=1", { cache: "1s" }), /:hit$/);
		assert.equal((await fails("/count?new", { cache: "1h" })).message, `fetch failed: ${base}/count?new: offline (SSQCH_OFFLINE), and there's no saved copy in ${cacheDir}`);
		assert.equal((await fails("/count?k=1")).message, `fetch failed: ${base}/count?k=1: offline (SSQCH_OFFLINE), and this request has no \`cache\` option, so there's no saved copy to use`);
		assert.equal(count, n);
		assert.match(summary()!, /\(--offline: living off the cache\)$/);
	} finally {
		delete process.env.SSQCH_OFFLINE;
	}
});

test("at most eight requests are in flight at once", async () => {
	const bodies = await Promise.all(Array.from({ length: 24 }, (_, i) => fetch(`${base}/slow?${i}`).then((r) => r.text())));
	assert.equal(bodies.length, 24);
	assert.ok(mostActive > 1 && mostActive <= 8, `${mostActive} at once`);
});

/** What the test server's `/echo` saw. */
const echo = async (url: string, init?: object) => (await (await fetch(url, init)).json()) as { method: string; headers: Record<string, string>; body: string };

test("requests go out as 0.7 sent them: credentials, user agent, and the headers Node's fetch refuses", async () => {
	// Credentials in the URL are Basic auth (Node's fetch refuses the URL), unless the request has its own.
	const credentials = base.replace("http://", "http://ran%20ger:pine@cone@");
	assert.equal((await echo(`${credentials}/echo`)).headers.authorization, `Basic ${Buffer.from("ran%20ger:pine%40cone").toString("base64")}`);
	assert.equal((await echo(`${credentials}/echo`, { headers: { Authorization: "Bearer x" } })).headers.authorization, "Bearer x");
	assert.equal((await echo(`${credentials}/echo?cached`, { cache: "1h" })).headers.authorization, `Basic ${Buffer.from("ran%20ger:pine%40cone").toString("base64")}`);
	// An error names the URL without the password.
	const refused = await fails("http://ranger:secret@127.0.0.1:1/x");
	assert.match(refused.message, /^fetch failed: http:\/\/ranger@127\.0\.0\.1:1\/x: \S/);
	assert.ok(!refused.message.includes("secret"), refused.message);
	// The user agent is ssqch's, or the site's.
	assert.equal((await echo(`${base}/echo`)).headers["user-agent"], `ssqch/${VERSION}`);
	assert.equal((await echo(`${base}/echo`, { headers: { "User-Agent": "pine/1" } })).headers["user-agent"], "pine/1");
	// Node's fetch drops `Host` and refuses these; they go out through node:http.
	for (const [name, value] of [["Host", "example.com"], ["Keep-Alive", "timeout=5"], ["Upgrade", "websocket"], ["Expect", "100-continue"]]) {
		const seen = await echo(`${base}/echo`, { method: "POST", body: "pine", headers: { [name]: value } });
		assert.deepEqual([seen.headers[name.toLowerCase()], seen.body, seen.headers["user-agent"]], [value, "pine", `ssqch/${VERSION}`], name);
	}
	const chunked = await echo(`${base}/echo`, { method: "POST", body: "cone", headers: { "Transfer-Encoding": "chunked" } });
	assert.deepEqual([chunked.headers["transfer-encoding"], chunked.body], ["chunked", "cone"]);
	// They're answered as fetch answers: redirects followed, bodies decoded, cookies kept.
	const moved = await fetch(`${base}/moved`, { headers: { Host: "example.com" } });
	assert.deepEqual([moved.status, moved.redirected, moved.url.endsWith("/count?moved"), moved.type], [200, true, true, "basic"]);
	const zipped = await fetch(`${base}/gzip`, { headers: { "Keep-Alive": "timeout=5" } });
	assert.deepEqual([await zipped.text(), zipped.headers.getSetCookie()], ["zipped pine cones", ["c=1", "d=2"]]);
	// A blocked port (the Fetch standard's list) is asked, as 0.7 asked it, rather than refused as a "bad port".
	assert.match((await fails("http://127.0.0.1:6666/")).message, /^fetch failed: http:\/\/127\.0\.0\.1:6666\/: (?!bad port)\S/);
	summary();
});

test("concurrent calls for one URL with cache take turns, and the later ones find the saved copy", async () => {
	const n = count;
	const all = await Promise.all(Array.from({ length: 30 }, () => fetch(`${base}/count?together`, { cache: "1d" } as object).then((r) => r.headers.get("x-ssqch-cache") ?? "network")));
	assert.deepEqual([all.filter((x) => x === "network").length, all.filter((x) => x === "hit").length], [8, 22]);
	assert.equal(count, n + 8);
	assert.equal(summary(), "30 requests, 22 from the cache");
});

test("a fresh reply with cache is the saved one: cookies once, no content-encoding, type basic", async () => {
	const fresh = await fetch(`${base}/gzip`, { cache: "1h" } as object);
	assert.deepEqual([fresh.headers.getSetCookie(), fresh.headers.get("content-encoding"), fresh.headers.get("content-length"), fresh.type, await fresh.text()], [["c=1", "d=2"], null, null, "basic", "zipped pine cones"]);
	const hit = await fetch(`${base}/gzip`, { cache: "1h" } as object);
	assert.deepEqual([hit.headers.getSetCookie(), hit.headers.get("content-encoding"), hit.type, hit.headers.get("x-ssqch-cache")], [[], null, "basic", "hit"]);
});

test("cache: null and a Request with ssqch's cache work as in 0.7", async () => {
	const n = count;
	assert.equal(await get("/count?null", { cache: null }), `${n + 1}:network`);
	const request = new Request(`${base}/count?request`, { cache: "1h" } as unknown as RequestInit);
	assert.equal((request as { cache: unknown }).cache, "1h");
	assert.ok(request instanceof Request);
	assert.equal(`${await (await fetch(request)).text()}`, String(n + 2));
	const again = await fetch(new Request(`${base}/count?request`, { cache: 3600 } as unknown as RequestInit));
	assert.deepEqual([await again.text(), again.headers.get("x-ssqch-cache")], [String(n + 2), "hit"]);
	// A Request with credentials in its URL sends them, where Node's refuses the URL.
	const credentialed = new Request(base.replace("http://", "http://ranger:cone@") + "/echo");
	assert.equal(((await (await fetch(credentialed)).json()) as { headers: Record<string, string> }).headers.authorization, `Basic ${Buffer.from("ranger:cone").toString("base64")}`);
	summary();
});

test("requests that never go out aren't counted, and a bad URL is 0.7's TypeError", async () => {
	summary();
	assert.equal(((await fetch("not a url").catch((e) => e)) as Error).message, "Invalid URL: not a url");
	assert.equal(((await fetch("/relative").catch((e) => e)) as Error).message, "Invalid URL: /relative");
	await fails("file:///etc/hosts");
	await fails(`${base}/count`, { method: "GET", body: "x" });
	await fails(`${base}/count`, { signal: AbortSignal.abort() });
	assert.equal(summary(), undefined);
});

test("clones carry cache duration and URL credentials through an offline read", async () => {
	const request = new Request(base.replace("http://", "http://ranger:cone@") + "/echo?clone", { cache: "1h" } as object);
	const clone = request.clone().clone();
	assert.equal(clone.cache, "1h");
	await fetch(request);
	summary();
	process.env.SSQCH_OFFLINE = "1";
	try {
		const reply = await fetch(clone);
		assert.equal(reply.headers.get("x-ssqch-cache"), "hit");
		assert.match(await reply.text(), /Basic /);
	} finally {
		delete process.env.SSQCH_OFFLINE;
	}
});

test("redirects resolve links identically from memory, disk and after a broken refresh", async () => {
	const url = base + "/latest";
	const check = (reply: Response, hit: string | null) => {
		assert.equal(reply.headers.get("x-ssqch-cache"), hit);
		assert.equal(new URL("cover.jpg", reply.url).href, base + "/issues/42/cover.jpg");
	};
	check(await fetch(url, { cache: "reload" }), null);
	check(await fetch(url, { cache: "force-cache" }), "hit");
	summary();
	const offline = execFileSync(process.execPath, ["--input-type=module", "-e", `
		import { installFetch } from "${new URL("./fetch.ts", import.meta.url).href}";
		installFetch(process.argv[1]);
		const response = await fetch(process.argv[2], { cache: "force-cache" });
		process.stdout.write(new URL("cover.jpg", response.url).href);
	`, root, url], { env: { ...process.env, SSQCH_OFFLINE: "1" }, encoding: "utf8" });
	assert.equal(offline, base + "/issues/42/cover.jpg");
	takeWarnings();
	interrupted = true;
	try {
		const stale = await fetch(url, { cache: "reload" });
		check(stale, "stale");
		assert.equal(await stale.text(), "ok");
		assert.equal(takeWarnings().length, 1);
		assert.match(summary()!, /^1 request, 1 from the cache .*1 out of date/);
		await assert.rejects(fetch(base + "/issues/new", { cache: "reload" }));
		cancel = new AbortController();
		await assert.rejects(fetch(url, { cache: "reload", signal: cancel.signal }), /stop reading/);
		assert.equal(takeWarnings().length, 0);
	} finally {
		cancel = undefined;
		interrupted = false;
	}
	summary();
	// A timeout while the body is on its way is a failed refresh too.
	hanging = true;
	try {
		const late = await fetch(url, { cache: "reload", signal: AbortSignal.timeout(200) });
		check(late, "stale");
		assert.equal(await late.text(), "ok");
		assert.match(takeWarnings()[0].message, /timed out \(TimeoutError\); using the copy saved/);
		assert.match(summary()!, /1 out of date/);
	} finally {
		hanging = false;
	}
});

test("a followed redirect cannot answer a manual redirect or hide a redirect error", async () => {
	const url = base + "/latest";
	await fetch(url, { cache: "reload" });
	const manual = await fetch(url, { cache: "force-cache", redirect: "manual" });
	assert.equal(manual.status, 302);
	assert.equal(manual.headers.get("location"), "/issues/42/data");
	summary();
	await assert.rejects(fetch(url, { cache: "force-cache", redirect: "error" }), /fetch failed/);
	await assert.rejects(fetch(url, { cache: "only-if-cached", redirect: "manual" }), /no saved copy/);
	assert.equal((await fetch(url, { cache: "only-if-cached" })).redirected, true);
});

test("response clones keep their final address through both HTTP paths and the cache", async () => {
	for (const init of [{ cache: "reload" }, { cache: "only-if-cached" }, { headers: { "keep-alive": "timeout=5" } }] as const) {
		const reply = await fetch(base + "/latest", init);
		const clone = reply.clone().clone();
		assert.deepEqual([clone.url, clone.redirected, clone.type], [base + "/issues/42/data", true, "basic"]);
		assert.equal(await clone.text(), "ok");
		assert.equal(await reply.text(), "ok");
		assert.throws(() => reply.clone(), TypeError);
	}
});

test("cancelling a pending cache hit preserves the caller's reason", async () => {
	const url = base + "/latest";
	await fetch(url, { cache: "reload" });
	summary();
	const controller = new AbortController();
	const hit = fetch(url, { cache: "only-if-cached", signal: controller.signal });
	controller.abort(new Error("stop here"));
	await assert.rejects(hit, /stop here/);
	assert.equal(summary(), undefined);
});

test("signed destinations stay in memory", async () => {
	const url = base + "/signed";
	const reply = await fetch(url, { cache: "reload" });
	assert.equal((await fetch(url, { cache: "only-if-cached" })).url, reply.url);
	summary();
	for (const file of fs.readdirSync(cacheDir)) assert.ok(!fs.readFileSync(path.join(cacheDir, file), "utf8").includes("private-signature"));
	await assert.rejects(fetch(url, { cache: "only-if-cached" }), /no saved copy/);
});

test("a destination that isn't kept takes the key's older copy with it", async () => {
	const before = new Set(fs.readdirSync(cacheDir));
	const url = base + "/signing";
	await fetch(url, { cache: "reload" });
	summary();
	const files = fs.readdirSync(cacheDir).filter((file) => !before.has(file));
	assert.deepEqual(files.map((file) => file.replace(/^[^.]+/, "").replace(/^\.[0-9a-f]{16}-[0-9a-f]{12}\.body$/, ".<digest>.body")).sort(), [".<digest>.body", ".json"]);
	// Left by an older ssqch beside the new copy: it goes too.
	fs.writeFileSync(path.join(cacheDir, files[0].replace(/\..*$/, ".body")), "older");
	signing = true;
	try {
		assert.match((await fetch(url, { cache: "reload" })).url, /private-signature/);
		summary();
		assert.deepEqual(fs.readdirSync(cacheDir).filter((file) => !before.has(file)), []);
	} finally {
		signing = false;
	}
});

test("a body replaced before its metadata is a miss", async () => {
	const before = new Set(fs.readdirSync(cacheDir));
	const url = base + "/count?interrupted";
	await Promise.all([fetch(url, { cache: "reload" }), fetch(url, { cache: "reload" })]);
	summary();
	// The body the metadata names (two saves at once can leave the other's beside it, named by nothing).
	fs.writeFileSync(path.join(cacheDir, bodiesOf(before).named), "another generation");
	await assert.rejects(fetch(url, { cache: "only-if-cached" }), /no saved copy/);
});

test("legacy copies still work unless the final redirect destination is missing", async () => {
	const before = new Set(fs.readdirSync(cacheDir));
	const url = base + "/legacy";
	await fetch(url, { cache: "reload" });
	summary();
	const file = path.join(cacheDir, fs.readdirSync(cacheDir).find((name) => !before.has(name) && name.endsWith(".json"))!);
	const meta = JSON.parse(fs.readFileSync(file, "utf8"));
	delete meta.sha256;
	fs.writeFileSync(file, JSON.stringify(meta));
	fs.writeFileSync(file.replace(/\.json$/, ".body"), "legacy");
	assert.equal(await (await fetch(url, { cache: "only-if-cached" })).text(), "legacy");
	meta.redirected = true;
	fs.writeFileSync(file, JSON.stringify(meta));
	await assert.rejects(fetch(url, { cache: "only-if-cached" }), /no saved copy/);
	// A refresh writes the new layout and removes the old body, so an older ssqch finds no copy
	// rather than this metadata with that body.
	await fetch(url, { cache: "reload" });
	summary();
	assert.equal(fs.existsSync(file.replace(/\.json$/, ".body")), false);
	const saved = JSON.parse(fs.readFileSync(file, "utf8"));
	assert.ok(saved.sha256);
	assert.equal(fs.readFileSync(path.join(cacheDir, saved.body), "utf8"), "ok");
});

/** What a new process reads for `url` offline, from the cache alone: the in-memory copy can't hide the disk's. */
function readFresh(url: string): Promise<string> {
	return new Promise((resolve, reject) => execFile(process.execPath, ["--input-type=module", "-e", `
		import { installFetch } from "${new URL("./fetch.ts", import.meta.url).href}";
		installFetch(process.argv[1]);
		try { process.stdout.write(await (await fetch(process.argv[2], { cache: "force-cache" })).text()); } catch (e) { process.stdout.write("miss: " + e.message); }
	`, root, url], { env: { ...process.env, SSQCH_OFFLINE: "1" }, encoding: "utf8" }, (e, out) => (e ? reject(e) : resolve(out))));
}

/** The bodies saved for `url`'s key and the one its metadata names. */
function bodiesOf(before: Set<string>): { named: string; bodies: string[] } {
	const files = fs.readdirSync(cacheDir).filter((file) => !before.has(file));
	const meta = files.find((file) => file.endsWith(".json"))!;
	return { named: JSON.parse(fs.readFileSync(path.join(cacheDir, meta), "utf8")).body, bodies: files.filter((file) => file.endsWith(".body")).sort() };
}

test("a save cut short leaves the last good copy", async () => {
	const before = new Set(fs.readdirSync(cacheDir));
	const url = base + "/count?cut-short";
	const first = await (await fetch(url, { cache: "reload" })).text();
	summary();
	// A build killed between the new body and its metadata.
	const killed = await new Promise<number | null>((resolve) => execFile(process.execPath, ["--input-type=module", "-e", `
		import { installFetch, pauseSavesForTest } from "${new URL("./fetch.ts", import.meta.url).href}";
		installFetch(process.argv[1]);
		pauseSavesForTest(() => process.exit(3));
		await fetch(process.argv[2], { cache: "reload" });
	`, root, url], (e) => resolve(e ? (e as { code?: number }).code ?? null : 0)));
	assert.equal(killed, 3);
	assert.equal(await readFresh(url), first);
	// Its body is left behind, unnamed, and the next save leaves it be; the copy is still whole.
	assert.equal(bodiesOf(before).bodies.length, 2);
	const next = await (await fetch(url, { cache: "reload" })).text();
	summary();
	assert.notEqual(next, first);
	assert.equal(await readFresh(url), next);
	const { named, bodies } = bodiesOf(before);
	assert.ok(bodies.includes(named) && bodies.length === 2, bodies.join(", "));
});

test("two saves for one key each leave a whole copy", async () => {
	const before = new Set(fs.readdirSync(cacheDir));
	const url = base + "/count?two-writers";
	await fetch(url, { cache: "reload" });
	summary();
	for (const order of ["first finishes first", "second finishes first"]) {
		// Each save stops after its body until it's let go; both wait there before either goes on.
		const paused: Array<() => void> = [];
		let bothPaused!: () => void;
		const both = new Promise<void>((resolve) => { bothPaused = resolve; });
		pauseSavesForTest(() => new Promise<void>((resolve) => {
			paused.push(resolve);
			if (paused.length === 2) bothPaused();
		}));
		const replies = [fetch(url, { cache: "reload" }).then((r) => r.text()), fetch(url, { cache: "reload" }).then((r) => r.text())];
		await both;
		// Both bodies are written and neither metadata is: the copy before them answers.
		const old = await readFresh(url);
		assert.doesNotMatch(old, /^miss/, order);
		pauseSavesForTest(undefined);
		const [one, two] = order === "first finishes first" ? [paused[0], paused[1]] : [paused[1], paused[0]];
		one();
		await new Promise((resolve) => setTimeout(resolve, 50));
		const between = await readFresh(url);
		assert.doesNotMatch(between, /^miss/, order);
		two();
		const texts = await Promise.all(replies);
		summary();
		const last = await readFresh(url);
		assert.ok(texts.includes(last), `${order}: ${last} is one of ${texts.join(", ")}`);
		const { named, bodies } = bodiesOf(before);
		assert.ok(bodies.includes(named), `${order}: ${named} in ${bodies.join(", ")}`);
	}
});
