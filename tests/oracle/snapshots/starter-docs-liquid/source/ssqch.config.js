// A documentation site. `ssqch serve` serves it with live reload, and
// `ssqch build` builds it into dist/. ssqch.d.ts gives your editor the types.
import fs from "node:fs";
import { defineConfig, readData } from "ssqch";
import { linksPlugin } from "ssqch/links";
import { llmsPlugin } from "ssqch/llms";
import { minifyPlugin } from "ssqch/minify";
import { robotsPlugin } from "ssqch/robots";
import { sitemapPlugin } from "ssqch/sitemap";

// The site's address, from src/_data/site.json: put yours there.
const { url } = readData("src/_data/site.json");

// The sidebar, src/_data/nav.yml. llms.txt follows it too: a section for each of its groups, with
// their pages in its order, so an agent reads the docs in the order a person would. A page that
// isn't in it comes after them, in a section named for its folder.
/** @type {Array<{ title: string, pages: Array<{ title: string, url: string }> }>} */
const nav = readData("src/_data/nav.yml");
const navPages = nav.flatMap((group) => group.pages.map((page) => ({ url: page.url, section: group.title })));
/** @param {{ url: string }} page */
const navIndex = (page) => {
  const i = navPages.findIndex((item) => item.url === page.url);
  return i === -1 ? navPages.length : i;
};

// Collection-dependent pages can cause an early collection pass. Say each warning once per build.
/** @type {Set<string>} */
const sidebarWarnings = new Set();
/** @param {string} message */
function warnSidebar(message) {
  if (sidebarWarnings.has(message)) return;
  sidebarWarnings.add(message);
  console.warn(`warn: src/_data/nav.yml: ${message}`);
}

// Search is Pagefind (https://pagefind.app), which indexes the built pages:
// on every production build (ssqch build, and so npm run build and a host's
// build), pinned, so every build gets the same one. It's a program of its own
// that npx fetches the first time, so SEARCH=0 ssqch build skips it (offline;
// in PowerShell, $env:SEARCH=0; ssqch build).
// ssqch serve builds without it: to try it, ssqch build, then ssqch serve --built.
// To check it from a script: ssqch docs "Checking search from a script".
/** @param {string} env */
const searching = (env) => env === "production" && process.env.SEARCH !== "0";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export default defineConfig(({ env }) => ({
  dirs: { input: "src", output: "dist" },
  // Delete what an earlier build wrote that this one didn't (a deleted page and its Markdown
  // copy), so a page you remove isn't deployed. Pagefind's files are its own: the hook below
  // empties them.
  leaveNoTrace: true,
  // page.lastModified, which each page shows as "Last updated": when its file last changed in a
  // commit (in CI, check out the whole history: `fetch-depth: 0`). Before the first commit,
  // the file's time.
  lastModified: "git",
  // page.date for a page with no date of its own: its file's first commit, which is the same in
  // every clone (a checkout writes every file at once, so the file's time isn't). Outside a git
  // repository, or before a file's first commit, it's the file's time, which a copy of the folder
  // changes: `git init` and a first commit settle it.
  dateFallback: "git",
  // The site's own JavaScript runs in UTC, so a laptop and CI build the same dates.
  timeZone: "UTC",
  // Printing a name that isn't defined (a misspelled page.titel) is an error with the file and
  // line, not an empty spot on the page. Checking it first (an if, or a default) still works.
  strict: true,
  templateFormats: ["liquid", "md"],
  markdownEngine: "liquid",
  passthrough: ["src/assets"],

  // For a site served under a path, like https://you.github.io/repo/:
  // base: "/repo/",

  // Highlight code while building; pages link /highlight.css.
  markdown: { highlight: true },

  beforeBuild: () => sidebarWarnings.clear(),
  collections: {
    checkSidebar: (pages) => {
      const listed = new Set();
      for (const { url } of navPages) {
        if (listed.has(url)) warnSidebar(`sidebar lists ${url} more than once. Keep one entry.`);
        listed.add(url);
      }
      for (const { url, inputPath, data } of pages.byGlob("src/docs/**/*")) {
        if (url && data.draft !== true && data.sidebar !== false && !listed.has(url)) {
          warnSidebar(`${inputPath.replace(/^\.\//, "")} (${url}) is missing from the sidebar. Add its URL or set sidebar: false in the page's front matter.`);
        }
      }
    },
  },

  // Every page in src/docs/ needs a title with words in it: "string" alone takes
  // title: "", which builds a page with an empty heading. A page can have a date
  // (2026-11-22), checked as one. A misspelled front matter key is a warning.
  schemas: {
    docs: {
      files: "docs/**/*.md",
      fields: { title: (title) => (typeof title === "string" && title.trim() !== "") || "needs some text", description: "string?", date: "date?", sidebar: "boolean?" },
      unknown: "warn",
    },
  },

  // Functions templates can call: the "Last updated" date at the foot of each page.
  filters: {
    // A date as people write it: January 1, 2026. In the site's timeZone, where a date written
    // without a time is that day, and spelled out here rather than with toLocaleDateString,
    // whose answers can change between Node releases. Jinja's dateformat("%B %-d, %Y") writes
    // the same, in UTC and in Jinja only; this works in every template language.
    readableDate: (/** @type {Date | string | number} */ value) => {
      const date = value instanceof Date ? value : new Date(value);
      return `${MONTHS[date.getMonth()]} ${date.getDate()}, ${date.getFullYear()}`;
    },
    // The day, as <time datetime> takes it: 2026-01-01.
    isoDay: (/** @type {Date | string | number} */ value) => {
      const date = value instanceof Date ? value : new Date(value);
      return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
    },
  },

  data: { search: searching(env) },
  // Pagefind names its files by their contents, so the last index is emptied first: its old
  // files would stay in the output folder beside the new ones.
  afterBuild: searching(env) ? [({ dirs }) => fs.rmSync(`${dirs.output}pagefind`, { recursive: true, force: true }), { run: "npx -y pagefind@1.6.0 --site $SSQCH_OUTPUT" }] : [],

  plugins: [
    // Broken internal links (and anchors) fail a production build.
    linksPlugin({ ignore: ["/pagefind/"] }),
    // What crawlers and agents read: sitemap.xml, robots.txt, and llms.txt with a
    // Markdown copy of each page (each page links its copy). `ssqch patrol` checks them.
    sitemapPlugin({ url }),
    // `false` keeps that kind of AI crawler out: training (collecting pages to train
    // models), search (AI search answers) or fetch (a page a person asked about).
    robotsPlugin({ ai: { training: true, search: true, fetch: true } }),
    llmsPlugin({ url, section: (page) => navPages[navIndex(page)]?.section, sort: (a, b) => navIndex(a) - navIndex(b) }),
    env === "production" && minifyPlugin(),
  ],
}));
