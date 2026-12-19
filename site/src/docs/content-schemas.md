---
title: "Content schemas"
description: "Catch missing fields, invalid dates, and broken image paths before you publish."
---
<img align="right" src="../../../docs/assets/stickers/ranger-mary.svg" alt="" width="96">

A post can look fine in your editor even when its cover photo is missing. A **schema** lists the rules for the fields at the top of each post (its front matter). SiteSquatch checks those rules when you build and points to the file and line that need fixing.

## Checking a page schema

Add `schemas` to your config and run `ssqch build`. The `posts` rule checks pages tagged `posts`. The `docs` rule selects pages by filename. Try misspelling a field to see where the build points.

```js
export default defineConfig({
  schemas: {
    posts: {
      fields: {
        title: "string",
        date: "date",
        description: "string?",
        status: "'draft' | 'published'",
        topics: "string[]",
        hero: { src: "file", alt: "string" },
        "author?": { name: "string", url: "string?" },
        slug: (value) => /^[a-z0-9-]+$/.test(value) || "must be lowercase letters, digits and dashes",
      },
      unknown: "error",
    },
    docs: { files: "docs/**/*.md", fields: { title: "string", order: "integer?" } },
  },
});
```

```text
error: 3 content errors:
  - src/posts/cedar.md: `status` must be "draft" or "published", not "drfat" (schema `posts`)
  - src/posts/cedar.md: `hero.src` is "cedar.jpg", but there's no such file next to the page (looked for src/posts/cedar.jpg) (schema `posts`)
  - src/posts/cedar.md: `descripton` isn't a field of this schema (did you mean `description`?) (schema `posts`)

  --> src/posts/cedar.md:5
   3 | date: 2026-03-02
   4 | tags: posts
   5 | status: drfat
     | ^^^^^^
   6 | hero: { src: cedar.jpg, alt: A cedar }
```

(The other two get their lines pointed at too.)

- **Which pages:** a schema covers the pages tagged with its name (the pages in `collections.posts`; `all` is every page in collections), or the files matching `files`, globs relative to the input folder. A paginated template's every page is checked, though only its first is in its tags' collections: a schema on `tags: snack` checks all six snacks a `pagination: { data: snacks, size: 1 }` template makes, and each problem names the item (`src/snack.jinja (item 4 of snacks, "Moss Mix")`). A schema whose `files` match no page is a warning (`schema \`snack\` matches no pages (files: "snacks/snack.jinja")`), since a page that moved would turn its checks off without a word; a schema for a tag with no pages yet says nothing, as an empty collection is fine.
- **What's checked:** each page's data after the data cascade and `computed`, so a value from a directory data file counts. Every problem in every page is reported in one go, with the file and the field.

## Field types

- **Types:** `string`, `number`, `integer`, `boolean`, `date` (a date, or a string that reads as one), `file` (a path to a file that exists: next to the page, or from the input folder with a leading `/`), `object`, `array` and `any`. A quoted value, number, `true`, `false` or `null` is that exact value, `|` is either-or, `[]` is a list, and a `?` at the end makes the field optional.
- **`date` without a schema:** ssqch checks a page's `date` itself, on every page: a value that isn't a date (`date: next tuesday`) stops the build with a `front-matter` error at its line, whether or not a schema lists it. When it can tell why, the error says so, with your own date as the example: `"2026-11-31": November has 30 days. Write it as 2026-11-30`, a month above 12 (`2026-22-11`, the day first), or a date written month or day first (`11/22/2026`; ssqch reads the year first). A schema adds whether `date` is required, and checks the other fields it types as `date`.
- **Nested data:** an object of fields, or a one-item array for a list of them: `links: [{ href: "string", text: "string" }]`. A key that ends in `?` is optional too.
- **Your own rules:** a function gets the value and the page's data, and returns `true`, `false`, or what's wrong (`` `slug` must be lowercase letters, digits and dashes ``). An answer that goes on from the field's name (`must`, `should`, `is`, `needs`...) follows it; anything else follows a colon (`` `summary`: write the opening's own summary ``).
- **`unknown`:** what to do about keys in a page's own front matter that aren't fields: `"allow"` (the default), `"warn"` or `"error"`. Keys ssqch reads itself (`layout`, `tags`, `permalink`, `date` and the like) are always fine, and so is data from the rest of the cascade.
- **Editor types:** `ssqch types` adds the schemas to `ssqch.d.ts`, so `pages.byTag("posts")` in a collection function knows each page's fields. A build doesn't write the file, so run `ssqch types` again after adding or changing a schema; until then the editor knows the old fields, and a build says so: ``note: ssqch.d.ts doesn't have the schema `jobs` as the config has it, so an editor shows old fields: run ssqch types`` (not while serving, and only when the site has the file; with `--format json`, it's in the report's `notes`). For code that runs in the browser, `ssqch types --schemas-only` writes the schemas alone to `ssqch-schemas.d.ts` (or `--out`): resolve it with the [browser TypeScript configuration](browser-code.md#typescript) and write `import type { Schemas } from "ssqch"`, so a script and the build check the same fields. `ssqch.d.ts` has the config's Node types too (`process`), which browser code mustn't believe in; run both in `beforeBuild` to keep them current (`{ run: "ssqch types --quiet && ssqch types --schemas-only --quiet" }`).

In `sitesquatch.toml`, a schema is a table: `[schemas.posts]` with `fields = { title = "string", date = "date" }`.

## Optional custom rules

> [!NOTE]
> **Not released yet.** This ships with the next version of ssqch.

In page and data schemas, use `"oldSlug?": checkSlug` to skip `checkSlug` when the field is absent. See the [catalog example](validating-a-catalog.md#check-the-source-list). The function checks any supplied value, including `null` or a JavaScript property set to `undefined`. A function on a key without `?` receives `undefined` when the field is absent and decides whether it's valid.

## Data schemas

[Validating a catalog](validating-a-catalog.md) walks through a keyed list, errors with source lines, generated types and one page per record.

Use a data schema when pages share a catalog, spreadsheet, or API response. The schema checks the effective global data after the config and data files have been merged, before pagination and computed page data run. It checks each record once, even if the site has zero pages. Loader and config code run before this check. Use [`dataError()`](data-files.md#reporting-source-locations) inside a loader when it needs to report a problem before it can return data.

Start with this catalog in `src/_data/catalog.yml`.

```yaml
products:
  - sku: CEDAR
    name: Cedar Loop
    price: 3
  - sku: PINE
    name: Pine Ridge
    price: free
```

Add the schema to `ssqch.config.js`.

```js
export default {
  dirs: { input: "src" },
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

The build reports `src/_data/catalog.yml` at line 7, names item 2 and its SKU `PINE`, and says that `price` must be a number. With `--format json` the diagnostic has code `schema` and field `catalog.products[1].price`. Change `free` to a number and a template can use `pagination: { data: catalog.products, size: 1, alias: product }`.

- `data` is the dot-separated path in global data. It must name an object or an array of objects. An empty array passes. A missing path, scalar or invalid array item fails. Each record is checked with `fields`, using the same types as a page schema. A rule function gets the value and its record, and can return its answer asynchronously.
- `key` is an optional top-level field declared in `fields`. It labels records in diagnostics. Every value must be a nonblank string or a finite number. A duplicate fails and names the earlier item, with its source location when available.
- `unknown` controls all undeclared keys on a record. Use `"allow"` (the default), `"warn"` or `"error"`. A data record has no reserved page keys such as `tags` or `layout`. `files` applies only to page schemas.
- A `file` field is relative to the file that supplied the field, or to the project root when the value has no source file. A leading slash makes it relative to the input folder.
- `ssqch types` generates `DataSchemas["products"]` as the type of one record. For browser code, run `ssqch types --schemas-only`, use the [browser TypeScript configuration](browser-code.md#typescript) to resolve `ssqch-schemas.d.ts`, and use `import type { DataSchemas } from "ssqch"`.

For TOML config, use `[schemas.products]` with `data = "catalog.products"`, `key = "sku"` and `fields = { sku = "string", name = "string", price = "number" }`. Statically loaded YAML and JSON can report the line of the field. When JavaScript or TypeScript loads the data from elsewhere, [attach the original location with `dataSource()`](data-files.md#reporting-source-locations). The [searchable directory example](https://github.com/reverentgeek/sitesquatch/tree/main/examples/sites/searchable-directory) checks campgrounds before building a page for each one.
