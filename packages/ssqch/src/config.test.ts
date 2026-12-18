import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { EngineCache, loadConfig, tomlKeyLine } from "./config.ts";
import { BuildError } from "./diagnostics.ts";

// `sitesquatch.toml`'s errors point at the key that's wrong, as 0.7's TOML library did.
test("a_sitesquatch_toml_error_has_its_key_s_line", () => {
	const text = "input = \"src\"\n\"output\" = 3\n\n[budgets]\n# sizes\npages = [1]\n\n[markdown]\nheading_ids = 1\n";
	assert.equal(tomlKeyLine(text, ["input"]), 1);
	assert.equal(tomlKeyLine(text, ["output"]), 2);
	assert.equal(tomlKeyLine(text, ["budgets", "pages"]), 6);
	// A key that isn't under its table is the table's line.
	assert.equal(tomlKeyLine(text, ["budgets", "images"]), 4);
	assert.equal(tomlKeyLine(text, ["markdown"]), 8);
	assert.equal(tomlKeyLine("budgets = { pages = [1] }\n", ["budgets", "pages"]), 1);
	assert.equal(tomlKeyLine(text, ["theme"]), undefined);
});

test("toml locales keep their spelling and order and reject invalid tags at the setting", async () => {
	const cwd = process.cwd();
	const root = fs.mkdtempSync(path.join(os.tmpdir(), "ssqch-locales-"));
	const file = path.join(root, "sitesquatch.toml");
	const load = async (value: string) => {
		fs.writeFileSync(file, `input = "src"\nlocales = ${value}\n`);
		return loadConfig({ root, env: "production" });
	};
	try {
		assert.deepEqual((await load('["es", "pt-BR", "zh-Hans-CN"]')).locales, ["es", "pt-BR", "zh-Hans-CN"]);
		for (const [value, problem] of [
			['[]', /nonempty array/],
			['["en", "EN"]', /duplicates "en"/],
			['["en_US"]', /must be a language tag/],
			['["en/US"]', /must be a language tag/],
			['["Ko"]', /must be a language tag/],
			['["en\\n"]', /must be a language tag/],
			['["x-default"]', /must be a language tag/],
			['[2]', /must be a string/],
		] as const) {
			await assert.rejects(load(value), (e: unknown) => e instanceof BuildError
				&& problem.test(e.message)
				&& e.items?.[0]?.line === 2);
		}
	} finally {
		process.chdir(cwd);
		fs.rmSync(root, { recursive: true, force: true });
	}
});

// `ssqch serve` builds again and again in one process: an engine's cache keeps what the last
// build rendered, and what neither build rendered goes, so it never holds more than two builds.
test("an_engine_cache_keeps_the_bodies_of_the_last_two_builds", () => {
	const cache = new EngineCache();
	cache.startBuild();
	cache.set("Pine", "<p>Pine</p>");
	cache.set("Cedar", "<p>Cedar</p>");
	cache.startBuild();
	// Used again in this build: kept for the next one too.
	assert.equal(cache.get("Pine"), "<p>Pine</p>");
	cache.startBuild();
	assert.equal(cache.get("Pine"), "<p>Pine</p>");
	// Not used in the build before: gone.
	assert.equal(cache.get("Cedar"), undefined);
	assert.equal(cache.now.size + cache.before.size, 2);
});
