// `ssqch/vue`: Vue components in a site's pages, rendered at build time. `<ApiIndex />` in a page
// whose `<script setup>` imports `ApiIndex.vue` (VitePress's way), or a component the config names,
// becomes the HTML Vue's server renderer writes for it; with `hydrate`, it runs in the browser
// too, as an island. The vuejs.org move did this with 241 lines of its own (a Vite build of the
// components, a renderer, a stylesheet) and 867 ms per dev rebuild.
//
// The site's Vite, @vitejs/plugin-vue and Vue do the work, from its own `node_modules`: ssqch
// doesn't bundle them. Before each build, the components the pages use are built into one module
// for the server (and, with `hydrate`, one for the browser), in `.cache/ssqch/vue/`; while
// serving, that's skipped when the change was only to pages. A tag renders in the components
// step (`_includes/components/` comes first), as a marker the build fills in once Vue answers.
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { BUILTINS } from "../config.ts";
import type { Config, GeneratedFile } from "../config.ts";
import { escapeHtml, headings } from "../content.ts";
import { BuildError, bail, warn, warning } from "../diagnostics.ts";
import { isInside, shown as shownPath } from "../paths.ts";
import { startReading } from "../plugin-files.ts";
import { Options } from "./options.ts";
import { isOutput } from "../dirs.ts";
import { unreadMarkdown, useVitepressMarkdown, vitepressConfigFile, vitepressFolderOf } from "./vitepress-config.ts";
import { debugString } from "./plugin-util.ts";
import { parseFrontMatter, readText, shownAsUtc } from "../data.ts";
import { highlightCss } from "../engines/markdown.ts";
import { codeColors, headHtml, iconStyles, literal, localeOf, mergeHead, pageHead, sectionsOf, siteData, standIn, themeComponent } from "./vitepress-client.ts";
import type { HeadTag, Section } from "./vitepress-client.ts";

/** A value in an error: a string as Rust's `{:?}` writes it, anything else as JSON. */
const shown = (v: unknown) => (typeof v === "string" ? debugString(v) : JSON.stringify(v) ?? String(v));

export function vuePlugin(options: Record<string, unknown> = {}) {
	return { name: "ssqch/vue", builtin: "ssqch/vue", options };
}

/**
 * What a page's `<script setup>` imports: `.vue` components by name (`{ ApiIndex: "./ApiIndex.vue" }`)
 * and VitePress data loaders by the name the page gives their `data` (`{ data: "./errors.data" }`).
 * Code fences aren't read.
 */
export function setupImports(markdown: string): { components: Record<string, string>; loaders: Record<string, string> } {
	const out: Record<string, string> = {};
	const loaders: Record<string, string> = {};
	let fence: string | undefined;
	const lines = markdown.split("\n");
	for (let i = 0; i < lines.length; i++) {
		const m = /^\s*(`{3,}|~{3,})/.exec(lines[i]);
		if (fence !== undefined) { if (m && m[1][0] === fence[0] && lines[i].trim() === m[1]) fence = undefined; continue; }
		if (m) { fence = m[1]; continue; }
		if (!/^<script\b[^>]*\bsetup\b/.test(lines[i])) continue;
		const start = i;
		while (i < lines.length && !lines[i].includes("</script>")) i++;
		const code = lines.slice(start, i + 1).join("\n");
		for (const imp of code.matchAll(/import\s+([A-Z]\w*)\s+from\s+['"]([^'"]+\.vue)['"]/g)) out[imp[1]] = imp[2];
		for (const imp of code.matchAll(/import\s*\{\s*data(?:\s+as\s+(\w+))?\s*\}\s*from\s+['"]([^'"]+\.data(?:\.[cm]?[jt]s)?)['"]/g)) loaders[imp[1] ?? "data"] = imp[2];
	}
	return { components: out, loaders };
}

/** A dynamic route's params from its URL: `partners/[partnerId].md` written as `/partners/vehikl.html` is `{ partnerId: "vehikl" }`. */
export function routeParams(relativePath: string, url: string): Record<string, string> {
	const names = [...relativePath.matchAll(/\[(\w+)\]/g)].map((m) => m[1]);
	if (!names.length) return {};
	const pattern = new RegExp(`^/${relativePath.replace(/\.md$/, "").replace(/[.+^$()|{}\\]/g, "\\$&").replace(/\[\w+\]/g, "([^/]+?)")}(?:\\.html|/)?$`);
	const m = pattern.exec(url);
	return m ? Object.fromEntries(names.map((n, i) => [n, decodeURIComponent(m[i + 1])])) : {};
}

/** A package's ES module entry, from the site's `node_modules` (the folder and its parents): its `exports`' `import`, or `module`, or `main`. */
export function packageEntry(root: string, name: string, subpath = "."): string | undefined {
	for (let dir = root; ; dir = path.dirname(dir)) {
		const pkgDir = path.join(dir, "node_modules", ...name.split("/"));
		const file = path.join(pkgDir, "package.json");
		if (fs.existsSync(file)) {
			const pkg = JSON.parse(fs.readFileSync(file, "utf8")) as { exports?: unknown; module?: string; main?: string };
			const pick = (e: unknown): string | undefined => {
				if (typeof e === "string") return e;
				if (e === null || typeof e !== "object" || Array.isArray(e)) return undefined;
				const o = e as Record<string, unknown>;
				for (const key of ["import", "node", "default"]) if (key in o) { const p = pick(o[key]); if (p) return p; }
				return undefined;
			};
			const exp = pkg.exports;
			const entry = exp !== undefined ? pick(typeof exp === "object" && exp !== null && !Array.isArray(exp) && Object.keys(exp).some((k) => k.startsWith(".")) ? (exp as Record<string, unknown>)[subpath] : subpath === "." ? exp : undefined) : subpath === "." ? (pkg.module ?? pkg.main ?? "index.js") : undefined;
			return entry === undefined ? undefined : path.join(pkgDir, entry);
		}
		if (path.dirname(dir) === dir) return undefined;
	}
}

/**
 * A package from the site, or else from VitePress's own folder: pnpm keeps vite and
 * @vitejs/plugin-vue beside vitepress, not in the site's `node_modules` (the vuejs.org rerun).
 */
export function sitePackage(root: string, name: string): string | undefined {
	const found = packageEntry(root, name);
	if (found !== undefined) return found;
	const vitepress = path.join(root, "node_modules", "vitepress");
	if (!fs.existsSync(vitepress)) return undefined;
	return packageEntry(fs.realpathSync(vitepress), name);
}

/** One of VitePress's own packages, which pnpm keeps beside it. */
function fromVitepressFolder(root: string, name: string): string | undefined {
	const vitepress = path.dirname(packageEntry(root, "vitepress", "./theme") ?? path.join(root, "node_modules", "vitepress", "x"));
	return packageEntry(fs.existsSync(vitepress) ? fs.realpathSync(vitepress) : vitepress, name) ?? packageEntry(root, name);
}

/** Simple Icons, which VitePress installs. Without it (an older VitePress), the theme's links get their icons as they did there. */
function simpleIcons(root: string): Parameters<typeof iconStyles>[1] {
	const vitepress = packageEntry(root, "vitepress", "./theme");
	for (let dir = vitepress ? path.dirname(fs.realpathSync(vitepress)) : root; ; dir = path.dirname(dir)) {
		const file = path.join(dir, "node_modules", "@iconify-json", "simple-icons", "icons.json");
		if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, "utf8"));
		if (path.dirname(dir) === dir) return { icons: {} };
	}
}

async function fromSite(root: string, name: string): Promise<Record<string, any>> {
	const entry = sitePackage(root, name);
	if (entry === undefined) {
		const pm = fs.existsSync(path.join(root, "pnpm-lock.yaml")) ? "pnpm add -D" : fs.existsSync(path.join(root, "yarn.lock")) ? "yarn add -D" : "npm install -D";
		bail(`vuePlugin() needs ${name} in the site's packages, as a VitePress site has it: \`${pm} vite @vitejs/plugin-vue vue\``);
	}
	return import(pathToFileURL(entry!).href);
}

/** What the default theme imports, built in with it: pnpm keeps them beside vitepress, where a module in `.cache/` doesn't find them. */
const THEME_PACKAGES = [/^@vueuse\//, /^@docsearch\//, "mark.js", "minisearch", "focus-trap", "tabbable"];

const HYDRATE = ["load", "idle", "visible"] as const;
const MARK = (n: number) => `\uE050${n}\uE051`;
const MARKS = /\uE050(\d+)\uE051/g;
/** The page's `lang` and `dir`, from `<VitePressHead>` to the `<html>` tag. */
const HEAD_LANG = /\uE052([^\uE053]*)\uE053([^\uE052]*)\uE052/g;

BUILTINS.set("ssqch/vue", (config: Config, given) => {
	// `vitepress: true` (0.12) is fromVitepress()'s now.
	if (given !== null && typeof given === "object" && Object.hasOwn(given, "vitepress")) bail("`vitepress` is fromVitepress() from \"ssqch/from-vitepress\" now: add it to plugins, and vuePlugin() gives the components VitePress's `useData()`, `@theme/` and data loaders (`ssqch docs fromVitepress`)");
	const o = new Options(given, ["components", "root", "hydrate", "css", "vite", "theme"]);
	const theme = o.bool("theme") ?? false;
	const globals = o.get("components") ?? {};
	if (typeof globals !== "object" || globals === null || Array.isArray(globals)) bail(`components must be an object of { Name: "path/to/Name.vue" }, the ones the site registers for every page (VitePress's \`app.component()\`) (got ${shown(globals)})`);
	for (const [name, file] of Object.entries(globals)) if (!/^[A-Z]\w*$/.test(name) || typeof file !== "string") bail(`components: ${debugString(name)} must be a PascalCase name with a .vue file's path, like { Badge: ".vitepress/theme/Badge.vue" }`);
	const hydrateGiven = o.get("hydrate");
	if (hydrateGiven !== undefined && hydrateGiven !== false && !(HYDRATE as readonly unknown[]).includes(hydrateGiven)) bail(`hydrate must be false, "load", "idle" or "visible" (got ${shown(hydrateGiven)})`);
	const hydrate = hydrateGiven === undefined || hydrateGiven === false ? false : (hydrateGiven as typeof HYDRATE[number]);
	const cssGiven = o.get("css");
	if (cssGiven !== undefined && typeof cssGiven !== "boolean" && !(typeof cssGiven === "string" && cssGiven.startsWith("/") && cssGiven.endsWith(".css"))) bail(`css must be a path like "/assets/vue.css", or false (got ${shown(cssGiven)})`);
	const cssPath = cssGiven === false ? undefined : typeof cssGiven === "string" ? cssGiven : "/assets/vue.css";
	const extra = o.get("vite") ?? {};
	if (typeof extra !== "object" || extra === null) bail(`vite must be Vite's options to add, like { resolve: { alias: { "@theme": "./.vitepress/theme" } } } (got ${shown(extra)})`);
	const rootGiven = o.string("root");
	// A VitePress site's components import `useData()` and the like from "vitepress", which only work
	// inside VitePress's app: they get a stand-in with the page's front matter, its route and the
	// site's `themeConfig`, `@theme/` is its theme's folder, and `./x.data` imports run its data
	// loaders. On with fromVitepress() (ssqch/from-vitepress), which can be listed before or after.
	const vitepressFolder = vitepressFolderOf(config.root);
	config.vitepressRead = true;

	const cache = path.join(config.root, ".cache", "ssqch", "vue");
	// `theme: true`: `<VitePressTheme>` in a layout is the site's theme around the page, and the default
	// theme's `<Badge>` is there for pages, as VitePress registers it.
	const themeFile = path.join(cache, "theme.js");
	const ownTheme = vitepressFolder && ["index.ts", "index.mts", "index.js", "index.mjs"].map((f) => path.join(vitepressFolder, "theme", f)).find((f) => fs.existsSync(f));
	const vitepressTheme = theme ? packageEntry(config.root, "vitepress", "./theme") : undefined;
	if (theme) {
		if (!vitepressTheme) bail("theme: true needs vitepress in the site's packages, where its theme is: keep it in `devDependencies`");
		const themed = globals as Record<string, string>;
		if (Object.hasOwn(themed, "VitePressTheme")) bail("components: VitePressTheme is `theme: true`'s: give yours another name");
		themed.VitePressTheme = themeFile;
		const badge = path.join(path.dirname(vitepressTheme!), "components", "VPBadge.vue");
		if (!Object.hasOwn(themed, "Badge") && fs.existsSync(badge)) themed.Badge = badge;
	}
	// What the theme's pages have for the reader's search, by URL, and the icons its links name.
	const searchable = new Map<string, { locale: string; sections: Section[] }>();
	const icons = new Set<string>();
	let site: Record<string, any> = {};
	// The VitePress config itself, for what `<VitePressHead>` reads: its `head` and the functions that change a page's.
	let asWritten: Record<string, any> = {};
	let lastUpdated = false;
	const localSearch = () => theme && hydrate !== false && site.themeConfig?.search?.provider === "local";
	const searchFile = (locale: string) => `assets/vue/search-${locale.replace(/\W+/g, "-")}.json`;
	config.replays.push((skipped, rendered) => { const now = new Set([...skipped, ...rendered]); for (const url of searchable.keys()) if (!now.has(url)) searchable.delete(url); });
	// A component the config names is from the project's root (or a package's, as written).
	const globalFile = (file: string) => {
		const at = path.resolve(config.root, file);
		return file.startsWith(".") || fs.existsSync(at) ? at : file;
	};
	// Per build: each page's components (by its file), the module that renders them, and the work in flight.
	let byPage = new Map<string, Record<string, string>>();
	// Each page's loaders, by the name its `<script setup>` gives their data, and what each `load()` answered.
	let pageLoaders = new Map<string, Record<string, string>>();
	const loaded = new Map<string, unknown>();
	let ids = new Map<string, number>();
	let render: ((id: number, props: Record<string, unknown>, content: string, page: Record<string, unknown>, icons: Set<string>) => Promise<string>) | undefined;
	let builtFrom = "";
	let inputs = new Set<string>();
	let pending: Array<Promise<string>> = [];
	let islands = false;

	/** A page's own front matter, read once a build. */
	const fronts = new Map<string, Record<string, unknown>>();
	const ownFrontMatter = (file: string) => {
		let front = fronts.get(file);
		if (!front) {
			try { front = parseFrontMatter(readText(path.resolve(config.root, file))).data; } catch { front = {}; }
			fronts.set(file, front);
		}
		return front;
	};

	/** The `.md` files under the input folder, and each one's components. */
	const scan = () => {
		const pages = new Map<string, Record<string, string>>();
		const walk = (dir: string) => {
			for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
				if (e.name.startsWith(".") || e.name === "node_modules" || e.name === "_site") continue;
				const full = path.join(dir, e.name);
				if (e.isDirectory()) { if (!isOutput(config, full)) walk(full); continue; }
				if (!/\.md$/i.test(e.name)) continue;
				const found = setupImports(fs.readFileSync(full, "utf8"));
				const files: Record<string, string> = {};
				for (const [name, spec] of Object.entries(found.components)) files[name] = spec.startsWith(".") ? path.resolve(path.dirname(full), spec) : spec;
				if (Object.keys(files).length) pages.set(path.resolve(full), files);
				const data: Record<string, string> = {};
				for (const [local, spec] of Object.entries(found.loaders)) {
					const at = path.resolve(path.dirname(full), spec);
					const file = [at, `${at}.ts`, `${at}.js`, `${at}.mts`, `${at}.mjs`].find((f) => /\.data\.[cm]?[jt]s$/.test(f) && fs.existsSync(f));
					if (file) data[local] = file;
				}
				if (Object.keys(data).length) pageLoaders.set(path.resolve(full), data);
			}
		};
		walk(path.resolve(config.root, config.input));
		return pages;
	};

	config.beforeBuild.push({ label: "", fn: async (event) => {
		// Vue picks its development or production build from NODE_ENV when it loads: ssqch's env,
		// unless it's set (without it, a production build wrote Vue's `<!--v-if-->` on every page).
		process.env.NODE_ENV ??= config.env === "production" ? "production" : "development";
		pending = [];
		islands = false;
		fronts.clear();
		const changed = Array.isArray(event.changed) ? (event.changed as string[]) : undefined;
		pageLoaders = new Map();
		byPage = scan();
		const all = new Set<string>([...Object.values(globals as Record<string, string>).map(globalFile), ...[...byPage.values()].flatMap((m) => Object.values(m))]);
		const files = [...all].sort();
		ids = new Map(files.map((f, i) => [f, i]));
		const key = JSON.stringify([files, hydrate, rootGiven, cssPath]);
		// While serving, a change only to pages (Markdown, data) keeps the last build of the components.
		const codeChanged = changed === undefined || changed.some((f) => /\.(?:vue|[cm]?[jt]sx?|css|scss)$/.test(f) || inputs.has(path.resolve(config.root, f)));
		// What Vite reads for them, wherever it is (a theme in `.vitepress/`): an edit to one rebuilds.
		const read = startReading(config, "ssqch/vue");
		if ((render || !files.length) && key === builtFrom && !codeChanged) { for (const f of inputs) read.add(f); return; }
		// A build that fails still watches what the last one read, so the edit that fixes it is seen.
		const readBefore = inputs;
		for (const f of readBefore) read.add(f);
		inputs = new Set();
		// Nothing to render with until the new build works: a failed one isn't kept for the next.
		render = undefined;
		builtFrom = "";
		const reads = (id: string) => {
			const file = id.split("?")[0];
			if (!path.isAbsolute(file) || /[\\/](?:node_modules|\.cache)[\\/]/.test(file) || inputs.has(file) || !fs.existsSync(file)) return;
			inputs.add(file);
			read.add(file);
		};
		// `__dirname` and `__filename` in the site's own modules (loaders, helpers), as VitePress gives them when it bundles them.
		const dirname = {
			name: "ssqch:dirname",
			transform(code: string, id: string) {
				if (!/\.[cm]?[jt]sx?$/.test(id.split("?")[0]) || id.includes("node_modules") || !/\b__(?:dirname|filename)\b/.test(code)) return null;
				const file = id.split("?")[0];
				return code.replace(/\b__dirname\b/g, JSON.stringify(path.dirname(file))).replace(/\b__filename\b/g, JSON.stringify(file));
			},
		};
		/** The site's `.vitepress/config`, as VitePress reads it, with its Markdown settings put to use. */
		const vitepressConfig = async (vite: any): Promise<Record<string, any>> => {
			let siteConfig: Record<string, any> = {};
			const file = vitepressFolder && vitepressConfigFile(vitepressFolder);
			if (file) {
				const reader = await vite.createServer({ root: config.root, configFile: false, plugins: [dirname], logLevel: "silent", server: { middlewareMode: true, hmr: false, watch: null }, appType: "custom", optimizeDeps: { noDiscovery: true, include: [] } });
				try {
					const given = (await reader.ssrLoadModule(file)).default;
					siteConfig = (typeof given === "function" ? await given({ command: "build", mode: config.env }) : given) ?? {};
				} catch (e) {
					// A config that only runs inside VitePress: the components get an empty one. A theme without its nav and sidebar would be a page that's silently wrong.
					const why = `${path.relative(config.root, file)} didn't load`, message = e instanceof Error ? e.message : String(e);
					if (theme) throw new BuildError(`vuePlugin(): ${why}, and the theme needs its \`themeConfig\`: ${message}`);
					const unread = unreadMarkdown(config, vitepressFolder);
					if (unread) warn(warning("vitepress-markdown", `vuePlugin(): ${why}, so ${unread}: ${message}`));
				} finally {
					reads(file);
					for (const id of reader.moduleGraph.idToModuleMap.keys()) reads(id);
					await reader.close();
				}
			}
			useVitepressMarkdown(config, siteConfig.markdown);
			return siteConfig;
		};
		if (!files.length) {
			// No components: the config is read only when its Markdown settings change the pages.
			const unread = config.vitepress ? unreadMarkdown(config, vitepressFolder) : undefined;
			if (unread) {
				// Such a site built without Vite before, so one that hasn't got it still does.
				let vite: unknown;
				try { vite = await fromSite(config.root, "vite"); } catch (e) { warn(warning("vitepress-markdown", `vuePlugin(): the VitePress config wasn't read, so ${unread}: ${e instanceof Error ? e.message : String(e)}`)); }
				if (vite) await vitepressConfig(vite);
			}
			builtFrom = key;
			return;
		}
		const [vite, vuePluginModule] = await Promise.all([fromSite(config.root, "vite"), fromSite(config.root, "@vitejs/plugin-vue")]);
		const vue = (vuePluginModule.default ?? vuePluginModule) as () => unknown;
		fs.rmSync(cache, { recursive: true, force: true });
		fs.mkdirSync(cache, { recursive: true });
		const vitepress = config.vitepress;
		if (theme && !vitepress) bail("theme: true needs fromVitepress() from \"ssqch/from-vitepress\" in plugins: it reads the pages as VitePress does");
		const shim = path.join(cache, "vitepress.js");
		const quiet = { logLevel: config.quiet ? "silent" : "warn" };
		const root = path.resolve(config.root, rootGiven ?? config.input);
		const watched = { name: "ssqch:read", moduleParsed: (info: { id: string }) => reads(info.id) };
		// A file in the site's `public/`, named from the site's root in a component (`<img src="/logo.svg">`):
		// its address, as with Vite's own `publicDir`. The file is the site's to copy.
		const publicDir = path.join(path.resolve(config.root, config.input), "public");
		const publicFiles = {
			name: "ssqch:public",
			enforce: "pre",
			resolveId(id: string) {
				const file = path.join(publicDir, id);
				return config.vitepress && id.startsWith("/") && isInside(publicDir, file) && fs.statSync(file, { throwIfNoEntry: false })?.isFile() ? `\0ssqch-public:${id}` : null;
			},
			load: (id: string, options?: { ssr?: boolean }) => (id.startsWith("\0ssqch-public:") ? `export default ${JSON.stringify((options?.ssr ? "" : config.base) + id.slice("\0ssqch-public:".length))};` : null),
		};
		const given = extra as { resolve?: { alias?: unknown } };
		// VitePress's own aliases: "vitepress" (the stand-in) and `@theme/` (its theme folder).
		const alias = [...(vitepress ? [{ find: /^vitepress$/, replacement: shim }, ...(vitepressTheme ? [{ find: /^vitepress\/theme$/, replacement: vitepressTheme }] : []), ...(vitepressFolder ? [{ find: /^@theme\//, replacement: `${path.join(vitepressFolder, "theme")}/` }] : [])] : []), ...(Array.isArray(given.resolve?.alias) ? given.resolve!.alias as unknown[] : Object.entries((given.resolve?.alias as Record<string, string> | undefined) ?? {}).map(([find, replacement]) => ({ find, replacement })))];
		// `publicDir: false`: the site's `public/` is the site's to copy (passthrough), not the components'.
		const base = { publicDir: false, ...(extra as Record<string, unknown>), root, configFile: false, resolve: { ...(given.resolve ?? {}), alias }, ssr: { noExternal: vitepress ? ["vitepress", ...(theme ? THEME_PACKAGES : [])] : [] }, plugins: [dirname, publicFiles, watched, vue(), ...((extra as { plugins?: unknown[] }).plugins ?? [])], define: { __VUE_OPTIONS_API__: true, __VUE_PROD_DEVTOOLS__: false, __VUE_PROD_HYDRATION_MISMATCH_DETAILS__: false, ...((extra as { define?: object }).define ?? {}) } };
		// What the default theme reads from VitePress's own build: which search it has, and its index,
		// which the browser asks for when a reader first searches (the pages aren't rendered yet here).
		if (theme) {
			const search = () => site.themeConfig?.search?.provider;
			base.plugins.unshift({
				name: "ssqch:vitepress-theme",
				enforce: "pre",
				config: () => ({ define: { __VP_LOCAL_SEARCH__: String(search() === "local"), __ALGOLIA__: String(search() === "algolia" || Boolean(site.themeConfig?.algolia)), __CARBON__: String(Boolean(site.themeConfig?.carbonAds)), __ASSETS_DIR__: "\"assets\"" } }),
				resolveId: (id: string) => (id === "@localSearchIndex" || id === "@siteData" ? `\0${id}` : null),
				// Its fonts are its own files. It also has Google's, for an editor in the browser, which VitePress takes out.
				transform: (code: string, id: string) => (/[\\/]fonts\.css(?:\?|$)/.test(id) && code.includes("webfont-marker-begin") ? code.replace(/\/(?:\*|\/) *webfont-marker-begin *(?:\*\/)?[\s\S]*?webfont-marker-end *(?:\*\/)?/, "") : null),
				load(id: string) {
					if (id === "\0@siteData") return `import { siteDataRef } from ${JSON.stringify(shim)}; export default siteDataRef.value;`;
					if (id !== "\0@localSearchIndex") return null;
					const locales = ["root", ...Object.keys(site.locales ?? {}).filter((key) => key !== "root")];
					return `const load = (file) => async () => ({ default: await (await fetch(file)).text() });\nexport default ${literal(Object.fromEntries(locales.map((key) => [key, `${config.base.replace(/\/$/, "")}/${searchFile(key)}`])))};`.replace(/: ("[^"]*")(?=[,}])/g, ": load($1)");
				},
			} as unknown as never);
		}
		// VitePress's data loaders (`import { data } from "./api.data"`): each `load()` run once, through
		// Vite (they're TypeScript, and import what the site does), and its answer is the `data` export.
		loaded.clear();
		let runner: { ssrLoadModule(id: string): Promise<Record<string, any>>; close(): Promise<void> } | undefined;
		const runLoader = async (file: string) => {
			if (loaded.has(file)) return;
			runner ??= await vite.createServer({ ...base, logLevel: "silent", server: { middlewareMode: true, hmr: false, watch: null }, appType: "custom", optimizeDeps: { noDiscovery: true, include: [] } });
			let mod: Record<string, any>;
			try { mod = await runner!.ssrLoadModule(file); } catch (e) { throw new BuildError(`vuePlugin(): the data loader ${path.relative(config.root, file)} didn't load: ${e instanceof Error ? e.message : String(e)}`); }
			const loader = mod.default;
			if (!loader || typeof loader.load !== "function") throw new BuildError(`vuePlugin(): ${path.relative(config.root, file)} is imported as a data loader, but its default export has no \`load()\` (VitePress's \`export default { load() { ... } }\`)`);
			loaded.set(file, await loader.load());
		};
		const loaders = {
			name: "ssqch:vitepress-loaders",
			enforce: "pre",
			async resolveId(source: string, importer: string | undefined) {
				if (!importer || !/\.data(?:\.[cm]?[jt]s)?$/.test(source) || importer.startsWith("\0")) return null;
				const base = source.startsWith(".") ? path.resolve(path.dirname(importer.split("?")[0]), source) : undefined;
				if (base === undefined) return null;
				const file = [base, `${base}.ts`, `${base}.js`, `${base}.mts`, `${base}.mjs`].find((f) => /\.data\.[cm]?[jt]s$/.test(f) && fs.existsSync(f));
				return file === undefined ? null : `\0ssqch-loader:${file}`;
			},
			async load(id: string) {
				if (!id.startsWith("\0ssqch-loader:")) return null;
				const file = id.slice("\0ssqch-loader:".length);
				await runLoader(file);
				return `export const data = ${JSON.stringify(loaded.get(file))};`;
			},
		};
		// The stand-in for "vitepress", with the site's config (its `themeConfig`) as VitePress read it.
		if (vitepress) {
			const siteConfig = await vitepressConfig(vite);
			// The theme writes links to pages as `cleanUrls` says, and here `urls` decides where the pages are.
			site = { ...siteData(siteConfig, config.base || "/"), cleanUrls: config.urls !== "html" };
			lastUpdated = Boolean(siteConfig.lastUpdated);
			asWritten = siteConfig;
			fs.writeFileSync(shim, standIn(site, config.base.replace(/\/$/, ""), config.urls === "html" ? ".html" : "/"));
			if (theme) {
				const composables = ["copyCode.js", "codeGroups.js"].map((f) => path.join(path.dirname(vitepressTheme!), "..", "app", "composables", f)).filter((f) => fs.existsSync(f));
				fs.writeFileSync(themeFile, themeComponent(shim, ownTheme ?? "vitepress/theme", composables));
			}
		}
		// What the server renders is HTML, and the build adds `base` to its URLs. A stylesheet's need it here.
		const renderBuiltUrl = (name: string, { hostType }: { hostType: string }) => (hostType === "js" ? `/${name}` : undefined);
		const imports = files.map((f, i) => `import C${i} from ${JSON.stringify(f)};`).join("\n");
		const server = path.join(cache, "server.js");
		fs.writeFileSync(server, [
			`import { createSSRApp, h, createStaticVNode } from "vue";`,
			`import { renderToString } from "vue/server-renderer";`,
			...(vitepress ? [`import { current } from ${JSON.stringify(shim)};`] : []),
			imports,
			...(theme ? [`import { prepare } from ${JSON.stringify(themeFile)};`] : []),
			`const components = [${files.map((_, i) => `C${i}`).join(", ")}];`,
			// One at a time: what \`useData()\` answers is the page being rendered, and a component can wait.
			`let last = Promise.resolve();`,
			`export const render = (...args) => (last = last.catch(() => {}).then(() => renderOne(...args)));`,
			`async function renderOne(id, props, content, page, icons) {`,
			...(vitepress ? [`  current.page.value = page; current.frontmatter.value = page.frontmatter; current.params.value = page.params;`] : []),
			// What's between the tags is the default slot, as the page's HTML.
			`  const app = createSSRApp({ render: () => h(components[id], props, content ? { default: () => createStaticVNode(content, 1) } : undefined) });`,
			// VitePress's <ClientOnly> renders nothing on the server.
			theme
				? `  if (id === ${ids.get(themeFile)}) await prepare(app, page, \`<div>\${content}</div>\`); else app.component("ClientOnly", { setup: () => () => null });`
				: `  app.component("ClientOnly", { setup: () => () => null });`,
			// The default theme's social links name their icons here.
			`  return renderToString(app, { vpSocialIcons: icons });`,
			`}`,
			"",
		].join("\n"));
		try {
			await vite.build({ ...base, plugins: [...(vitepress ? [loaders] : []), ...base.plugins], ...quiet, base: config.base || "/", experimental: { renderBuiltUrl }, build: { ssr: server, outDir: path.join(cache, "ssr"), emptyOutDir: true, minify: false, cssCodeSplit: false, ssrEmitAssets: true, rollupOptions: { output: { entryFileNames: "server.mjs" } } } });
		} catch (e) { throw e instanceof BuildError ? e : new BuildError(`vuePlugin(): Vite couldn't build the components for the server: ${e instanceof Error ? e.message : String(e)}`); }
		// The loaders pages import for their own bindings (`:errors="data.runtime"`).
		for (const file of new Set([...pageLoaders.values()].flatMap((m) => Object.values(m)))) await runLoader(file);
		await runner?.close();
		const mod = await import(`${pathToFileURL(path.join(cache, "ssr", "server.mjs")).href}?${Date.now()}`);
		render = mod.render;
		// The browser's: each component its own chunk, loaded where a page has it.
		if (hydrate) {
			const client = path.join(cache, "client.js");
			fs.writeFileSync(client, [
				`import { createSSRApp, h } from "vue";`,
				`const load = [${files.map((f) => `() => import(${JSON.stringify(f)})`).join(", ")}];`,
				theme
					? `const start = async (el) => { const m = await load[Number(el.dataset.component)](); const app = createSSRApp({ render: () => h(m.default, JSON.parse(el.dataset.props || "{}")) }); await m.prepare?.(app, JSON.parse(el.dataset.page || "{}"), el.querySelector("[data-vitepress-content]")?.innerHTML); app.mount(el); };`
					: `const start = (el) => load[Number(el.dataset.component)]().then((m) => { createSSRApp({ render: () => h(m.default, JSON.parse(el.dataset.props || "{}")) }).mount(el); });`,
				`for (const el of document.querySelectorAll("ssqch-vue")) {`,
				`  const when = el.dataset.hydrate;`,
				`  if (when === "visible" && "IntersectionObserver" in window) { const seen = new IntersectionObserver((entries) => { if (entries.some((e) => e.isIntersecting)) { seen.disconnect(); start(el); } }); seen.observe(el); }`,
				`  else if (when === "idle" && "requestIdleCallback" in window) requestIdleCallback(() => start(el));`,
				`  else start(el);`,
				`}`,
				"",
			].join("\n"));
			try {
				await vite.build({ ...base, plugins: [...(vitepress ? [loaders] : []), ...base.plugins], ...quiet, base: `${config.base.replace(/\/$/, "")}/assets/vue/`, build: { outDir: path.join(cache, "client"), emptyOutDir: true, manifest: false, cssCodeSplit: false, rollupOptions: { input: client, output: { entryFileNames: "islands.js", chunkFileNames: "[name]-[hash].js", assetFileNames: "[name]-[hash][extname]" } } } });
			} catch (e) { throw new BuildError(`vuePlugin(): Vite couldn't build the components for the browser: ${e instanceof Error ? e.message : String(e)}`); }
		}
		builtFrom = key;
	} });

	// A component's tag: started now, with its props read against the page's data, and filled in
	// when the page is written.
	config.componentRenderers.push((name, value, inputPath, data) => {
		if (!render) return undefined;
		// `<VitePressHead />`, `theme: true`'s other part, isn't Vue's to render: it's the config's `head` and the page's.
		const isHead = theme && name === "VitePressHead" && !Object.hasOwn(globals, name);
		const pageFile = byPage.get(path.resolve(inputPath))?.[name];
		const globalName = (globals as Record<string, string>)[name];
		const file = pageFile ?? (globalName === undefined ? undefined : globalFile(globalName));
		const id = file === undefined ? undefined : ids.get(file);
		if (id === undefined && !isHead) return undefined;
		const isTheme = theme && file === themeFile;
		// Props by Vue's names: a `kebab-case` attribute is there in camelCase too, and `class` and
		// `style` fall through to the component's root element, as Vue does with them.
		const props = Object.fromEntries(Object.entries(value.props).filter(([k]) => !k.includes("-") && k !== "class" && k !== "style"));
		const attrs = Object.fromEntries(Object.entries(value.props).filter(([k]) => k === "class" || k === "style"));
		// What `useData()` gives the component: the page's front matter, title and path from the input folder.
		const front = Object.fromEntries(Object.entries(data).filter(([k]) => !["collections", "page", "content", "pagination", "eleventyComputed", "computed"].includes(k) && typeof data[k] !== "function"));
		const relativePath = path.relative(path.resolve(config.root, config.input), inputPath).split(path.sep).join("/");
		const url = typeof (data.page as { url?: unknown } | undefined)?.url === "string" ? (data.page as { url: string }).url : "";
		const params = (data.params as Record<string, unknown> | undefined) ?? routeParams(relativePath, url);
		// A dynamic route's page is its own path in VitePress (`partners/vehikl.md`), not its file's (`[partnerId].md`).
		const ownPath = relativePath.includes("[") && url !== "" ? url.replace(/^\//, "").replace(/(^|\/)$/, "$1index.html").replace(/\.html$/, ".md").replace(/^(?!.*\.md$)(.*)$/, "$1.md") : relativePath;
		const page: Record<string, unknown> = { relativePath: ownPath, frontmatter: front, params, title: typeof data.title === "string" ? data.title : "" };
		if (isTheme || isHead) {
			// The theme reads the page's own front matter, as VitePress gives it: `layout: home` is the
			// theme's, where the cascade's `layout` is ssqch's.
			// A 404 page that isn't Markdown is VitePress's: the theme's own "page not found".
			const notFound = /^\/404(?:\.html|\/)?$/.test(url) && !relativePath.endsWith(".md");
			const own = { ...ownFrontMatter(inputPath), ...(notFound ? { sidebar: false, layout: "page" } : {}) } as Record<string, unknown>;
			// A layout's file (`layout: post.njk`) is ssqch's; the theme would look for a component of that name.
			if (typeof own.layout === "string" && /\.\w+$/.test(own.layout)) delete own.layout;
			if (notFound) Object.assign(page, { relativePath: "404.md", isNotFound: true });
			const about = data.page as { lastModified?: unknown; headings?: Array<{ level: number; text: string }> } | undefined;
			Object.assign(page, {
				filePath: relativePath, frontmatter: own, headers: [],
				title: typeof own.title === "string" ? own.title : notFound ? "404" : (isHead ? about?.headings ?? [] : headings(value.content)).find((h) => h.level === 1)?.text ?? "",
				description: typeof own.description === "string" ? own.description : isHead && notFound ? "Not Found" : "",
				...(own.titleTemplate === undefined ? {} : { titleTemplate: own.titleTemplate }),
				...(lastUpdated && own.lastUpdated !== false && about?.lastModified instanceof Date ? { lastUpdated: (own.lastUpdated instanceof Date ? own.lastUpdated : about.lastModified).getTime() } : {}),
			});
		}
		if (isHead) {
			const html = vitepressHead(page, inputPath);
			html.catch(() => {});
			pending.push(html);
			return MARK(pending.length - 1);
		}
		// Bindings, as Vue reads them in the page: with its loaders' data, `params` and `frontmatter` in scope.
		// `page` is `useData()`'s, which a page's script takes (`const { page } = useData()`) and its template reads unwrapped.
		const scope: Record<string, unknown> = { page, params, $params: params, frontmatter: front, $frontmatter: front };
		for (const [local, file] of Object.entries(pageLoaders.get(path.resolve(inputPath)) ?? {})) scope[local] = loaded.get(file);
		for (const [prop, expr] of Object.entries(value.bindings)) {
			try { props[prop] = new Function(...Object.keys(scope), `"use strict"; return (${expr});`)(...Object.values(scope)); } catch { /* left as the page's data read it */ }
		}
		// The components inside its slot first: Vue gets their HTML, not their markers.
		const pageJson = JSON.parse(JSON.stringify(page, (_, v) => (v instanceof Date ? shownAsUtc(v).toISOString() : v)));
		const html = fill(value.content).then((content) => {
			if (isTheme && localSearch() && url !== "" && !page.isNotFound && (page.frontmatter as Record<string, unknown>).search !== false) searchable.set(url, { locale: localeOf(site.locales, ownPath), sections: sectionsOf(content, config.base.replace(/\/$/, "") + url) });
			return render!(id!, { ...props, ...attrs }, content, pageJson, icons);
		}).then(
			(h) => {
				if (!hydrate) return h;
				islands = true;
				return `<ssqch-vue data-component="${id}" data-hydrate="${hydrate}" data-props="${JSON.stringify(props).replace(/&/g, "&amp;").replace(/"/g, "&quot;")}"${isTheme ? ` data-page="${JSON.stringify(pageJson).replace(/&/g, "&amp;").replace(/"/g, "&quot;")}"` : ""}>${h}</ssqch-vue>`;
			},
			(e: unknown) => { throw new BuildError(`vuePlugin(): <${name}> in ${path.relative(config.root, inputPath)} didn't render: ${e instanceof Error ? e.message : String(e)}`); },
		);
		// A page that isn't written (`permalink: false`) never asks for it.
		html.catch(() => {});
		pending.push(html);
		return MARK(pending.length - 1);
	});

	config.htmlTransforms.push(["vue", async (content, page) => {
		if (!content.includes("\uE050")) return content;
		let out: string;
		let language: { lang: string; dir: string } | undefined;
		try { out = await fill(content); } catch (e) { throw e instanceof BuildError ? e : new BuildError(`vuePlugin(): ${page.inputPath}: ${e instanceof Error ? e.message : String(e)}`); }
		// The page's language, which `<VitePressHead>` knows and the `<html>` before it is where it goes.
		out = out.replace(HEAD_LANG, (_, lang: string, dir: string) => { language = { lang, dir }; return ""; });
		if (language) for (const [name, value] of Object.entries(language)) out = out.replace(/<html\b[^>]*>/i, (tag) => (new RegExp(`\\s${name}\\s*=`, "i").test(tag) ? tag : `${tag.slice(0, -1)} ${name}="${value}">`));
		// The islands' script, once, before the page's end.
		if (hydrate && out.includes("<ssqch-vue ")) {
			// The build adds `base` to the HTML's URLs, this one too.
			const tag = `<script type="module" src="/assets/vue/islands.js"></script>`;
			out = out.includes("</body>") ? out.replace("</body>", `${tag}</body>`) : out + tag;
		}
		return out;
	}]);

	/** What `<VitePressHead />` becomes on a page (`page` is `useData()`'s), with the config's `transformPageData` and `transformHead` run as VitePress runs them, and the page's language marked for the `<html>` tag. */
	async function vitepressHead(page: Record<string, unknown>, inputPath: string): Promise<string> {
		const call = async (name: string, ...args: unknown[]) => {
			if (typeof asWritten[name] !== "function") return undefined;
			try { return await asWritten[name](...args); } catch (e) { throw new BuildError(`vuePlugin(): the VitePress config's ${name}() failed for ${shownPath(config.root, inputPath)}: ${e instanceof Error ? e.message : String(e)}`); }
		};
		const siteConfig = { root: config.root, srcDir: path.resolve(config.root, config.input), outDir: path.resolve(config.root, config.output), site, userConfig: asWritten, cleanUrls: site.cleanUrls };
		// Each page its own copy: the site's functions write to it (`pageData.frontmatter.head ??= []`).
		const pageData: Record<string, any> = structuredClone({ ...page, params: JSON.parse(JSON.stringify(page.params ?? {})) });
		Object.assign(pageData, await call("transformPageData", pageData, { siteConfig }));
		const head = pageHead(site, asWritten.head, pageData);
		const more = await call("transformHead", { page: pageData.relativePath, siteConfig, siteData: site, pageData, title: head.title, description: head.description, head: head.tags, content: "", assets: [] });
		if (Array.isArray(more)) head.tags = mergeHead(head.tags, more as HeadTag[]);
		// VitePress writes a tag's address as the config has it, `base` and all; the build adds `base` to the HTML's, so it goes on once.
		const fromRoot = (value: unknown) => (typeof value === "string" && config.base !== "" && value.startsWith(`${config.base.replace(/\/$/, "")}/`) ? value.slice(config.base.replace(/\/$/, "").length) : value);
		head.tags = head.tags.map(([tag, attrs, inside]) => [tag, attrs && Object.fromEntries(Object.entries(attrs).map(([k, v]) => [k, k === "href" || k === "src" ? fromRoot(v) : v])), inside]);
		return `\uE052${escapeHtml(head.lang)}\uE053${escapeHtml(head.dir)}\uE052${headHtml(head, site.appearance)}`;
	}

	/** `text` with each component's marker replaced by its HTML, again until none are left (one inside another's HTML: a layout component's slot holds the page's). */
	async function fill(text: string): Promise<string> {
		for (let round = 0; text.includes("\uE050"); round++) {
			if (round > 50) throw new BuildError("vuePlugin(): components nest more than 50 deep");
			const done = new Map<number, string>();
			for (const m of text.matchAll(MARKS)) {
				const n = Number(m[1]);
				if (pending[n] === undefined) throw new BuildError(`vuePlugin(): a component's HTML went missing (marker ${n}): this is a bug in ssqch`);
				done.set(n, await pending[n]);
			}
			text = text.replace(MARKS, (_, n: string) => done.get(Number(n))!);
		}
		return text;
	}

	// The components' styles, and the browser's modules.
	config.generators.push(["ssqch/vue", async () => {
		const files: GeneratedFile[] = [];
		if (!render) return files;
		const ssrDir = path.join(cache, "ssr");
		const listed = (dir: string) => (fs.existsSync(dir) ? fs.readdirSync(dir, { recursive: true }).map(String).filter((f) => fs.statSync(path.join(dir, f)).isFile()).sort() : []);
		const ssr = listed(ssrDir);
		const css = ssr.filter((f) => f.endsWith(".css"));
		if (cssPath && css.length) {
			let extra = icons.size ? `\n${iconStyles(icons, simpleIcons(config.root))}` : "";
			if (theme && config.markdown.highlight) extra += `\n${codeColors(highlightCss(config.markdown, config.root))}`;
			files.push({ path: cssPath, contents: css.map((f) => fs.readFileSync(path.join(ssrDir, f), "utf8")).join("\n") + extra });
			// What the styles point at (the theme's fonts, images), where Vite wrote them: `/assets/inter-x.woff2`.
			for (const f of ssr) if (!/\.(?:[cm]?js|css|map)$/.test(f)) files.push({ path: `/${f.split(path.sep).join("/")}`, contents: fs.readFileSync(path.join(ssrDir, f)) });
		}
		const clientDir = path.join(cache, "client");
		if (hydrate && islands) {
			const client = listed(clientDir);
			// The styles are in the file the layout links, so what only they point at (the theme's fonts) isn't written a second time.
			const code = client.filter((f) => f.endsWith(".js")).map((f) => fs.readFileSync(path.join(clientDir, f), "utf8")).join("\n");
			for (const f of client) {
				if (f.endsWith(".map") || (cssPath && !f.endsWith(".js") && !code.includes(path.basename(f)))) continue;
				const full = path.join(clientDir, f);
				files.push({ path: `/assets/vue/${f.split(path.sep).join("/")}`, contents: /\.(?:[cm]?js|css|svg|json)$/.test(f) ? fs.readFileSync(full, "utf8") : fs.readFileSync(full) });
			}
		}
		if (localSearch()) {
			const entry = fromVitepressFolder(config.root, "minisearch");
			if (!entry) throw new BuildError("vuePlugin(): the theme's local search needs minisearch, which VitePress installs, and it isn't there");
			const { default: MiniSearch } = await import(pathToFileURL(entry).href);
			for (const locale of ["root", ...Object.keys(site.locales).filter((key) => key !== "root")]) {
				const index = new MiniSearch({ fields: ["title", "titles", "text"], storeFields: ["title", "titles"], ...(site.themeConfig.search.options?.miniSearch?.options ?? {}) });
				// By URL: pages finish rendering in no fixed order.
				for (const [, found] of [...searchable].filter(([, p]) => p.locale === locale).sort(([a], [b]) => (a < b ? -1 : 1))) index.addAll(found.sections.filter((section, i, all) => all.findIndex((s) => s.id === section.id) === i));
				files.push({ path: `/${searchFile(locale)}`, contents: JSON.stringify(index) });
			}
		}
		return files;
	}]);
});
