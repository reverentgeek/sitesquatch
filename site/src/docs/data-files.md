---
title: "JavaScript data files"
navTitle: "Data files"
description: "Keep shared values in one place and give a folder of posts common settings."
---
Pine Cone Crunch appears on the menu and on its own product page. When the price changes, you want to update it once. Put the prices in a **global data file** so both pages read the same list.

A file in `src/_data/` takes its name from the value you want to use in a template. For example, `src/_data/snacks.js` makes `snacks` available throughout the site. Export the data itself or a function that returns it. This one reads an existing `data/snacks.json` from the project root.

```js
// src/_data/snacks.js
import { readFile } from "node:fs/promises";

export default async function () {
  return JSON.parse(await readFile("data/snacks.json", "utf8"));
}
```

If a setting belongs to just one folder, use **directory data**. The file below puts every post in the `posts` collection and gives it a URL under `/snacks/`. The next person to write a post can leave both settings out.

```js
// src/posts/posts.data.js
export default {
  tags: "posts",
  computed: {
    permalink: (data) => `/snacks/${data.page.fileSlug}/`,
  },
};
```

For a single template, put a matching `*.data.js` file beside it. For example, `menu.data.js` supplies data to `menu.jinja`.

Data functions run on every build. `ssqch serve` reloads a data file when it changes, and the modules it imports too. Data files work in TOML-configured sites too.

**Files as data:** `files()` from `ssqch` lists the files a glob matches, for a photo album made from a folder or a page of downloads, without `readdirSync` and a date parser of your own:

```js
// src/_data/campPhotos.js
import { files } from "ssqch";

export default files("images/camp/*.{jpg,png}", { dimensions: true }).map((photo) => ({
  src: photo.url,
  width: photo.width,
  height: photo.height,
  taken: photo.date,
}));
```

- `files(pattern, { dimensions })`: the files `pattern` matches, from the project root, sorted by path. Each is `{ path, url, name, stem, ext, date, dateFrom, size }`: `path` from the project root (`images/camp/20011222_08.JPG`); `url` where a passthrough copy to the same path is served, from the input folder when the file is inside it (`src/images/a.jpg` is `/images/a.jpg`), otherwise from the project root (`/images/camp/20011222_08.JPG`); `name` (`20011222_08.JPG`), `stem` (`20011222_08`) and `ext` (`jpg`, lowercase); `date`, a date from the start of the name (`20011222_08.JPG` or `2001-12-22-camp.jpg`, at midnight UTC) or else the file's modification time; `dateFrom`, which says which (`"name"` or `"modified"`: a modification time is when the file was copied or edited, not when a photo was taken, so test `photo.dateFrom === "name"` before captioning one with its date); and `size` in bytes. The glob ignores case, so `*.jpg` finds `.JPG`, and `*` stops at `/` (`**` crosses folders). `{ dimensions: true }` adds `width` and `height`, read from each image's header: PNG, JPEG, GIF, TIFF, WebP, HEIF and AVIF, BMP, PSD, ICO and QOI files have them, and every other file (an EXR, a JPEG XL, a TGA, a text file) gets `null`. The first read takes a moment for a thousand photos (about 100 ms from a cold disk), so it's off by default; the sizes are kept in `.cache/ssqch/image-sizes.json` by path, size and modification time, so later builds read only new and changed files. No match is an empty list; a glob that isn't one, or that leaves the project (`../`, an absolute path), is an error naming the call. It lists files, nothing more: copy them to the output with `passthrough`, and resize them with `imagePlugin()`. In `ssqch.config.js` before the first build, `url` is from the project root, since the input folder isn't known yet.

Give `files()` a list to look in more than one place: `files(["photos/*.jpg", "maps/*.png"])` has the files any of the globs matches, each once, sorted by path. An empty list, or an item that isn't text, is an error naming the call.

**Unique slugs:** two items with the same title (two albums called "Misc Pictures") give a paginated template the same permalink, and the build stops with `output conflicts`, naming both. Make the slugs different in the data, with `slugger()` from `ssqch`, so the page's permalink and every link to it use the same one:

```js
// src/_data/albums.js
import { readData, slugger } from "ssqch";

const slug = slugger();
export default readData("data/albums.json").map((album) => ({ ...album, slug: slug(album.name) }));
```

- `slugger({ separator })`: a function that slugifies like `slugify(text, { separator })` and counts what it has made: the first `Misc Pictures` is `misc-pictures`, the next `misc-pictures-1`, then `misc-pictures-2`, skipping a number another title already took. Each `slugger()` counts on its own, so make one per list, where the list is made: one made outside a data file's exported function, and called inside it, keeps counting from one `ssqch serve` rebuild to the next. In the template, `permalink: "photos/{{ album.slug }}/"` and the index page's `<a href="/photos/{{ album.slug }}/">` agree. `slugify(text, { separator })` from `ssqch` is the template filter, for data files.

## A calendar file for each event (.ics)

- `ics` files let visitors add a walk to their calendar. Give each event a stable ID and turn its local start time into UTC. In `ssqch.config.js`, set the park's time zone and add a function for the list of walks.

```js
export default {
  dirs: { input: "src", output: "dist" },
  timeZone: "America/Denver",
  filters: { upcoming: events => events.filter(event => !event.past) }
};
```

In `src/_data/events.js`, leave the offset off a local time. June 19 at 8:30 in Denver is 14:30 UTC. The list keeps today's walks until local midnight.

```js
export default function () {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const walks = [{ slug: "cedar", title: "Cedar walk", local: "2027-06-19T08:30" }];
  return walks.map(({ slug, title, local }) => {
    const start = new Date(local);
    const utc = start.toISOString().replace(/[-:]/g, "").replace(".000", "");
    const calendar = [
      "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Rangers//Walks//EN",
      "BEGIN:VEVENT", "UID:" + slug + "@ranger.example", "DTSTAMP:20261201T120000Z",
      "DTSTART:" + utc, "DURATION:PT1H", "SUMMARY:" + title,
      "END:VEVENT", "END:VCALENDAR", ""
    ].join("\r\n");
    return { slug, title, past: start < today, calendar };
  });
}
```

Use the date you prepared this edition for `DTSTAMP`. The sample has short, plain titles. For arbitrary text, use an iCalendar library to escape punctuation and line breaks and fold long lines.

In `src/calendar.jinja`, paginate over **all** events so old links keep working. The last `-` trims the template's own newline. The file already ends in a carriage return and line feed.

```jinja
---
pagination:
  data: events
  size: 1
  alias: event
permalink: /calendar/{{ event.slug }}.ics
layout: false
---
{{ event.calendar | safe -}}
```

In `src/index.jinja`, filter the list before the loop. Jinja here doesn't take an `if` inside the `for` tag.

```jinja
{% for walk in upcoming(events) %}
  <a href="/calendar/{{ walk.slug }}.ics">{{ walk.title | escape }}</a>
{% endfor %}
```

Run `ssqch build`. In `dist/calendar/cedar.ics` look for `DTSTART:20270619T143000Z`. For two languages, give the translations different file paths and keep the same `UID` for the same walk.

## Reporting source locations

JavaScript and TypeScript data loaders can point errors at the original file. Both helpers are named exports from `ssqch` and are also available on its default export.

- `dataSource(record, { file, line, fields })` returns the same object and attaches a source location for [data schema](content-schemas.md#data-schemas) errors. Give it a path from the project root or an absolute path, and a line number starting at 1. The optional `fields` maps field paths within the record to their own line numbers, for example `dataSource(record, { file: "inventory.csv", line: 3, fields: { price: 3, "stock.region": 4 } })`. When the map has no entry for a field, its errors use the record's line.
- `dataError(message, { file, line, field })` makes a `data` error for your loader to throw, for example `throw dataError("Price is empty", { file: "inventory.csv", line: 3, field: "price" })`. Give it a path from the project root or an absolute path, and a line number starting at 1. The optional `field` goes in the JSON diagnostic.

For a loader you can run with Node alone, [Validating a catalog](validating-a-catalog.md#load-an-export-and-keep-its-line-numbers) shows how to report both parse and schema errors on the original lines of an export.

### CSV

For a spreadsheet export, install `csv-parse` with `npm install csv-parse` and create `inventory.csv` with these columns.

```csv
SKU,Name,Price
CEDAR,Cedar Loop,3
PINE,Pine Ridge,4
```

Use this loader in place of `src/_data/catalog.yml` in the [data schema example](content-schemas.md#data-schemas). The parser's `info.lines` is the physical line where each record ends, so blank lines still count. [CSV Parse info properties](https://csv.js.org/parse/info/)

```js
// src/_data/catalog.js
import { readFileSync } from "node:fs";
import { parse } from "csv-parse/sync";
import { dataError, dataSource } from "ssqch";

export default function () {
  const file = "inventory.csv";
  const rows = parse(readFileSync(file), { columns: true, bom: true, skip_empty_lines: true, info: true });
  const products = rows.map(({ record, info }) => {
    const line = info.lines;
    if (!record.Price?.trim()) throw dataError("Price is empty", { file, line, field: "price" });
    return dataSource(
      { name: record.Name, sku: record.SKU, price: Number(record.Price) },
      { file, line },
    );
  });
  return { products };
}
```

An empty price on the second row of data produces `inventory.csv:3: Price is empty` and a `data` diagnostic for `price`. A nonnumeric price or a duplicate SKU fails the schema at the CSV line. Add `watch: ["inventory.csv"]` to the config so `ssqch serve` rebuilds when the spreadsheet export changes.
