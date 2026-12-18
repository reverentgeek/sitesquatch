import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { REPO, exists, read, ssqchOk, tempDir, write } from "../lib/ssqch.js";
import { indexCatalog } from "../../../examples/sites/company-site/scripts/catalog-urls.mjs";
import { compareCatalogUrls } from "../../../examples/sites/company-site/scripts/compare-catalog-urls.mjs";

test("reordering products or editing their names leaves stable URLs alone", () => {
	const before = [{ sku: "cedar", name: "Footprint", slug: "cedar" }, { sku: "pine", name: "Footprint", slug: "pine" }];
	const after = [{ ...before[1], name: "Pine Footprint" }, before[0]];
	const mapOf = rows => Object.fromEntries(rows.map(({ sku, slug }) => [sku, `/provisions/${slug}/`]));
	assert.deepEqual(compareCatalogUrls(mapOf(before), mapOf(after)), { reassigned: [], moved: [], removed: [], added: [] });
});

test("a URL reassignment is visible even when the set of URLs stays the same", () => {
	assert.deepEqual(compareCatalogUrls({ cedar: "/footprint/", pine: "/footprint-2/" }, { cedar: "/footprint-2/", pine: "/footprint/" }), {
		reassigned: [
			{ url: "/footprint-2/", from: "pine", to: "cedar" },
			{ url: "/footprint/", from: "cedar", to: "pine" }
		],
		moved: [
			{ sku: "cedar", from: "/footprint/", to: "/footprint-2/" },
			{ sku: "pine", from: "/footprint-2/", to: "/footprint/" }
		],
		removed: [],
		added: []
	});
});

test("a move to a fresh URL, an addition and a removal are separate", () => {
	assert.deepEqual(compareCatalogUrls({ cedar: "/cedar/", pine: "/pine/" }, { cedar: "/cedar-mix/", moss: "/moss/" }), {
		reassigned: [],
		moved: [{ sku: "cedar", from: "/cedar/", to: "/cedar-mix/" }],
		removed: [{ sku: "pine", url: "/pine/" }],
		added: [{ sku: "moss", url: "/moss/" }]
	});
});

test("a map requires unique SKUs and unique published URLs", () => {
	assert.throws(() => indexCatalog([["", "/pine/"]]), /nonempty SKU/);
	assert.throws(() => indexCatalog([["pine", false]]), /published URL/);
	assert.throws(() => indexCatalog([["pine", "/pine/"], ["pine", "/mix/"]]), /Duplicate SKU/);
	assert.throws(() => compareCatalogUrls({}, { pine: "/pine/", cedar: "/pine/" }), /Duplicate catalog URL/);
});

test("the command fails on reassignment and invalid input", t => {
	const dir = mkdtempSync(join(tmpdir(), "catalog-urls-"));
	t.after(() => rmSync(dir, { recursive: true, force: true }));
	const before = join(dir, "before.json");
	const after = join(dir, "after.json");
	writeFileSync(before, '{"pine":"/mix/"}');
	writeFileSync(after, '{"cedar":"/mix/"}');
	const compare = () => spawnSync(process.execPath, [join(REPO, "examples/sites/company-site/scripts/compare-catalog-urls.mjs"), before, after], { encoding: "utf8" });
	const reassignment = compare();
	assert.equal(reassignment.status, 1);
	assert.deepEqual(JSON.parse(reassignment.stdout).reassigned, [{ url: "/mix/", from: "pine", to: "cedar" }]);
	writeFileSync(after, '{"pine":"/pine/"}');
	assert.equal(compare().status, 0);
	writeFileSync(after, "null");
	assert.equal(compare().status, 2);
});

test("the catalog records real page URLs outside the build when requested", () => {
	const dir = tempDir("catalog-owners");
	const example = join(REPO, "examples/sites/company-site");
	for (const file of ["src", "scripts", "ssqch.config.js"]) cpSync(join(example, file), join(dir, file), { recursive: true });
	const map = ".cache/catalog-urls.json";
	const build = () => {
		ssqchOk(["build", "--root", dir], { env: { RECORD_CATALOG_URLS: "1" } });
		assert.ok(!exists(dir, "dist/catalog-urls.json"));
		return JSON.parse(read(dir, map));
	};
	const before = build();
	const snacks = JSON.parse(read(dir, "src/_data/snacks.json"));
	assert.equal(Object.keys(before).length, snacks.length);
	const [first, second] = snacks;
	[first.slug, second.slug] = [second.slug, first.slug];
	write(dir, { "src/_data/snacks.json": JSON.stringify(snacks) });
	const report = compareCatalogUrls(before, build());
	assert.equal(report.reassigned.length, 2);
	assert.ok(report.reassigned.some(change => change.url === before[first.sku] && change.to === second.sku));
});
