import { defineConfig } from "ssqch";
import { linksPlugin } from "ssqch/links";
import { sitemapPlugin } from "ssqch/sitemap";

import languages from "./src/_data/languages.json";
import en from "./src/_data/strings/en.json";
import es from "./src/_data/strings/es.json";

const strings = { en, es };
const fallback = languages.find( l => l.default ).code;

// Fallback pagination runs before page.translations is ready. Index the originals by
// translationKey, or by the site's own key for a page still waiting for its first translation.
let translations = new Map();

function group( pages ) {
	translations = new Map();
	for ( const page of pages ) {
		const { lang } = page.data;
		const key = page.data.translationKey ?? page.data.key;
		if ( key && lang ) translations.set( key, { ...translations.get( key ), [ lang ]: page } );
	}
}

// A page that isn't translated yet is written in the default language at the other language's
// address (/es/snacks/), so every language has every page and no link in it breaks.
function fallbackUrl( original, code ) {
	return original.url.replace( `/${ fallback }/`, `/${ code }/` );
}

function untranslated() {
	const out = [];
	for ( const [ key, pages ] of translations ) {
		const original = pages[ fallback ];
		if ( !original ) continue;
		for ( const { code } of languages ) {
			if ( !pages[ code ] ) out.push( { key, lang: code, url: fallbackUrl( original, code ), page: original } );
		}
	}
	return out;
}

export default defineConfig( {
	dirs: { input: "src", output: "dist" },
	templateFormats: [ "jinja", "md" ],
	locales: languages.map( ( { code } ) => code ),

	collections: {
		// Runs before the fallback pages are paginated over it, so the map is ready for them.
		untranslated: pages => {
			group( pages.byGlob( "src/*/*.md" ) );
			return untranslated();
		}
	},

	filters: {
		// A string in the page's language, or the default language's when it has none yet:
		// `{{ "nav.trails" | t(lang) }}`.
		t( name, lang ) {
			const find = table => name.split( "." ).reduce( ( at, part ) => at?.[ part ], table );
			return find( strings[ lang ] ) ?? find( strings[ fallback ] ) ?? name;
		},

		// The switcher gets page.translations. The header also needs links to other pages.
		versions( key, group = [] ) {
			const pages = translations.get( key ) ?? {};
			return languages.flatMap( ( { code, name } ) => {
				const version = group.find( v => v.lang === code ) ?? pages[ code ];
				if ( version ) return [ { lang: code, name, url: version.url } ];
				const original = pages[ fallback ];
				return original ? [ { lang: code, name, url: fallbackUrl( original, code ) } ] : [];
			} );
		}
	},

	plugins: [
		sitemapPlugin( {
			url: "https://sitesquatch.dev",
			// The same translations as the pages' hreflang links: real ones only.
			alternates: page => {
				const pages = translations.get( page.data.translationKey );
				// A fallback page (its URL isn't its language's translation) has none: it's a copy.
				if ( !pages || pages[ page.data.lang ]?.url !== page.url ) return undefined;
				if ( Object.keys( pages ).length < 2 ) return undefined;
				return [
					...languages.filter( l => pages[ l.code ] ).map( l => ( { hreflang: l.code, href: pages[ l.code ].url } ) ),
					{ hreflang: "x-default", href: pages[ fallback ].url }
				];
			}
		} ),
		linksPlugin()
	]
} );
