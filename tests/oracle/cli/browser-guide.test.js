import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { BIN, REPO, exists, project, read, ssqchOk, write } from "../lib/ssqch.js";
import { changeAndWait, httpGet, start, waitFor } from "../lib/serve.js";

const windows = process.platform === "win32";
const packageDir = path.join(REPO, "packages/ssqch");
const component = "browser/trail-distance.ts";
const bundleURL = "/trails/elements/trail-distance.js";
const secret = "browser-guide-private-sentinel";

function guideFiles() {
	const guide = ssqchOk(["docs", "Browser code", "--all"]).replaceAll("\r\n", "\n");
	assert.match(guide, /^## Browser code\b/);
	const snippets = new Map(
		Array.from(guide.matchAll(/create `([^\n`]+)`[^\n]*\n\n```\w+\n([\s\S]*?)^```$/gim),
			([, file, contents]) => [file, contents]),
	);
	const files = (...names) => Object.fromEntries(names.map((file) => {
		assert.ok(snippets.has(file), `Missing snippet for ${file}`);
		return [file, snippets.get(file)];
	}));
	return { guide, files };
}

function guideProject(files, name) {
	const dir = project(files, name);
	const modules = path.join(dir, "node_modules");
	fs.mkdirSync(modules);
	for (const dep of [".bin", "esbuild", "typescript", "@types"]) {
		fs.symlinkSync(path.join(packageDir, "node_modules", dep), path.join(modules, dep), "junction");
	}
	const underTest = path.dirname(path.dirname(BIN));
	if (exists(underTest, "package.json") && JSON.parse(read(underTest, "package.json")).types) {
		fs.symlinkSync(underTest, path.join(modules, "ssqch"), "junction");
	} else {
		// Source mode still needs an installed-style declaration so a missing tsconfig path
		// mapping can't pass just because TypeScript has no alternate module to load.
		write(dir, {
			"node_modules/ssqch/package.json": '{"types":"index.d.ts"}',
			"node_modules/ssqch/index.d.ts": `export interface Schemas { trails: { distanceKm: number } }
declare global { var process: { env: Record<string, string> }; }
`,
		});
	}
	const launcher = path.join("tools", windows ? "ssqch.cmd" : "ssqch");
	const command = /\.(c|m)?(j|t)s$/.test(BIN) ? `"${process.execPath}" "${BIN}"` : `"${BIN}"`;
	write(dir, { [launcher]: windows ? `@echo off\r\n${command} %*\r\n` : `#!/bin/sh\nexec ${command} "$@"\n` });
	if (!windows) fs.chmodSync(path.join(dir, launcher), 0o755);
	// Keep Windows' inherited spelling so start() can merge the overridden path.
	const pathKey = windows ? Object.keys(process.env).find((key) => key.toUpperCase() === "PATH") ?? "PATH" : "PATH";
	const env = {
		...process.env,
		[pathKey]: [path.join(dir, "tools"), process.env[pathKey]].join(path.delimiter),
		NO_COLOR: "1",
		npm_config_offline: "true",
		PUBLIC_TRAIL_UNIT: "mi",
		TRAIL_API_TOKEN: secret,
	};
	const npm = (...args) => {
		const result = spawnSync("npm", args, { cwd: dir, env, encoding: "utf8", timeout: 60_000, shell: windows });
		if (result.error) throw result.error;
		return { code: result.status, log: result.stdout + result.stderr };
	};
	return { dir, env, npm };
}

function coreFiles(snippets) {
	return snippets("package.json", "ssqch.config.js", "tsconfig.json", component, "src/index.jinja", "src/about.html");
}

test("the browser guide builds its documented component and keeps build-time secrets out of the site", () => {
	const { files } = guideFiles();
	const { dir, npm } = guideProject(coreFiles(files), "browser-guide-build");
	const out = "public-output";
	const args = ["run", "build", "--", "--base", "/trails/", "--output", out];
	const built = npm(...args);
	assert.equal(built.code, 0, built.log);
	const page = read(dir, `${out}/index.html`);
	assert.match(page, /<trail-distance\b/);
	assert.match(page, /5 km/);
	assert.match(page, /<meta name="trail-unit" content="mi">/);
	assert.ok(page.includes(`src="${bundleURL}"`), page);
	assert.doesNotMatch(read(dir, `${out}/about/index.html`), /<script\b/);
	assert.match(read(dir, `${out}/elements/trail-distance.js`), /customElements\.define/);
	for (const file of fs.readdirSync(path.join(dir, out), { recursive: true, withFileTypes: true })) {
		if (file.isFile()) assert.ok(!fs.readFileSync(path.join(file.parentPath, file.name)).includes(secret), file.name);
	}

	const source = read(dir, component);
	write(dir, {
		[component]: source + `
const invalidDistance: Schemas["trails"]["distanceKm"] = "five";
console.log(invalidDistance, process.env.PUBLIC_TRAIL_UNIT);
`,
	});
	const failed = npm(...args);
	assert.notEqual(failed.code, 0, failed.log);
	assert.match(failed.log, /Type 'string' is not assignable to type 'number'/);
	assert.match(failed.log, /Cannot find name 'process'/);
});

test("the browser guide serves its first bundle and watches edits to TypeScript", async () => {
	const { files } = guideFiles();
	const { dir, env, npm } = guideProject(coreFiles(files), "browser-guide-serve");
	assert.equal(JSON.parse(read(dir, "package.json")).scripts.dev, "ssqch serve");
	const prepared = npm("run", "predev");
	assert.equal(prepared.code, 0, prepared.log);
	const ready = path.join(dir, "ready.json");
	const logFile = path.join(dir, "serve.log");
	const out = "serve-output";
	const server = start(["serve", "--port", "0", "--ready-file", ready, "--output", out, "--base", "/trails/"], { cwd: dir, env, logFile });
	try {
		const { port } = JSON.parse(await waitFor(ready, '"schemaVersion"', 60_000));
		const page = await httpGet(port, "/trails/");
		assert.match(page, /^HTTP\/1\.1 200/);
		assert.ok(page.includes(`src="${bundleURL}"`), page);
		const original = await httpGet(port, bundleURL);
		assert.match(original, /^HTTP\/1\.1 200/);
		assert.match(original, /customElements\.define/);

		const changed = "browser-guide-watch-edit";
		await changeAndWait(
			path.join(dir, component),
			read(dir, component) + `\ndocument.documentElement.dataset.test = "${changed}";\n`,
			path.join(dir, out, "elements/trail-distance.js"),
			changed,
		);
		assert.match(await httpGet(port, bundleURL), new RegExp(changed));
	} catch (error) {
		throw new Error(`${error.message}\nserve.log:\n${server.log()}`, { cause: error });
	} finally {
		// Windows' Node child.kill() terminates only the server, including when passed SIGTERM.
		if (windows && server.child.exitCode === null) spawnSync("taskkill", ["/pid", String(server.pid), "/t", "/f"]);
		await server.stop();
	}
});

test("the browser guide builds an offline worker from the published files", () => {
	const { guide, files } = guideFiles();
	const site = {
		...coreFiles(files),
		...files("build-service-worker.js", "src/assets/register-worker.js", "src/_redirects.jinja"),
	};
	const registration = /Add this to `src\/index\.jinja`[^\n]*\n\n```jinja\n([\s\S]*?)^```$/m.exec(guide)?.[1];
	assert.ok(registration, "Missing the worker registration template");
	site["src/index.jinja"] = site["src/index.jinja"].replace("</body>", registration + "</body>");
	site["ssqch.config.js"] = 'import { buildServiceWorker } from "./build-service-worker.js";\n'
		+ site["ssqch.config.js"].replace(/^(\s+)plugins:/m, '$1afterBuild: buildServiceWorker,$1passthrough: { "src/assets": "assets" },$1plugins:');
	const { dir, npm } = guideProject(site, "browser-guide-worker");

	const built = npm("run", "build", "--", "--output", "offline-output");
	assert.equal(built.code, 0, built.log);
	assert.match(read(dir, "offline-output/_redirects"), /^\/lists\/\*\s+\/index\.html\s+200!$/m);
	const worker = read(dir, "offline-output/service-worker.js");
	const urls = /const URLS = (\[.*\]);/.exec(worker)?.[1];
	assert.ok(urls, worker);
	assert.deepEqual(JSON.parse(urls).sort(), ["/", "/assets/register-worker.js", "/elements/trail-distance.js"]);
	assert.match(worker, /const CACHE = PREFIX \+ "[0-9a-f]{64}";/);
	assert.match(read(dir, "offline-output/index.html"), /<script type="module" src="\/assets\/register-worker\.js"><\/script>/);
	assert.match(read(dir, "offline-output/assets/register-worker.js"), /navigator\.serviceWorker\.register\("\/service-worker\.js"\)/);

	const development = npm("run", "build", "--", "--output", "development-output", "--env", "development");
	assert.equal(development.code, 0, development.log);
	assert.ok(!exists(dir, "development-output/service-worker.js"));
	assert.doesNotMatch(read(dir, "development-output/index.html"), /register-worker\.js/);
});
