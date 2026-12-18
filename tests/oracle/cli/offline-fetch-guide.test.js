import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import fs from "node:fs";
import { createServer } from "node:http";
import { project, read, ssqch, ssqchAsync, write } from "../lib/ssqch.js";

test("the offline fetch guide resolves a redirected issue from the saved response", async (t) => {
	const docs = ssqch(["docs", "offline-fetch", "--all"]);
	assert.equal(docs.code, 0, docs.log);
	const fences = [...docs.stdout.matchAll(/^```(\w+)\r?\n([\s\S]*?)^```\r?$/gm)];
	const blocks = (language) => fences.filter(match => match[1] === language).map(match => match[2]);
	const [config, data] = blocks("js");
	const [page] = blocks("jinja");
	const [commands] = blocks("sh");
	assert.ok(config && data && page && commands, "the guide supplies a config, a data file, a page and build commands");
	const [online, offline] = commands.trim().split(/\r?\n/).map(line => line.trim().split(/\s+/).slice(1));

	const requests = [];
	const issuePath = "/issues/2026-12-18/issue.json";
	let signed = false;
	const server = createServer((req, res) => {
		requests.push(req.url);
		const { pathname } = new URL(req.url, "http://127.0.0.1");
		if (pathname === "/latest") {
			const destination = signed ? issuePath + "?token=local-signature" : issuePath;
			res.writeHead(302, { location: destination }).end();
		} else if (pathname === issuePath) {
			res.writeHead(200, { "content-type": "application/json" });
			res.end(JSON.stringify({ title: "Winter trail bulletin", cover: "cover.jpg" }));
		} else {
			res.writeHead(404).end();
		}
	});
	t.after(() => new Promise(resolve => server.close(resolve)));
	server.listen(0, "127.0.0.1");
	await once(server, "listening");
	const origin = `http://127.0.0.1:${server.address().port}`;
	const dataFile = "src/_data/issue.js";
	const endpoint = "https://bulletin.example.org/latest";
	const localData = (url = origin + "/latest") => data.replace(endpoint, url);
	assert.ok(data.includes(endpoint), "the test substitutes the guide's example URL");
	const site = (name) => project({ "ssqch.config.js": config, [dataFile]: localData(), "src/index.jinja": page }, name);
	const build = (cwd, args) => ssqchAsync(args, { cwd, env: { SSQCH_OFFLINE: "0" } });

	const cwd = site("offline fetch guide");
	const warmed = await build(cwd, online);
	assert.equal(warmed.code, 0, warmed.log);
	const rendered = read(cwd, "dist/index.html");
	assert.ok(rendered.includes("<h1>Winter trail bulletin</h1>"), rendered);
	assert.ok(rendered.includes(`src="${origin}/issues/2026-12-18/cover.jpg"`), rendered);
	assert.deepEqual(requests, ["/latest", issuePath]);

	const cached = await build(cwd, offline);
	assert.equal(cached.code, 0, cached.log);
	assert.match(cached.log, /1 from the cache.*--offline/);
	assert.equal(read(cwd, "dist-offline/index.html"), rendered);
	assert.deepEqual(requests, ["/latest", issuePath]);

	signed = true;
	requests.length = 0;
	const signedSite = site("offline fetch signed redirect");
	const signedBuild = await build(signedSite, online);
	assert.equal(signedBuild.code, 0, signedBuild.log);
	assert.equal(read(signedSite, "dist/index.html"), rendered);
	assert.deepEqual(requests, ["/latest", issuePath + "?token=local-signature"]);
	assert.deepEqual(fs.globSync(".cache/ssqch/fetch/*", { cwd: signedSite }), []);

	const missing = await build(signedSite, offline);
	assert.equal(missing.code, 1, missing.log);
	assert.match(missing.log, /offline \(SSQCH_OFFLINE\).*no saved copy/);
	assert.equal(requests.length, 2);

	write(signedSite, { [dataFile]: localData(origin + issuePath) });
	const direct = await build(signedSite, online);
	assert.equal(direct.code, 0, direct.log);
	const directOffline = await build(signedSite, offline);
	assert.equal(directOffline.code, 0, directOffline.log);
	assert.equal(read(signedSite, "dist-offline/index.html"), rendered);
	assert.deepEqual(requests, ["/latest", issuePath + "?token=local-signature", issuePath]);
});
