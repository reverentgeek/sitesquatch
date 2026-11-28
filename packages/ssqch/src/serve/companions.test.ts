// The names `serve.run`'s tools are shown under (crates/sitesquatch/src/companions.rs).
import { test } from "node:test";
import assert from "node:assert/strict";
import { runnersOwn, toolName } from "./companions.ts";

test("a_command_is_named_after_its_tool", () => {
	for (const [command, name] of [
		["npx postcss src/assets/css/index.css -o dist/assets/index.css --watch", "postcss"],
		["npx @tailwindcss/cli -i src/app.css -o dist/app.css --watch", "tailwindcss"],
		["pnpm exec esbuild src/app.js --bundle --watch", "esbuild"],
		["node scripts/watch-icons.mjs", "watch-icons"],
		["NODE_ENV=development npx tsc --watch", "tsc"],
		["bunx sass@1.80 src/main.scss dist/main.css --watch", "sass"],
		["./bin/watch", "watch"],
		["npx --yes", "run"],
	]) {
		assert.equal(toolName(command), name, command);
	}
});

// What a package runner prints before the tool starts isn't the tool's first compile.
test("a_runners_own_lines_are_told_from_the_tools", () => {
	for (const line of ["npm notice run npx", "npm warn exec The following package was not found", "> site@1.0.0 serve:css /home/ranger/site", "> tailwindcss -i src/app.css --watch", "yarn run v1.22.22", "$ tailwindcss --watch", "", "   "]) assert.ok(runnersOwn(line), line);
	for (const line of ["\u2248 tailwindcss v4.3.5", "Done in 17ms", "[watch] build finished", "Compiled src/app.scss to dist/app.css.", "Starting compilation in watch mode..."]) assert.ok(!runnersOwn(line), line);
});
