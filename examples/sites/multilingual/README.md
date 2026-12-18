# multilingual

A ranger station's site in English and Spanish, in Jinja. It uses `locales`, `translationKey` and `page.translations` for real translations, with custom string lookup and fallback pages. See the [multilingual sites](../../../site/src/docs/multilingual.md) guide.

What it shows:

- A folder per language: `src/en/` and `src/es/`, each with directory data (`en.json`: `{ "lang": "en", "layout": "base.jinja" }`). `translationKey` ties translations together, so a translation can have its own address (`/es/senderos/` is `/en/trails/`).
- The switcher uses `page.translations` for the current page. The `versions` filter adds language names and fills in missing links from the `untranslated` collection. That collection also looks up other pages for the header navigation.
- A fallback page: `src/es/` has no snacks page, so `src/fallback.jinja` writes the English one at `/es/snacks/`, with the Spanish header and a notice, `lang="en"` on its `<main>`, and a canonical link to the original. Every language has every page, so no link breaks while a translation is on its way. Until there is a translation, the original uses the site’s own `key: snacks` so it stays outside the translation groups. Add `src/es/snacks.md` and use `translationKey: snacks` in both files. Remove `key` from the original. The fallback goes away.
- Strings: `src/_data/strings/<lang>.json`, read with the `t` filter (`{{ "nav.trails" | t(lang) }}`), which falls back to English for a string Spanish doesn't have yet (`nav.snacks`).
- hreflang: each page lists its real translations and `x-default` in its `<head>`, and `sitemapPlugin({ alternates })` lists the same in `sitemap.xml`. A fallback page and a page with one language have none.
- A home page that asks: `/` links each language instead of guessing from the browser's.

Build it with `ssqch build`. To add a language, add it to `src/_data/languages.json`, a folder with its directory data, a strings file, and an import in the config; every page it doesn't have yet gets a fallback.
