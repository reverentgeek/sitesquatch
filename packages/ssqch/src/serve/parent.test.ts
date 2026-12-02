import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { watchParent } from "./parent.ts";

test("a watched process that ends is noticed, once", async () => {
	const child = spawn(process.execPath, ["-e", "setTimeout(() => {}, 200)"], { stdio: "ignore" });
	let calls = 0;
	const noticed = new Promise<void>((resolve) => watchParent(child.pid as number, () => { calls++; resolve(); }, 25));
	// The timer is unref'd, so something has to keep the test's own process waiting.
	const keep = setTimeout(() => {}, 5000);
	await noticed;
	clearTimeout(keep);
	await new Promise((r) => setTimeout(r, 100));
	assert.equal(calls, 1);
});

test("a process that's still there isn't", async () => {
	let calls = 0;
	const stop = watchParent(process.pid, () => calls++, 10);
	await new Promise((r) => setTimeout(r, 80));
	stop();
	assert.equal(calls, 0);
});
