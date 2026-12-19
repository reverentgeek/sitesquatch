---
title: "Validating a catalog"
description: "Check a shared catalog at its source, generate types, and build one page per record."
---
Catch a bad price before it appears on every page that uses your catalog. You'll find a bad price in the source file, generate a TypeScript type for each record, and turn the list into product pages.

Start in an empty project with a version of [ssqch that supports data schemas](content-schemas.md#data-schemas). Run the commands from the project root. If ssqch is installed locally, run them with `npx ssqch`. To read the full walkthrough in the terminal, run `ssqch docs "Validating a catalog" --all`.

If you're starting a fresh project with `npm init -y`, run `npm pkg set type=module` so Node loads the sample JavaScript files as ES modules. See [Gear up: install](install.md).

## Check the source list

Create `src/_data/catalog.yml`.

```yaml
products:
  - sku: cedar
    name: Cedar Loop
    price: 3
  - sku: pine
    name: Pine Ridge
    price: free
```

The filename sets the global data name `catalog`, so the list is available as `catalog.products`. Create `ssqch.config.js`.

```js
export default {
  dirs: { input: "src", output: "dist" },
  templateFormats: ["liquid"],
  watch: ["inventory.jsonl"],
  schemas: {
    products: {
      data: "catalog.products",
      key: "sku",
      fields: { sku: "string", name: "string", price: "number" },
      unknown: "error",
    },
  },
};
```

The schema checks every record before templates paginate the list. `key: "sku"` gives each record a label for diagnostics and requires unique, nonblank SKUs. A duplicate SKU points to the earlier record. `unknown: "error"` catches undeclared fields such as `pirce`. The loader later in this guide reads `inventory.jsonl`. Adding it to `watch` makes the preview update when you save that file.

Run `ssqch build`. Even with no templates yet, the build stops and points at `src/_data/catalog.yml:7`. Item 2 has SKU `pine`. For scripts, run `ssqch build --format json` and look for the `schema` diagnostic with field `catalog.products[1].price` in the report's `errors`.

The hikers liked `price: free`. The schema expects a number. Change `price: free` to `price: 4`.

> [!NOTE]
> **Not released yet.** This ships with the next version of ssqch.

If some products have an old URL slug, add this rule inside `fields`. The `?` lets a record omit `oldSlug`. A record that supplies it, even as `null`, must pass the function's check.

```js
"oldSlug?": (value) => (typeof value === "string" && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value))
  || "must be a slug like cedar-loop",
```

Run `ssqch build` with `oldSlug: cedar-loop` on the Cedar Loop record. Then try `oldSlug: null` to see the diagnostic, and remove the field to build again.

On 0.22.0, the function also runs when the key is absent. Start the expression with `value === undefined ||` on that version. This also accepts an explicit JavaScript `undefined`.

## Generate a record type

Run `ssqch types` to write `ssqch.d.ts` at the project root. In a TypeScript project that includes this declaration file, import the type of a single record.

```ts
import type { DataSchemas } from "ssqch";

type Product = DataSchemas["products"];
```

`products` here is the name of the schema in the config. `Product` has a numeric `price` and string fields for `sku` and `name`. Rerun `ssqch types` after changing the schema. For browser code, run `ssqch types --schemas-only` and use the [browser TypeScript configuration](browser-code.md#typescript) to resolve schema types from the generated `ssqch-schemas.d.ts`.

## Build one page per product

Create `src/product.liquid`.

```liquid
---
pagination: { data: catalog.products, size: 1, alias: product }
permalink: "/products/{{ product.sku }}/"
---
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>{{ product.name | escape }}</title>
</head>
<body>
  <h1>{{ product.name | escape }}</h1>
  <p>Price: ${{ product.price }}</p>
</body>
</html>
```

`size: 1` makes a page per record, and `alias: product` gives the template that record. Run `ssqch build` and open `dist/products/pine/index.html` to see Pine Ridge priced at $4. The other record has its own page at `dist/products/cedar/index.html`. The sample SKUs use lowercase letters so they can go straight into URLs. If your own SKUs contain spaces or punctuation, give each record a separate, unique URL-safe slug for the permalink.

Use [computed values](where-values-come-from.md#which-value-wins) for metadata that depends on each product. If a slug changes, keep the previous slug on the record so you can redirect the old address. Run [`ssqch diff before dist --check-redirects`](comparing-builds.md#--check-redirects) against a saved build. If you publish Markdown copies, check the old Markdown URL too. A redirect for `/products/cedar/` may leave `/products/cedar/index.md` behind.

## Load an export and keep its line numbers

The same schema and template can read from a custom loader. Replace `src/_data/catalog.yml` with the JavaScript loader below, so there is one source for `catalog`. First create `inventory.jsonl` at the project root. There is one JSON object per line.

```jsonl
{"sku":"cedar","name":"Cedar Loop","price":3}
{"sku":"pine","name":"Pine Ridge","price":4}
```

Create `src/_data/catalog.js`.

```js
import { readFileSync } from "node:fs";
import { dataError, dataSource } from "ssqch";

export default function () {
  const file = "inventory.jsonl";
  const lines = readFileSync(file, "utf8").split(/\r?\n/);
  const products = [];
  for (const [index, text] of lines.entries()) {
    if (!text.trim()) continue;
    const line = index + 1;
    let record;
    try {
      record = JSON.parse(text);
    } catch {
      throw dataError("Expected a JSON object on this line", { file, line });
    }
    if (record === null || typeof record !== "object" || Array.isArray(record)) {
      throw dataError("Expected a JSON object on this line", { file, line });
    }
    products.push(dataSource(record, { file, line }));
  }
  return { products };
}
```

Each record occupies one line, so `dataSource()` uses that line for all its fields. Blank lines can be skipped while keeping the physical line numbers. A format with fields on different lines can supply a `fields` map. See [Reporting source locations](data-files.md#reporting-source-locations).

Try these edits to line 2 of `inventory.jsonl`, running `ssqch build` after each one.

1. Remove the closing brace. The loader throws `dataError()` and the build reports a `data` error at `inventory.jsonl:2`. Restore the brace to make the line valid JSON.
2. Replace `"price":4` with `"price":"free"`. The loader can parse it, and the schema reports that `price` on item 2 must be a number. Thanks to `dataSource()`, the `schema` error points to `inventory.jsonl:2`.
3. Restore `"price":4` and rebuild. The product pages use the repaired export.

The config's `watch` entry makes `ssqch serve` rebuild when the export changes. For a larger site with a keyed schema, detail pages, filters and optional full-text search, see the [searchable directory example](https://github.com/reverentgeek/sitesquatch/tree/main/examples/sites/searchable-directory).
