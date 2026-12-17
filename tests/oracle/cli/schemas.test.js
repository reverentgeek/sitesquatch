// From crates/ssqch/tests/cli.rs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { ssqch, tempDir, write, read } from "../lib/ssqch.js";

test("schemas_check_every_page", () => {
	const dir = tempDir("schemas");
	const d = dir;
	write(dir, {
		"ssqch.config.js": `import { defineConfig } from "ssqch";
export default defineConfig({
  dirs: { input: "src", output: "dist" },
  schemas: {
    posts: {
      fields: {
        title: (value) => typeof value === "string" && value.length <= 20 || "must be a string of 20 characters or fewer",
        date: "date",
        description: "string?",
        status: "'draft' | 'published'",
        hero: { src: "file", alt: "string" },
        slug: "string",
      },
      unknown: "error",
    },
    guides: { files: "guides/**", fields: { order: "integer" }, unknown: "warn" },
  },
});
`,
	});
	write(dir, { "src/posts/posts.json": "{ \"tags\": \"posts\", \"computed\": { \"slug\": \"{{ page.fileSlug }}\" } }" });
	write(dir, { "src/posts/pine.md": "---\ntitle: Pine\ndate: 2026-03-14\nstatus: published\nhero: { src: pine.jpg, alt: A pine }\n---\nPine.\n" });
	write(dir, { "src/posts/pine.jpg": "jpg" });
	write(dir, { "src/guides/start.md": "---\norder: 1\n---\nStart.\n" });
	let r = ssqch(["build", "--root", d, "-q"]);
	assert.ok(r.ok, r.log);
	assert.ok(!r.log.includes("warn"), r.log);

	write(dir, { "src/posts/cedar.md": "---\ntitle: A title that goes on for far too long\nstatus: drfat\ndescripton: Typo\nhero: { src: cedar.jpg }\n---\nCedar.\n" });
	write(dir, { "src/guides/next.md": "---\norder: second\nlevel: 2\n---\nNext.\n" });
	r = ssqch(["build", "--root", d, "-q"]);
	assert.ok(!r.ok, r.log);
	for (const expected of [
		"7 content errors:",
		"  - src/posts/cedar.md: `date` is required (a date, like 2026-03-14) (schema `posts`)",
		"  - src/posts/cedar.md: `title` must be a string of 20 characters or fewer (schema `posts`)",
		"  - src/posts/cedar.md: `status` must be \"draft\" or \"published\", not \"drfat\" (schema `posts`)",
		// DELIBERATE (0.14.1): where it looked, and the nearest name there when one is close (E5).
		"  - src/posts/cedar.md: `hero.src` is \"cedar.jpg\", but there's no such file next to the page (looked for src/posts/cedar.jpg) (schema `posts`)",
		"  - src/posts/cedar.md: `hero.alt` is required (a string) (schema `posts`)",
		"  - src/posts/cedar.md: `descripton` isn't a field of this schema (did you mean `description`?) (schema `posts`)",
		"  - src/guides/next.md: `order` must be a whole number, not \"second\" (schema `guides`)",
		"warn: src/guides/next.md: `level` isn't a field of this schema (schema `guides`)",
	]) {
		assert.ok(r.log.includes(expected), `missing ${JSON.stringify(expected)} in\n${r.log}`);
	}

	// The schemas become types.
	r = ssqch(["types", "--root", d]);
	assert.ok(r.ok, r.log);
	assert.ok(r.log.includes("(with 2 schemas)"), r.log);
	const types = read(dir, "ssqch.d.ts");
	assert.ok(types.includes("\tinterface Schemas {\n\t\tposts: {\n\t\t\ttitle: any;\n\t\t\tdate: Date | string;\n\t\t\tdescription?: string;\n\t\t\tstatus: \"draft\" | \"published\";\n"), types);
	assert.ok(types.includes("\t\tguides: {\n\t\t\torder: number;\n\t\t};\n"), types);

	write(dir, { "ssqch.config.js": "export default { schemas: { posts: { title: \"string\" } } };\n" });
	r = ssqch(["build", "--root", d, "-q"]);
	assert.ok(!r.ok && r.log.includes("ssqch.config.js: schemas.posts: \"title\" isn't an option (options: fields, files, data, key, unknown); a schema's fields go in `fields`"), r.log);
});

test("data_schemas_check_the_records_before_pages_expand", () => {
	const dir = tempDir("schemas-data");
	const file = "src/_data/catalog.yml";
	const page = "src/stock.jinja";
	write(dir, {
		"sitesquatch.toml": `input = "src"
output = "dist"

[schemas.products]
data = "catalog.products"
key = "sku"
unknown = "error"

[schemas.products.fields]
sku = "string"
price = "number"
`,
		[file]: "products:\n  - sku: CEDAR\n    price: 3\n  - sku: CEDAR\n    price: sold out\n    draft: false\n",
		[page]: "---\npagination:\n  data: missing\n  size: 1\n---\n<p>Stock</p>",
	});
	const build = (...args) => ssqch(["build", "--root", dir, ...args]);
	let r = build("--format", "json");
	assert.ok(!r.ok, r.log);
	const problems = JSON.parse(r.stdout).errors;
	assert.equal(problems.length, 3, r.log);
	for (const [field, line, message] of [
		["sku", 4, /CEDAR.*(?:duplicate|already|used|unique)|(?:duplicate|already|used|unique).*CEDAR/i],
		["price", 5, /must be a number.*sold out/],
		["draft", 6, /isn't a field/],
	]) {
		const found = problems.find((problem) => problem.field === `catalog.products[1].${field}`);
		assert.deepEqual([found?.code, found?.file, found?.line], ["schema", file, line], r.log);
		assert.match(found.message, message);
	}
	assert.ok(!r.log.includes("pagination data"), r.log);
	r = build();
	assert.ok(!r.ok, r.log);
	assert.match(r.log, /src\/_data\/catalog\.yml:5/);
	assert.match(r.log, /5 \| +price: sold out/);

	write(dir, {
		[file]: "products:\n  - sku: CEDAR\n    price: 3\n  - sku: PINE\n    price: 4\n",
		[page]: "---\npagination:\n  data: catalog.products\n  size: 1\n  alias: product\npermalink: '/{{ product.sku }}/'\n---\n<p>{{ product.price }}</p>",
	});
	r = build();
	assert.ok(r.ok, r.log);
	assert.match(read(dir, "dist/PINE/index.html"), /<p>4<\/p>/);
	r = ssqch(["types", "--root", dir]);
	assert.ok(r.ok && r.log.includes("(with 1 schema)"), r.log);
	const checkRecordType = (text) => {
		const record = /interface DataSchemas \{\n\s+products: \{([^}]+)\}/.exec(text)?.[1];
		assert.ok(record, "DataSchemas is missing the products record");
		assert.match(record, /\bsku: string;/);
		assert.match(record, /\bprice: number;/);
	};
	const declarations = read(dir, "ssqch.d.ts");
	assert.doesNotMatch(declarations, /interface Schemas \{\n\s+products:/);
	checkRecordType(declarations);
	r = ssqch(["types", "--root", dir, "--schemas-only"]);
	assert.ok(r.ok && r.log.includes("(with 1 schema)"), r.log);
	const browserTypes = read(dir, "ssqch-schemas.d.ts");
	checkRecordType(browserTypes);
	assert.doesNotMatch(browserTypes, /namespace NodeJS|declare var process/);
});

test("data_schemas_locate_nested_json_fields_and_validate_targets_without_pages", () => {
	const dir = tempDir("schemas-data-json");
	const file = "src/_data/catalog.json";
	write(dir, {
		"ssqch.config.js": "export default { dirs: { input: 'src' }, schemas: { products: { data: 'catalog', fields: { stock: { price: 'number' } } } } };\n",
		[file]: "{\n  \"stock\": {\n    \"price\": \"free\"\n  }\n}\n",
	});
	const build = () => ssqch(["build", "--root", dir, "--format", "json"]);
	let r = build();
	assert.ok(!r.ok, r.log);
	const [found] = JSON.parse(r.stdout).errors;
	assert.deepEqual([found.code, found.file, found.line, found.field], ["schema", file, 3, "catalog.stock.price"], r.log);
	for (const body of ["null", "42", "[null]"]) {
		write(dir, { [file]: body });
		r = build();
		assert.ok(!r.ok, r.log);
		assert.ok(JSON.parse(r.stdout).errors.some((problem) => problem.code === "schema" && problem.field.startsWith("catalog")), r.log);
	}
	write(dir, { [file]: "[]" });
	r = build();
	assert.ok(r.ok, r.log);
	write(dir, { "ssqch.config.js": "export default { dirs: { input: 'src' }, schemas: { products: { data: 'catalog.missing', fields: { stock: 'object' } } } };\n" });
	r = build();
	assert.ok(!r.ok, r.log);
	assert.ok(JSON.parse(r.stdout).errors.some((problem) => problem.code === "schema" && problem.field === "catalog.missing"), r.log);
});

test("data_loaders_can_name_their_own_sources_and_errors", () => {
	const dir = tempDir("schemas-data-source");
	const file = "stock.csv";
	const module = "src/_data/catalog.ts";
	write(dir, {
		"ssqch.config.js": "export default { dirs: { input: 'src' }, schemas: { products: { data: 'catalog.products', fields: { stock: { price: 'number' } } } } };\n",
		[file]: "sku,price\nCEDAR,free\n",
		[module]: `import ssqch, { dataSource, dataError } from "ssqch";
const first = { stock: { price: "free" } };
const second = { stock: { price: "sold out" } };
const location = { file: "stock.csv", line: 1, fields: { "stock.price": 2 } };
if (dataSource(first, location) !== first || ssqch.dataSource(second, location) !== second) throw new Error("dataSource must return the same record");
export default { products: [first, second] };
`,
	});
	const build = (...args) => ssqch(["build", "--root", dir, ...args]);
	let r = build("--format", "json");
	assert.ok(!r.ok, r.log);
	const problems = JSON.parse(r.stdout).errors;
	assert.deepEqual(problems.map((problem) => [problem.code, problem.file, problem.line, problem.field]), [
		["schema", file, 2, "catalog.products[0].stock.price"],
		["schema", file, 2, "catalog.products[1].stock.price"],
	], r.log);
	write(dir, {
		"inventory.json": "{\n  \"products\": [\n    { \"stock\": { \"price\": \"free\" } }\n  ]\n}\n",
		[module]: `import { readData } from "ssqch";
export default readData("inventory.json");
`,
	});
	r = build("--format", "json");
	assert.ok(!r.ok, r.log);
	const [readError] = JSON.parse(r.stdout).errors;
	assert.deepEqual([readError.code, readError.file, readError.line, readError.field], ["schema", "inventory.json", 3, "catalog.products[0].stock.price"], r.log);
	for (const call of ["dataError", "ssqch.dataError"]) {
		write(dir, { [module]: `import ssqch, { dataError } from "ssqch";
export default () => { throw ${call}("Unknown stock code", { file: "stock.csv", line: 2, field: "sku" }); };
` });
		r = build("--format", "json");
		assert.ok(!r.ok, r.log);
		const [found] = JSON.parse(r.stdout).errors;
		assert.deepEqual([found.code, found.file, found.line, found.field], ["data", file, 2, "sku"], r.log);
		assert.match(found.message, /Unknown stock code/);
	}
	r = build();
	assert.ok(!r.ok, r.log);
	assert.match(r.log, /stock\.csv:2/);
	assert.match(r.log, /2 \| CEDAR,free/);
});

// The new-docs run: `date: last Tuesday` failed the build with `in t.md: can't parse date "last
// Tuesday"` (no field, no line, the code `build`), and the page's missing title went unsaid.
// DELIBERATE (0.13.5): a `front-matter` error that points at the line, with the schemas' errors.
test("a_date_that_isnt_one_points_at_its_line", () => {
	const dir = tempDir("schema-bad-date");
	write(dir, {
		"ssqch.config.js": "export default { dirs: { input: \"src\" }, schemas: { page: { files: \"**/*.md\", fields: { title: \"string\" } } } };\n",
		"src/t.md": "---\ndescription: Pine cones\ndate: last Tuesday\n---\nHi\n",
	});
	let r = ssqch(["build", "--root", dir]);
	assert.ok(!r.ok, r.log);
	// DELIBERATE (0.18.2): with no date of its own to borrow, the advice says the shape first: the
	// fixed example alone read as a date from the site (the Linux docs run, 2026-12-06).
	assert.ok(r.log.includes("2 content errors:\n  - src/t.md: `date` isn't a date: \"last Tuesday\". Write it as YYYY-MM-DD, like 2026-11-22, or with a time, 2026-11-22T09:30:00Z\n  - src/t.md: `title` is required (a string) (schema `page`)\n"), r.log);
	assert.ok(r.log.includes("  --> src/t.md:3\n") && r.log.includes("   3 | date: last Tuesday\n"), r.log);
	r = ssqch(["build", "--root", dir, "--format", "json"]);
	const [first] = JSON.parse(r.stdout).errors;
	// DELIBERATE (0.16.2, the new docs site's rerun): the JSON has the line the text points at.
	assert.deepEqual([first.code, first.file, first.line, first.field], ["front-matter", "src/t.md", 3, "date"], r.stdout);
	// Without a schema, the same error.
	write(dir, { "ssqch.config.js": "export default { dirs: { input: \"src\" } };\n" });
	r = ssqch(["build", "--root", dir]);
	assert.ok(!r.ok && r.log.includes("1 content error:\n  - src/t.md: `date` isn't a date"), r.log);
});

// DELIBERATE (0.17): a date that's nearly one says why, with the page's own date as the example.
// The Stump Cafe study's agent got "isn't a date" for 2026-11-31 and had to work out that November
// has 30 days (cafe E2).
test("a_date_that_isnt_one_says_why", () => {
	const dir = tempDir("schema-date-why");
	const dates = { a: "2026-11-31", b: "2027-02-29", c: "2026-22-11", d: "11/22/2026", e: "2026-11-00" };
	write(dir, Object.fromEntries(Object.entries(dates).map(([name, date]) => [`${name}.md`, `---\ndate: ${date}\n---\nHi\n`])));
	const r = ssqch(["build", "--root", dir]);
	assert.ok(!r.ok, r.log);
	for (const says of [
		"a.md: `date` isn't a date: \"2026-11-31\": November has 30 days. Write it as 2026-11-30, or with a time, 2026-11-30T09:30:00Z",
		"b.md: `date` isn't a date: \"2027-02-29\": February 2027 has 28 days. Write it as 2027-02-28",
		"c.md: `date` isn't a date: \"2026-22-11\": there's no month 22: the month comes before the day. Write it as 2026-11-22",
		"d.md: `date` isn't a date: \"11/22/2026\": dates are written year first. Write it as 2026-11-22",
		"e.md: `date` isn't a date: \"2026-11-00\": days start at 01. Write it as 2026-11-01",
	]) assert.ok(r.log.includes(says), `${says}\n${r.log}`);
});

// Added in 0.14 (Squatch Snacks, E1 and E6). A paginated template's problems say which item each
// is on (six errors that all said `src/snack.jinja` sent the site to rule functions on made-up
// fields), and a misspelled required field is one problem, not a "required" and then, second, the
// "isn't a field" that says what happened.
test("schema_problems_name_the_item_and_the_misspelling", () => {
	const dir = tempDir("schemas-items");
	write(dir, {
		"ssqch.config.js": "export default { dirs: { input: \"src\", output: \"dist\" }, templateFormats: [\"jinja\", \"md\"], schemas: { snacks: { files: \"snack.jinja\", fields: { title: \"string\", price: \"number\" } }, events: { files: \"events/*.md\", fields: { title: \"string\", location: \"string\" }, unknown: \"error\" } } };\n",
		"src/_data/snacks.json": "[{ \"name\": \"Pine Cone Crunch\", \"price\": 3 }, { \"name\": \"Ridge Runner Jerky\" }]",
		"src/snack.jinja": "---\npagination: { data: snacks, size: 1, alias: snack }\npermalink: \"/snacks/{{ snack.name | slugify }}/\"\ntitle: Snack\ncomputed:\n  price: \"{{ snack.price }}\"\n---\n{{ snack.name }}\n",
		"src/events/hike.md": "---\ntitle: Hike\nloaction: Cedar Trail\n---\nGo\n",
	});
	const r = ssqch(["build", "--root", dir, "-q"]);
	assert.ok(!r.ok, r.log);
	for (const expected of [
		"3 content errors:",
		"  - src/events/hike.md: `location` is required (a string), and the page has `loaction`: did you mean `location`? (schema `events`)",
		"  - src/snack.jinja (item 1 of snacks, \"Pine Cone Crunch\"): `price` must be a number, not \"3\" (schema `snacks`)",
		"  - src/snack.jinja (item 2 of snacks, \"Ridge Runner Jerky\"): `price` must be a number, not \"\" (schema `snacks`)",
	]) {
		assert.ok(r.log.includes(expected), `missing ${JSON.stringify(expected)} in\n${r.log}`);
	}
	assert.ok(!r.log.includes("isn't a field"), r.log);
});

// Not from a Rust test (the Squatch Snacks rerun, 2026-11-23). A schema keyed by a tag checks
// every page a paginated template makes, though only the first is in the tag's collection: the
// site's schema on `tags: snack` checked one snack of six. And a schema for files that match no
// page says so, since a page that moved turned its checks off without a word.
test("a_tags_schema_checks_every_paginated_page_and_one_for_no_files_says_so", () => {
	const dir = tempDir("schemas-paginated-tag");
	write(dir, {
		"ssqch.config.js": "export default { dirs: { input: \"src\", output: \"dist\" }, schemas: { snack: { fields: { snack: { price: \"number\" } } } } };\n",
		"src/_data/snacks.json": "[{ \"name\": \"Pine Cone Crunch\", \"price\": 3 }, { \"name\": \"Moss Mix\", \"price\": \"two\" }]",
		"src/snack.jinja": "---\npagination: { data: snacks, size: 1, alias: snack }\npermalink: \"/{{ snack.name | slugify }}/\"\ntags: snack\n---\n{{ snack.name }}\n",
	});
	let r = ssqch(["build", "--root", dir, "-q"]);
	assert.ok(!r.ok && r.log.includes("  - src/snack.jinja (item 2 of snacks, \"Moss Mix\"): `snack.price` must be a number, not \"two\" (schema `snack`)"), r.log);
	write(dir, { "ssqch.config.js": "export default { dirs: { input: \"src\", output: \"dist\" }, schemas: { snack: { files: \"snacks/snack.jinja\", fields: { snack: { price: \"number\" } } }, jobs: { fields: { title: \"string\" } } } };\n" });
	r = ssqch(["build", "--root", dir]);
	assert.ok(r.ok && r.log.includes("warn: schema `snack` matches no pages (files: \"snacks/snack.jinja\"), so nothing is checked"), r.log);
	assert.ok(!r.log.includes("schema `jobs`"), "a tag with no pages yet is an empty collection, not a mistake");
	// A problem in the template's own front matter is on every page it makes: one line.
	write(dir, { "ssqch.config.js": "export default { dirs: { input: \"src\", output: \"dist\" }, schemas: { all: { fields: { title: \"string\" } } } };\n" });
	r = ssqch(["build", "--root", dir, "-q"]);
	assert.ok(!r.ok && r.log.includes("1 content error:\n  - src/snack.jinja (item 1 of snacks, \"Pine Cone Crunch\"): `title` is required (a string) (schema `all`) (and 1 more page of it with the same problem: item 2 of snacks, \"Moss Mix\")"), r.log);
});

// Not from a Rust test (the Squatch Snacks rerun, 2026-11-23): a misspelled field's frame points
// at the misspelling, as a bad date's points at the date; and a build says when `ssqch.d.ts`
// doesn't have the schemas the config has, since an editor then offers old fields.
test("a_misspelling_has_a_frame_and_stale_types_get_a_note", () => {
	const dir = tempDir("schemas-frame-types");
	const config = (fields) => `export default { dirs: { input: "src", output: "dist" }, schemas: { jobs: { files: "*.md", fields: ${fields} } } };\n`;
	write(dir, { "ssqch.config.js": config("{ title: \"string\", location: \"string\" }"), "src/job.md": "---\ntitle: Trail cook\nlocaton: Cedar Trail\n---\nHi\n" });
	let r = ssqch(["build", "--root", dir]);
	assert.ok(!r.ok && r.log.includes("  --> src/job.md:3\n") && r.log.includes("   3 | locaton: Cedar Trail\n     | ^^^^^^^\n"), r.log);
	write(dir, { "src/job.md": "---\ntitle: Trail cook\nlocation: Cedar Trail\n---\nHi\n" });
	assert.ok(ssqch(["types", "--root", dir]).ok);
	r = ssqch(["build", "--root", dir]);
	assert.ok(r.ok && !r.log.includes("ssqch types"), r.log);
	write(dir, { "ssqch.config.js": config("{ title: \"string\", location: \"string\", pay: \"number?\" }") });
	r = ssqch(["build", "--root", dir]);
	assert.ok(r.ok && r.log.includes("note: ssqch.d.ts doesn't have the schema `jobs` as the config has it, so an editor shows old fields: run ssqch types\n"), r.log);
});

// A nested field's frame is on its own line, not its parent's, and a `file` field that names a
// folder says so (The North Fake study, E5: the caret was on `hero:`, and the message said there
// was no such file, for `src: /img/guides/`).
test("a_nested_fields_frame_is_on_its_line_and_a_folder_isnt_a_file", () => {
	const dir = tempDir("schemas-nested-frame");
	write(dir, {
		"ssqch.config.js": "export default { dirs: { input: \"src\", output: \"dist\" }, schemas: { guides: { files: \"*.md\", fields: { hero: { src: \"file\", alt: \"string\" } } } } };\n",
		"src/img/guides/ridge.jpg": "not a picture",
		"src/w.md": "---\nhero:\n  alt: A ridge\n  src: /img/guides/\n---\nHi\n",
	});
	const r = ssqch(["build", "--root", dir]);
	assert.ok(!r.ok && r.log.includes("`hero.src` is \"/img/guides/\", a folder in the input folder, not a file: name the file in it"), r.log);
	assert.ok(r.log.includes("  --> src/w.md:4\n") && r.log.includes("   4 |   src: /img/guides/\n     |   ^^^\n"), r.log);
	// A missing `hero.src` isn't the `src` of something deeper: the frame falls back to `hero:`.
	write(dir, { "src/w.md": "---\nhero:\n  alt: A ridge\n  related:\n    src: /img/x.jpg\n---\nHi\n", "ssqch.config.js": "export default { dirs: { input: \"src\", output: \"dist\" }, schemas: { guides: { files: \"*.md\", fields: { hero: { src: \"file\", alt: \"string\", related: \"object?\" } } } } };\n" });
	const missing = ssqch(["build", "--root", dir]);
	assert.ok(!missing.ok && missing.log.includes("  --> src/w.md:2\n") && missing.log.includes("   2 | hero:\n"), missing.log);
});
