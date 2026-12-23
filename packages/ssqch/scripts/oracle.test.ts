import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

test("the oracle runner times each file once and reports a failure to CI", (t) => {
	const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "ssqch-oracle-"));
	t.after(() => fs.rmSync(cwd, { recursive: true, force: true, maxRetries: 3 }));
	const runner = fileURLToPath(new URL("../../../tests/oracle/run.js", import.meta.url));
	// This is a separate test run, outside the one running this file.
	const { NODE_TEST_CONTEXT: _, FORCE_COLOR: _color, ...env } = process.env;
	const run = () => spawnSync(process.execPath, [runner], { cwd, env, encoding: "utf8" });
	fs.mkdirSync(path.join(cwd, "cli"));
	fs.writeFileSync(path.join(cwd, "package.json"), '{"type":"module"}');
	fs.writeFileSync(path.join(cwd, "cli/serve.test.js"), 'import { test } from "node:test"; test("serve", () => {});');
	fs.writeFileSync(path.join(cwd, "sites.test.js"), 'import { test } from "node:test"; test.skip("local site", () => {});');
	const ok = run();
	assert.equal(ok.status, 0, ok.stdout + ok.stderr);
	assert.match(ok.stdout, /1 passed, 0 failed, 1 skipped/);
	assert.match(ok.stdout, /\d+\.\d+ s  cli\/serve\.test\.js/);
	assert.match(ok.stdout, /\d+\.\d+ s  sites\.test\.js/);

	fs.writeFileSync(path.join(cwd, "cli/new.test.js"), 'import { test } from "node:test"; test("new page", () => { throw Error("missing stump"); });');
	const bad = run();
	assert.equal(bad.status, 1, bad.stdout + bad.stderr);
	// The dots follow file order. The passing serve test comes before new.test.js.
	assert.match(bad.stdout, /^\.X\./);
	assert.match(bad.stdout, /missing stump/);
	assert.match(bad.stdout, /1 passed, 1 failed, 1 skipped/);
});
