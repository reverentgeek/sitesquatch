// CI runs the whole oracle against the installed package. Start the server tests first so the
// other three workers can build sites while those tests wait for file changes. The command line
// sorts even an explicit list of files. node:test's run() takes them in the order we give it.
import fs from "node:fs";
import path from "node:path";
import { run } from "node:test";
import { dot } from "node:test/reporters";

const serve = path.resolve("cli/serve.test.js");
const files = fs.globSync("**/*.test.js", { exclude: ["**/node_modules/**"] }).map((file) => path.resolve(file)).sort();
if (!files.includes(serve)) throw new Error(`Missing ${serve}. Run this from tests/oracle.`);
const tests = run({ files: [serve, ...files.filter((file) => file !== serve)], concurrency: 4 });

// Node prints results in file order, so the time between dots says little about any one file.
const times = [];
let total;
tests.on("test:summary", (summary) => {
	const { file, duration_ms } = summary;
	if (file) times.push({ file: path.relative(process.cwd(), file).split(path.sep).join("/"), ms: duration_ms });
	else total = summary;
});
for await (const chunk of dot(tests)) process.stdout.write(chunk);
if (!total.success) process.exitCode = 1;
const { passed, failed, skipped } = total.counts;
console.log(`${passed} passed, ${failed} failed, ${skipped} skipped in ${(total.duration_ms / 1000).toFixed(1)} s`);
for (const { file, ms } of times.sort((a, b) => b.ms - a.ms)) console.log(`${(ms / 1000).toFixed(2).padStart(7)} s  ${file}`);
