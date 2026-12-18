---
title: "Multilingual sites: translations, i18n and hreflang"
navTitle: "Multilingual sites"
description: "Group translated pages for language links and sitemap hreflang."
---
> [!NOTE]
> **Not released yet.** This ships with the next version of ssqch.

Group the published versions of a page so a layout can link to the same content in each language. This example puts the trail guide at `/en/trails/` and its Spanish translation at `/es/senderos/`.

The [`multilingual` example](https://github.com/reverentgeek/sitesquatch/tree/main/examples/sites/multilingual/) shows how a site can also look up translated strings and serve fallback pages.

## `locales`

- `locales` is a nonempty ordered array of language tags in your site config, such as `["en", "es", "pt-BR"]`. ssqch matches tags without regard to case, uses their configured spelling in output, and rejects invalid or duplicate tags. Start each tag with 2–8 ASCII letters. Any following subtags have 1–8 ASCII letters or digits and are separated by hyphens. The order sets the order of `page.translations`. Your folders and permalinks still determine your routes.

In `ssqch.config.js`, declare the site's languages and add the sitemap plugin. In TOML, use `locales = ["en", "es"]`.

```js
// ssqch.config.js
import { sitemapPlugin } from "ssqch/sitemap";

export default {
	dirs: { input: "src", output: "dist" },
	locales: ["en", "es"],
	plugins: [sitemapPlugin({ url: "https://example.org" })],
};
```

## `page.lang`

- `page.lang` is the configured spelling of the page's language. With `locales` set, a top-level `lang` value from front matter or the data cascade takes precedence over the first source folder under the input directory. For example, `src/es/senderos.md` resolves to `es` without front matter for its language. A top-level `lang: es` also works for a page in a folder like `src/guides/`. On an unkeyed page with no matching language, `page.lang` is undefined.

## `translationKey`

- `translationKey` is a top-level string shared by translations of the same content. Give real translations the same nonempty key, even if their filenames and permalinks differ. Each group can contain one published HTML page per language. Draft previews, pages with `permalink: false` and non-HTML output stay out of the groups.

In `src/en/trails.md`, use the following front matter.

```yaml
---
title: Trails
layout: base.jinja
translationKey: trails
---
```

In `src/es/senderos.md`, use the same key with a Spanish title.

```yaml
---
title: Senderos
layout: base.jinja
translationKey: trails
---
```

A published HTML page with a translation key needs a configured language. ssqch reports invalid groups, including two pages with the same key and language, as `translation` errors. A group missing a configured language produces one `translation` warning. The translations that exist still render.

## Translations

Use `page.translations` to build a language switcher from a page's published translations. Each link can use the language's own name and mark the current page with `aria-current`.

### `page.translations`

- `page.translations` is an array of `{ lang, url }` entries in `locales` order, including the current page. The URLs are root-relative and use the final permalinks. Pages outside a translation group get an empty list when `locales` is set.

Set `src/_data/site.json` to `{"url":"https://example.org"}` for links in the head. In `src/_includes/base.jinja`, use `page.lang` for the document language and loop over the group for both the head links and the switcher. `absoluteUrl()` makes the head links absolute and includes the site's `base`, if set. ssqch applies the base to the relative links in the switcher when it writes the HTML.

```jinja
<!doctype html>
<html lang="{{ page.lang or 'en' }}">
<head>
  <meta charset="utf-8">
  <title>{{ title }}</title>
  {% if page.translations | length > 1 %}
    {% for translation in page.translations %}
      <link rel="alternate" hreflang="{{ translation.lang }}" href="{{ absoluteUrl(translation.url, site.url) }}">
    {% endfor %}
  {% endif %}
</head>
<body>
  {% if page.translations | length > 1 %}
    <nav aria-label="{% if page.lang == 'es' %}Idiomas{% else %}Languages{% endif %}">
      {% for translation in page.translations %}
        <a href="{{ translation.url }}" lang="{{ translation.lang }}"{% if translation.lang == page.lang %} aria-current="page"{% endif %}>{{ 'Español' if translation.lang == 'es' else 'English' }}</a>
      {% endfor %}
    </nav>
  {% endif %}
  <main>
    <h1>{{ title }}</h1>
    {{ content | safe }}
  </main>
</body>
</html>
```

Run `ssqch build` and open both rendered pages. Each switcher should link to the English and Spanish routes and mark its own link as current.

## Types for localized pages

- `LocalizedPage` describes the language fields on `page` in TypeScript. Use `import type { LocalizedPage } from "ssqch"`. Its fields are `lang?: string` and `translations?: readonly { readonly lang: string, readonly url: string }[]`. Both are absent without `locales`. With `locales`, a page outside a translation group has an empty `translations` list, and `lang` is undefined if the page has no matching language.

## hreflang

The layout uses `page.translations` to write an alternate head link for each language, including the current page. The sitemap should list both pages, with the same two translations under each. [The sitemap plugin](plugins.md#a-sitemap) respects its usual exclusions and writes automatic alternates when at least two translations are eligible. Provide a custom `alternates` callback if you need to include an `x-default` entry.

## Translations from paginated data

A catalog can supply one record per translated product. Put those records in `src/_data/products.json`.

```json
[
  { "lang": "en", "sku": "cedar", "slug": "cedar-map", "title": "Cedar trail map" },
  { "lang": "es", "sku": "cedar", "slug": "mapa-de-cedro", "title": "Mapa del sendero de cedro" }
]
```

Give `src/product.jinja` the front matter below. The computed values set the language and group key for each record. Both copies share one SKU and have different final URLs. The same layout and sitemap plugin pick up the product pages.

```yaml
---
layout: base.jinja
pagination:
  data: products
  size: 1
  alias: product
computed:
  title: "{{ product.title }}"
  lang: "{{ product.lang }}"
  translationKey: "product-{{ product.sku }}"
permalink: "/{{ page.lang }}/{{ product.slug }}/"
---
```

Computed data can read the language known before computation starts. A dynamic permalink sees the resolved language after computation. ssqch checks and groups the final pages after pagination, computed data and permalinks. The complete group is available to templates and final collections. Computed data and the preliminary collections that feed it run before groups exist. When `locales` is set, `ssqch serve` renders all pages on a rebuild so a change to a translation reaches every page that links to it.

## i18n strings and fallback pages

See the English and Spanish example [live](https://sitesquatch.dev/examples/multilingual/) or copy it from `node_modules/ssqch/bundled/examples/multilingual/`. Its language policies live in config, data and templates, including its sitemap's `x-default` entry.

- **Strings.** Put dictionaries in `_data/i18n/<lang>.json` and read them in a template as `i18n[page.lang].nav.about`. The example uses a filter (`{{ "nav.trails" | t(lang) }}`) that looks for a string in the current language, then in the default language.
- **Fallback pages.** A collection function can return `{ lang, key, url, page }` for each missing translation, where `page` is the original. The example uses `pagination: { data: "collections.untranslated", size: 1, alias: "stand_in" }` and `permalink: "{{ stand_in.url }}"`. Its template renders `stand_in.page.templateContent`, which is the original's body before the layout. It adds a localized notice, sets `lang` on the copied content to its actual language, declares the original as canonical and uses `sitemap: false`. Leave the fallback copy's `translationKey` unset so only real translations appear in its group. In the example, the English snacks page uses a local `key: snacks` while it has no translations. To replace the fallback, add `src/es/snacks.md`, remove `key` from the English file and set `translationKey: snacks` on both pages. The switcher, head links and sitemap will pick up the Spanish page. For a layout that adds headings or other text to the body, move what both pages need into an include. Linking to the original keeps the build smaller. In the North Fake study, stand-ins for a catalog of 5,000 products added 5,389 pages and took the second build from 6.1 s to 21.8 s.
- **Language entry points and older URLs.** A home page at `/` can link to each language's starting page. Use `aliases` or `redirectsPlugin({ redirects })` for old language URLs. Set `dir` on `<html>` from a language list in data when the site uses a right-to-left script.
