import fs from "node:fs";
import { defineConfig } from "ssqch";
import { elementsPlugin } from "ssqch/elements";
import { linksPlugin } from "ssqch/links";
import { sitemapPlugin } from "ssqch/sitemap";

export default defineConfig( {
	dirs: { input: "src", output: "dist" },
	templateFormats: [ "ejs", "md" ],
	markdownEngine: "ejs",

	// Check each campground before building its page. The slug becomes its URL.
	schemas: {
		campgrounds: {
			data: "campgrounds",
			key: "slug",
			unknown: "error",
			fields: {
				slug: "string",
				name: "string",
				region: "string",
				sites: "integer",
				season: "string",
				reservable: "boolean",
				amenities: "string[]",
				trail: "string",
				description: "string"
			}
		}
	},

	// Search: with SEARCH=1, Pagefind (https://pagefind.app) indexes the built
	// campground pages into /pagefind/. It's its own program; npx fetches it, at a
	// pinned version so every build gets the same one.
	// The last index first: Pagefind names its files by their contents, so they'd pile up.
	afterBuild: process.env.SEARCH ? [ ({ dirs }) => fs.rmSync(`${dirs.output}pagefind`, { recursive: true, force: true }), { run: "npx -y pagefind@1.6.0 --site $SSQCH_OUTPUT" } ] : [],

	plugins: [
		// src/elements/campground-filter.js loads on the page with a <campground-filter>: the home page.
		elementsPlugin(),
		sitemapPlugin( { url: "https://sitesquatch.dev" } ),
		// The search files only exist with SEARCH=1.
		linksPlugin( { ignore: [ "/pagefind/" ] } )
	]
} );
