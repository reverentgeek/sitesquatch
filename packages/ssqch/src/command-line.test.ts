import { test } from "node:test";
import assert from "node:assert/strict";
import { withVarsFilledIn } from "./command-line.ts";

// The docs' Pagefind hook failed on Windows: cmd passed `$SSQCH_OUTPUT` on as those letters (the
// Windows runs, 2026-12-02).
test("a Windows command gets ssqch's variables as sh writes them", () => {
	const vars = { SSQCH_OUTPUT: "C:\\site\\dist", SSQCH_ENV: "production" };
	assert.equal(withVarsFilledIn("npx -y pagefind@1.6.0 --site $SSQCH_OUTPUT", vars), "npx -y pagefind@1.6.0 --site C:\\site\\dist");
	assert.equal(withVarsFilledIn("postcss src/app.css -o ${SSQCH_OUTPUT}/app.css --env=$SSQCH_ENV", vars), "postcss src/app.css -o C:\\site\\dist/app.css --env=production");
	assert.equal(withVarsFilledIn("tool \"$SSQCH_OUTPUT\"", vars), "tool \"C:\\site\\dist\"");
});

test("a $ that isn't one of ssqch's variables is the command's own", () => {
	const vars = { SSQCH_OUTPUT: "C:\\site\\dist" };
	// A longer name isn't ssqch's, as sh reads it; nor is someone else's, or a lone $ or a cmd variable.
	assert.equal(withVarsFilledIn("echo $SSQCH_OUTPUTS $HOME ${PATH} $ 5$ %SSQCH_OUTPUT%", vars), "echo $SSQCH_OUTPUTS $HOME ${PATH} $ 5$ %SSQCH_OUTPUT%");
});
