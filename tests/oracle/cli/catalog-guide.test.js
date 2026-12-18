import assert from "node:assert/strict";
import { rmSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { project, read, ssqch, ssqchFails, ssqchOk, write } from "../lib/ssqch.js";

test("the catalog guide builds a site from its documented snippets", () => {
	const guide = ssqchOk(["docs", "Validating a catalog", "--all"]);
	assert.match(guide, /^## Validating a catalog\b/);
	const snippets = new Map(
		Array.from(guide.matchAll(/create `([^\r\n`]+)`[^\r\n]*\r?\n\r?\n```\w+\r?\n([\s\S]*?)^```$/gim),
			([, file, contents]) => [file, contents]),
	);
	const snippet = (file) => {
		assert.ok(snippets.has(file), `Missing snippet for ${file}`);
		return snippets.get(file);
	};

	const yaml = "src/_data/catalog.yml";
	const inventory = "inventory.jsonl";
	const config = "ssqch.config.js";
	const template = "src/product.liquid";
	const loader = "src/_data/catalog.js";
	const dir = project({
		"package.json": '{"type":"module"}\n',
		[yaml]: snippet(yaml),
		[config]: snippet(config),
	}, "catalog-guide");
	const buildArgs = ["build", "--root", dir];
	const checkError = (code, file, line, field, message) => {
		const result = ssqch([...buildArgs, "--format", "json"]);
		assert.ok(!result.ok, result.log);
		const { errors } = JSON.parse(result.stdout);
		assert.equal(errors.length, 1, result.log);
		const [problem] = errors;
		assert.deepEqual([problem.code, problem.file, problem.line, problem.field], [code, file, line, field], result.log);
		assert.match(problem.message, message);
	};
	assert.match(ssqchFails(buildArgs), /src\/_data\/catalog\.yml:7/);
	checkError("schema", yaml, 7, "catalog.products[1].price", /item 2.*pine.*price.*number/);

	write(dir, { [yaml]: snippet(yaml).replace("price: free", "price: 4"), [template]: snippet(template) });
	ssqchOk(["types", "--root", dir]);
	ssqchOk(["types", "--root", dir, "--schemas-only"]);
	for (const declaration of ["ssqch.d.ts", "ssqch-schemas.d.ts"]) {
		assert.match(read(dir, declaration), /interface DataSchemas\s*{\s*products:\s*{\s*sku: string;\s*name: string;\s*price: number;/);
	}

	const checkPages = () => {
		assert.match(read(dir, "dist/products/cedar/index.html"), /<h1>Cedar Loop<\/h1>[\s\S]*Price: \$3/);
		assert.match(read(dir, "dist/products/pine/index.html"), /<h1>Pine Ridge<\/h1>[\s\S]*Price: \$4/);
	};
	ssqchOk(buildArgs);
	checkPages();

	rmSync(path.join(dir, yaml));
	rmSync(path.join(dir, "dist"), { recursive: true });
	const records = snippet(inventory);
	write(dir, { [loader]: snippet(loader), [inventory]: records.replace('"price":4}', '"price":4') });
	checkError("data", inventory, 2, undefined, /Expected a JSON object on this line/);
	write(dir, { [inventory]: records.replace('"price":4', '"price":"free"') });
	checkError("schema", inventory, 2, "catalog.products[1].price", /item 2.*pine.*price.*number/);
	write(dir, { [inventory]: records });
	ssqchOk(buildArgs);
	checkPages();
});
