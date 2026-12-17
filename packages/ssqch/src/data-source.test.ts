import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import type { TestContext } from "node:test";
import { dataFile, dataLocator, isDataError, makeDataError, rememberDataSource, setDataSource } from "./data-source.ts";
import { describe, fromError, Locator } from "./diagnostics.ts";

function fixture(t: TestContext, name: string, text: string): string {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), "ssqch-data-source-"));
	t.after(() => fs.rmSync(root, { recursive: true, force: true }));
	const file = path.join(root, name);
	fs.writeFileSync(file, text);
	return file;
}

test("JSON locations follow exact paths through repeated keys, arrays, and escaped keys", (t) => {
	const illegalInYaml = "\u007f";
	const file = fixture(t, "catalog.json", [
		"{",
		'  "products": [',
		'    { "price": 1 },',
		"    {",
		`      "label": "text ${illegalInYaml} with { and }",`,
		'      "pri\\u0063e":',
		"        2,",
		'      "flavors": [',
		'        "cedar",',
		'        "pine]"',
		"      ]",
		"    }",
		"  ]",
		"}",
	].join("\r\n"));
	const locate = dataLocator();
	assert.deepEqual(locate({}, file, ["products", 0, "price"]), { file, line: 3 });
	assert.deepEqual(locate({}, file, ["products", 1, "price"]), { file, line: 6 });
	assert.deepEqual(locate({}, file, ["products", 1, "flavors", 1]), { file, line: 10 });
	assert.deepEqual(locate({}, file, ["products", 1, "missing"]), { file, line: 4 });
	fs.writeFileSync(file, '\n\n{"products": []}');
	assert.deepEqual(locate({}, file, ["products", 1, "price"]), { file, line: 6 }, "one file read per validation pass");
	assert.deepEqual(dataLocator()({}, file, ["products"]), { file, line: 3 }, "next build sees the edited file");
});

test("YAML locations use parser offsets for block and flow collections", (t) => {
	const file = fixture(t, "snacks.yaml", [
		"# Snack catalog",
		"- price: 5",
		"  flavors:",
		"    - pine",
		"    - cedar",
		"- {price: 20, flavors: [chocolate,",
		"                       mint]}",
		'- "pr\\u0069ce":',
		"    10",
		"  0xA: ten",
		"  details: &details { stock: 9 }",
		"- details: *details",
	].join("\n"));
	const locate = dataLocator();
	assert.deepEqual(locate({}, file, [0, "price"]), { file, line: 2 });
	assert.deepEqual(locate({}, file, [0, "flavors", 1]), { file, line: 5 });
	assert.deepEqual(locate({}, file, [1, "flavors", 1]), { file, line: 7 });
	assert.deepEqual(locate({}, file, [2, "price"]), { file, line: 8 });
	assert.deepEqual(locate({}, file, [2, "10"]), { file, line: 10 });
	assert.deepEqual(locate({}, file, [2, "missing"]), { file, line: 8 });
	assert.deepEqual(locate({}, file, [3, "details", "stock"]), { file, line: 12 });
});

test("explicit locations preserve record identity and take priority over an automatic source", (t) => {
	const file = fixture(t, "catalog.json", '{\n  "record": {\n    "price": 10\n  }\n}\n');
	const root = path.dirname(file);
	const price = Object.freeze({ price: 10 });
	const catalog = { record: price };
	rememberDataSource(catalog, file);
	const locate = dataLocator();
	assert.equal(dataFile(price, undefined, catalog), file);
	assert.deepEqual(locate(price, undefined, ["record", "price"], "price", ["price"], catalog), { file, line: 3 });
	const manual = { file: "import.csv", line: 11, fields: { price: 12 } };
	assert.equal(setDataSource(price, manual, root), price);
	manual.fields.price = 100;
	const csv = path.join(root, "import.csv");
	assert.equal(dataFile(price, file, catalog), csv);
	assert.deepEqual(locate(price, file, ["record", "price"], "price", ["price"], catalog), { file: csv, line: 12 });
	assert.deepEqual(locate(price, file, ["record", "missing"], "missing", ["missing"], catalog), { file: csv, line: 11 });
	assert.deepEqual(locate({ ...price }, undefined, []), {});
	assert.deepEqual(locate({}, csv, ["price"]), { file: csv });
	assert.throws(() => setDataSource(price, { file: "", line: 1 }, root), /nonempty path/);
	assert.throws(() => setDataSource(price, { file: "import.csv", line: 0 }, root), /positive whole number/);
	assert.throws(() => setDataSource(price, { file: "import.csv", line: 1, fields: { price: -1 } }, root), /line for "price"/);
});

test("dataError carries an explicit file, line, and field into JSON and text frames", (t) => {
	const file = fixture(t, "import.csv", "name,price\nPinecone,free\n");
	const root = path.dirname(file);
	const failure = makeDataError("price must be a number", { file: "import.csv", line: 2, field: "price" }, root);
	assert.equal(isDataError(failure), true);
	assert.equal(isDataError(new Error(failure.message)), false);
	const where = new Locator(root);
	assert.deepEqual(fromError(failure, "build", where), [{
		severity: "error", code: "data", message: "price must be a number", file: "import.csv", line: 2, field: "price",
	}]);
	const text = describe(failure, "build", where);
	assert.match(text, /import\.csv:2: price must be a number/);
	assert.match(text, /Pinecone,free/);
});
