// The site's config. `ssqch build` builds it into dist/, and `ssqch serve`
// serves it with live reload. ssqch.d.ts gives your editor the types.
import { defineConfig, readData } from "ssqch";
import { imagePlugin } from "ssqch/image";
import { linksPlugin } from "ssqch/links";
import { llmsPlugin } from "ssqch/llms";
import { minifyPlugin } from "ssqch/minify";
import { redirectsPlugin } from "ssqch/redirects";
import { robotsPlugin } from "ssqch/robots";
import { feedPlugin } from "ssqch/rss";
import { sitemapPlugin } from "ssqch/sitemap";

// A date as people write it: January 1, 2026. In the site's timeZone (below), where a date
// written without a time is that day, and spelled out here rather than with toLocaleDateString,
// whose answers can change between Node releases. Jinja's dateformat("%B %-d, %Y") writes the
// same, in UTC and in Jinja only; this works in every template language.
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** @param {Date | string | number} value */
const readableDate = (value) => {
  const date = value instanceof Date ? value : new Date(value);
  return `${MONTHS[date.getMonth()]} ${date.getDate()}, ${date.getFullYear()}`;
};

// The site's address, from src/_data/site.json: put yours there.
const { url } = readData("src/_data/site.json");

export default defineConfig(({ env }) => ({
  dirs: { input: "src", output: "dist" },
  // page.lastModified: when a page's file last changed in a commit (in CI, check out the whole
  // history: `fetch-depth: 0`), and page.updated, for a post's "updated" date: that commit, when
  // an earlier one added the file. The commit that adds a post isn't an update, so a new blog's
  // posts say nothing until one is changed and committed again.
  lastModified: "git",
  // page.date for a page with no date of its own: its file's first commit, which is the same in
  // every clone (a checkout writes every file at once, so the file's time isn't). Outside a git
  // repository, or before a file's first commit, it's the file's time, which a copy of the folder
  // changes: `git init` and a first commit settle it.
  dateFallback: "git",
  // The site's own JavaScript runs in UTC, so a laptop and CI build the same dates.
  timeZone: "UTC",
  // Printing a name that isn't defined (a misspelled post.titel) is an error with the file and
  // line, not an empty spot on the page. Checking it first (an if, or a default) still works.
  strict: true,
  templateFormats: ["liquid", "md"],
  markdownEngine: "liquid",
  // Copied as they are: the tab icon.
  passthrough: ["src/favicon.svg"],
  // Delete what an earlier build wrote that this one didn't (a deleted post's page).
  leaveNoTrace: true,
  // Highlight code while building; the layout links /highlight.css.
  markdown: { highlight: true },

  // What a post's front matter needs. Without `date`, a post would take its file's time and go to
  // the top of the home page, so the build stops and names the file. If you date posts in their
  // file names (2026-03-14-snacks.md), write `date: "date?"`.
  schemas: {
    posts: { fields: { title: "string", date: "date", description: "string?" } },
  },

  // Functions templates can call: {{ post.date | readableDate }}
  filters: {
    readableDate,
    // A post's date, and the day it last changed when that's later: {{ postDates(page, tags) }}
    // gives "January 8, 2026 (updated March 2, 2026)", or nothing on a page that isn't a post.
    postDates: (page, tags) => {
      if (!Array.isArray(tags) || !tags.includes("posts")) return "";
      const posted = readableDate(page.date);
      const changed = page.updated && page.updated > page.date ? readableDate(page.updated) : posted;
      return changed === posted ? posted : `${posted} (updated ${changed})`;
    },
    // A post's own tags, without the `posts` tag every post has: {{ ownTags(tags) }}
    ownTags: (tags) => (Array.isArray(tags) ? tags : []).filter((name) => name !== "posts"),
  },

  collections: {
    // Newest posts first, for the home page and the feed.
    newestPosts: (pages) => [...pages.byTag("posts")].reverse(),
    // Each tag on a post, in order, with its posts newest first: src/tags.jinja lists them, and
    // src/tag.jinja makes a page for each one.
    tagList: (pages) => {
      const tags = new Map();
      for (const post of [...pages.byTag("posts")].reverse()) {
        for (const name of post.data.tags) if (name !== "posts") tags.set(name, [...(tags.get(name) ?? []), post]);
      }
      // Sorted ignoring case, so `JavaScript` comes after `css`; without localeCompare, whose
      // order can change between Node releases.
      const byName = (/** @type {string} */ a, /** @type {string} */ b) => {
        const [x, y] = [a.toLowerCase(), b.toLowerCase()];
        return x < y ? -1 : x > y ? 1 : a < b ? -1 : a > b ? 1 : 0;
      };
      return [...tags.keys()].sort(byName).map((name) => ({ name, posts: tags.get(name) }));
    },
  },

  plugins: [
    // Every <img> becomes a responsive <picture>: AVIF, the smallest, for the browsers that
    // take it, then WebP, then the picture's own format.
    imagePlugin({ formats: ["avif", "webp", "auto"], widths: [400, 800, 1200] }),
    // The feed, /feed.xml: the newest posts in Atom, each with its content and pictures.
    feedPlugin({ url }),
    // Old addresses that still lead somewhere: a post lists its own in `aliases`.
    redirectsPlugin(),
    // Broken internal links fail a production build.
    linksPlugin(),
    // What crawlers and agents read: sitemap.xml, robots.txt, and llms.txt with a
    // Markdown copy of each page. `ssqch patrol` checks them after a build.
    sitemapPlugin({ url }),
    // `false` keeps that kind of AI crawler out: training (collecting pages to train
    // models), search (AI search answers) or fetch (a page a person asked about).
    robotsPlugin({ ai: { training: true, search: true, fetch: true } }),
    llmsPlugin({ url }),
    env === "production" && minifyPlugin(),
  ],
}));
