---
title: "Stable URLs for pages from data"
description: "Keep bookmarks attached to the same record when titles and list order change."
---
Two witnesses filed reports called *Footprint*. A third report arrived this morning. Yesterday's bookmark now points to a different witness. If a [slugger](templates.md#a-page-per-item-when-titles-repeat) adds suffixes in list order, inserting the new sighting first gives the suffixes to different records. The bookmarked URL still works, so a link checker sees a page at the expected address.

## Give each record its own slug

Store a unique slug on each record and keep it when you rename the record or reorder the data. Choose a slug when you add the record. If you're switching from generated slugs, start by saving each record's current published slug. If your data already has a permanent ID, keep it separate so you can identify the same record after an intentional URL change.

```json
[
  { "sku": "snack-104", "slug": "pine-cone-crunch", "name": "Pine Cone Crunch" },
  { "sku": "snack-105", "slug": "moss-mix", "name": "Moss Mix" }
]
```

With that data in `src/_data/snacks.json`, a Jinja template like `src/provisions/snack.jinja` can make one page per record using [pagination and permalinks](templates.md).

```jinja
---
pagination: { data: snacks, size: 1, alias: snack }
permalink: "/provisions/{{ snack.slug }}/"
---
<h1>{{ snack.name }}</h1>
```

Use the same stored slug in links. If you deliberately change it, [check the URL move](checking-a-url-move.md) and add a redirect from the old address. Keep retired slugs out of circulation if people may still use their bookmarks.

## Compare which record owns each URL

The [company-site example](https://github.com/reverentgeek/sitesquatch/tree/main/examples/sites/company-site) has a private build check for catalogs with durable SKUs. With the `RECORD_CATALOG_URLS` environment variable set to `1`, `ssqch build` records each page in the `snack` collection using its SKU and the URL the build assigned it. The map is written to `.cache/catalog-urls.json` outside the published directory. A duplicate SKU or an entry without a published URL fails map generation. Keep SKUs unique and permanent, even after a product leaves the catalog.

Set the variable and build the version already deployed, then keep its map as `before.json` in a private directory outside the site input and output. Build the proposed version with the same base and production settings, then keep its map as `after.json`. Use the map from each successful build since the next build overwrites it. Run the comparison from the company-site example with paths to those copies.

```sh
node scripts/compare-catalog-urls.mjs /path/to/before.json /path/to/after.json
```

The report lists reassigned URLs, moves, additions and removals. A reassignment means the same URL now belongs to a different SKU. A move means the same SKU has a different URL. A swap appears in both lists. Edits to a product's name or description leave the report empty when its SKU and URL stay the same. The script exits with status 1 for reassignments, 2 for input errors and 0 otherwise. Review moves and removals for redirects, and use the published map as the reference if you run the check in CI.
