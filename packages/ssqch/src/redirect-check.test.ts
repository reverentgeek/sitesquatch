import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import type { TestContext } from "node:test";
import { checkRedirects, readOutputRedirects } from "./redirect-check.ts";

function fixture(t: TestContext, rules: string, files: Record<string, string>, oldFile = "old/index.html", old = "") {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), "ssqch-check-redirects-"));
	t.after(() => fs.rmSync(root, { recursive: true, force: true }));
	const before = path.join(root, "before");
	const after = path.join(root, "after");
	const write = (dir: string, contents: Record<string, string>) => {
		for (const [file, text] of Object.entries(contents)) {
			const out = path.join(dir, file);
			fs.mkdirSync(path.dirname(out), { recursive: true });
			fs.writeFileSync(out, text);
		}
	};
	write(before, { [oldFile]: old });
	write(after, { ...files, _redirects: rules });
	const run = (url = "/old/") => checkRedirects(before, after, [{ url, file: oldFile }], ["_redirects", ...Object.keys(files)]);
	return { before, after, run, root };
}

test("follows ordered rules, splat expansion and a relative refresh from a directory index", (t) => {
	const { run } = fixture(t, [
		"/old/ /trail/cedar/part/ 301",
		"/trail/:name/* /middle/:name/:splat 302",
		"/trail/* /absent/ 301",
		"/middle/cedar/part/ /legacy 308",
	].join("\n"), {
		"legacy/index.html": `<meta http-equiv="refresh" content="0; url='../caf%C3%A9?from=old#%C3%A9'">`,
		"café.html": `<h2 id="é">Café</h2>`,
	});
	assert.deepEqual(run(), [{
		from: "/old/", to: "/caf%C3%A9?from=old#%C3%A9",
		chain: ["/old/", "/trail/cedar/part/", "/middle/cedar/part/", "/legacy", "/caf%C3%A9?from=old#%C3%A9"],
		status: "ok",
	}]);
});

test("keeps the public base in a fallback chain and resolves its local files", (t) => {
	const { run } = fixture(t, "/repo/old/ /repo/alias/\n/repo/alias/ /repo/final/", {
		"final/index.html": `<h1 id="pine">Pine</h1>`,
	}, "old/index.html", `<a name="pine"></a>`);
	assert.deepEqual(run(), [{
		from: "/old/", to: "/repo/final/", chain: ["/repo/old/", "/repo/alias/", "/repo/final/"], status: "ok",
	}]);
});

test("does not assume a mount when its directory exists in the output", (t) => {
	const { run } = fixture(t, "/repo/old/ /repo/new/", { "repo/new/index.html": "" });
	assert.deepEqual(run(), []);
});

test("keeps a removed folder's rules scoped to that folder", (t) => {
	const files = { "new/page/index.html": "" };
	const { before, after, run } = fixture(t, "/old/* /new/:splat 301", files, "retired/index.html");
	fs.mkdirSync(path.join(before, "old", "page"), { recursive: true });
	fs.writeFileSync(path.join(before, "old", "page", "index.html"), "");
	// A diff filtered to the retired page still has a real old/ folder in its first build.
	assert.deepEqual(run("/retired/"), []);
	assert.deepEqual(checkRedirects(before, after, [{ url: "/old/page/", file: "old/page/index.html" }], ["_redirects", ...Object.keys(files)]), [{
		from: "/old/page/", to: "/new/page/", chain: ["/old/page/", "/new/page/"], status: "ok",
	}]);
});

test("recognizes percent-encoded folder names when checking for a mount", (t) => {
	const { before, run } = fixture(t, "/caf%c3%a9/* /new/:splat 301", {}, "retired/index.html");
	fs.mkdirSync(path.join(before, "café"));
	assert.deepEqual(run("/retired/"), []);
});

test("does not assume a mount from a source placeholder", (t) => {
	const { run } = fixture(t, "/:name/old/ /new/ 301", { "new/index.html": "" });
	assert.deepEqual(run(), []);
});

test("the first applicable rule can override a file only when forced", (t) => {
	const { run } = fixture(t, [
		"/old/ /new 301",
		"/new /absent 301",
		"/new /404.html 404!",
		"/new /elsewhere 301!",
	].join("\n"), { "new/index.html": "", "404.html": "" });
	assert.deepEqual(run().map(({ status, chain }) => ({ status, chain })), [{
		status: "not-found", chain: ["/old/", "/new", "/404.html"],
	}]);
});

test("follows a fingerprinted source at the URL visitors used", (t) => {
	const { run } = fixture(t, "/assets/main.11223344.css /styles.css", { "styles.css": "" }, "assets/main.11223344.css");
	assert.deepEqual(run("/assets/main.css"), [{
		from: "/assets/main.css", to: "/styles.css", chain: ["/assets/main.11223344.css", "/styles.css"], status: "ok",
	}]);
});

test("reports a missing destination and an actual loop", async (t) => {
	await t.test("missing", (t) => {
		const { run } = fixture(t, "/old/ /gone/", {});
		assert.equal(run()[0].status, "missing");
	});
	await t.test("loop", (t) => {
		const { run } = fixture(t, "/old/ /new/\n/new/ /old/", {});
		assert.deepEqual(run()[0].chain, ["/old/", "/new/", "/old/"]);
		assert.equal(run()[0].status, "loop");
	});
	await t.test("expanding splat", (t) => {
		const { run } = fixture(t, "/old/* /old/a/:splat/:splat", {});
		assert.equal(run()[0].status, "unverified");
		assert.match(run()[0].reason!, /too long/);
	});
});

test("reports lost IDs and legacy names in stable order", (t) => {
	const { run } = fixture(t, "/old/ /new.html", { "new.html": `<h2 id="spared">Present</h2>` },
		"old/index.html", `<h2 id="za">First</h2><a name="ab"></a><h3 id="spared">Present</h3>`);
	assert.equal(run()[0].status, "missing-anchor");
	assert.deepEqual(run()[0].missingIds, ["ab", "za"]);
});

test("an explicit fragment travels through subsequent rules", (t) => {
	const { run } = fixture(t, "/old/ /alias?via=search#pine\n/alias /new.html", { "new.html": "" });
	assert.equal(run()[0].to, "/new.html#pine");
	assert.equal(run()[0].status, "missing-anchor");
	assert.deepEqual(run()[0].missingIds, ["pine"]);
});

test("external, conditional, and rewrite targets are unverified", async (t) => {
	for (const target of ["/new/ 200", "/new/ 302 Country=us", "id=:id /new/ 301", "//example.com/new", "https://example.com/new", "mailto:hello@example.com"]) {
		await t.test(target, (t) => {
			const { run } = fixture(t, `/old/ ${target}`, { "new/index.html": "" });
			assert.equal(run()[0].status, "unverified");
			assert.ok(run()[0].reason);
		});
	}
});

test("reports a nonregular _redirects entry omitted by the file inventory", (t) => {
	const { after } = fixture(t, "", {});
	const entry = path.join(after, "_redirects");
	fs.rmSync(entry);
	assert.equal(readOutputRedirects(after, []), undefined);
	fs.mkdirSync(entry);
	assert.throws(() => readOutputRedirects(after, []), /_redirects: cannot read redirect rules as a regular file/);
});

test("never scans a target outside the output", (t) => {
	const { run, root, after } = fixture(t, "/old/ /elsewhere.html#pine", { "elsewhere.html": "" });
	const outside = path.join(root, "elsewhere.html");
	const link = path.join(after, "elsewhere.html");
	fs.writeFileSync(outside, `<h2 id="pine">Pine</h2>`);
	fs.rmSync(link);
	try {
		fs.symlinkSync(outside, link, "file");
	} catch (e) {
		if ((e as NodeJS.ErrnoException).code !== "EPERM") throw e;
		t.skip("this Windows environment cannot create symlinks");
		return;
	}
	assert.equal(run()[0].status, "unverified");
	fs.rmSync(path.join(after, "_redirects"));
	fs.symlinkSync(outside, path.join(after, "_redirects"), "file");
	assert.throws(() => readOutputRedirects(after, ["_redirects"]), /cannot read redirect rules/);
});
