// `ssqch scout`: what moving a site from another generator takes, as a report that's safe to run
// any time. It detects the generator, lists what the site uses that needs doing in ssqch (with
// file and line), names the reference build for `ssqch baseline`, and, run again during a move,
// shows what's left. Nothing changes unless it's asked: `--write-draft` writes the new files (a
// config draft, directory data, includes, hooks) and never overwrites one, and `--patch <file>`
// writes the mechanical edits as a patch to review and apply (`git apply`), never applying it.
//
// It replaced `ssqch import` (2026-11-20, after seven fresh moves). An importer that rewrote a
// site's templates broke a new way on every site (www.ruby-lang.org: 1,002 pages' output changed,
// and 18 data files were corrupted), and the agents doing the moves got the most from the list,
// not the rewrite. Where a template would need a rewrite, ssqch gets the compatibility instead
// (`jekyllTemplates`, Eleventy's front matter keys as aliases), or scout lists it. The edits it
// still makes are mechanical and clearly right: a data file's name, an image attribute, a layout's
// extension.
//
// The Eleventy, Jekyll and Zola detectors are 0.7's importer (`crates/ssqch/src/import.rs`). They
// read a site's files as text and never run them.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import { builtinModules, createRequire } from "node:module";
import path from "node:path";
import nunjucks from "nunjucks";
import { TomlError } from "smol-toml";
import { CONFIG_FILES, findConfig } from "./config.ts";
import { isPlainObject, javascriptFrontMatter, parseDate, parseFrontMatter, parseYaml, readToml, tomlReason } from "./data.ts";
import type { Data } from "./data.ts";
import { printJsonFailure, red } from "./diagnostics.ts";
import { TABLE } from "./equivalents.ts";
import { VITEPRESS_IDS } from "./engines/vitepress-dialect.ts";
import { installFetch } from "./fetch.ts";
import { jinjaFilters } from "./engines/jinja.ts";
import { readMkdocsYaml as readMkdocsData } from "./mkdocs.ts";
import { importFile } from "./modules.ts";
import * as api from "./api.ts";
import { baselineTime } from "./commands/baseline.ts";
import { BUILTIN_FILTERS } from "./filters.ts";
import { JsonText } from "./json-edit.ts";
import { compareText, isDir, isFile, slashes } from "./paths.ts";
import { globBase, isGlob } from "./glob.ts";
import { rustRegExp } from "./rust-regex.ts";
import { VERSION } from "./version.ts";

/** What moving a site takes. Paths are relative to its folder. */
export interface Plan {
	/** The generator the site is moving from, as people write it. */
	from: string;
	/** Files to rename: [from, to]. */
	renames: Array<[string, string]>;
	/** Files to change: [path as it is now, what changes, the new contents]. */
	edits: Array<[string, string[], string]>;
	/** Files to create: [path, where it came from, contents]. */
	newFiles: Array<[string, string, string]>;
	/** What's left for a person: [where, what to do, and what an agent reads of it]. */
	byHand: Array<[string, string, Todo?]>;
	/** How many pages the site has, when the detector counted them. */
	pages?: number;
}

/** What a to-do is, for machines and for ranking: a stable `code`, whether ssqch has it, and how much of the site it touches. */
export interface Todo {
	/** A stable name for the kind of thing (`hugo-shortcode`, `mkdocs-admonitions`). */
	code?: string;
	/** `ssqch`: ssqch does it, as it is or in its own way; `option`: an option does it, and the draft turns it on; `not-yet`: not in ssqch yet; `site`: the site's own code, to port. */
	status?: "ssqch" | "option" | "not-yet" | "site";
	/** How many times the site uses it, and in how many files. */
	count?: number;
	files?: number;
	/** The config that does it (`markdown: { admonitions: "mkdocs" }`). */
	option?: string;
	/** What to read: an `ssqch docs` query. */
	docs?: string;
	/**
	 * What in the site's ssqch config does it, any one of them: a value at a path
	 * (`filters.slugify`, `engines.md`), a plugin by its name (`plugin:ssqch/rss`), or the old
	 * package imported as it is (`import:markdown-it`: kept on purpose, for identical output).
	 * A template the move wrote counts too
	 * (`file:src/_includes/components/Badge.*`), and a value in a list (`has:ignore:**\/*.data.ts`).
	 * Scout counts the to-do as done when the config has one.
	 */
	defines?: string[];
}

/** Why scouting stopped: printed as `error: <message>`. */
class ScoutError extends Error {}

const fail = (message: string): never => {
	throw new ScoutError(message);
};

/** The generators scout knows: its id, the name people write, and the build command `ssqch baseline` runs. */
const GENERATORS: Record<string, { name: string; build: string; output: string }> = {
	eleventy: { name: "Eleventy", build: "npx @11ty/eleventy", output: "_site" },
	jekyll: { name: "Jekyll", build: "bundle exec jekyll build", output: "_site" },
	zola: { name: "Zola", build: "zola build", output: "public" },
	hugo: { name: "Hugo", build: "hugo", output: "public" },
	mkdocs: { name: "MkDocs", build: "mkdocs build", output: "site" },
	docusaurus: { name: "Docusaurus", build: "npx docusaurus build", output: "build" },
	astro: { name: "Astro", build: "npx astro build", output: "dist" },
	vitepress: { name: "VitePress", build: "npx vitepress build", output: ".vitepress/dist" },
	hexo: { name: "Hexo", build: "npx hexo generate", output: "public" },
	gatsby: { name: "Gatsby", build: "npx gatsby build", output: "public" },
	next: { name: "Next.js", build: "npx next build", output: "out" },
};
const ALIASES: Record<string, string> = { "11ty": "eleventy", nextjs: "next", "next.js": "next" };

export interface ScoutOptions {
	/** The generator, when it isn't the one scout finds (`--from`). */
	from?: string;
	format: "text" | "json";
	/** Write the draft's new files (`--write-draft`). */
	writeDraft: boolean;
	/** Write the edits as a patch to this file (`--patch`). */
	patch?: string;
	/** Build with ssqch and compare with this reference build (`--compare`; "" for `ssqch baseline`'s). */
	compare?: string;
}

/** How the site's ssqch build compares with the old generator's, for `--compare`. */
export interface Comparison {
	reference: string;
	output: string | null;
	/** Whether the ssqch build finished, and its errors' first lines. */
	built: boolean;
	errors: string[];
	same: boolean;
	summary: { added: number; removed: number; changed: number; unchangedPages: number; unchangedFiles: number } | null;
	/** The biggest groups of differences, the most files first: what to fix next. */
	groups: Array<{ files: number; kind: string; first: string; removed: string[]; added: string[] }>;
	/** The files that differ, by their paths in the output, the first 20 of each. */
	files: { changed: string[]; added: string[]; removed: string[] };
	/** What went wrong before a comparison could be made. */
	problem: string | null;
}

/** Builds the site with ssqch (as a command, so its config runs as it would) and compares the output with the reference build. */
function compareBuilds(dir: string, given: string): Comparison {
	const cache = path.join(dir, ".cache/ssqch/baseline");
	// `--reference` is a path as typed, from where scout runs (redux.js.org's move ran it from the
	// repository's root for `website/`, and was told "no reference build in" a folder that was there).
	// It's tried from the scouted folder first, as it always was, then from where scout runs.
	const fromHere = given !== "" && !isDir(path.resolve(dir, given)) && isDir(path.resolve(given));
	const reference = given === "" ? (fs.existsSync(path.join(cache, "ref-common")) ? ".cache/ssqch/baseline/ref-common" : ".cache/ssqch/baseline/ref-1") : fromHere ? path.resolve(given) : given;
	const none: Comparison = { reference, output: null, built: false, errors: [], same: false, summary: null, groups: [], files: { changed: [], added: [], removed: [] }, problem: null };
	if (!isDir(path.resolve(dir, reference))) return { ...none, problem: `there's no reference build in ${given !== "" ? `${given} (looked in ${path.resolve(dir, given)}${path.resolve(given) !== path.resolve(dir, given) ? ` and ${path.resolve(given)}` : ""})` : reference}: \`ssqch baseline "<the old build command>"\` makes one` };
	// Pinned as \`ssqch baseline\` pins the reference: UTC, and the build's time the commit's, so
	// a sitemap's or a feed's dates aren't a difference of their own.
	const run = (args: string[]) => spawnSync(process.execPath, [...process.execArgv, process.argv[1], ...args], { cwd: dir, encoding: "utf8", env: { ...process.env, TZ: "UTC", SOURCE_DATE_EPOCH: process.env.SOURCE_DATE_EPOCH ?? String(baselineTime(dir)) }, maxBuffer: 1 << 30 });
	const built = run(["build", "--format", "json"]);
	let build: Data;
	try { build = JSON.parse(built.stdout); } catch { return { ...none, problem: `\`ssqch build\` printed no report: ${(built.stderr || built.stdout).trim().split("\n")[0]}` }; }
	const errors = Array.isArray(build.errors) ? (build.errors as Data[]).map((e) => String(e.message).split("\n")[0]) : [];
	const output = typeof build.output === "string" ? build.output : null;
	if (!build.ok || output === null) return { ...none, output, errors: errors.slice(0, 10), problem: `ssqch's build failed with ${errors.length} ${errors.length === 1 ? "error" : "errors"}` };
	const compared = run(["diff", path.resolve(dir, reference), path.resolve(dir, output), "--format", "json", "--lines", "0"]);
	let diff: Data;
	try { diff = JSON.parse(compared.stdout); } catch { return { ...none, output, built: true, problem: `\`ssqch diff\` printed no report: ${(compared.stderr || compared.stdout).trim().split("\n")[0]}` }; }
	const groups = Array.isArray(diff.groups) ? (diff.groups as Data[]).slice(0, 10).map((g) => ({ files: Number(g.files), kind: String(g.kind), first: Array.isArray(g.urls) ? String(g.urls[0]) : "", removed: (g.hunk?.removed ?? []).slice(0, 3).map(String), added: (g.hunk?.added ?? []).slice(0, 3).map(String) })) : [];
	const paths = (list: unknown) => (Array.isArray(list) ? list.slice(0, 20).map((f) => (isPlainObject(f) ? String(f.path ?? f.url) : String(f))) : []);
	return { reference, output, built: true, errors, same: diff.same === true, summary: isPlainObject(diff.summary) ? diff.summary as Comparison["summary"] : null, groups, files: { changed: paths(diff.changed), added: paths(diff.added), removed: paths(diff.removed) }, problem: null };
}

/** Which generator builds the site in `dir`, and the file that says so; every one that matches, when it's more than one. */
export function detect(dir: string): Array<[string, string]> {
	const has = (rel: string) => fs.existsSync(path.join(dir, rel));
	const text = (rel: string) => readUtf8(path.join(dir, rel)) ?? "";
	const deps = (() => {
		try {
			const pkg = JSON.parse(text("package.json") || "{}");
			return new Set(Object.keys({ ...pkg.dependencies, ...pkg.devDependencies }));
		} catch { return new Set<string>(); }
	})();
	const found: Array<[string, string]> = [];
	const eleventyConfig = ELEVENTY_CONFIGS.find(has);
	if (eleventyConfig) found.push(["eleventy", eleventyConfig]);
	else if (deps.has("@11ty/eleventy")) found.push(["eleventy", "package.json (@11ty/eleventy)"]);
	const mkdocs = ["mkdocs.yml", "mkdocs.yaml"].find(has);
	if (mkdocs) found.push(["mkdocs", mkdocs]);
	const docusaurus = ["docusaurus.config.js", "docusaurus.config.ts", "docusaurus.config.mjs"].find(has);
	if (docusaurus) found.push(["docusaurus", docusaurus]);
	const astro = ["astro.config.mjs", "astro.config.js", "astro.config.ts", "astro.config.mts"].find(has);
	if (astro) found.push(["astro", astro]);
	if (has(".vitepress") || has("docs/.vitepress")) found.push(["vitepress", has(".vitepress") ? ".vitepress" : "docs/.vitepress"]);
	// Gatsby and Next.js: the trailhead for component frameworks covers them, and `ssqch build` in
	// their folder sent people here, where scout refused them (a Gatsby blog's move, 2026-11-27).
	const gatsby = ["gatsby-config.js", "gatsby-config.ts", "gatsby-config.mjs"].find(has);
	if (gatsby) found.push(["gatsby", gatsby]);
	else if (deps.has("gatsby")) found.push(["gatsby", "package.json (gatsby)"]);
	const next = ["next.config.js", "next.config.mjs", "next.config.ts"].find(has);
	if (next) found.push(["next", next]);
	else if (deps.has("next")) found.push(["next", "package.json (next)"]);
	const jekyllConfig = ["_config.yml", "_config.yaml", "_config.toml"].find(has);
	if (jekyllConfig && deps.has("hexo")) found.push(["hexo", `${jekyllConfig} and package.json (hexo)`]);
	else if (jekyllConfig) found.push(["jekyll", jekyllConfig]);
	else if (/\b(jekyll|github-pages)\b/.test(text("Gemfile"))) found.push(["jekyll", "Gemfile"]);
	const hugoConfig = ["hugo.toml", "hugo.yaml", "hugo.yml", "hugo.json", "config/_default/hugo.toml", "config/_default/config.toml", "config/_default/hugo.yaml"].find(has);
	if (hugoConfig) found.push(["hugo", hugoConfig]);
	// config.toml is Hugo's old name and Zola's only one: Hugo writes `baseURL`, Zola `base_url`.
	const configToml = text("config.toml");
	if (!hugoConfig && /^\s*baseURL\s*=/m.test(configToml)) found.push(["hugo", "config.toml (baseURL)"]);
	else if (/^\s*base_url\s*=/m.test(configToml)) found.push(["zola", "config.toml (base_url)"]);
	else if (has("zola.toml")) found.push(["zola", "zola.toml"]);
	return found;
}

/** `ssqch scout [dir]`: prints the report, writes the draft and the patch when asked, and answers with the exit code. */
export async function runScout(dir: string, options: ScoutOptions): Promise<number> {
	try {
		if (!isDir(dir)) fail(`${dir} isn't a folder`);
		let id: string;
		let how: string;
		if (options.from !== undefined) {
			id = ALIASES[options.from] ?? options.from;
			if (!GENERATORS[id]) fail(`${options.from}: not a generator scout knows (${Object.keys(GENERATORS).join(", ")})`);
			how = "--from";
		} else {
			const found = detect(dir);
			if (found.length === 0) {
				const own = findConfig(dir);
				const ssqch = own !== undefined ? `: it has ${path.basename(own)}, and nothing of another generator's, so the move may be done` : "";
				fail(`couldn't tell which generator builds the site in ${dir}${ssqch}. Name it with --from (${Object.keys(GENERATORS).join(", ")})`);
			}
			if (found.length > 1) fail(`more than one generator's files are in ${dir} (${found.map(([g, file]) => `${GENERATORS[g].name}: ${file}`).join("; ")}): choose with --from`);
			[id, how] = found[0];
		}
		const plan = id === "eleventy" ? eleventy(dir) : id === "jekyll" ? jekyll(dir) : id === "zola" ? zola(dir) : id === "hugo" ? hugo(dir) : id === "mkdocs" ? mkdocs(dir) : id === "vitepress" ? vitepress(dir) : other(dir, id);
		const undated = undatedPages(dir);
		if (undated) plan.byHand.push(undated);
		const report = scoutReport(plan, dir, id, how, await siteConfig(dir));
		if (options.compare !== undefined) report.compare = compareBuilds(dir, options.compare);
		if (options.writeDraft) for (const file of report.draft) if (!file.there) writeNew(dir, file.path, plan.newFiles.find(([p]) => p === file.path)![2]);
		if (options.patch !== undefined) attempt(() => fs.writeFileSync(options.patch!, patchOf(plan, dir)), `writing ${options.patch}`);
		if (options.format === "json") process.stdout.write(`${JSON.stringify(scoutJson(report, options), null, 2)}\n`);
		else process.stdout.write(scoutText(report, options));
		return 0;
	} catch (e) {
		const message = e instanceof Error ? e.message : String(e);
		// A script that asked for JSON gets JSON either way (The North Fake study, B1: nothing on
		// standard output, where `build --format json` reports a failure in its JSON).
		printJsonFailure(options.format, message);
		process.stderr.write(`${red("error:")} ${message}\n`);
		return 1;
	}
}

/**
 * Pages with no date of their own (in their front matter or their file name): in ssqch each takes
 * its file's time, which a checkout or a save moves, so a clean build's dates and order differ from
 * one checkout to the next, and while serving every save of one renders the pages that show its date.
 * `dateFallback: "git"` gives each its last commit's. Every generator's site, since none of them
 * has a page's date from its file's time by default.
 */
export function undatedPages(dir: string): [string, string, Todo] | undefined {
	const skip = new Set(["node_modules", ".git", "_site", "dist", "public", "site", "build", "out", ".cache", "vendor", "resources"]);
	const undated: string[] = [];
	let pages = 0;
	const visit = (folder: string, depth: number) => {
		let entries: fs.Dirent[];
		try { entries = fs.readdirSync(folder, { withFileTypes: true }); } catch { return; }
		for (const entry of entries.sort((a, b) => compareText(a.name, b.name))) {
			if (entry.name.startsWith(".") || (depth === 0 && skip.has(entry.name)) || entry.name === "node_modules") continue;
			const file = path.join(folder, entry.name);
			if (entry.isDirectory()) { visit(file, depth + 1); continue; }
			if (!/\.(md|mdx|markdown)$/i.test(entry.name)) continue;
			let text: string;
			try { text = fs.readFileSync(file, "utf8"); } catch { continue; }
			// A page: front matter at the top. A README or a CHANGELOG without it isn't one.
			const front = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text);
			if (!front) continue;
			pages++;
			if (/^\d{4}-\d{2}-\d{2}/.test(entry.name) || /^(date|pubDate|publishDate|published)\s*:/m.test(front[1])) continue;
			undated.push(path.relative(dir, file).split(path.sep).join("/"));
		}
	};
	visit(dir, 0);
	if (!undated.length) return undefined;
	const named = undated.slice(0, 3).join(", ") + (undated.length > 3 ? ", ..." : "");
	return [
		"ssqch.config.js",
		`${undated.length} of ${pages} pages have no date of their own (${named}): in ssqch each takes its file's time, which a checkout or a save moves, so dates and the order of lists change from one build to the next, and on each save ssqch serve renders the pages that show its date (every page that reads collections, when the site's code sorts by dates). Set \`dateFallback: "git"\` for each one's last commit's date (with the site in git, and its history in CI)`,
		{ code: "undated-pages", status: "ssqch", count: undated.length, files: undated.length, option: 'dateFallback: "git"', docs: "dateFallback", defines: ["dateFallback"] },
	];
}

/** What scout found, as both formats print it. */
export interface Report {
	dir: string;
	/** The generator's id (`jekyll`) and name (`Jekyll`), and what said so: a file, or `--from`. */
	generator: string;
	name: string;
	detectedBy: string;
	/** The reference build: the command for `ssqch baseline`, and the folder it writes. */
	build: { command: string; output: string; baseline: string; needs: string[] };
	todo: Array<{ at: string; what: string; code: string; status: NonNullable<Todo["status"]>; count: number | null; files: number | null; option: string | null; docs: string | null }>;
	/** How many to-dos have each status, and how many pages the site has. */
	summary: { pages: number | null; ssqch: number; option: number; notYet: number; site: number; done: number };
	draft: Array<{ path: string; from: string; there: boolean }>;
	edits: Array<{ path: string; to?: string; changes: string[] }>;
	/** Whether the site has an ssqch.config.js already: a move under way. */
	underWay: boolean;
	/** The config's file name when it has one (`ssqch.config.mjs`), for the text: not in the JSON. */
	configName?: string;
	/** The to-dos the site's config does already (an option it sets, a filter or collection it defines, a package it keeps): out of `todo`, and counted in `summary.done`. `option` says what in the config did it. */
	done: Array<{ at: string; what: string; code: string; option: string }>;
	/** Why the site's config couldn't be read, when it couldn't: then nothing counts as done. */
	configError: string | null;
	/** With `--compare`: how ssqch's build compares with the reference. */
	compare?: Comparison;
}

/** The site's ssqch config as it's written (its default export, and its source), to see what a move has done already. */
export interface SiteConfig { config?: Record<string, unknown>; source?: string; error?: string; dir?: string; /** The text of the site's own modules the config imports, for the packages they import. */ modules?: string }
export async function siteConfig(dir: string): Promise<SiteConfig> {
	const file = findConfig(dir);
	if (!file) return {};
	// A `.js` config in a package without `"type": "module"` is every Eleventy site's, mid-move:
	// Node's warning about it isn't the site's to fix, and `ssqch build` doesn't print it either.
	const emitWarning = process.emitWarning;
	process.emitWarning = ((warning: string | Error, ...rest: unknown[]) => {
		const options = rest[0];
		const code = warning instanceof Error ? (warning as { code?: unknown }).code : options !== null && typeof options === "object" ? (options as { code?: unknown }).code : rest[1];
		if (code === "MODULE_TYPELESS_PACKAGE_JSON") return;
		return (emitWarning as (...args: unknown[]) => void).call(process, warning, ...rest);
	}) as typeof process.emitWarning;
	// `readData("src/_data/site.json")` in the config is from the site's root, as a build sets it:
	// scouting `website/` from the repository's root failed there (redux.js.org's move).
	const was = { ...api.site };
	Object.assign(api.site, { root: path.resolve(dir), input: null, base: "", markdown: null });
	// ssqch's `fetch`, with its `cache` option: Node's refuses `{ cache: "30d" }`, and the config didn't load.
	installFetch(path.resolve(dir));
	try {
		let value = (await importFile(file)).default;
		// A config can be a function of the build (`({ env, serving }) => ({...})`), as `ssqch build`
		// calls it: what it returns for a production build is what's read here.
		if (typeof value === "function") value = await value(Object.freeze({ env: "production", serving: false }));
		const source = readUtf8(file);
		return isPlainObject(value) ? { config: value as Record<string, unknown>, dir, ...(source === undefined ? {} : { source, modules: ownModules(file, source) }) } : { error: `${path.basename(file)}'s default export isn't an object (or a function that returns one)` };
	} catch (e) {
		return { error: `${path.basename(file)}: ${e instanceof Error ? e.message.split("\n")[0] : String(e)}` };
	} finally {
		process.emitWarning = emitWarning;
		Object.assign(api.site, was);
	}
}

/** The text of the site's own files a config imports (`./port/assets.js`), and the ones they do: a move with esbuild or sharp in a file of its own has them as much as one with them in its config. */
function ownModules(file: string, source: string): string {
	const seen = new Map<string, string>([[file, ""]]);
	const follow = (from: string, code: string) => {
		for (const m of code.matchAll(IMPORTED)) {
			if (!m[1].startsWith(".")) continue;
			const at = path.resolve(path.dirname(from), m[1]);
			if (seen.has(at) || !/\.[cm]?[jt]s$/.test(at) || !isFile(at)) continue;
			const text = blankComments(readUtf8(at) ?? "");
			seen.set(at, text);
			follow(at, text);
		}
	};
	follow(file, blankComments(source));
	return [...seen.values()].join("\n");
}

/**
 * Which of `defines` (`Todo.defines`) the site's config has, as the report names it: a path with
 * a value (`filters.slugify`), a plugin in `plugins` by its name, or a package it imports.
 */
export function definedIn(site: SiteConfig, defines: readonly string[]): string | undefined {
	const config = site.config;
	if (!config) return undefined;
	const includes = site.dir === undefined ? [] : includesOf(site.dir, config);
	const code = site.source === undefined ? "" : blankComments(site.source) + (site.modules ?? "");
	for (const want of defines) {
		// `file:src/_includes/components/Badge.*`: a template the move made (`*` is any extension).
		if (want.startsWith("file:")) {
			if (site.dir === undefined) continue;
			const rel = want.slice("file:".length);
			const base = path.posix.basename(rel);
			for (const folder of foldersFor(path.posix.dirname(rel), includes)) {
				let names: string[] = [];
				try { names = fs.readdirSync(path.join(site.dir, ...folder.split("/"))); } catch { /* no folder yet */ }
				const found = base.endsWith(".*") ? names.find((n) => n.startsWith(base.slice(0, -1)) && n.length > base.length - 1) : names.find((n) => n === base);
				if (found !== undefined) return path.posix.join(folder, found);
			}
			continue;
		}
		// `reads:src/_includes:outline`: a template in that folder (any depth) has the word, so the
		// site's layout does it (the theme's front matter, `head`): the vuejs.org rerun's move did 11
		// of scout's 17 to-dos in files scout didn't read. Several words, a line each: all of them,
		// between the folder's files.
		if (want.startsWith("reads:")) {
			if (site.dir === undefined) continue;
			const [, named, words] = /^reads:([^:]+):([\s\S]*)$/.exec(want) ?? [];
			if (named === undefined) continue;
			for (const folder of foldersFor(named, includes)) {
				const root = path.join(site.dir, ...folder.split("/"));
				const files = (() => { try { return fs.readdirSync(root, { recursive: true }).map(String).sort(); } catch { return []; } })();
				const has = (f: string, word: string) => { const full = path.join(root, f); try { return fs.statSync(full).isFile() && fs.readFileSync(full, "utf8").includes(word); } catch { return false; } };
				const hits = words.split("\n").map((word) => files.find((f) => has(f, word)));
				if (hits.every((hit) => hit !== undefined)) return `${folder}/${hits[0]!.split(path.sep).join("/")}`;
			}
			continue;
		}
		// `has:ignore:**/*.data.ts`: a list at that path with the value in it (several values, a line
		// each, all of them).
		if (want.startsWith("has:")) {
			const [, at, value] = /^has:([^:]+):([\s\S]*)$/.exec(want) ?? [];
			let list: unknown = config;
			for (const key of (at ?? "").split(".")) list = isPlainObject(list) ? (list as Record<string, unknown>)[key] : undefined;
			if (Array.isArray(list) && value.split("\n").every((one) => list.includes(one))) return `${at}: "${value.split("\n").join('", "')}"`;
			continue;
		}
		// `plugin-option:fromMkdocs.templates`: the plugin is there with that option on.
		if (want.startsWith("plugin-option:")) {
			const [name, key] = want.slice("plugin-option:".length).split(".");
			const plugins = Array.isArray(config.plugins) ? config.plugins.flat(Infinity) : [];
			if (plugins.some((p) => isPlainObject(p) && (p as { name?: unknown }).name === name && (p as { options?: Record<string, unknown> }).options?.[key])) return `${name}({ ${key}: true })`;
			continue;
		}
		if (want.startsWith("plugin:")) {
			const name = want.slice("plugin:".length);
			const plugins = Array.isArray(config.plugins) ? config.plugins.flat(Infinity) : [];
			if (plugins.some((p) => isPlainObject(p) && (p as { name?: unknown }).name === name)) return name;
		} else if (want.startsWith("import:")) {
			const pkg = want.slice("import:".length);
			for (const m of code.matchAll(IMPORTED)) if (m[1] === pkg || m[1].startsWith(`${pkg}/`)) return `import "${pkg}"`;
		} else {
			let at: unknown = config;
			for (const key of want.split(".")) at = isPlainObject(at) && Object.hasOwn(at as object, key) ? (at as Record<string, unknown>)[key] : undefined;
			if (at !== undefined && at !== null) return want;
		}
	}
	return undefined;
}

/** The folders the site's templates are in, from its root: the config's `dirs.includes` and `dirs.layouts` (from the input folder), and its themes' `_includes`. */
function includesOf(dir: string, config: Record<string, unknown>): string[] {
	const dirs = isPlainObject(config.dirs) ? config.dirs as Record<string, unknown> : {};
	const text = (value: unknown) => (typeof value === "string" && value !== "" ? value : undefined);
	const input = path.resolve(dir, text(dirs.input) ?? ".");
	const themes = [config.theme].flat().filter((theme): theme is string => typeof theme === "string" && !/^[a-z+]+:\/\//i.test(theme)).map((theme) => path.resolve(dir, theme, "_includes"));
	const own = [path.resolve(input, text(dirs.includes) ?? "_includes"), ...(text(dirs.layouts) === undefined ? [] : [path.resolve(input, dirs.layouts as string)])];
	return [...own, ...themes].map((folder) => slashes(path.relative(dir, folder)) || ".");
}

/** Where to look for `folder`: there, and for one in `_includes` (`_includes/containers`), in each folder the site's config says its templates are in. */
function foldersFor(folder: string, includes: readonly string[]): string[] {
	const below = /^(?:.*\/)?_includes(\/.*)?$/.exec(folder);
	return below ? [...new Set([folder, ...includes.map((at) => path.posix.join(at, below[1] ?? ""))])] : [folder];
}
const IMPORTED = /(?:\brequire\(\s*|\bimport\s*\(\s*|\bfrom\s+|^\s*import\s+)["']([^"']+)["']/gm;

/**
 * Whether `config` sets what `option` says (`markdown: { admonitions: "mkdocs" }`): each value
 * the option names, at its place in the config. An option scout can't read as values (a plugin
 * call, a list) is never set, so it stays on the list for a person to check.
 */
export function setIn(config: Record<string, unknown>, option: string): boolean {
	let want: unknown;
	try {
		want = new Function(`"use strict"; return ({ ${option} });`)();
	} catch {
		return false;
	}
	const covers = (have: unknown, wanted: unknown): boolean => {
		if (isPlainObject(wanted)) return isPlainObject(have) && Object.entries(wanted as object).every(([k, v]) => covers((have as Record<string, unknown>)[k], v));
		if (Array.isArray(wanted) || typeof wanted === "function") return false;
		return Object.is(have, wanted);
	};
	return isPlainObject(want) && Object.keys(want as object).length > 0 && covers(config, want);
}

export function scoutReport(plan: Plan, dir: string, id: string, how: string, site: SiteConfig = {}): Report {
	const g = GENERATORS[id];
	const { command, output, needs } = referenceBuild(dir, id);
	const baseline = `ssqch baseline ${JSON.stringify(command)}${output === "_site" ? "" : ` --from ${output}`}`;
	const edits: Report["edits"] = [];
	const renamed = new Map(plan.renames);
	for (const [file, changes] of plan.edits) edits.push({ path: file, ...(renamed.has(file) ? { to: renamed.get(file) } : {}), changes });
	for (const [from, to] of plan.renames) if (!plan.edits.some(([file]) => file === from)) edits.push({ path: from, to, changes: ["renamed"] });
	// The most files first, as \`ssqch diff\` lists its groups; what has no count keeps its place after them.
	const all = plan.byHand.map(([at, what, meta], order) => ({
		at, what,
		code: meta?.code ?? `${id}-other`,
		status: meta?.status ?? statusOf(what),
		count: meta?.count ?? null, files: meta?.files ?? null, option: meta?.option ?? null, docs: meta?.docs ?? null,
		order, defines: meta?.defines,
	})).sort((a, b) => (b.files ?? -1) - (a.files ?? -1) || a.order - b.order);
	// What the config does already is done: off the list, so a second run shows what's left. An
	// option counts when the config sets its values; a to-do with `defines`, when the config has
	// one of them (the filter, the collection, the plugin, or the old package kept as it is).
	const done: Report["done"] = [];
	const todo: Report["todo"] = [];
	for (const { order: _, defines, ...t } of all) {
		const by = t.status === "option" && t.option && site.config && setIn(site.config, t.option) ? t.option : defines ? definedIn(site, defines) : undefined;
		if (by === undefined) todo.push(t);
		else done.push({ at: t.at, what: t.what, code: t.code, option: by });
	}
	return {
		dir, generator: id, name: g.name, detectedBy: how,
		build: { command, output, baseline, needs },
		todo,
		summary: { pages: plan.pages ?? null, ssqch: todo.filter((t) => t.status === "ssqch").length, option: todo.filter((t) => t.status === "option").length, notYet: todo.filter((t) => t.status === "not-yet").length, site: todo.filter((t) => t.status === "site").length, done: done.length },
		draft: plan.newFiles.map(([file, from]) => ({ path: file, from, there: fs.existsSync(path.join(dir, file)) || (file === "ssqch.config.js" && findConfig(dir) !== undefined) })),
		edits,
		underWay: findConfig(dir) !== undefined,
		configName: (() => { const own = findConfig(dir); return own === undefined ? undefined : path.basename(own); })(),
		done,
		configError: site.error ?? null,
	};
}

/** A to-do's status from its words, for the ones a detector didn't mark. */
function statusOf(what: string): NonNullable<Todo["status"]> {
	if (/not in ssqch yet|don't run in ssqch|doesn't run|aren't supported|isn't supported/.test(what)) return "not-yet";
	if (/\(in the draft\)|, in the draft/.test(what)) return "option";
	if (/\bport\b|by hand|rewrite it|the site's own/i.test(what)) return "site";
	return "ssqch";
}

/** The old generator's build command, from what the site says (a package.json script, Netlify's config), and what it needs to build the way the live site does. */
function referenceBuild(dir: string, id: string): { command: string; output: string; needs: string[] } {
	const g = GENERATORS[id];
	let command = g.build;
	let output = g.output;
	const needs: string[] = [];
	const netlify = readUtf8(path.join(dir, "netlify.toml")) ?? "";
	const netlifyCommand = /^\s*command\s*=\s*"([^"]+)"/m.exec(netlify)?.[1];
	const netlifyPublish = /^\s*publish\s*=\s*"([^"]+)"/m.exec(netlify)?.[1];
	let scripts: Record<string, string> = {};
	let pkgJson: unknown = {};
	try { pkgJson = JSON.parse(readUtf8(path.join(dir, "package.json")) ?? "{}"); scripts = (pkgJson as { scripts?: Record<string, string> }).scripts ?? {}; } catch { /* no package.json */ }
	// `pnpm run build` for a pnpm site (vuejs.org's `preinstall` refuses npm).
	const pm = packageManager(dir, pkgJson);
	const words: Record<string, RegExp> = { eleventy: /\beleventy\b/, jekyll: /\bjekyll\b/, hugo: /\bhugo\b/, zola: /\bzola\b/, mkdocs: /\bmkdocs\b/, docusaurus: /\bdocusaurus\b/, astro: /\bastro\b/, vitepress: /\bvitepress\b/, hexo: /\bhexo\b/, gatsby: /\bgatsby\b/, next: /\bnext\b/ };
	// The script that builds the site: `build`, or another that runs the generator (a11yproject.com's
	// `publish`), and not one that watches. Mid-move, scout's patch made it run `ssqch build`, which
	// stands for the generator's command again.
	const watching = /\b(?:watch|serve|start|dev|debug)\b|--(?:watch|serve)\b/;
	const runsIt = (script: string) => words[id].test(script) || /\bssqch\s+build\b/.test(script);
	const named = [...(typeof scripts.build === "string" ? ["build"] : []), ...Object.keys(scripts).filter((k) => k !== "build")]
		.find((k) => typeof scripts[k] === "string" && runsIt(scripts[k]) && !watching.test(k) && !watching.test(scripts[k]));
	if (netlifyCommand && words[id].test(netlifyCommand)) command = netlifyCommand;
	else if (named !== undefined) {
		const script = scripts[named];
		// With another tool beside it (`eleventy & gulp`), the two, one after the other: `&` would
		// let baseline copy the output while the generator is still writing it.
		const parts = script.split(/\s*&&?\s*/).filter((p) => p !== "");
		const own = /\bssqch\s+build\b/.test(script);
		if (parts.length > 1) command = parts.map((p) => (/\bssqch\s+build\b/.test(p) ? g.build : p)).join(" && ");
		else if (!own) command = `${pm} run ${named}`;
	}
	// Netlify's `publish` is from the base folder, written `public`, `./public` or `/public` (hexo.io's).
	if (netlifyPublish && command === netlifyCommand) output = netlifyPublish.replace(/^\.?\/+/, "").replace(/\/$/, "");
	// Eleventy's output folder, from its config (`dir: { output: "dist" }`).
	if (id === "eleventy") {
		const config = ELEVENTY_CONFIGS.find((name) => isFile(path.join(dir, name)));
		const set = config === undefined ? undefined : setting(blankComments(readUtf8(path.join(dir, config)) ?? ""), "output");
		if (set !== undefined) output = set.replace(/^\.\//, "").replace(/\/+$/, "");
		// Gulp writes part of the output (a11yproject.com: 458 of 597 files), so the reference
		// needs it too, after the generator.
		if (["gulpfile.js", "gulpfile.mjs", "gulpfile.cjs"].some((f) => isFile(path.join(dir, f))) && !/\bgulp\b/.test(command)) command += " && npx gulp";
	}
	// VitePress writes `.vitepress/dist` beside `.vitepress` (in `docs/`, if that's where it is), or its `outDir`.
	if (id === "vitepress") {
		const config = VITEPRESS_CONFIGS.find((f) => isFile(path.join(dir, f)));
		const root = config?.startsWith("docs/") ? "docs/" : "";
		const outDir = config === undefined ? undefined : /\boutDir\s*:\s*["'`]([^"'`]+)["'`]/.exec(vitepressConfigText(dir, config))?.[1];
		// `outDir` is from VitePress's root, as `.vitepress/dist` is.
		output = outDir !== undefined ? path.posix.normalize(`${root}${outDir.replace(/^\.\//, "")}`).replace(/\/+$/, "") : `${root}.vitepress/dist`;
	}
	// The Node the site asks for: an old generator may need it, and ssqch needs 24 or later.
	if (["eleventy", "docusaurus", "astro", "vitepress", "hexo", "gatsby", "next"].includes(id)) {
		let engines: unknown;
		try { engines = JSON.parse(readUtf8(path.join(dir, "package.json")) ?? "{}").engines?.node; } catch { /* no package.json */ }
		const pinned: Array<[string, string | undefined]> = [[".nvmrc", readUtf8(path.join(dir, ".nvmrc"))], [".node-version", readUtf8(path.join(dir, ".node-version"))], ["netlify.toml", /\bNODE_VERSION\s*=\s*"([^"]+)"/.exec(netlify)?.[1]], ["package.json's engines", typeof engines === "string" ? engines : undefined]];
		// A range open at the top (`>=16`) takes ssqch's Node too.
		const found = pinned.find(([, v]) => v !== undefined && /\d/.test(v) && !/^\s*>|\|\|/.test(v));
		const major = found === undefined ? undefined : Number(/(\d+)/.exec(found[1]!)![1]);
		if (found && major !== undefined && major < 24) needs.push(`The site asks for Node ${trim(found[1]!).replace(/^v/, "")} (${found[0]}), and ssqch needs 24 or later. Try the reference build on ssqch's Node first (old generators often build the same there); if it fails, give baseline the command with that Node (\`ssqch baseline "npx -y -p node@${major} -c '${command.replace(/'/g, "")}'"\`)`);
	}
	if (id === "mkdocs") {
		const requirements = ["requirements.txt", "requirements-docs.txt", "docs/requirements.txt", "requirements/docs.txt"].filter((f) => isFile(path.join(dir, f)));
		const venv = [".venv", "venv"].find((v) => isFile(path.join(dir, v, "bin", "mkdocs")) || isFile(path.join(dir, v, "Scripts", "mkdocs.exe")));
		if (venv && command === g.build) command = `${venv}/bin/mkdocs build`;
		const pyproject = readUtf8(path.join(dir, "pyproject.toml"));
		const imports = /\b(?:mkautodoc|mkdocstrings)\b/.test(readUtf8(path.join(dir, "mkdocs.yml")) ?? readUtf8(path.join(dir, "mkdocs.yaml")) ?? "");
		needs.push(`Python with MkDocs and the site's packages, in a virtual environment: ${requirements.length ? `\`pip install -r ${requirements[0]}\`` : pyproject ? "the packages pyproject.toml lists" : "`pip install mkdocs` and the theme and plugins mkdocs.yml names"}${imports && pyproject ? ", and `pip install -e .`: the API pages import the package itself" : ""}${venv ? ` (${venv} is there, so the command runs its mkdocs)` : "; then give baseline that environment's mkdocs (`ssqch baseline \".venv/bin/mkdocs build\" --from site`)"}`);
	}
	if (id === "jekyll") {
		const gemfile = readUtf8(path.join(dir, "Gemfile")) ?? "";
		if (/\bgithub-pages\b/.test(gemfile)) {
			const remote = spawnSync("git", ["remote", "get-url", "origin"], { cwd: dir, encoding: "utf8" }).stdout?.trim() ?? "";
			const nwo = /github\.com[:/]([^/]+\/[^/]+?)(?:\.git)?$/.exec(remote)?.[1];
			needs.push(`PAGES_REPO_NWO=${nwo ?? "<owner>/<repo>"} in the environment: the github-pages gem reads the repository's name from GitHub, and without it writes placeholder github.com/pages/ URLs on every page`);
		}
	}
	if (/\btailwindcss\b/.test(readUtf8(path.join(dir, "package.json")) ?? "") && !["eleventy", "astro", "docusaurus", "vitepress"].includes(id)) needs.push("Node and `npm install` first: the site builds its CSS with Tailwind");
	return { command, output, needs };
}

/** What the config has that did the done to-dos, each once: the first eight, and how many more. */
function doneList(done: Report["done"]): string {
	const names = [...new Set(done.map((d) => d.option))];
	const shown = names.slice(0, 8).map((o) => `\`${o}\``).join(", ");
	return names.length > 8 ? `${shown} and ${names.length - 8} more` : shown;
}

/** The report, as the terminal shows it. */
export function scoutText(report: Report, options: Pick<ScoutOptions, "writeDraft" | "patch">): string {
	let out = `Scouting the ${report.name} site in ${report.dir} (found ${report.detectedBy === "--from" ? "with --from" : report.detectedBy})${report.underWay ? `: a move under way, with ${report.configName ?? "an ssqch config"}` : ""}\n`;
	const { summary } = report;
	if (report.todo.length) out += `\n${report.todo.length} to do${summary.pages !== null ? ` across ${summary.pages} ${summary.pages === 1 ? "page" : "pages"}` : ""}: ${[[summary.ssqch, "ssqch does"], [summary.option, "an option does (the draft turns it on)"], [summary.notYet, "not in ssqch yet"], [summary.site, "the site's own code to port"]].filter(([n]) => n).map(([n, what]) => `${n} ${what}`).join(", ")}.\n`;
	if (report.done.length) out += `${report.todo.length ? "" : "\n"}${report.done.length} done already: ssqch.config.js has ${doneList(report.done)}.\n`;
	if (report.configError) out += `\nCouldn't read the site's config, so nothing counts as done yet: ${report.configError}\n`;
	out += `\nReference build\n  ${report.build.baseline}\n`;
	for (const need of report.build.needs) out += `  needs ${need}\n`;
	if (report.todo.length) {
		out += `\nTo do (${report.todo.length})\n`;
		const mark: Record<string, string> = { ssqch: "", option: "[option] ", "not-yet": "[not yet] ", site: "[port] " };
		for (const { at, what, status } of report.todo) out += `  ${mark[status]}${at}: ${what}\n`;
	}
	const left = report.draft.filter((f) => !f.there);
	if (report.draft.length) {
		out += `\nDraft (${left.length} to write${left.length < report.draft.length ? `, ${report.draft.length - left.length} there already` : ""})${options.writeDraft ? "" : ": --write-draft writes them, and never overwrites a file"}\n`;
		for (const f of report.draft) out += `  ${f.path} (${f.from})${f.there ? " [there already]" : ""}\n`;
	}
	if (report.edits.length) {
		out += `\nEdits (${report.edits.length})${options.patch !== undefined ? "" : ": --patch <file> writes them as a patch to review, and changes nothing"}\n`;
		for (const e of report.edits) out += `  ${e.path}${e.to ? ` -> ${e.to}` : ""}${e.changes.length && e.changes[0] !== "renamed" ? `: ${e.changes.join(", ")}` : ""}\n`;
	}
	if (!report.todo.length && !left.length && !report.edits.length) out += "\nNothing left to do that scout can see.\n";
	const c = report.compare;
	if (c) {
		out += `\nCompared with ${c.reference}\n`;
		if (c.built && c.output) out += `  Output from one ssqch build: ${c.output}\n`;
		if (c.problem) out += `  ${c.problem}\n${c.errors.map((e) => `  error: ${e}\n`).join("")}`;
		else if (c.same) out += "  No differences: ssqch's build is the same as the reference.\n";
		else if (c.summary) {
			out += `  ${c.summary.changed} changed, ${c.summary.added} only in ssqch's, ${c.summary.removed} only in the reference; ${c.summary.unchangedPages} pages and ${c.summary.unchangedFiles} other files the same\n`;
			for (const g of c.groups) out += `  ${g.files} ${g.files === 1 ? "file" : "files"}, ${g.kind} (first ${g.first}): ${[...g.removed.map((l) => `-${l.trim()}`), ...g.added.map((l) => `+${l.trim()}`)].join(" ").slice(0, 160)}\n`;
			if (c.summary.removed) out += `  If a script combines several builds, run it and check the final folder with \`ssqch diff --exact ${c.reference} <final-folder>\`.\n`;
			if (c.groups.length) out += `  The whole list: \`ssqch diff ${c.reference} ${c.output}\`\n`;
		}
	}
	if (options.writeDraft) out += `\nWrote ${left.length} draft ${left.length === 1 ? "file" : "files"}.\n`;
	if (options.patch !== undefined) out += `\nWrote ${report.edits.length} ${report.edits.length === 1 ? "edit" : "edits"} to ${options.patch}: read it, then \`git apply ${options.patch}\`${report.dir === "." ? "" : ` in ${report.dir}`}.\n`;
	if (c && !c.problem) out += c.same ? "\nNext: the move matches. Then ssqch's own features, one at a time, with a compare after each: `ssqch docs \"moving a site with an agent\"`.\n" : `\nNext: fix the biggest group above (one cause is often hundreds of files), then \`ssqch scout --compare\` again.\n`;
	else out += `\nNext: \`${report.build.baseline}\` builds the site with ${report.name} to compare with${report.edits.length ? " (before the patch, or with --commit)" : ""}; then \`ssqch build\` and \`ssqch diff .cache/ssqch/baseline/ref-1 <ssqch's output>\`, the biggest group first. \`ssqch docs --from ${report.generator}\` has ${report.name}'s words and trailhead, and \`ssqch docs "moving a site with an agent"\` the whole loop. Run scout again to see what's left.\n`;
	return out;
}

/** The report for machines: `--format json`. */
export function scoutJson(report: Report, options: Pick<ScoutOptions, "writeDraft" | "patch">): Record<string, unknown> {
	return {
		schemaVersion: 1,
		generator: report.generator,
		name: report.name,
		detectedBy: report.detectedBy,
		underWay: report.underWay,
		configError: report.configError,
		build: report.build,
		summary: report.summary,
		todo: report.todo,
		done: report.done,
		draft: report.draft,
		edits: report.edits,
		wroteDraft: options.writeDraft ? report.draft.filter((f) => !f.there).map((f) => f.path) : [],
		patch: options.patch ?? null,
		trailhead: `ssqch docs --from ${report.generator}`,
		...(report.compare ? { compare: report.compare } : {}),
	};
}

/** Writes a draft file, and its folder; scout never overwrites one (the report counts it as there already). */
function writeNew(dir: string, file: string, contents: string): void {
	const to = path.join(dir, file);
	if (fs.existsSync(to)) return;
	attempt(() => { fs.mkdirSync(path.dirname(to), { recursive: true }); fs.writeFileSync(to, contents, { flag: "wx" }); }, `writing ${file}`);
}

// ---- the patch ------------------------------------------------------------------------------

/** The plan's renames and edits as a git patch, with paths from the repository's top when the site is in one, so `git apply` in the site's folder applies it. */
export function patchOf(plan: Plan, dir: string): string {
	const prefix = spawnSync("git", ["rev-parse", "--show-prefix"], { cwd: dir, encoding: "utf8" }).stdout?.trim() ?? "";
	const at = (rel: string) => `${prefix}${rel}`.replace(/\\/g, "/");
	const renamed = new Map(plan.renames);
	const files = new Set([...plan.edits.map(([f]) => f), ...plan.renames.map(([f]) => f)]);
	let out = "";
	for (const file of [...files].sort(compareText)) {
		const to = renamed.get(file) ?? file;
		const before = readUtf8(path.join(dir, file)) ?? "";
		const after = plan.edits.find(([f]) => f === file)?.[2] ?? before;
		out += `diff --git a/${at(file)} b/${at(to)}\n`;
		if (to !== file) out += `rename from ${at(file)}\nrename to ${at(to)}\n`;
		if (before !== after) out += `--- a/${at(file)}\n+++ b/${at(to)}\n${unifiedHunks(before, after)}`;
	}
	return out;
}

/** The hunks of a unified diff between two texts, three lines of context, as `git apply` reads them. */
export function unifiedHunks(before: string, after: string): string {
	const split = (t: string) => (t === "" ? [] : t.split(/(?<=\n)/));
	const a = split(before);
	const b = split(after);
	const ops = lineOps(a, b);
	const CONTEXT = 3;
	let out = "";
	let i = 0;
	while (i < ops.length) {
		if (ops[i].kind === " ") { i++; continue; }
		let start = Math.max(0, i - CONTEXT);
		let end = i;
		// Extend through changes that are close enough to share context.
		for (;;) {
			while (end < ops.length && ops[end].kind !== " ") end++;
			let next = end;
			while (next < ops.length && ops[next].kind === " ") next++;
			if (next < ops.length && next - end <= CONTEXT * 2) { end = next; continue; }
			end = Math.min(ops.length, end + CONTEXT);
			break;
		}
		const slice = ops.slice(start, end);
		const aStart = ops[start].a;
		const bStart = ops[start].b;
		const aCount = slice.filter((o) => o.kind !== "+").length;
		const bCount = slice.filter((o) => o.kind !== "-").length;
		out += `@@ -${aCount ? aStart + 1 : aStart},${aCount} +${bCount ? bStart + 1 : bStart},${bCount} @@\n`;
		for (const o of slice) {
			const line = o.kind === "+" ? b[o.b] : a[o.a];
			out += `${o.kind}${line}${line.endsWith("\n") ? "" : "\n\\ No newline at end of file\n"}`;
		}
		i = end;
		start = end;
	}
	return out;
}

interface LineOp { kind: " " | "-" | "+"; a: number; b: number }

/** The lines kept, removed and added between `a` and `b`: Myers' diff, which is quick when the edits are few, as a draft's are. */
function lineOps(a: string[], b: string[]): LineOp[] {
	const n = a.length;
	const m = b.length;
	const max = n + m;
	const v = new Map<number, number>([[1, 0]]);
	const trace: Array<Map<number, number>> = [];
	outer: for (let d = 0; d <= max; d++) {
		trace.push(new Map(v));
		for (let k = -d; k <= d; k += 2) {
			let x = k === -d || (k !== d && (v.get(k - 1) ?? -1) < (v.get(k + 1) ?? -1)) ? v.get(k + 1)! : v.get(k - 1)! + 1;
			let y = x - k;
			while (x < n && y < m && a[x] === b[y]) { x++; y++; }
			v.set(k, x);
			if (x >= n && y >= m) break outer;
		}
	}
	const ops: LineOp[] = [];
	let x = n;
	let y = m;
	for (let d = trace.length - 1; d >= 0; d--) {
		const vd = trace[d];
		const k = x - y;
		const prevK = k === -d || (k !== d && (vd.get(k - 1) ?? -1) < (vd.get(k + 1) ?? -1)) ? k + 1 : k - 1;
		const prevX = vd.get(prevK) ?? 0;
		const prevY = prevX - prevK;
		while (x > prevX && y > prevY) { x--; y--; ops.push({ kind: " ", a: x, b: y }); }
		if (d > 0) {
			if (x === prevX) { y--; ops.push({ kind: "+", a: x, b: y }); }
			else { x--; ops.push({ kind: "-", a: x, b: y }); }
		}
	}
	return ops.reverse();
}

// ---- reading the site ----------------------------------------------------------------------

/** What the system said went wrong, in the words 0.7 printed (Rust's: `No such file or directory (os error 2)`). */
function reason(e: unknown): string {
	const err = e as NodeJS.ErrnoException;
	const words: Record<string, string> = { ENOENT: "No such file or directory", EACCES: "Permission denied", EPERM: "Operation not permitted", EISDIR: "Is a directory", ENOTDIR: "Not a directory", EEXIST: "File exists", ENOTEMPTY: "Directory not empty", EROFS: "Read-only file system", ENOSPC: "No space left on device" };
	if (process.platform !== "win32" && typeof err?.code === "string" && typeof err.errno === "number" && words[err.code]) return `${words[err.code]} (os error ${Math.abs(err.errno)})`;
	return e instanceof Error ? e.message : String(e);
}

/** Runs `step`, and fails with `what: <the reason>` when the file system refuses. */
function attempt(step: () => void, what: string): void {
	try { step(); } catch (e) { fail(`${what}: ${reason(e)}`); }
}

const utf8 = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });

/** A file's text, byte-order mark and all, or nothing when it can't be read or isn't UTF-8 (as 0.7 skipped such files). */
function readUtf8(file: string): string | undefined {
	try { return utf8.decode(fs.readFileSync(file)); } catch { return undefined; }
}

/** A file's text, or a failure that says why, after `what: `. */
function readStrict(file: string, what?: string): string {
	let bytes: Buffer;
	try { bytes = fs.readFileSync(file); } catch (e) { return fail(`${what ? `${what}: ` : ""}${reason(e)}`); }
	try { return utf8.decode(bytes); } catch { return fail(`${what ? `${what}: ` : ""}stream did not contain valid UTF-8`); }
}

/** A file's extension as 0.7 read it (`Path::extension`): none for `.gitignore`, `js` for `.eleventy.js`. */
function extensionOf(name: string): string {
	const dot = name.lastIndexOf(".");
	return dot <= 0 ? "" : name.slice(dot + 1);
}

const asciiLower = (s: string) => s.replace(/[A-Z]/g, (c) => c.toLowerCase());

/** `text` split into lines as Rust's `str::lines` does: at `\n` or `\r\n`, with no empty line after a final line break. */
function lines(text: string): string[] {
	const parts = text.split("\n");
	const last = parts.pop()!;
	const out = parts.map((line) => (line.endsWith("\r") ? line.slice(0, -1) : line));
	if (last !== "") out.push(last);
	return out;
}

/** `s` without any of `chars` at either end. */
function trimMatches(s: string, chars: string): string {
	let start = 0, end = s.length;
	while (start < end && chars.includes(s[start])) start++;
	while (end > start && chars.includes(s[end - 1])) end--;
	return s.slice(start, end);
}

// Rust's `trim`, `trim_start` and `split_whitespace`: Unicode's White_Space, which keeps a
// byte-order mark (U+FEFF) that JavaScript's `trim` takes off, and takes U+0085 it keeps.
const trim = (s: string) => s.replace(/^\p{White_Space}+|\p{White_Space}+$/gu, "");
const trimStart = (s: string) => s.replace(/^\p{White_Space}+/u, "");
const splitWhitespace = (s: string) => s.split(/\p{White_Space}+/u).filter((w) => w !== "");
/** A line's indentation, as Rust's `&l[..l.len() - l.trim_start().len()]`. */
const indentOf = (line: string) => line.slice(0, line.length - trimStart(line).length);

const occurrences = (text: string, word: string) => text.split(word).length - 1;
const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\#&~-]/g, "\\$&");
/** Letters and digits in any script, as Rust's `char::is_alphanumeric`. */
const IDENTIFIER = /^[\p{Alphabetic}\p{N}_$]+$/u;

interface Entry {
	/** From the walk's folder, with `/`. */
	rel: string;
	abs: string;
	name: string;
	isFile: boolean;
}

/**
 * Every file and folder under `root`, each folder's entries in the order of their names' bytes,
 * a folder before what's in it (walkdir's `sort_by_file_name`). Links aren't followed. `skip`
 * leaves an entry out, with what's under it. `strict` stops at a folder that can't be read; else
 * it's passed over. A `root` that's a file is the one entry, as walkdir has it (Zola's
 * `templates` can be a file).
 */
function walk(root: string, skip: (name: string, rel: string) => boolean, strict: boolean): Entry[] {
	const out: Entry[] = [];
	if (isFile(root)) return [{ rel: "", abs: root, name: path.basename(root), isFile: true }];
	const visit = (abs: string, rel: string) => {
		let dirents: fs.Dirent[];
		try {
			dirents = fs.readdirSync(abs, { withFileTypes: true });
		} catch (e) {
			// anyhow printed walkdir's error and then its cause, the same reason again.
			if (strict) fail(`IO error for operation on ${abs}: ${reason(e)}: ${reason(e)}`);
			return;
		}
		dirents.sort((a, b) => compareText(a.name, b.name));
		for (const d of dirents) {
			const childRel = rel === "" ? d.name : `${rel}/${d.name}`;
			if (skip(d.name, childRel)) continue;
			const childAbs = abs.endsWith(path.sep) ? abs + d.name : abs + path.sep + d.name;
			out.push({ rel: childRel, abs: childAbs, name: d.name, isFile: d.isFile() });
			if (d.isDirectory()) visit(childAbs, childRel);
		}
	};
	visit(root, "");
	return out;
}

/** A path's parts as Rust compares paths: `_site/` is `_site`, and `./_site` isn't. */
function components(p: string): string[] {
	const parts = p.split(process.platform === "win32" ? /[\\/]/ : "/");
	const out = parts.filter((part, i) => part !== "" && !(part === "." && i > 0));
	return p.startsWith("/") ? ["/", ...out] : out;
}

const samePath = (a: string, b: string) => components(a).join("\0") === components(b).join("\0");

// ---- Eleventy ------------------------------------------------------------------------------

const ELEVENTY_CONFIGS = [".eleventy.js", "eleventy.config.js", "eleventy.config.mjs", "eleventy.config.cjs"];
/** Files whose front matter and markup are rewritten. */
const TEMPLATE_EXTENSIONS = ["md", "markdown", "njk", "liquid", "html", "hbs", "handlebars", "mustache", "edge", "ejs"];

/** Front matter keys, and their names in data files: [Eleventy's, ssqch's], from the table of other generators' words. */

// The patterns are 0.7's, in Rust's regex syntax, where `\w`, `\s` and `\b` know every script
// (`pluginÉté` is one name).
const NAVIGATION_FILTER = rustRegExp(String.raw`\|\s*eleventyNavigation(?:Breadcrumb|ToHtml|ToMarkdown)?\b|\beleventyNavigation(?:Breadcrumb|ToHtml|ToMarkdown)?\s*\(`);
const DATA_FILE = rustRegExp(String.raw`\.11tydata\.(js|cjs|mjs|json|ya?ml|toml)$`);
const IMAGE_ATTR = rustRegExp(String.raw`\beleventy:(widths|ignore)\b`, "g");
const TEMPLATE_GLOBAL = rustRegExp(String.raw`\beleventy\.(generator|version)\b`, "g");
const CALL = rustRegExp(String.raw`\.\s*(addFilter|addAsyncFilter|addNunjucksFilter|addLiquidFilter|addNunjucksAsyncFilter|addShortcode|addAsyncShortcode|addNunjucksShortcode|addNunjucksAsyncShortcode|addLiquidShortcode|addPairedShortcode|addPairedAsyncShortcode|addPairedNunjucksShortcode|addPairedNunjucksAsyncShortcode|addPairedLiquidShortcode|addNunjucksTag|addLiquidTag|addNunjucksGlobal|addMarkdownHighlighter|addCollection|addTransform|addGlobalData|addPlugin|addPassthroughCopy|addWatchTarget|addBundle|setLibrary|addDataExtension|addTemplateFormats|setTemplateFormats|addLayoutAlias|on)\s*\(\s*(?:["'\x60]([^"'\x60]*)["'\x60]|([A-Za-z_$][\w$.]*))?`, "g");
const SETTING = rustRegExp(String.raw`\b(input|output|includes|layouts|data|markdownTemplateEngine|htmlTemplateEngine|pathPrefix)\s*:\s*["'\x60]([^"'\x60]*)["'\x60]`, "g");
const FORMATS = rustRegExp(String.raw`templateFormats\s*:\s*\[([^\]]*)\]`);
const REQUIRE = rustRegExp(String.raw`(?:require\(\s*|from\s+)["'](@11ty/[\w./-]+|markdown-it[\w-]*|eleventy-[\w-]+|@[\w-]+/eleventy-[\w-]+)["']`, "g");

/** A setting's value from the config, written as a string: `output: "dist"`. */
const setting = (code: string, key: string) => [...code.matchAll(SETTING)].find((c) => c[1] === key)?.[2];

/**
 * JavaScript with its comments blanked out (same length, newlines kept), so a commented-out
 * `// markdownTemplateEngine: "njk"` or `addFilter` isn't read as config, and offsets and line
 * numbers still match the source.
 */
export function blankComments(js: string): string {
	const out = js.split("");
	const blank = (from: number, to: number) => {
		for (let k = from; k < to; k++) if (out[k] !== "\n") out[k] = " ";
	};
	let i = 0;
	while (i < js.length) {
		const c = js[i];
		if (c === "\"" || c === "'" || c === "`") {
			i++;
			while (i < js.length && js[i] !== c && (c === "`" || js[i] !== "\n")) i += js[i] === "\\" ? 2 : 1;
			i++;
		} else if (c === "/" && js[i + 1] === "/") {
			const at = js.indexOf("\n", i);
			const end = at === -1 ? js.length : at;
			blank(i, end);
			i = end;
		} else if (c === "/" && js[i + 1] === "*") {
			const at = js.indexOf("*/", i + 2);
			const end = at === -1 ? js.length : at + 2;
			blank(i, end);
			i = end;
		} else i++;
	}
	return out.join("");
}

/** The package (or file) a config's `name` comes from: `const name = require("x")`, `import name from "x"`, or `const { name } = require("x")`. */
function pluginPackage(code: string, name: string): string | undefined {
	const base = name.split(".")[0];
	if (base === "" || !IDENTIFIER.test(base)) return undefined;
	const id = escapeRegex(base);
	const re = rustRegExp(String.raw`(?:\b(?:const|let|var)\s+(?:${id}|\{[^}]*\b${id}\b[^}]*\})\s*=\s*(?:await\s+)?(?:require|import)\(\s*|\bimport\s+(?:${id}(?:\s*,\s*(?:\{[^}]*\}|\*\s+as\s+[A-Za-z_$][\w$]*))?|(?:[A-Za-z_$][\w$]*\s*,\s*)?\{[^}]*\b${id}\b[^}]*\}|\*\s+as\s+${id})\s+from\s+)["'\x60]([^"'\x60]+)["'\x60]`);
	return re.exec(code)?.[1];
}

/** The plan for the Eleventy site in `dir`. */
export function eleventy(dir: string): Plan {
	if (!isDir(dir)) fail(`${dir} isn't a folder`);
	const config = ELEVENTY_CONFIGS.find((name) => isFile(path.join(dir, name)));
	const configText = config === undefined ? "" : readStrict(path.join(dir, config), `reading ${config}`);
	const output = setting(blankComments(configText), "output") ?? "_site";
	const plan: Plan = { from: "Eleventy", renames: [], edits: [], newFiles: [], byHand: [] };
	const extensions = new Set<string>();

	const entries = walk(dir, (name, rel) => name.startsWith(".git") || name === "node_modules" || name === ".cache" || samePath(rel, output), true);
	const isTemplate = (name: string) => TEMPLATE_EXTENSIONS.includes(asciiLower(extensionOf(name)));
	// Templates that call eleventy-navigation's filter read `eleventyNavigation` themselves:
	// renaming it to `nav` would empty their navigation (lit.dev).
	const readsNavigation = entries.some((e) => e.isFile && isTemplate(e.name) && NAVIGATION_FILTER.test(readUtf8(e.abs) ?? ""));
	const keep = readsNavigation ? ["eleventyNavigation"] : [];
	const major = eleventyMajor(dir);
	// Eleventy's input folder: what's outside it (notes, a README) isn't one of the site's pages.
	const dataEngine = /\bdataTemplateEngine\s*:\s*["'\x60](?!false)[^"'\x60]+["'\x60]/.test(blankComments(configText));
	const input = config === undefined ? "." : (setting(blankComments(configText), "input") ?? ".").replace(/^\.\//, "").replace(/\/+$/, "");
	const inInput = (rel: string) => input === "" || input === "." || rel === input || rel.startsWith(`${input}/`);
	if (major !== undefined && major < 2) keep.push("eleventy.generator");
	if (readsNavigation) {
		plan.byHand.push([".", "`eleventyNavigation` front matter was left as it is, because templates call the `eleventyNavigation` filter, which reads it. To keep that filter, define it with the package's own function: `import navigation from \"@11ty/eleventy-navigation/eleventy-navigation.js\"`, then `filters: { eleventyNavigation: (pages, key) => navigation.findNavigationEntries(pages, key) }`. To move to ssqch's navigation instead (`pagesTree`), rename it to `nav` (`ssqch docs nav`)", { defines: ["filters.eleventyNavigation"] }]);
	} else {
		// Listed, not renamed: `nav` is ssqch's navigation, which builds the tree its own way.
		const navPages = entries.filter((e) => e.isFile && isTemplate(e.name) && /^eleventyNavigation\s*:/m.test(readUtf8(e.abs) ?? "")).map((e) => e.rel);
		if (navPages.length) plan.byHand.push([navPages[0], `\`eleventyNavigation\` front matter (in ${navPages.length} ${navPages.length === 1 ? "page" : "pages"}; this is the first): ssqch's navigation reads \`nav\`, with the same \`key\`, \`parent\`, \`order\` and \`title\`, as a tree from \`pagesTree(collections.all)\` (\`ssqch docs pagesTree\`). Rename it when the templates move to that; until then nothing reads it`]);
	}
	for (const entry of entries) {
		if (!entry.isFile) continue;
		const { rel, name } = entry;
		const ext = asciiLower(extensionOf(name));
		if (DATA_FILE.test(name)) plan.renames.push([rel, rel.replace(DATA_FILE, ".data.$1")]);
		if (name.endsWith(".11ty.js") || name.endsWith(".11ty.cjs")) {
			plan.byHand.push([rel, "JavaScript templates don't run in ssqch: rewrite it as a template, or as an engine of your own (`engines` in the config)"]);
			continue;
		}
		if (ext === "webc") {
			plan.byHand.push([rel, "WebC isn't supported: rewrite it as a template, with custom elements from `ssqch/elements` for the interactive parts"]);
			continue;
		}
		const template = TEMPLATE_EXTENSIONS.includes(ext);
		// Data is what Eleventy read as data: its data folder and the data files beside templates, all
		// in its input folder. A JSON file elsewhere (a saved report, a tool's settings) isn't.
		const data = inInput(rel) && (DATA_FILE.test(name) || (["json", "yaml", "yml"].includes(ext) && !name.startsWith("package")));
		if (!template && !data) continue;
		const text = readUtf8(entry.abs);
		if (text === undefined) continue;
		if (template) extensions.add(ext === "markdown" ? "md" : ext);
		if (template && javascriptFrontMatter(text)) {
			plan.byHand.push([`${rel}:1`, "JavaScript front matter (`---js`) stops the build. Move static fields to YAML, especially `draft: true`, and computed values to a .data.js file. See `ssqch docs --from eleventy`"]);
			// A patch mustn't edit JavaScript as though it were YAML.
			continue;
		}
		if (template && text.includes("CollectionItem")) {
			for (const tag of text.matchAll(TEMPLATE_CODE)) {
				const implicit = /\|\s*(get(?:Previous|Next)CollectionItem)\b\s*(?:\(\s*\)\s*)?(?=[.|%}\-])/.exec(tag[0]);
				if (!implicit) continue;
				plan.byHand.push([`${rel}:${occurrences(text.slice(0, tag.index), "\n") + 1}`, `\`${implicit[1]}\` uses the current page. Check the previous and next links. To choose another page, pass it to the filter. See \`ssqch docs navPager\``, { status: "ssqch", docs: "navPager" }]);
				break;
			}
		}
		let [next, changes] = template ? rewriteTemplate(text, ext === "md" || ext === "markdown", keep) : rewriteData(text, keep);
		// Eleventy's `dataTemplateEngine` rendered a data file's strings; ssqch doesn't. A string
		// that's only a literal through `url` is that literal (a11yproject.com: 27 in 4 files).
		if (data && dataEngine && /\{\{|\{%/.test(next)) {
			const [unwrapped, literals, left] = unwrapUrlLiterals(next);
			if (literals) { next = unwrapped; changes = [...changes, `${literals} \`{{ "/x/" | url }}\` -> "/x/" (dataTemplateEngine rendered them)`]; }
			if (left) plan.byHand.push([rel, `${left} ${left === 1 ? "value has" : "values have"} template code (\`{{ }}\` or \`{% %}\`), which Eleventy's \`dataTemplateEngine\` rendered and ssqch prints as written: write the value itself, or compute it in a \`.data.js\` file`]);
		}
		if (changes.length) plan.edits.push([rel, changes, next]);
		if (template && (text.includes("eleventy.env") || text.includes("eleventy.directories"))) plan.byHand.push([rel, "`eleventy.env` and `eleventy.directories` aren't there: use `ssqch.env` and `ssqch.serving`"]);
		if (template && inInput(rel) && keep.includes("eleventy.generator") && text.search(TEMPLATE_GLOBAL) !== -1) plan.byHand.push([rel, `\`eleventy.generator\` and \`eleventy.version\` left as they are: Eleventy ${major} printed nothing for them, so in ssqch they print nothing too and the output matches. \`ssqch.generator\` prints "SiteSquatch v${VERSION}" when the move is done`]);
	}

	packageFiles(dir, plan, entries);
	// `.eleventyignore` (at the top or in the input folder): the same globs in the draft's `ignore`,
	// or a file Eleventy never read becomes a page (a11yproject.com's `src/css/homepage.md`).
	const ignored: string[] = [];
	for (const at of [".eleventyignore", input && input !== "." ? `${input}/.eleventyignore` : ""]) {
		if (!at) continue;
		const text = readUtf8(path.join(dir, ...at.split("/")));
		if (text === undefined) continue;
		const base = at.includes("/") ? `${at.slice(0, at.lastIndexOf("/"))}/` : "";
		for (const line of lines(text)) {
			const glob = trim(line);
			if (glob === "" || glob.startsWith("#") || glob.startsWith("!")) continue;
			const rel = `${base}${glob.replace(/^\.\//, "")}`.replace(/\/$/, "/**");
			ignored.push(rel.startsWith(`${input}/`) && input !== "." ? rel.slice(input.length + 1) : rel);
		}
	}
	// `eleventyConfig.ignores.add("src/drafts/**")`: from the project root, as `.eleventyignore`'s.
	for (const m of blankComments(configText).matchAll(/\.ignores\.add\(\s*["'\x60]([^"'\x60]+)["'\x60]\s*\)/g)) {
		const rel = m[1].replace(/^\.\//, "").replace(/\/$/, "/**");
		ignored.push(rel.startsWith(`${input}/`) && input !== "." ? rel.slice(input.length + 1) : rel);
	}
	// Which files the draft's `ignore` came from, for its comment.
	let ignoredFrom = ".eleventyignore";
	// Eleventy skips what `.gitignore` names (a drafts folder, notes); ssqch builds every file in
	// the input folder, so the move would publish them.
	if (!/setUseGitIgnore\(\s*false/.test(blankComments(configText))) {
		// `--directory` names a folder that's ignored whole (`drafts/`) once.
		const found = spawnSync("git", ["-C", dir, "ls-files", "-z", "--others", "--ignored", "--exclude-standard", "--directory", "--", input || "."], { encoding: "utf8", maxBuffer: 32 * 1024 * 1024 });
		const page = /\.(md|markdown|html|njk|liquid|hbs|ejs|haml|pug|webc|11ty\.c?js)$/;
		// The output (ssqch leaves it out itself), the installs and the caches aren't the site's.
		const built = (rel: string) => samePath(rel.replace(/\/$/, ""), output) || /(^|\/)(_site|\.cache|node_modules)\//.test(rel) || (output !== "." && rel.startsWith(`${output.replace(/^\.\//, "").replace(/\/$/, "")}/`));
		const holdsPages = (rel: string): boolean => {
			if (!rel.endsWith("/")) return page.test(rel);
			try { return fs.readdirSync(path.join(dir, rel), { recursive: true }).map(String).some((f) => page.test(f) && !f.split(path.sep).includes("node_modules")); } catch { return false; }
		};
		const hidden = (found.status === 0 ? found.stdout.split("\0") : []).filter((rel) => rel !== "" && !built(rel) && holdsPages(rel)).sort(compareText);
		if (hidden.length) {
			const globs = hidden.map((rel) => {
				const inside = input && input !== "." && rel.startsWith(`${input}/`) ? rel.slice(input.length + 1) : rel;
				return inside.endsWith("/") ? `${inside}**` : inside;
			});
			ignoredFrom = ignored.length ? ".eleventyignore and .gitignore" : ".gitignore";
			ignored.push(...globs.filter((glob) => !ignored.includes(glob)));
			const named = `${hidden.slice(0, 3).join(", ")}${hidden.length > 3 ? ", ..." : ""}`;
			plan.byHand.push([hidden[0], `\`.gitignore\` hides pages from Eleventy (${named}), and ssqch doesn't read it, so they'd be published. The draft's \`ignore\` lists ${globs.length === 1 ? "it" : "them"} (${globs.slice(0, 3).map((g) => `\`${g}\``).join(", ")}${globs.length > 3 ? ", ..." : ""}); add what you ignore later too`, { code: "eleventy-gitignore", status: "option", defines: [`has:ignore:${globs.join("\n")}`] }]);
		}
	}
	// Eleventy's highlighter takes a fence's lines after a slash (```` ```js/1,3 ````), which ssqch
	// reads as another language, and leaves the block plain.
	listSyntax(plan, entries.filter((e) => e.isFile && /\.(md|markdown)$/.test(e.name)), [["fences with line marks after a slash (```` ```js/1 ````)", /^[ \t]*(```|~~~)[A-Za-z0-9+#-]+\/[0-9,\/ -]*[ \t]*$/m, "ssqch marks lines with braces, from 1 (```` ```js {2} ````), and leaves such a block unhighlighted: `ssqch docs --from eleventy` has a `preprocess` that rewrites them", "eleventy-fence-lines", "site"]]);
	// The site's own modules the config passes `eleventyConfig` to: their calls count as the config's.
	const followed = config === undefined ? new Map<string, string>() : helperModules(dir, config, configText);
	const helpers: Array<[string, Array<[string, string]>]> = [];
	const helperLists: Array<[string, string, Todo?]> = [];
	let helperText = "";
	for (const rel of new Set(followed.values())) {
		const text = readUtf8(path.join(dir, ...rel.split("/")));
		if (text === undefined) continue;
		const [, list, ported] = draftConfig(rel, text, extensions);
		// Its packages are listed by `modulesUsingEleventy`, with their lines.
		helperLists.push(...list.filter(([at]) => at !== rel));
		helpers.push([rel, ported]);
		helperText += `\n${blankComments(text)}`;
	}
	const ports = config === undefined ? [] : undefinedFilters(entries, blankComments(configText) + helperText, readsNavigation, plan);
	modulesUsingEleventy(entries, config, plan);
	outputChanges(entries, configText, input, plan);
	otherBuildTools(dir, plan);
	if (config !== undefined) {
		const [source, byHand] = draftConfig(config, configText, extensions, ports, major, helpers, new Set(followed.keys()), ignored, ignoredFrom);
		plan.byHand.push(...byHand, ...helperLists);
		plan.newFiles.push(["ssqch.config.js", `a first draft, from ${config}`, source]);
	} else {
		plan.byHand.push([".", `no Eleventy config here (${ELEVENTY_CONFIGS.join(", ")}): is this the site's folder?`]);
	}
	return plan;
}

const HTML_TAG = /<[A-Za-z][^<>]*>/g;
const TEMPLATE_TAG = /\{\{.*?\}\}|\{%.*?%\}/gs;

/** A template with ssqch's front matter keys, image attributes and globals, leaving the keys in `keep` as they are. */
export function rewriteTemplate(text: string, markdown: boolean, keep: readonly string[] = []): [string, string[]] {
	const changes: string[] = [];
	// Front matter: the keys at the start of a line, in the block at the top.
	let front = "", body = text;
	if (text.startsWith("---")) {
		const end = text.indexOf("\n---", 3);
		if (end !== -1) {
			front = text.slice(0, end + 4);
			body = text.slice(end + 4);
		}
	}
	// Front matter keys aren't renamed: Eleventy's (`eleventyComputed`, `eleventyExcludeFromCollections`,
	// `templateEngineOverride`) work in ssqch as they are, and say ssqch's name once (lit D7: an edit
	// to every page that needed none).

	// In the body, only where the names mean something: an attribute inside an HTML tag, a
	// global inside a template tag. A post about Eleventy keeps its prose, and in Markdown its
	// code samples.
	let attrs = false, globals = false;
	body = outsideCode(body, markdown, (part) => {
		const tagged = part.replace(HTML_TAG, (tag) => {
			if (tag.search(IMAGE_ATTR) !== -1) attrs = true;
			return tag.replace(IMAGE_ATTR, "ssqch:$1");
		});
		// Eleventy 1 printed nothing for `eleventy.generator` (a11yproject.com's 112 pages had
		// `content=""`): rewritten, every page would change. `keep` has it then.
		if (keep.includes("eleventy.generator")) return tagged;
		return tagged.replace(TEMPLATE_TAG, (tag) => {
			if (tag.search(TEMPLATE_GLOBAL) !== -1) globals = true;
			return tag.replace(TEMPLATE_GLOBAL, "ssqch.$1");
		});
	});
	if (attrs) changes.push("eleventy:widths/ignore -> ssqch:widths/ignore");
	if (globals) changes.push("eleventy.generator/version -> ssqch.generator/version");
	return [front + body, changes];
}

/**
 * `text` with `change` applied to everything that isn't a code sample. In Markdown, that leaves
 * out fenced blocks and `inline code`; other templates have no code samples to tell apart, so all
 * of the text is changed.
 */
function outsideCode(text: string, markdown: boolean, change: (part: string) => string): string {
	if (!markdown) return change(text);
	let out = "";
	let fence: string | undefined;
	let prose = "";
	for (let start = 0; start < text.length;) {
		const nl = text.indexOf("\n", start);
		const end = nl === -1 ? text.length : nl + 1;
		const line = text.slice(start, end);
		start = end;
		const trimmed = trimStart(line);
		const marker = trimmed.startsWith("```") ? "```" : trimmed.startsWith("~~~") ? "~~~" : undefined;
		if (fence === undefined && marker !== undefined) {
			out += changeProse(prose, change);
			prose = "";
			fence = marker;
			out += line;
		} else if (fence !== undefined && marker === fence) {
			fence = undefined;
			out += line;
		} else if (fence !== undefined) {
			out += line;
		} else {
			prose += line;
		}
	}
	return out + changeProse(prose, change);
}

/** Prose with `change` applied around its `inline code`. */
function changeProse(prose: string, change: (part: string) => string): string {
	// Between the first and second backtick, the third and fourth, and so on, is code.
	return prose.split("`").map((part, i) => (i % 2 === 1 ? part : change(part))).join("`");
}

/** A data file with ssqch's names for the keys Eleventy reads: only where they're keys (`"eleventyComputed":`, `eleventyComputed:`), not in values. */
/**
 * A data file's `"{{ '/about/' | url }}"` as the literal (`"/about/"`), normalized as Eleventy's
 * `url` normalized it; and how many other strings have template code. JSON and YAML strings (a
 * JSON string's own quotes inside it are `\"`).
 */
export function unwrapUrlLiterals(text: string): [string, number, number] {
	let literals = 0;
	const out = text.replace(/\{\{-?\s*(\\?["'])([^"'{}\\]*)\1\s*\|\s*url\s*-?\}\}/g, (_, _q: string, value: string) => {
		literals++;
		return value === "" ? "." : value.startsWith("/") && !value.startsWith("//") ? path.posix.normalize(value) : value;
	});
	const left = (out.match(/\{\{|\{%/g) ?? []).length;
	return [out, literals, left];
}

/** A data file as the import leaves it: Eleventy's keys work in ssqch as they are, so nothing changes (kept for the plan's shape). */
export function rewriteData(text: string, _keep: readonly string[] = []): [string, string[]] {
	return [text, []];
}

// ---- filters the templates use that nothing defines --------------------------------------------

/**
 * Eleventy's own filters and shortcodes, and its plugins', that a template can use without the
 * config defining them: what each is in ssqch, and a port for the draft when it's small.
 */
const ELEVENTY_FILTERS: Record<string, { say: string; port?: string }> = {
	slug: { say: "Eleventy's built-in `slug` (the slugify package): ssqch's is `slugify`, which drops `.` and other punctuation that `slug` keeps. For the same ids, port it: `slug: (s) => slugify(String(s), { lower: true })` with `import slugify from \"slugify\"`" },
	log: { say: "Eleventy's built-in `log`: ported into the draft (it prints the value and passes it on)", port: "(value) => {\n\t\t\tconsole.log(value);\n\t\t\treturn value;\n\t\t}" },
	getCollectionItemIndex: { say: "Eleventy's built-in, ported into the draft: pass the page, `collection | getCollectionItemIndex(page)`", port: "(collection, page) => collection.findIndex((item) => item.url === page.url)" },
	getCollectionItem: { say: "Eleventy's built-in, ported into the draft: pass the page, `collection | getCollectionItem(page)`", port: "(collection, page) => collection.find((item) => item.url === page.url)" },
	inputPathToUrl: { say: "Eleventy's built-in: link to the page's URL itself (`collections` items have `url`), or a filter of your own that looks it up" },
	renderTemplate: { say: "Eleventy's render plugin: a container (`::: name`) or an include does the same in ssqch" },
	renderFile: { say: "Eleventy's render plugin: an `{% include %}` of the file" },
	rssLastUpdatedDate: { say: "the RSS plugin's old name: `rssPlugin()` from \"ssqch/rss\" has it (and `getNewestCollectionItemDate(collection) | dateToRfc3339`, its new one)" },
	rssDate: { say: "the RSS plugin's old name: `rssPlugin()` from \"ssqch/rss\" has it (and `dateToRfc3339`, its new one)" },
	getNewestCollectionItemDate: { say: "the RSS plugin's: `rssPlugin()` from \"ssqch/rss\" has it" },
	dateToRfc3339: { say: "the RSS plugin's: `rssPlugin()` from \"ssqch/rss\" has it" },
	dateToRfc822: { say: "the RSS plugin's: `rssPlugin()` from \"ssqch/rss\" has it" },
	absoluteUrl: { say: "the RSS plugin's: `rssPlugin()` from \"ssqch/rss\" has it" },
	htmlToAbsoluteUrls: { say: "the RSS plugin's: `rssPlugin()` from \"ssqch/rss\" has it (or `feedHtml`)" },
	htmlBaseUrl: { say: "Eleventy's HtmlBasePlugin. Use `absoluteUrl(path, site.url)` for a whole address or `base` for a subpath" },
	eleventyNavigationBreadcrumb: { say: "eleventy-navigation's: `navBreadcrumbs(nav, page.url)` with `nav` front matter (`ssqch docs navBreadcrumbs`)" },
	eleventyNavigationToHtml: { say: "eleventy-navigation's: `navTree(nav, page.url)` and a template that writes the list (`ssqch docs navTree`)" },
	eleventyNavigationToMarkdown: { say: "eleventy-navigation's: `navTree(nav, page.url)` and a template that writes the list (`ssqch docs navTree`)" },
};

/** Tags the template languages have themselves, which a `{% name %}` isn't a shortcode for. */
const BUILT_IN_TAGS = new Set(["if", "elif", "elseif", "elsif", "else", "endif", "for", "endfor", "empty", "set", "endset", "macro", "endmacro", "call", "endcall", "import", "from", "include", "extends", "block", "endblock", "filter", "endfilter", "raw", "endraw", "verbatim", "endverbatim", "asyncEach", "endeach", "asyncAll", "endall", "ifAsync", "assign", "capture", "endcapture", "case", "when", "endcase", "comment", "endcomment", "cycle", "decrement", "increment", "echo", "break", "continue", "unless", "endunless", "render", "layout", "liquid", "tablerow", "endtablerow", "with", "endwith", "autoescape", "endautoescape", "setAsync"]);

let engineFilterNames: Set<string> | undefined;

/** Every filter the template languages have themselves, and ssqch's: what a template can use that no config defines. */
function knownFilters(): Set<string> {
	if (engineFilterNames) return engineFilterNames;
	const names = new Set<string>([...BUILTIN_FILTERS.map(([name]) => name), ...TABLE.filter((r) => r.kind === "filter" && r.alias).map((r) => r.word)]);
	for (const name of Object.keys(jinjaFilters((t) => t))) names.add(name);
	for (const name of Object.keys(jinjaFilters((t) => t, "njk"))) names.add(name);
	// Nunjucks' own (`safe`, `dump`), which ssqch's engines keep.
	for (const name of Object.keys((new nunjucks.Environment() as unknown as { filters: Record<string, unknown> }).filters)) names.add(name);
	try {
		const { Liquid } = createRequire(import.meta.url)("liquidjs") as { Liquid: new () => { filters: Record<string, unknown> } };
		for (const name of Object.keys(new Liquid().filters)) names.add(name);
	} catch { /* without liquidjs, its filters read as unknown */ }
	return (engineFilterNames = names);
}

const TEMPLATE_CODE = /\{\{[\s\S]*?\}\}|\{%[\s\S]*?%\}/g;
const PIPE_FILTER = /\|\s*([A-Za-z_][\w]*)/g;
const TAG_NAME = /^\{%-?\s*([A-Za-z_][\w]*)/;

/**
 * The filters and shortcodes templates use that nothing defines: not the template languages, not
 * ssqch, and not the Eleventy config (a11y #5). Each goes in the list once, with how many
 * templates use it and the first place; Eleventy's own and its plugins' say what they are in
 * ssqch, and the small ones come back as ports for the draft's `filters`.
 */
function undefinedFilters(entries: Entry[], config: string, readsNavigation: boolean, plan: Plan): Array<[string, string]> {
	// Only the site's templates: what's in Eleventy's input folder (lit.dev's `samples/` aren't pages).
	const input = (setting(config, "input") ?? ".").replace(/^\.\//, "").replace(/\/+$/, "");
	const inInput = (rel: string) => input === "" || input === "." || rel === input || rel.startsWith(`${input}/`);
	const defined = new Set<string>();
	for (const c of config.matchAll(CALL)) {
		if (c[2] !== undefined && /Filter|Shortcode|Tag|Global/.test(c[1])) defined.add(c[2]);
	}
	const known = knownFilters();
	const uses = new Map<string, { first: string; templates: Set<string> }>();
	for (const entry of entries) {
		if (!entry.isFile || !inInput(entry.rel) || !["njk", "liquid", "md", "markdown", "html"].includes(asciiLower(extensionOf(entry.name)))) continue;
		const text = readUtf8(entry.abs);
		if (text === undefined || (!text.includes("{{") && !text.includes("{%"))) continue;
		for (const tag of text.matchAll(TEMPLATE_CODE)) {
			const found: string[] = [];
			// Quoted text inside a tag isn't code: `{{ "a | b" }}`.
			const code = tag[0].replace(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'/g, "\"\"");
			for (const m of code.matchAll(PIPE_FILTER)) found.push(m[1]);
			const name = TAG_NAME.exec(code)?.[1];
			if (name !== undefined && tag[0].startsWith("{%") && !BUILT_IN_TAGS.has(name)) found.push(name);
			for (const name of found) {
				if (defined.has(name) || (known.has(name) && !Object.hasOwn(ELEVENTY_FILTERS, name))) continue;
				if (readsNavigation && name === "eleventyNavigation") continue;
				const line = occurrences(text.slice(0, tag.index), "\n") + 1;
				const use = uses.get(name) ?? { first: `${entry.rel}:${line}`, templates: new Set<string>() };
				use.templates.add(entry.rel);
				uses.set(name, use);
			}
		}
	}
	// A paired shortcode's end tag (`{% endcallout %}`) goes with its start.
	for (const name of [...uses.keys()]) {
		const opens = name.slice(3);
		if (name.startsWith("end") && opens !== "" && (uses.has(opens) || defined.has(opens) || known.has(opens) || BUILT_IN_TAGS.has(opens))) uses.delete(name);
	}
	const ports: Array<[string, string]> = [];
	for (const [name, use] of [...uses].sort(([a], [b]) => compareText(a, b))) {
		const where = use.templates.size === 1 ? "" : ` (in ${use.templates.size} templates; this is the first)`;
		const eleventy = Object.hasOwn(ELEVENTY_FILTERS, name) ? ELEVENTY_FILTERS[name] : undefined;
		if (eleventy?.port) ports.push([name, eleventy.port]);
		const plugin = eleventy?.say.includes("rssPlugin()") ? ["plugin:ssqch/rss"] : [];
		plan.byHand.push([use.first, eleventy ? `\`${name}\`${where}: ${eleventy.say}` : `\`${name}\`${where} is a filter or shortcode nothing defines: not the template language, not ssqch, not the Eleventy config. A plugin's, or one a helper module adds? Port it to \`filters\``, { defines: [`filters.${name}`, ...plugin] }]);
	}
	return ports;
}

const RELATIVE_IMPORT = /(?:\brequire\(\s*|\bimport\s*\(\s*|\bfrom\s+)["'](\.{1,2}\/[^"']+)["']/g;
const HELPER_CALL = /\.\s*(?:addFilter|addAsyncFilter|addNunjucksFilter|addLiquidFilter|addNunjucksAsyncFilter|addShortcode|addAsyncShortcode|addPairedShortcode|addNunjucksShortcode|addLiquidShortcode|addCollection|addTransform|addGlobalData|addPlugin|addPassthroughCopy|setLibrary)\s*\(/;

/**
 * The site's own modules, from the config on, that call Eleventy's `add*` methods (blog #2: a
 * `registerSiteFilters(config)` in `lib/` hid 11 filters, 2 collections and a transform; lit D4:
 * a plugin of the site's own). Followed through relative imports, inside the site. By what the
 * importing file wrote (`./lib/filters.js`), each module's path from the site's folder.
 */
function helperModules(dir: string, config: string, configText: string): Map<string, string> {
	const found = new Map<string, string>();
	const seen = new Set<string>([config]);
	const queue: Array<[string, string]> = [[config, configText]];
	while (queue.length) {
		const [rel, text] = queue.shift()!;
		for (const m of blankComments(text).matchAll(RELATIVE_IMPORT)) {
			const base = path.posix.join(path.posix.dirname(rel), m[1]);
			if (base.startsWith("..")) continue;
			const target = [base, `${base}.js`, `${base}.cjs`, `${base}.mjs`, `${base}/index.js`].find((p) => isFile(path.join(dir, ...p.split("/"))));
			if (target === undefined) continue;
			// Another file's name for a module already followed.
			if (seen.has(target)) {
				if ([...found.values()].includes(target)) found.set(m[1], target);
				continue;
			}
			seen.add(target);
			const next = readUtf8(path.join(dir, ...target.split("/")));
			if (next === undefined) continue;
			if (HELPER_CALL.test(blankComments(next))) found.set(m[1], target);
			queue.push([target, next]);
		}
	}
	return found;
}

/**
 * Eleventy's packages in the site's other modules (blog #3): a data file that runs eleventy-img or
 * eleventy-fetch itself, a helper the config imports. The config's are listed with the rest of it.
 */
function modulesUsingEleventy(entries: Entry[], config: string | undefined, plan: Plan): void {
	const inData: Record<string, string> = {
		"@11ty/eleventy-img": "`image(src, options)` from \"ssqch/image\" in a data file (the URLs and sizes, without markup), or `imageUrl(src)` in a template",
		"@11ty/eleventy-fetch": "`fetch(url, { cache: \"1d\" })`, from \"ssqch\" in a data file: it keeps a copy in `.cache/ssqch/fetch/` as eleventy-fetch kept one in `.cache`",
	};
	for (const entry of entries) {
		// The ssqch config's imports of Eleventy's packages are the move's own (an identical first
		// build keeps them on purpose): they're what makes the Eleventy config's to-dos done.
		if (!entry.isFile || entry.rel === config || CONFIG_FILES.includes(entry.rel) || !/\.(?:[cm]?js|[cm]?ts)$/.test(entry.name)) continue;
		const text = readUtf8(entry.abs);
		if (text === undefined || (!text.includes("eleventy") && !text.includes("markdown-it"))) continue;
		const code = blankComments(text);
		const seen = new Set<string>();
		for (const m of code.matchAll(REQUIRE)) {
			const pkg = m[1];
			if (seen.has(pkg) || pkg === "@11ty/eleventy") continue;
			seen.add(pkg);
			const what = Object.hasOwn(inData, pkg) ? inData[pkg] : replacement(pkg);
			if (what !== undefined) plan.byHand.push([`${entry.rel}:${occurrences(code.slice(0, m.index), "\n") + 1}`, `${pkg} -> ${what}`]);
		}
	}
}

/**
 * A second build tool beside Eleventy (a11yproject.com's gulpfile: Sass, cache-busting, HTML
 * minifying, a style guide), with what ssqch has for each part it does and what it doesn't, so
 * the plan for the move after the first, identical build starts from a list.
 */
function otherBuildTools(dir: string, plan: Plan): void {
	const tools: Array<[string, string]> = [["gulpfile.js", "Gulp"], ["gulpfile.mjs", "Gulp"], ["gulpfile.cjs", "Gulp"], ["Gruntfile.js", "Grunt"], ["webpack.config.js", "webpack"], ["webpack.config.mjs", "webpack"], ["postcss.config.js", "PostCSS"], ["postcss.config.cjs", "PostCSS"], ["vite.config.js", "Vite"], ["vite.config.mjs", "Vite"], ["rollup.config.js", "Rollup"], ["rollup.config.mjs", "Rollup"]];
	const parts: Array<[RegExp, string]> = [
		[/\b(?:gulp-)?(?:dart-)?sass\b/, "Sass -> `sassPlugin()` from \"ssqch/sass\""],
		[/\b(?:gulp-rev|rev-hash|cachebust|gulp-hash)\b/, "cache-busting -> `assetsPlugin()` from \"ssqch/assets\" (fingerprints)"],
		[/\b(?:gulp-htmlmin|html-minifier(?:-terser)?)\b/, "HTML minifying -> `minifyPlugin()` from \"ssqch/minify\" (it keeps markup as written; html-minifier repairs unclosed tags)"],
		[/\b(?:gulp-(?:clean-css|cssnano)|cssnano|clean-css)\b/, "CSS minifying -> `minifyPlugin({ css: true })`, or Sass's compressed style"],
		[/\b(?:gulp-imagemin|imagemin|sharp)\b/, "images -> `imagePlugin()` from \"ssqch/image\""],
		[/\b(?:autoprefixer)\b/, "autoprefixer: not in ssqch; keep it as a `beforeBuild` `run:` step (or after `sassPlugin()`)"],
		[/\b(?:purgecss|gulp-purgecss|@fullhuman\/postcss-purgecss)\b/, "PurgeCSS: not in ssqch; keep it as a step of its own"],
		[/\b(?:terser|uglify|gulp-uglify|esbuild)\b/, "JavaScript bundling or minifying: not in ssqch; keep the tool, before `ssqch build`"],
		[/\b(?:svgo|gulp-svgmin|svg-sprite|gulp-svgstore)\b/, "SVG optimizing and sprites: not in ssqch; keep the tool"],
		[/\b(?:kss|gulp-kss)\b/, "a style guide (KSS): not a generator's job; keep it (`afterBuild: { run: \"kss ...\" }`)"],
	];
	for (const [file, tool] of tools) {
		const text = readUtf8(path.join(dir, file));
		if (text === undefined) continue;
		const found = parts.filter(([pattern]) => pattern.test(text)).map(([, say]) => say);
		plan.byHand.push([file, `${tool} builds part of the site too: keep it for the first, identical build (\`ssqch build && <the tool>\`, and both in \`ssqch baseline\`'s command)${found.length ? `. What it does, and ssqch's way: ${found.join("; ")}` : ""}`]);
	}
}

/**
 * What changes a page's output beyond the mechanical edits, found before the first diff: a Date
 * printed as it is (`Date.toString()` in Eleventy, ISO 8601 in ssqch; a11yproject.com's 66
 * posts), date code that reads the machine's time zone (v8.dev), `pagination` over `collections`
 * (its names come in another order), and templates in a folder that's passed through (Eleventy
 * rendered them; ssqch copies them).
 */
function outputChanges(entries: Entry[], configText: string, input: string, plan: Plan): void {
	const line = (text: string, at: number) => occurrences(text.slice(0, at), "\n") + 1;
	const inInput = (rel: string) => input === "." || rel.startsWith(`${input}/`);
	const passed = [...blankComments(configText).matchAll(/addPassthroughCopy\(\s*["'\x60]([^"'\x60*{]+)["'\x60]/g)].map((m) => m[1].replace(/^\.\//, "").replace(/\/+$/, ""));
	const bare: Array<[string, number]> = [];
	for (const entry of entries) {
		if (!entry.isFile) continue;
		const ext = asciiLower(extensionOf(entry.name));
		const template = TEMPLATE_EXTENSIONS.includes(ext);
		const code = /^(?:[cm]?js|[cm]?ts)$/.test(ext);
		if (!template && !code) continue;
		const text = readUtf8(entry.abs);
		if (text === undefined) continue;
		if (template && inInput(entry.rel)) {
			const d = /\{\{-?\s*((?:page\.|\w+\.data\.)?date)\s*-?\}\}/.exec(text);
			if (d) bare.push([`${entry.rel}:${line(text, d.index)}`, occurrences(text, d[0])]);
			const p = /^pagination:\s*\n(?:[ \t]+.*\n)*?[ \t]+data:\s*["']?collections["']?\s*$/m.exec(text);
			if (p) plan.byHand.push([`${entry.rel}:${line(text, p.index)}`, "`pagination: { data: collections }` pages over the collections' names, which come in another order in ssqch (the order they're defined, not Eleventy's): page over a list of names you make in data, in the order you want"]);
		}
		if (code && !passed.some((p) => entry.rel === p || entry.rel.startsWith(p + "/"))) {
			const js = blankComments(text);
			for (const m of js.matchAll(/\.(toLocaleDateString|toLocaleString|toLocaleTimeString)\(([^()]*)\)|DateTime\.fromJSDate\(([^()]*)\)/g)) {
				const args = m[2] ?? m[3] ?? "";
				if (/timeZone|zone/.test(args)) continue;
				plan.byHand.push([`${entry.rel}:${line(js, m.index)}`, `\`${m[1] ?? "DateTime.fromJSDate"}\` without a time zone uses the build machine's, so the page changes with where it's built: give it one (\`{ timeZone: "UTC" }\`, luxon's \`{ zone: "utc" }\`), or set \`timeZone\` in the config`]);
			}
		}
	}
	if (bare.length) {
		const total = bare.reduce((n, [, c]) => n + c, 0);
		plan.byHand.push([bare[0][0], `\`{{ date }}\` prints a Date as it is (in ${bare.length} ${bare.length === 1 ? "template" : "templates"}, ${total} ${total === 1 ? "time" : "times"}; this is the first): Eleventy wrote \`Date.toString()\` (\`Mon Mar 08 2021 00:00:00 GMT+0000 (Coordinated Universal Time)\`, in the machine's time zone), ssqch writes ISO 8601. Format it (\`| dateformat("iso")\`), so the page doesn't depend on the machine; \`ssqch diff\` groups the two forms as dates`]);
	}
	// Folders passed through, from the project root: a template inside one is copied, not rendered.
	for (const folder of new Set(passed)) {
		const inside = entries.filter((e) => e.isFile && e.rel.startsWith(`${folder}/`) && TEMPLATE_EXTENSIONS.includes(asciiLower(extensionOf(e.name))));
		if (inside.length) plan.byHand.push([folder, `is passed through, and has ${inside.length} ${inside.length === 1 ? "template" : "templates"} (${inside.slice(0, 3).map((e) => e.rel).join(", ")}${inside.length > 3 ? ", ..." : ""}): Eleventy rendered ${inside.length === 1 ? "it" : "them"}, ssqch copies ${inside.length === 1 ? "it" : "them"} as ${inside.length === 1 ? "it is" : "they are"}. Move ${inside.length === 1 ? "it" : "them"} out of the folder, or pass through only the other files`]);
	}
}

/** The major version of Eleventy the site has: the one installed, or else the one `package.json` asks for. */
function eleventyMajor(dir: string): number | undefined {
	const major = (version: unknown) => (typeof version === "string" ? Number(/(\d+)/.exec(version)?.[1]) : Number.NaN);
	for (const file of [path.join(dir, "node_modules", "@11ty", "eleventy", "package.json"), path.join(dir, "package.json")]) {
		let pkg: unknown;
		try { pkg = JSON.parse(fs.readFileSync(file, "utf8")); } catch { continue; }
		if (!isPlainObject(pkg)) continue;
		const found = file.endsWith(path.join("eleventy", "package.json")) ? major(pkg.version) : major([pkg.dependencies, pkg.devDependencies].map((d) => (isPlainObject(d) ? d["@11ty/eleventy"] : undefined)).find((v) => v !== undefined));
		if (Number.isFinite(found)) return found;
	}
	return undefined;
}

/**
 * What in a site's ssqch config does what an Eleventy plugin or library did (`Todo.defines`):
 * ssqch's own way, or the package itself, imported as it is for the first, identical build.
 */
function packageDefines(pkg: string): string[] {
	const kept = `import:${pkg}`;
	switch (pkg) {
		case "@11ty/eleventy-img": return ["plugin:ssqch/image", kept];
		case "@11ty/eleventy-plugin-rss": return ["plugin:ssqch/rss", "plugin:ssqch/feed", kept];
		case "@11ty/eleventy-plugin-syntaxhighlight": return ["markdown.highlight", "engines.md", kept];
		case "@11ty/eleventy-navigation": return ["filters.eleventyNavigation", kept];
		case "@11ty/eleventy-plugin-bundle": case "@11ty/eleventy-plugin-webc": case "@11ty/is-land": return ["plugin:ssqch/elements", kept];
		case "markdown-it-anchor": return ["markdown.headingIds", "engines.md", kept];
		case "markdown-it-footnote": return ["markdown.footnotes", "engines.md", kept];
		case "markdown-it-implicit-figures": return ["markdown.figures", "engines.md", kept];
		default: return pkg === "markdown-it" || pkg.startsWith("markdown-it-") ? ["engines.md", "markdown", kept] : [kept];
	}
}

/** What an Eleventy plugin or library is in ssqch. */
function replacement(pkg: string): string | undefined {
	switch (pkg) {
		case "@11ty/eleventy-img": return "`imagePlugin()` from \"ssqch/image\" (every <img> becomes a <picture>), or `image()` in data files";
		case "@11ty/eleventy-plugin-rss": return "`rssPlugin()` from \"ssqch/rss\" for a feed template's filters, or its `feedPlugin({ url })` for the feed itself (Eleventy's v2 `feedPlugin` options differ: `collection`, `limit`, `format`, `output`)";
		case "@11ty/eleventy-plugin-syntaxhighlight": return "`markdown: { highlight: { classes: \"prism\", css: false } }`: Prism's class names and `<pre class=\"language-x\">`, so your Prism theme's CSS still colors the code";
		case "@11ty/eleventy-navigation": return "`nav` front matter and `pagesTree(collections.all)`, with `navTree`, `navPager` and `navBreadcrumbs`";
		case "@11ty/eleventy-fetch": return "`fetch(url, { cache: \"1d\" })`";
		case "@11ty/eleventy-plugin-bundle": case "@11ty/eleventy-plugin-webc": case "@11ty/is-land": return "custom elements with `elementsPlugin()` from \"ssqch/elements\"";
		case "@11ty/eleventy-upgrade-help": case "@11ty/eleventy": case "@11ty/eleventy-dev-server": return undefined;
		case "markdown-it": return "ssqch's own Markdown: see the `markdown` options (its `breaks`, `linkify` and `typographer` are `breaks`, `autolinks: \"fuzzy\"` and `smartPunctuation`), render hooks and containers; or keep it with `engines: { md }`";
		case "markdown-it-implicit-figures": return "`markdown: { figures: true }` (what it writes with `figcaption: true`)";
		case "markdown-it-anchor": return "heading ids are built in (`headingIds: \"markdown-it-anchor\"` for its own, in the draft unless it had a `slugify`); add its anchor links and `tabindex=\"-1\"` with `_includes/hooks/heading.*`";
		case "markdown-it-footnote": return "built in (`markdown: { footnotes: true }`, the default)";
		case "markdown-it-container": return "built in: `::: name` renders `_includes/containers/name.*`";
		case "markdown-it-attrs": return "`{#id .class}` on headings is built in";
		default: return "check whether it's needed: see `ssqch docs --from eleventy`";
	}
}

/** How a config is written, so the draft reads like the site's own code. */
interface Style {
	/** One level of indentation: a tab, or the config's number of spaces. */
	indent: string;
	/** Spaces inside brackets and parentheses: `[ "md" ]`, `defineConfig( {`. */
	padded: boolean;
	/** A comma after the last item of a multi-line object or list. */
	dangle: boolean;
	/** Quotes around every key (`"input": "src"`), not only the ones that need them. */
	quoteKeys: boolean;
}

const PADDED = rustRegExp(String.raw`[(\[][ \t]+[^\s)\]]`, "g");
const TIGHT = rustRegExp(String.raw`[(\[][^\s)\]]`, "g");
const DANGLING = rustRegExp(String.raw`,[ \t]*\r?\n[ \t]*[}\]]`, "g");
const CLOSED = rustRegExp(String.raw`[^\s,;{\[(][ \t]*\r?\n[ \t]*[}\]]`, "g");
const BARE_KEY = rustRegExp(String.raw`[{,]\s*[A-Za-z_$][\w$]*\s*:`);
const QUOTED_KEY = rustRegExp(String.raw`[{,]\s*["'][^"'\n]*["']\s*:`);

function styleOf(text: string): Style {
	const indents = lines(text).filter((l) => trim(l) !== "").map(indentOf).filter((i) => i !== "");
	let indent = "  ";
	if (indents.length && indents[0].startsWith("\t")) indent = "\t";
	else if (indents.length) {
		const sizes = indents.filter((i) => !i.includes("\t")).map((i) => Buffer.byteLength(i));
		const smallest = sizes.length ? sizes.reduce((a, b) => Math.min(a, b)) : 2;
		indent = " ".repeat(Math.min(8, Math.max(1, smallest)));
	}
	const count = (re: RegExp) => text.match(re)?.length ?? 0;
	const padded = count(PADDED) > count(TIGHT);
	// A closing bracket on its own line, after a comma or after a value (not after a statement's
	// `;`, which ends a function body).
	const dangle = count(DANGLING) >= count(CLOSED);
	const quoteKeys = !BARE_KEY.test(text) && QUOTED_KEY.test(text);
	return { indent, padded, dangle, quoteKeys };
}

/** An object key: quoted when it isn't an identifier, or when the config quotes every key. */
function styleKey(style: Style, key: string): string {
	const identifier = key !== "" && !/^[0-9]/.test(key) && IDENTIFIER.test(key);
	return identifier && !style.quoteKeys ? key : `"${key}"`;
}

/** Multi-line items (each already indented, without a comma), with commas between them and, if the config has them, after the last. */
function styleItems(style: Style, items: readonly string[]): string {
	return items.map((item, i) => `${item}${i + 1 < items.length || style.dangle ? "," : ""}\n`).join("");
}

/** `[a, b]` or `[ a, b ]`. */
const styleList = (style: Style, items: readonly string[]) => (style.padded ? `[ ${items.join(", ")} ]` : `[${items.join(", ")}]`);

/** Where the bracket that opens at `open` closes, skipping strings, template literals and comments. */
function closingBracket(text: string, open: number): number | undefined {
	let depth = 0;
	let i = open;
	while (i < text.length) {
		const c = text[i];
		if (c === "\"" || c === "'" || c === "`") {
			i++;
			while (i < text.length && text[i] !== c) i += text[i] === "\\" ? 2 : 1;
		} else if (c === "/" && text[i + 1] === "/") {
			while (i < text.length && text[i] !== "\n") i++;
		} else if (c === "/" && text[i + 1] === "*") {
			const end = text.indexOf("*/", i + 2);
			i = end === -1 ? text.length : end + 1;
		} else if (c === "(" || c === "[" || c === "{") {
			depth++;
		} else if (c === ")" || c === "]" || c === "}") {
			depth--;
			if (depth === 0) return i;
		}
		i++;
	}
	return undefined;
}

/** `code` split at its top-level commas. */
function topLevelArgs(code: string): string[] {
	const parts: string[] = [];
	let start = 0, i = 0;
	while (i < code.length) {
		const c = code[i];
		if (c === "\"" || c === "'" || c === "`") {
			let j = i + 1;
			while (j < code.length && code[j] !== c) j += code[j] === "\\" ? 2 : 1;
			i = j;
		} else if (c === "(" || c === "[" || c === "{") {
			i = closingBracket(code, i) ?? code.length;
		} else if (c === ",") {
			parts.push(trim(code.slice(start, i)));
			start = i + 1;
		}
		i++;
	}
	parts.push(trim(code.slice(Math.min(start, code.length))));
	return parts.filter((p) => p !== "");
}

/** A JavaScript string literal's text (`"images"`, `'images'`), without escapes. */
function stringLiteral(code: string): string | undefined {
	const s = trim(code);
	const quote = s[0];
	if ((quote !== "\"" && quote !== "'" && quote !== "`") || s.length < 2 || !s.endsWith(quote)) return undefined;
	const inner = s.slice(1, -1);
	if (inner.includes("\\") || inner.includes(quote) || (quote === "`" && inner.includes("${"))) return undefined;
	return inner;
}

/** `{ "src/static": "/", images: "images" }` as passthrough entries, if every key and value is written out (no variables or computed values). */
function passthroughObject(code: string): Array<[string, string]> | undefined {
	const s = trim(code);
	if (!s.startsWith("{") || !s.endsWith("}") || s.length < 2) return undefined;
	const pairs: Array<[string, string]> = [];
	for (const pair of topLevelArgs(s.slice(1, -1))) {
		const colon = pair.indexOf(":");
		if (colon === -1) return undefined;
		const rawKey = trim(pair.slice(0, colon));
		const key = stringLiteral(rawKey) ?? (IDENTIFIER.test(rawKey) ? rawKey : undefined);
		const value = stringLiteral(pair.slice(colon + 1));
		if (key === undefined || value === undefined) return undefined;
		pairs.push([key, value]);
	}
	return pairs.length ? pairs : undefined;
}

const FUNCTION_EXPR = rustRegExp(String.raw`^(?:async\s+)?(?:function\b|\([^()]*\)\s*=>|[A-Za-z_$][\w$]*\s*=>)`);
const DECLARED = rustRegExp(String.raw`\b(?:const|let|var|function|class|import)\s+(?:\*\s+as\s+)?([A-Za-z_$][\w$]*)`, "g");
const DESTRUCTURED = rustRegExp(String.raw`\b(?:const|let|var|import)\s*\{([^}]*)\}`, "g");

/** The names a config declares (imports, requires, functions, variables), to tell a function that only uses its own arguments from one that needs something else in the file. */
function declaredNames(text: string): Set<string> {
	const names = new Set<string>();
	for (const c of text.matchAll(DECLARED)) names.add(c[1]);
	for (const c of text.matchAll(DESTRUCTURED)) {
		for (const part of c[1].split(",")) {
			const name = trim(part.split(/[: ]/).reverse().find((w) => trim(w) !== "") ?? "");
			if (name !== "") names.add(name);
		}
	}
	names.add("eleventyConfig");
	return names;
}

/**
 * The names a function's parameters declare: `(value, { a, b } = {}, ...rest) =>` declares
 * value, a, b and rest. A default value's names are what it reads, from the config
 * (`format = dateFormat`), so they aren't the function's; 0.7 counted them, and moved such a
 * function into the draft without the variable it needs.
 */
function parameterNames(head: string): Set<string> {
	const names = new Set<string>();
	const add = (text: string) => {
		for (const word of text.split(/[^\p{Alphabetic}\p{N}_$]/u)) if (word !== "") names.add(word);
	};
	const open = head.indexOf("("), close = head.lastIndexOf(")");
	// `name =>` and `function`, which has its parameters after the match.
	if (open === -1 || close < open) {
		add(head);
		return names;
	}
	for (const param of topLevelArgs(head.slice(open + 1, close))) add(withoutDefaults(param));
	return names;
}

/** A parameter without its default values (`{ a = 1, b } = {}` is `{ a, b }`). */
function withoutDefaults(param: string): string {
	let out = "";
	// The depth of the brackets a default value is being skipped at, or -1.
	let skipping = -1;
	let depth = 0;
	for (let i = 0; i < param.length; i++) {
		const c = param[i];
		if (c === "\"" || c === "'" || c === "`") {
			let j = i + 1;
			while (j < param.length && param[j] !== c) j += param[j] === "\\" ? 2 : 1;
			if (skipping === -1) out += param.slice(i, j + 1);
			i = j;
		} else if (c === "{" || c === "[") {
			depth++;
			if (skipping === -1) out += c;
		} else if (c === "}" || c === "]") {
			if (skipping === depth) skipping = -1;
			depth--;
			if (skipping === -1) out += c;
		} else if (c === "," && skipping === depth) {
			skipping = -1;
			out += c;
		} else if (c === "=" && param[i + 1] !== ">" && skipping === -1) {
			skipping = depth;
		} else if (skipping === -1) {
			out += c;
		}
	}
	return out;
}

/**
 * A filter's or shortcode's function, if it can move to `filters` as written: a function
 * expression that uses nothing from the rest of the config (no imports, no variables, no
 * `eleventyConfig`, no `this`, which is Eleventy's page context).
 */
function portableFunction(source: string, config: string, declared: ReadonlySet<string>): string | undefined {
	if (!FUNCTION_EXPR.test(source) || source.includes("this")) return undefined;
	// Names the function declares itself (its parameters, its own variables) are fine.
	const own = declaredNames(source);
	const params = parameterNames(FUNCTION_EXPR.exec(source)?.[0] ?? "");
	const outside = declaredNames(config.replace(source, () => ""));
	const uses = (name: string) => rustRegExp(String.raw`(^|[^\w$.])${escapeRegex(name)}([^\w$]|$)`).test(source);
	const foreign = [...declared].some((n) => outside.has(n) && !own.has(n) && !params.has(n) && uses(n));
	return foreign ? undefined : source;
}

/** `source` moved from `fromIndent` to `toIndent`: its first line as it is, the others with `fromIndent` swapped for `toIndent`. */
function reindent(source: string, fromIndent: string, toIndent: string): string {
	const [first = "", ...rest] = lines(source);
	let out = first;
	for (const line of rest) {
		out += "\n";
		if (trim(line) !== "") out += toIndent + (line.startsWith(fromIndent) ? line.slice(fromIndent.length) : trimStart(line));
	}
	return out;
}

/** A first `ssqch.config.js` from an Eleventy config, and what in it needs porting. */
export function draftConfig(name: string, text: string, extensions: ReadonlySet<string>, ports: ReadonlyArray<[string, string]> = [], eleventyMajor?: number, helpers: ReadonlyArray<[string, ReadonlyArray<[string, string]>]> = [], followed: ReadonlySet<string> = new Set(), ignored: readonly string[] = [], ignoredFrom = ".eleventyignore"): [string, Array<[string, string, Todo?]>, Array<[string, string]>] {
	const code = blankComments(text);
	const lineOf = (offset: number) => occurrences(text.slice(0, offset), "\n") + 1;
	const style = styleOf(text);
	const ind = style.indent;
	const declared = declaredNames(text);
	const byHand: Array<[string, string, Todo?]> = [];
	const passthrough: string[] = [], watch: string[] = [], todo: string[] = [];
	// Done when the site's ssqch config defines the same name (`Todo.defines`).
	const defines = (...names: string[]): Todo => ({ defines: names });
	// `addLayoutAlias("post", "layouts/post.njk")`: [name, layout].
	const aliases: Array<[string, string]> = [];
	// Filters and shortcodes moved as written: [name, function source].
	const ported: Array<[string, string]> = [];
	for (const c of code.matchAll(CALL)) {
		const [whole, method, given, bare] = c;
		// A template literal with `${...}` in it is worked out when the config runs, like a
		// variable. 0.7 took its text for a name or a path (`passthrough: ["${dir}/img"]`).
		const quoted = given !== undefined && whole[whole.length - given.length - 2] === "`" && given.includes("${") ? undefined : given;
		const at = `${name}:${lineOf(c.index)}`;
		const arg = quoted ?? bare ?? "...";
		// The call's arguments, as written.
		const open = c.index + Math.max(0, whole.indexOf("("));
		const close = closingBracket(code, open);
		const args = close === undefined ? [] : topLevelArgs(text.slice(open + 1, close));
		const before = text.slice(0, c.index);
		const lastLine = before.slice(before.lastIndexOf("\n") + 1);
		const callIndent = indentOf(lastLine);
		const port = (): boolean => {
			if (quoted === undefined || args.length !== 2) return false;
			const source = portableFunction(args[1], text, declared);
			if (source === undefined) return false;
			ported.push([quoted, reindent(source, callIndent, ind.repeat(2))]);
			return true;
		};
		// A name from a variable (`addShortcode(name, ...)` in a helper that registers several):
		// there's no one name to list.
		const registers = method.startsWith("add") && (method.includes("Filter") || method.includes("Shortcode") || method.includes("Tag") || method === "addNunjucksGlobal");
		if (registers && quoted === undefined) {
			byHand.push([at, `${method}(${arg}, ...) takes its name from a variable: find the names it's called with, and port each one to \`filters\``]);
			continue;
		}
		switch (method) {
			case "addPassthroughCopy": {
				const pairs = args[0] === undefined ? undefined : passthroughObject(args[0]);
				if (quoted !== undefined) passthrough.push(`"${quoted}"`);
				else if (pairs) for (const [from, to] of pairs) passthrough.push(`{ ${styleKey(style, from)}: "${to}" }`);
				else byHand.push([at, "addPassthroughCopy with a variable or a computed value -> `passthrough: [{ from: to }]`"]);
				break;
			}
			case "addBundle":
				byHand.push([at, `addBundle("${arg}") collects page assets. Keep the bundler or collect them in a transform. \`assetsPlugin()\` fingerprints files already written. See \`ssqch docs --from eleventy\``]);
				break;
			case "addWatchTarget": {
				if (quoted === undefined || quoted.startsWith("!")) {
					byHand.push([at, "addWatchTarget -> `watch`: list the files or folders to watch"]);
					break;
				}
				// A literal wildcard path never gets a watcher. Watch the whole folder above it.
				const folder = isGlob(quoted) ? globBase(quoted) || "." : quoted;
				if (folder !== quoted) byHand.push([at, `addWatchTarget("${quoted}") -> the draft watches all of \`${folder}\`. Narrow \`watch\` to specific files or folders if that rebuilds too often`]);
				watch.push(JSON.stringify(folder));
				break;
			}
			case "addFilter": case "addAsyncFilter": case "addNunjucksFilter": case "addLiquidFilter":
				if (!port()) {
					todo.push(`filters: ${arg}`);
					byHand.push([at, `${method}("${arg}") -> \`filters: { ${arg}: ... }\` (async functions are awaited)`, defines(`filters.${arg}`)]);
				}
				break;
			case "addNunjucksAsyncFilter":
				todo.push(`filters: ${arg}`);
				byHand.push([at, `${method}("${arg}") -> \`filters: { ${arg}: async (value) => ... }\`: return the result instead of calling the callback`, defines(`filters.${arg}`)]);
				break;
			case "addShortcode": case "addAsyncShortcode": case "addNunjucksShortcode": case "addNunjucksAsyncShortcode": case "addLiquidShortcode":
				if (!port()) {
					todo.push(`filters: ${arg}`);
					byHand.push([at, `${method}("${arg}") -> a filter: \`filters: { ${arg}: ... }\`. Nunjucks keeps \`{% ${arg} ... %}\`; in Liquid it's \`{{ x | ${arg} }}\``, defines(`filters.${arg}`)]);
				}
				break;
			case "addPairedShortcode": case "addPairedAsyncShortcode": case "addPairedNunjucksShortcode": case "addPairedNunjucksAsyncShortcode": case "addPairedLiquidShortcode":
				if (!port()) {
					todo.push(`filters: ${arg}`);
					byHand.push([at, `${method}("${arg}") -> a filter that gets the content first. Nunjucks keeps \`{% ${arg} %}...{% end${arg} %}\`; in Markdown, a \`::: ${arg}\` container`, defines(`filters.${arg}`)]);
				}
				break;
			case "addCollection":
				todo.push(`collections: ${arg}`);
				byHand.push([at, `addCollection("${arg}") -> \`collections: { ${arg}: (pages) => ... }\`: getAll() is pages.all(), getFilteredByTag is pages.byTag, getFilteredByGlob is pages.byGlob`, defines(`collections.${arg}`)]);
				break;
			case "addTransform":
				byHand.push([at, `addTransform("${arg}") -> \`transforms: { ${arg}: (content, page) => content }\` (an HTML minifier is \`minifyPlugin()\`)`, defines(`transforms.${arg}`, ...(/min/i.test(arg) ? ["plugin:ssqch/minify"] : []))]);
				break;
			case "addGlobalData":
				byHand.push([at, `addGlobalData("${arg}") -> \`data: { ${arg}: value or function }\``, defines(`data.${arg}`)]);
				break;
			case "addNunjucksTag": case "addLiquidTag":
				todo.push(`filters: ${arg}`);
				byHand.push([at, `${method}("${arg}") -> a custom tag is a filter in ssqch: \`filters: { ${arg}: ... }\`, and \`{% ${arg} ... %}\` keeps working in Nunjucks`, defines(`filters.${arg}`)]);
				break;
			case "addNunjucksGlobal":
				byHand.push([at, `addNunjucksGlobal("${arg}") -> \`data: { ${arg}: value }\`, or a filter for a function`, defines(`data.${arg}`, `filters.${arg}`)]);
				break;
			case "addMarkdownHighlighter":
				byHand.push([at, "addMarkdownHighlighter -> `markdown: { highlight: true }`, or a fence hook for a highlighter of your own", defines("markdown.highlight", "engines.md")]);
				break;
			case "addPlugin": {
				// A plugin from a package ssqch knows is listed below; one of the site's own isn't read.
				const pkg = pluginPackage(code, arg);
				if (pkg === "@11ty/eleventy") {
					const help: Record<string, string> = {
						HtmlBasePlugin: "use `base` for a subpath and `absoluteUrl` for a whole URL",
						InputPathToUrlTransformPlugin: "replace source paths with page URLs before feed generation",
						IdAttributePlugin: "Markdown headings get IDs. Add IDs to layout headings in the layout or a transform",
					};
					if (Object.hasOwn(help, arg)) {
						byHand.push([at, `addPlugin(${arg}) -> ${help[arg]}. See \`ssqch docs --from eleventy\``]);
						break;
					}
				}
				const known = pkg !== undefined && `require("${pkg}")`.search(REQUIRE) !== -1 && replacement(pkg) !== undefined;
				const from = pkg === undefined ? "" : ` (from ${pkg})`;
				if (known) byHand.push([at, `addPlugin(${arg})${from} -> see its package below`, defines(...packageDefines(pkg))]);
				else if (pkg !== undefined && followed.has(pkg)) byHand.push([at, `addPlugin(${arg})${from}: the site's own plugin. What it adds is listed with its own file and line, and what could be copied as written is in the draft`]);
				else byHand.push([at, `addPlugin(${arg})${from}: a plugin ssqch doesn't know, so the filters, shortcodes and transforms it adds aren't listed here. Read its source and port them, or put it in \`plugins: [...]\` if it's written for ssqch`]);
				break;
			}
			case "setLibrary": {
				// The library as written (`md`, `markdownIt(options).use(plugin)`): it comes along as an
				// engine, with the imports and setup it needs, which the draft can't follow.
				const library = quoted === "md" && args[1] !== undefined ? trim(args[1]) : undefined;
				if (library !== undefined) byHand.push([at, `setLibrary("md", ${library.length > 60 || library.includes("\n") ? "..." : library}) -> keep your markdown-it as it is with \`engines: { ${library === "md" ? "md" : `md: ${/^[A-Za-z_$][\w$]*$/.test(library) ? library : "yourMarkdownIt"}`} }\` (bring its import and setup into the config; \`ssqch docs "moving with identical output first"\`), or ssqch's own Markdown: \`markdown: { ... }\` options, render hooks and containers`, defines("engines.md", "markdown")]);
				else if (quoted !== undefined && quoted !== "md") byHand.push([at, `setLibrary("${quoted}") -> ssqch has its own; a library of your own is an engine: \`engines: { ${quoted}: { render: (source, data) => ... } }\``]);
				else byHand.push([at, "setLibrary -> ssqch renders Markdown itself: `markdown: { ... }` options, render hooks and containers"]);
				break;
			}
			case "addLayoutAlias": {
				const target = args[1] === undefined ? undefined : stringLiteral(args[1]);
				if (quoted !== undefined && target !== undefined) aliases.push([quoted, target]);
				else byHand.push([at, "addLayoutAlias with a variable -> `layoutAliases: { name: \"layouts/name.njk\" }`"]);
				break;
			}
			case "addDataExtension":
				byHand.push([at, "addDataExtension -> YAML, TOML and JSON data files load as they are"]);
				break;
			case "on":
				if (quoted?.startsWith("eleventy.")) byHand.push([at, `on("${arg}") -> \`beforeBuild\` or \`afterBuild\``]);
				break;
		}
	}
	const required = new Set([...code.matchAll(REQUIRE)].map((c) => c[1]));
	const packages = [...required].filter((p) => replacement(p) !== undefined).sort(compareText);
	// markdown-it's options that ssqch's Markdown has too, wherever the config sets them (in the
	// `markdownIt(...)` call, a variable it's given, or `md.set(...)`).
	const markdown: string[] = [];
	// Defaults where Eleventy's Markdown and ssqch's write different markup, each with why, so the
	// first build matches the old one (blog #5, #6; v8 #3). A person can take a line out to move to
	// ssqch's.
	const markdownDefaults: Array<[string, string]> = [];
	const ownLibrary = /\.\s*setLibrary\s*\(\s*["'\x60]md["'\x60]/.test(code);
	if (required.has("markdown-it")) {
		if (/\bbreaks\s*:\s*true\b/.test(code)) markdown.push("breaks: true");
		if (/\blinkify\s*:\s*true\b/.test(code)) markdown.push("autolinks: \"fuzzy\"");
		if (/\btypographer\s*:\s*true\b/.test(code)) markdown.push("smartPunctuation: true");
		if (required.has("markdown-it-implicit-figures")) markdown.push("figures: true");
	}
	if (extensions.has("md")) {
		if (!required.has("markdown-it-anchor")) markdownDefaults.push(["Eleventy's markdown-it gave headings no ids (no markdown-it-anchor); take this out for ssqch's.", "headingIds: false"]);
		// markdown-it-anchor's own ids, unless the site gives it a `slugify` of its own (the
		// a11yproject.com rerun: 50 pages' ids with `’`, `:` or `?` were others in ssqch's).
		else if (!/\bslugify\s*:/.test(code)) markdownDefaults.push(["markdown-it-anchor's ids (encodeURIComponent of the text); take this out for ssqch's.", "headingIds: \"markdown-it-anchor\""]);
		// Eleventy 2 turned indented code off in its own markdown-it, and 3 in a site's too.
		if (eleventyMajor !== undefined && (eleventyMajor >= 3 || (eleventyMajor === 2 && !ownLibrary))) markdownDefaults.push([`Eleventy ${eleventyMajor} turns off markdown-it's indented code blocks (\`md.disable("code")\`).`, "indentedCode: false"]);
	}
	for (const pkg of packages) byHand.push([name, `${pkg} -> ${replacement(pkg)}`, defines(...packageDefines(pkg))]);

	// Eleventy runs Markdown and HTML through Liquid unless told otherwise.
	const engine = (key: string): string | undefined => {
		const value = setting(code, key);
		if (value === "njk") return "\"njk\"";
		if (value === "false" || value === "") return "false";
		if (value !== undefined) return `"${value}"`;
		return code.includes(`${key}: false`) ? "false" : undefined;
	};
	const markdownEngine = engine("markdownTemplateEngine"), htmlEngine = engine("htmlTemplateEngine");
	const enginesComment = markdownEngine === undefined
		? htmlEngine === undefined ? "Eleventy's defaults: Markdown and HTML run through Liquid first." : "From the Eleventy config's htmlTemplateEngine; Markdown runs through Liquid first, Eleventy's default."
		: htmlEngine === undefined ? "From the Eleventy config's markdownTemplateEngine; HTML runs through Liquid first, Eleventy's default." : "From the Eleventy config's markdownTemplateEngine and htmlTemplateEngine.";
	const listed = FORMATS.exec(code);
	const formats = listed
		? listed[1].split(",").map((f) => trimMatches(trim(f), "\"'`")).filter((f) => f !== "" && f !== "11ty.js")
		: [...extensions].sort(compareText).filter((e) => e !== "edge");
	const quotedList = (items: readonly string[]) => styleList(style, items.map((i) => `"${i}"`));
	const dirs: string[] = [];
	for (const key of ["input", "output", "includes", "layouts", "data"]) {
		const value = setting(code, key);
		if (value !== undefined) dirs.push(`${key}: "${value}"`);
	}
	const [open, close] = style.padded ? ["( {", "} )"] : ["({", "})"];
	// The list at the end is there only when something's left to port (blog #2).
	const atTheEnd = todo.length ? "// What it couldn't carry over is listed at the end; `ssqch docs --from eleventy` has the whole\n// mapping.\n" : "// `ssqch docs --from eleventy` has the whole mapping.\n";
	let out = `// A first draft, written by \`ssqch scout\` from ${name}.\n${atTheEnd}import { defineConfig } from "ssqch";\n\nexport default defineConfig${open}\n`;
	const entries: string[] = [];
	if (dirs.length) entries.push(`${ind}dirs: { ${dirs.join(", ")} }`);
	if (formats.length) entries.push(`${ind}templateFormats: ${quotedList(formats)}`);
	entries.push(`${ind}// ${enginesComment}\n${ind}markdownEngine: ${markdownEngine ?? "\"liquid\""}`);
	entries.push(`${ind}htmlEngine: ${htmlEngine ?? "\"liquid\""}`);
	const prefix = setting(code, "pathPrefix");
	if (prefix !== undefined && prefix !== "/") entries.push(`${ind}base: "${prefix}"`);
	if (markdownDefaults.length) {
		const items = markdownDefaults.map(([why, item]) => `${ind}${ind}// ${why}\n${ind}${ind}${item}`);
		if (markdown.length) items.push(`${ind}${ind}// From the Eleventy config's markdown-it options.\n${ind}${ind}${markdown.join(`,\n${ind}${ind}`)}`);
		entries.push(`${ind}markdown: {\n${styleItems(style, items)}${ind}}`);
	} else if (markdown.length) entries.push(`${ind}// From the Eleventy config's markdown-it options.\n${ind}markdown: { ${markdown.join(", ")} }`);
	if (aliases.length) entries.push(`${ind}// From addLayoutAlias: \`layout: ${aliases[0][0]}\` is that file (without it, it'd be \`_includes/${aliases[0][0]}.*\`).\n${ind}layoutAliases: { ${aliases.map(([name, target]) => `${styleKey(style, name)}: "${target}"`).join(", ")} }`);
	if (ignored.length) entries.push(`${ind}// From ${ignoredFrom}.\n${ind}ignore: ${styleList(style, ignored.map((g) => `"${g}"`))}`);
	// Eleventy renders a JSON data file's strings with this engine; ssqch reads data as it is.
	const dataEngine = /\bdataTemplateEngine\s*:\s*["'\x60]([^"'\x60]*)["'\x60]/.exec(code)?.[1];
	if (dataEngine) byHand.push([name, `dataTemplateEngine: "${dataEngine}" -> ssqch doesn't render data files' strings. The ones that were only a literal through \`url\` (\`{{ '/about/' | url }}\`) are the literal now; the files with other template code are listed`]);
	// The same entry twice (a11yproject.com's `logo-192x192.png`) is copied once.
	if (passthrough.length) entries.push(`${ind}passthrough: ${styleList(style, [...new Set(passthrough)])}`);
	if (watch.length) entries.push(`${ind}watch: ${styleList(style, [...new Set(watch)])}`);
	let filters = `\n${ind}filters: {\n`;
	if (ported.length) {
		filters += `${ind}${ind}// From ${name}, as written.\n`;
		filters += styleItems(style, ported.map(([filter, source]) => `${ind}${ind}${styleKey(style, filter)}: ${source}`));
	}
	for (const [file, list] of helpers) {
		if (!list.length) continue;
		filters += `${ind}${ind}// From ${file}, as written.\n`;
		filters += styleItems(style, list.map(([filter, source]) => `${ind}${ind}${styleKey(style, filter)}: ${source}`));
	}
	if (ports.length) {
		filters += `${ind}${ind}// Eleventy's own filters the templates use, ported.\n`;
		// The ports are written with tabs; the draft indents as the config does.
		filters += styleItems(style, ports.map(([filter, source]) => `${ind}${ind}${styleKey(style, filter)}: ${source.replaceAll("\t", ind)}`));
	}
	// The placeholder, unless every filter and shortcode was ported (the list at the end names the
	// ones left). After the last filter, a comment doesn't count as a trailing comma.
	if ((!ported.length && !ports.length && !helpers.some(([, list]) => list.length)) || todo.some((t) => t.startsWith("filters:"))) filters += `${ind}${ind}// Port each filter and shortcode here: name: (value, ...args) => result\n`;
	filters += `${ind}}`;
	entries.push(filters);
	entries.push(`${ind}collections: {\n${ind}${ind}// name: (pages) => pages.byTag("post")\n${ind}}`);
	entries.push(`${ind}plugins: []`);
	out += styleItems(style, entries);
	out += `${close};\n`;
	if (todo.length) {
		out += `\n// To port from ${name}:\n`;
		for (const item of todo) out += `//   ${item}\n`;
	}
	return [out, byHand, ported];
}

const LOCKFILES: ReadonlyArray<readonly [string, readonly string[]]> = [["pnpm", ["pnpm-lock.yaml"]], ["yarn", ["yarn.lock"]], ["bun", ["bun.lock", "bun.lockb"]], ["npm", ["package-lock.json", "npm-shrinkwrap.json"]]];

/** `packageManager` in package.json, if it's written. */
const packageManagerField = (pkg: unknown) => (isPlainObject(pkg) && typeof pkg.packageManager === "string" ? pkg.packageManager : undefined);

/** The package manager a site uses: `packageManager` in package.json, or the lockfile that's there. */
export function packageManager(dir: string, pkg: unknown): string {
	const named = (packageManagerField(pkg) ?? "").split("@")[0];
	const byName = LOCKFILES.find(([pm]) => named === pm);
	if (byName) return byName[0];
	return LOCKFILES.find(([, lockfiles]) => lockfiles.some((l) => isFile(path.join(dir, l))))?.[0] ?? "npm";
}

const ELEVENTY_COMMAND = rustRegExp(String.raw`(?:\bnpx\s+(?:-y\s+)?)?(?:@11ty/)?\beleventy\b((?:\s+--?[\w-]+(?:[= ](?:\x22[^\x22]*\x22|'[^']*'|[^\s&|;\x22-][^\s&|;\x22]*))?)*)`, "g");

/** An npm script with ssqch's commands for Eleventy's (`eleventy --serve` is `ssqch serve`), and the flags it couldn't carry over. */
export function rewriteScript(script: string, names: readonly string[]): [string, string[]] {
	const unknown: string[] = [];
	const out = script.replace(ELEVENTY_COMMAND, (whole: string, given: string, start: number) => {
		if (!isEleventyCommand(script, start, start + whole.length - given.length, names)) return whole;
		let command = "build";
		const flags: string[] = [];
		const parts = splitWhitespace(given);
		for (let i = 0; i < parts.length; i++) {
			const part = parts[i];
			const eq = part.indexOf("=");
			const flag = eq === -1 ? part : part.slice(0, eq);
			let value = eq === -1 ? undefined : part.slice(eq + 1);
			// The value after `=`, or the next word if it isn't a flag.
			const valueOf = () => {
				if (value === undefined && i + 1 < parts.length && !parts[i + 1].startsWith("-")) value = parts[++i];
				return value;
			};
			if (flag === "--serve" || flag === "--watch") command = "serve";
			else if (flag === "--quiet") flags.push("--quiet");
			else if (flag === "--port") { const port = valueOf(); if (port !== undefined) flags.push(`--port ${port}`); }
			else if (flag === "--output") { const output = valueOf(); if (output !== undefined) flags.push(`--output ${output}`); }
			else if (flag === "--pathprefix" || flag === "--pathPrefix") { const base = valueOf(); if (base !== undefined) flags.push(`--base ${base}`); }
			else if (flag !== "--incremental") unknown.push(flag);
		}
		const kept = command === "build" ? flags.filter((f) => !f.startsWith("--port")) : flags;
		return [`ssqch ${command}`, ...kept].join(" ");
	});
	return [out, unknown];
}

const lastChar = (s: string) => (s === "" ? undefined : Array.from(s.slice(-2)).pop());
const firstChar = (s: string) => (s === "" ? undefined : String.fromCodePoint(s.codePointAt(0)!));

/**
 * Whether the `eleventy` matched from `start` (to `wordEnd`, the end of the word) runs Eleventy,
 * rather than being part of a name (`eleventy-watch`, `build:eleventy`, `eleventy.config.js`) or a
 * script that a package manager runs (`npm run eleventy`, `run-s clean eleventy`, and `pnpm
 * eleventy` or `yarn eleventy` when there's such a script).
 */
function isEleventyCommand(script: string, start: number, wordEnd: number, names: readonly string[]): boolean {
	const partOfName = (c: string | undefined) => c !== undefined && (/^[\p{Alphabetic}\p{N}]$/u.test(c) || "_-:./@$".includes(c));
	if (partOfName(lastChar(script.slice(0, start))) || partOfName(firstChar(script.slice(wordEnd)))) return false;
	// The words of this command before the match, after any `NAME=value` settings.
	const command = script.slice(0, start).split(/[&|;]/).pop() ?? "";
	const all = splitWhitespace(command);
	let skip = 0;
	while (skip < all.length && all[skip].includes("=") && !all[skip].startsWith("-")) skip++;
	const words = all.slice(skip);
	if (words.length === 0) return true;
	if (["npm", "pnpm", "yarn", "bun"].includes(words[0]) && ["run", "run-script"].includes(words[1])) return false;
	if (["run-s", "run-p", "npm-run-all", "npm-run-all2"].includes(words[0])) return false;
	if (words.length === 1 && (words[0] === "pnpm" || words[0] === "yarn")) return !names.includes("eleventy");
	return true;
}

/** package.json with ssqch for Eleventy, in the dependencies and the scripts, and what's left: lockfiles to update or remove. */
/**
 * Packages that came with `@11ty/eleventy` when its own `node_modules` has none to say: the ones
 * sites were found importing without listing (a11y #19, v8.dev's `slugify`, lit.dev's
 * gray-matter).
 */
const CAME_WITH_ELEVENTY = ["@sindresorhus/slugify", "browser-sync", "chokidar", "debug", "fast-glob", "gray-matter", "js-yaml", "liquidjs", "luxon", "markdown-it", "minimist", "moo", "nunjucks", "posthtml", "slugify"];

const BARE_IMPORT = new RegExp(String.raw`(?:\brequire\(\s*|\bimport\s*\(\s*|\bfrom\s+|^\s*import\s+)["']([^"'./][^"']*)["']`, "gm");

/** A bare specifier's package: `luxon`, `@11ty/eleventy-img` from `@11ty/eleventy-img/sharp`. */
function packageOf(specifier: string): string | undefined {
	if (specifier.startsWith("node:") || specifier.includes(":")) return undefined;
	const parts = specifier.split("/");
	const name = specifier.startsWith("@") ? parts.slice(0, 2).join("/") : parts[0];
	return builtinModules.includes(name) ? undefined : name;
}

/**
 * The packages the site's own JavaScript (its config, data files, scripts, a gulpfile) imports
 * that `package.json` doesn't list and that came with Eleventy, with the version installed (or
 * undefined when there's no `node_modules` to read it from), and the first file that imports each.
 */
function cameWithEleventy(dir: string, root: Data, entries: Entry[]): Array<[string, string | undefined, string]> {
	const listed = new Set<string>();
	for (const section of ["dependencies", "devDependencies", "peerDependencies", "optionalDependencies"]) {
		if (isPlainObject(root[section])) for (const name of Object.keys(root[section])) listed.add(name);
	}
	// What Eleventy itself depends on, when it's installed; else the packages sites were found using.
	const installed = (name: string): Data | undefined => {
		try { const p = JSON.parse(fs.readFileSync(path.join(dir, "node_modules", ...name.split("/"), "package.json"), "utf8")); return isPlainObject(p) ? p : undefined; } catch { return undefined; }
	};
	const eleventyPkg = installed("@11ty/eleventy");
	const eleventyDeps = eleventyPkg && isPlainObject(eleventyPkg.dependencies) ? new Set(Object.keys(eleventyPkg.dependencies)) : undefined;
	const came = (name: string) => (eleventyDeps ? eleventyDeps.has(name) : CAME_WITH_ELEVENTY.includes(name));
	const found = new Map<string, string>();
	for (const entry of entries) {
		if (!entry.isFile || !/\.(?:[cm]?js|[cm]?ts)$/.test(entry.name)) continue;
		const text = readUtf8(entry.abs);
		if (text === undefined) continue;
		for (const m of blankComments(text).matchAll(BARE_IMPORT)) {
			const name = packageOf(m[1]);
			if (name === undefined || listed.has(name) || name === "@11ty/eleventy" || found.has(name) || !came(name)) continue;
			found.set(name, entry.rel);
		}
	}
	return [...found].sort(([a], [b]) => compareText(a, b)).map(([name, file]) => {
		const version = installed(name)?.version;
		return [name, typeof version === "string" ? version : undefined, file];
	});
}

function packageFiles(dir: string, plan: Plan, entries: Entry[] = []): void {
	const text = readUtf8(path.join(dir, "package.json"));
	if (text === undefined) return;
	let pkg: unknown;
	try {
		pkg = JSON.parse(text);
	} catch {
		plan.byHand.push(["package.json", "isn't valid JSON, so its Eleventy dependency and scripts weren't changed"]);
		return;
	}
	const root: Data = isPlainObject(pkg) ? pkg : {};
	// The file is changed where it changes, and kept as it's written everywhere else.
	const edits = new JsonText(text);
	const version = VERSION;
	const changes: string[] = [];
	// The dependency: Eleventy's goes, and ssqch is a dev dependency (it builds the site; the site
	// doesn't import it at run time), pinned exactly, as the README's Install says.
	const hasSsqch = ["dependencies", "devDependencies"].some((k) => isPlainObject(root[k]) && Object.hasOwn(root[k], "ssqch"));
	let removed = false;
	// Where Eleventy was: the packages that came with it go there.
	let eleventySection = "devDependencies";
	const missing = cameWithEleventy(dir, root, entries);
	for (const section of ["dependencies", "devDependencies"]) {
		const deps = root[section];
		if (!isPlainObject(deps)) continue;
		if (Object.hasOwn(deps, "@11ty/eleventy")) {
			eleventySection = section;
			// Its packages stay, before it goes, so `dependencies` isn't left empty and removed.
			for (const [name, version] of missing) {
				if (version === undefined) continue;
				deps[name] = version;
				edits.insert([section], name, JSON.stringify(version), (other) => compareText(other, name) > 0);
			}
			delete deps["@11ty/eleventy"];
			edits.remove([section], "@11ty/eleventy");
			removed = true;
		}
		if (Object.keys(deps).length === 0 && section === "dependencies") {
			delete root[section];
			edits.remove([], section);
		}
	}
	if (removed) {
		const pinned = missing.filter(([, version]) => version !== undefined);
		if (pinned.length) changes.push(`${pinned.map(([name, version]) => `${name} ${version}`).join(", ")} added to ${eleventySection}: the site's own code imports ${pinned.length === 1 ? "it" : "them"}, and ${pinned.length === 1 ? "it" : "they"} came with @11ty/eleventy (pinned to the version installed, since the output can depend on it)`);
		for (const [name, version, file] of missing) {
			if (version === undefined) plan.byHand.push([file, `imports ${name}, which came with @11ty/eleventy and isn't in package.json: add it (\`npm ls ${name}\` before removing Eleventy says which version it had)`]);
		}
		if (hasSsqch) {
			changes.push("@11ty/eleventy removed (ssqch is already there)");
		} else {
			const pinned = JSON.stringify(version);
			if (!Object.hasOwn(root, "devDependencies")) {
				root.devDependencies = { ssqch: version };
				edits.insert([], "devDependencies", edits.object([["ssqch", pinned]], 1));
			} else if (isPlainObject(root.devDependencies)) {
				root.devDependencies.ssqch = version;
				// In its place in the sorted list, leaving the others where they are.
				edits.insert(["devDependencies"], "ssqch", pinned, (other) => compareText(other, "ssqch") > 0);
			}
			changes.push(`@11ty/eleventy -> ssqch ${version} in devDependencies`);
		}
	}
	// The scripts: each string value in the `scripts` object.
	const unknownFlags: string[] = [];
	const flagsAre = (unknown: string[]) => `${unknown.join(", ")} ${unknown.length === 1 ? "flag is" : "flags are"} Eleventy's: check what ssqch has (\`ssqch build --help\`, \`ssqch serve --help\`)`;
	const scripts = isPlainObject(root.scripts) ? root.scripts : undefined;
	const names = scripts ? Object.keys(scripts) : [];
	if (scripts) {
		let changed = false;
		for (const [name, script] of Object.entries(scripts)) {
			if (typeof script !== "string") continue;
			const [rewritten, unknown] = rewriteScript(script, names);
			if (rewritten !== script) {
				scripts[name] = rewritten;
				edits.replace(["scripts", name], JSON.stringify(rewritten));
				changed = true;
			}
			if (unknown.length) unknownFlags.push(`the \`${name}\` script's ${flagsAre(unknown)}`);
			// `eleventy & gulp` runs both at once, and npm returns when the last one does: a deploy
			// can start while ssqch is still writing (a11yproject.com's `publish`).
			if (/ssqch build[^&|;]*[^&]&(?!&)|(?:^|[^&])&\s*(?:npx\s+)?ssqch build/.test(rewritten)) plan.byHand.push(["package.json", `the \`${name}\` script runs \`ssqch build\` and another command at the same time (\`&\`): npm returns when the last one does, so what runs next (a deploy) can start while ssqch is still writing. Use \`&&\` to run them one after the other`]);
		}
		if (changed) changes.push("scripts: eleventy -> ssqch build, eleventy --serve -> ssqch serve");
	}
	// wireit runs a script's `command` from its own block, which monorepos use instead of
	// `scripts` (lit.dev).
	if (isPlainObject(root.wireit)) {
		let changed = false;
		for (const [name, task] of Object.entries(root.wireit)) {
			if (!isPlainObject(task) || typeof task.command !== "string") continue;
			const [rewritten, unknown] = rewriteScript(task.command, names);
			if (rewritten !== task.command) {
				task.command = rewritten;
				edits.replace(["wireit", name, "command"], JSON.stringify(rewritten));
				changed = true;
			}
			if (unknown.length) unknownFlags.push(`wireit's \`${name}\` command's ${flagsAre(unknown)}`);
		}
		if (changed) changes.push("wireit commands: eleventy -> ssqch build, eleventy --serve -> ssqch serve");
	}
	for (const what of unknownFlags) plan.byHand.push(["package.json", what]);
	const edited = changes.length > 0;
	if (edited) plan.edits.push(["package.json", changes, edits.text]);
	// Lockfiles: the package manager's needs updating, another one's is stale.
	const pm = packageManager(dir, pkg);
	for (const [manager, lockfiles] of LOCKFILES) {
		for (const lockfile of lockfiles) {
			const file = path.join(dir, lockfile);
			if (!isFile(file)) continue;
			let mentions = false;
			try { mentions = /@11ty\/eleventy(?![\w-])/.test(fs.readFileSync(file, "utf8")); } catch { /* as 0.7: an unreadable lockfile doesn't mention it */ }
			if (manager !== pm) plan.byHand.push([lockfile, `${manager}'s lockfile, but the site uses ${pm}: delete it (a host that installs from it gets ${mentions ? "Eleventy" : "old packages"} and no ssqch)`]);
			else if (mentions || edited) plan.byHand.push([lockfile, `run \`${pm} install\` to update it for ssqch`]);
		}
	}
	// pnpm 11 and later wait a day before installing a release.
	if (pm === "pnpm" && edited && waitsForReleaseAge(dir, pkg)) {
		plan.byHand.push(["pnpm-workspace.yaml", `pnpm waits a day before installing a new release, so if ssqch ${version} came out today, the install fails: add \`ssqch\` under \`minimumReleaseAgeExclude\` (\`ssqch docs "release age"\`)`]);
	}
}

/** Whether pnpm would hold back a release made today: pnpm 11 or later (or a version `packageManager` doesn't say), and ssqch not already excluded from `minimumReleaseAge`. */
function waitsForReleaseAge(dir: string, pkg: unknown): boolean {
	const field = packageManagerField(pkg);
	const major = field?.startsWith("pnpm@") ? field.slice(5).split(".")[0] : undefined;
	if (major !== undefined && /^\+?\d+$/.test(major) && Number(major) <= 0xffff_ffff && Number(major) < 11) return false;
	const workspace = lines(readUtf8(path.join(dir, "pnpm-workspace.yaml")) ?? "");
	const excluded = workspace.some((l) => trimMatches(trim(trimStart(l).replace(/^-+/, "")), "'\"").split("@")[0] === "ssqch");
	const off = workspace.some((l) => trim(l).replaceAll(" ", "") === "minimumReleaseAge:0");
	return !excluded && !off;
}

// ---- Zola ----------------------------------------------------------------------------------

const TERA_CALLS = rustRegExp(String.raw`\b(get_url|get_section|get_page|get_taxonomy|get_taxonomy_url|get_image_metadata|resize_image|load_data|trans|get_hash)\s*\(`, "g");
const NAMED_ARGUMENT = rustRegExp(String.raw`\|\s*\w+\(\s*\w+\s*=`, "g");
/** What Tera has and Jinja can't read: Zola 0.23's components (Tera 2), and Tera's own tags and operators. */
const TERA_ONLY: ReadonlyArray<readonly [string, RegExp]> = [
	["components (`{% component name() %}`, Zola 0.23): a macro each (`{% macro name() %}`), imported where it's called", /\{%-?\s*component\s/g],
	["component calls (`{{< name key=\"x\" />}}`): a call to the macro (`{{ m.name(key=\"x\") }}`)", /\{\{-?<\s*[a-z_]|\{%-?\s*<\s*[a-z_]/g],
	["`set_global`: a `namespace()` made before the loop (`{% set ns = namespace(n=0) %}`, then `{% set ns.n = 1 %}`)", /\{%-?\s*set_global\s/g],
	["`a?.b`: `a.b`, which is empty when `a` is", /\{[{%][^{}]*\w\?\.[^{}]*[%}]\}/g],
	["lists with `...` in them: `a + b`", /\{[{%][^{}]*[[,]\s*\.\.\.[a-z_][^{}]*[%}]\}/g],
];
/** A component used in content: `{{< name ... />}}`, or `{% <name ...> %}` around a body. */
const COMPONENT_CALL = /\{(?:\{-?|%-?\s*)<\s*([a-z_][\w.]*)/g;
/** `_index.md`, or a translation's `_index.ca.md`. */
const ZOLA_SECTION = /^_index(?:\.([\w-]+))?\.md$/;
const SHORTCODE_CALL = rustRegExp(String.raw`\{[{%]\s*([a-z_][a-z0-9_]*)\s*\(`, "g");

/** A Zola page's front matter with ssqch's names: `tags` out of `[taxonomies]` to the top level, and `path` as a `permalink`. */
export function rewriteZolaFrontMatter(text: string): [string, string[]] {
	if (!text.startsWith("+++")) return [text, []];
	const rest = text.slice(3);
	const end = rest.indexOf("\n+++");
	if (end === -1) return [text, []];
	const front = rest.slice(0, end), after = rest.slice(end);
	const newline = front.includes("\r\n") ? "\r\n" : "\n";
	const all = lines(front);
	const changes: string[] = [];
	const top: string[] = [], tables: string[] = [], tags: string[] = [];
	let table = "";
	for (let i = 0; i < all.length; i++) {
		const line = all[i];
		const trimmed = trim(line);
		if (trimmed.startsWith("[") && !trimmed.startsWith("[[") && trimmed.endsWith("]")) {
			table = trim(trimMatches(trimmed, "[]"));
			tables.push(line);
		} else if (table === "taxonomies" && trimmed.startsWith("tags") && trimStart(trimmed.slice(4)).startsWith("=")) {
			// The array can run over several lines.
			let value = line;
			while (occurrences(value, "[") > occurrences(value, "]") && i + 1 < all.length) {
				i++;
				value += newline + all[i];
			}
			tags.push(trimStart(value));
		} else if (table === "" && trimmed.startsWith("path") && trimStart(trimmed.slice(4)).startsWith("=")) {
			const value = trim(trimStart(trimmed.slice(4)).replace(/^=+/, ""));
			const quote = value[0] === "\"" || value[0] === "'" ? value[0] : undefined;
			const close = quote === undefined ? -1 : value.indexOf(quote, 1);
			if (close !== -1) {
				top.push(`permalink = "/${trimMatches(value.slice(1, close), "/")}/"`);
				changes.push("path -> permalink");
			} else {
				top.push(line);
			}
		} else if (table === "") {
			top.push(line);
		} else {
			tables.push(line);
		}
	}
	if (!tags.length && !changes.length) return [text, []];
	if (tags.length) {
		changes.push("[taxonomies] tags -> tags");
		// Above the tables, after the last line that isn't blank.
		let at = 0;
		for (let k = top.length - 1; k >= 0; k--) {
			if (trim(top[k]) !== "") { at = k + 1; break; }
		}
		top.splice(at, 0, ...tags);
		// A `[taxonomies]` table with nothing left in it goes too.
		const header = tables.findIndex((l) => trim(l) === "[taxonomies]");
		if (header !== -1) {
			let next = tables.findIndex((l, k) => k > header && trim(l).startsWith("["));
			if (next === -1) next = tables.length;
			if (tables.slice(header + 1, next).every((l) => trim(l) === "")) {
				tables.splice(header, next - header);
				while (top.length && trim(top[top.length - 1]) === "" && !tables.length) top.pop();
			}
		}
	}
	// `front` began with the line break after the opening `+++`.
	const body = [...top, ...tables].join(newline);
	return [`+++${newline}${body.startsWith(newline) ? body.slice(newline.length) : body}${after}`, changes];
}

/** A TOML value as 0.7 wrote it into JSON: a table's keys in order (its tables were sorted maps). */
function sortedKeys(value: unknown): unknown {
	if (Array.isArray(value)) return value.map(sortedKeys);
	if (isPlainObject(value)) return Object.fromEntries(Object.entries(value).sort(([a], [b]) => compareText(a, b)).map(([k, v]) => [k, sortedKeys(v)]));
	return value;
}

/**
 * A TOML error as 0.7's TOML library wrote it: where, the line with a caret under the spot, and
 * what's wrong (in smol-toml's words), then a line break.
 */
export function tomlError(e: unknown, text: string): string {
	if (!(e instanceof TomlError)) return tomlReason(e);
	const what = e.message.split("\n")[0].replace(/^Invalid TOML document: /, "");
	const gutter = " ".repeat(String(e.line).length + 1);
	const content = text.split("\n")[e.line - 1] ?? "";
	return `TOML parse error at line ${e.line}, column ${e.column}\n${gutter}|\n${e.line} | ${content}\n${gutter}|${" ".repeat(e.column)}^\n${what}\n`;
}

/** The plan for the Zola site in `dir`. */
// ---- Jekyll ---------------------------------------------------------------------------------

/** What Jekyll leaves out by itself (its `exclude` defaults), beside what `_config.yml` lists. */
const JEKYLL_EXCLUDES = [".sass-cache", ".jekyll-cache", "gemfiles", "Gemfile", "Gemfile.lock", "node_modules", "vendor/bundle", "vendor/cache", "vendor/gems", "vendor/ruby"];

/** `page.<key>` that's the page's own in ssqch too (its facts, not its front matter): left as it is. */
const PAGE_KEYS = new Set(["url", "date", "excerpt", "inputPath", "outputPath", "fileSlug", "filePathStem", "headings", "lastModified", "updated"]);

/** `page.<key>` Jekyll fills in itself, which ssqch's `page` doesn't have: what each is in ssqch. */
const JEKYLL_PAGE: Record<string, string> = {
	content: "`content`, in a layout (Jekyll's `page.content` there is the page's source, before Liquid and Markdown)",
	name: "`page.fileSlug` (without the extension)",
	dir: "the folder of `page.url`",
	id: "`page.url`",
	collection: "the tag the collection is made from",
	next: "`navPager(collections.posts, page.url).next`",
	previous: "`navPager(collections.posts, page.url).previous`",
};

/** Liquid's tags, Jekyll's and ssqch's, which a `{% name %}` isn't a plugin's tag for. */
const LIQUID_TAGS = new Set(["assign", "capture", "endcapture", "case", "when", "endcase", "comment", "endcomment", "cycle", "decrement", "increment", "echo", "for", "endfor", "break", "continue", "if", "elsif", "else", "endif", "unless", "endunless", "include", "include_relative", "render", "layout", "liquid", "raw", "endraw", "tablerow", "endtablerow", "highlight", "endhighlight", "link", "post_url", "block", "endblock"]);

/** A template with the blank lines after its front matter's closing `---` taken out, or undefined when there are none. */
export function withoutBlankAfterFrontMatter(text: string): string | undefined {
	const open = /^---[ \t]*\r?\n/.exec(text);
	if (!open) return undefined;
	const close = /^---[ \t]*(?:\r?\n|$)/m.exec(text.slice(open[0].length));
	if (!close) return undefined;
	const end = open[0].length + close.index + close[0].length;
	const blank = /^(?:[ \t]*\r?\n)+/.exec(text.slice(end));
	return blank ? text.slice(0, end) + text.slice(end + blank[0].length) : undefined;
}

/** Whether a Jekyll template writes HTML: a page in Markdown or HTML, unless its permalink names another kind of file (`permalink: /feed.xml`). Layouts and includes are checked by the caller. */
function writesHtml(rel: string, text: string): boolean {
	const front = /^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(text)?.[1] ?? "";
	const permalink = /^permalink:\s*["']?([^"'\s#]+)/m.exec(front)?.[1];
	if (permalink && /\.[A-Za-z0-9]+$/.test(permalink)) return /\.html?$/i.test(permalink);
	return /\.(?:md|markdown|html?)$/i.test(rel);
}

/** The Jekyll plugins a site can name, and what each is in ssqch: an import and a plugin, or what to do. */
const JEKYLL_PLUGINS: Record<string, { use?: [string, string]; say: string }> = {
	"jekyll-sitemap": { use: ["import { sitemapPlugin } from \"ssqch/sitemap\";", "sitemapPlugin({ url: site.url })"], say: "`sitemapPlugin({ url: site.url })`, in the draft (it needs the site's address: with no `url` in the config, the draft leaves it commented out until there is one). jekyll-sitemap also wrote `/robots.txt` when the site had none: `robots.liquid`, in the plan. Its own sitemap's format (the order, `xsi:schemaLocation`) is a template of your own if the bytes matter" },
	"jekyll-redirect-from": { use: ["import { redirectsPlugin } from \"ssqch/redirects\";", "redirectsPlugin()"], say: "`redirectsPlugin()`, in the draft: `redirect_from` works as it is (templates read it as `aliases`); `_includes/hooks/redirect.*` is its page's markup. jekyll-redirect-from also wrote `/redirects.json`: `redirects.liquid`, in the plan" },
	"jekyll-feed": { use: ["import { rssPlugin } from \"ssqch/rss\";", "rssPlugin()"], say: "`rssPlugin()` is in the draft; the feed itself is a template of the site's (`feed.xml.liquid` with `permalink: /feed.xml`): `ssqch docs rssPlugin`" },
	"jekyll-seo-tag": { say: "`{% seo %}` becomes an include: `ssqch docs \"From jekyll-seo-tag\"` has one that writes its tags" },
	"jekyll-github-metadata": { say: "`site.github` isn't there: put what the templates read (`site.github.repository_nwo`, `site.github.url`) in the config's `data`" },
	"jekyll-paginate": { say: "`paginate` and `paginator` become `pagination: { data: \"collections.posts\", size: N }` in the listing page's front matter, and `pagination.items`" },
	"jekyll-toc": { say: "`toc(page.headings, { class: \"section-nav\" })` writes jekyll-toc's markup (`ssqch docs toc`)" },
	"jekyll-relative-links": { say: "ssqch leaves `[x](other.md)` as it's written: link to the page's URL" },
	"jekyll-optional-front-matter": { say: "a Markdown file without front matter is a page in ssqch too" },
	"jekyll-titles-from-headings": { say: "a page's `title` comes from its front matter only: add `title` to the pages that had theirs from the first heading" },
	"jekyll-default-layout": { say: "set `layout` in directory data, or in the config's `data`, for pages that had the default one" },
	"jekyll-readme-index": { say: "a `README.md` is a page in ssqch too; give it `permalink: /` to make it the index, or ignore it" },
	"jekyll-gist": { say: "`{% gist %}` becomes a function in `filters` (`{% gist \"id\" %}` calls it) that writes the `<script>`" },
	"jekyll-mentions": { say: "`@name` stays text: a transform of your own, or links in the source" },
	"jekyll-avatar": { say: "`{% avatar %}` becomes a function in `filters` that writes the `<img>`" },
};

/** jekyll-seo-tag's tags as an include (the one `ssqch docs "From jekyll-seo-tag"` shows; a test keeps them the same). */
export const SEO_INCLUDE = "{%- comment -%} _includes/seo.liquid {%- endcomment -%}\n{%- assign site_title = site.title | default: site.name | markdownify | strip_html | normalize_whitespace | escape_once -%}\n{%- assign page_title = title | markdownify | strip_html | normalize_whitespace | escape_once | default: site_title -%}\n{%- assign about = description | default: site.description | markdownify | strip_html | normalize_whitespace | escape_once -%}\n{%- if page_title != site_title -%}{%- assign full_title = page_title | append: \" | \" | append: site_title -%}{%- elsif site.description -%}{%- assign full_title = site_title | append: \" | \" | append: about -%}{%- else -%}{%- assign full_title = site_title -%}{%- endif -%}\n{%- assign canonical = site.url | append: page.url -%}\n{%- if image -%}{%- assign image_url = site.url | append: image -%}{%- endif -%}\n{%- if date or tags -%}{%- assign published = page.date | date_to_xmlschema -%}{%- endif -%}\n{%- if page.url == \"/\" or page.url == \"/about/\" -%}{%- assign ld_type = \"WebSite\" -%}{%- elsif published -%}{%- assign ld_type = \"BlogPosting\" -%}{%- else -%}{%- assign ld_type = \"WebPage\" -%}{%- endif -%}\n<!-- Begin Jekyll SEO tag v2.8.0 -->\n<title>{{ full_title }}</title>\n<meta name=\"generator\" content=\"{{ ssqch.generator }}\" />\n<meta property=\"og:title\" content=\"{{ page_title }}\" />\n<meta property=\"og:locale\" content=\"{{ lang | default: site.lang | default: \"en_US\" | replace: \"-\", \"_\" }}\" />\n{% if about %}<meta name=\"description\" content=\"{{ about }}\" />\n<meta property=\"og:description\" content=\"{{ about }}\" />\n{% endif %}{% if site.url %}<link rel=\"canonical\" href=\"{{ canonical }}\" />\n<meta property=\"og:url\" content=\"{{ canonical }}\" />\n{% endif %}<meta property=\"og:site_name\" content=\"{{ site_title }}\" />\n{% if image_url %}<meta property=\"og:image\" content=\"{{ image_url }}\" />\n{% endif %}{% if published %}<meta property=\"og:type\" content=\"article\" />\n<meta property=\"article:published_time\" content=\"{{ published }}\" />\n{% else %}<meta property=\"og:type\" content=\"website\" />\n{% endif %}<meta name=\"twitter:card\" content=\"{% if image_url %}summary_large_image{% else %}summary{% endif %}\" />\n{% if image_url %}<meta property=\"twitter:image\" content=\"{{ image_url }}\" />\n{% endif %}<meta property=\"twitter:title\" content=\"{{ page_title }}\" />\n{% if site.twitter.username %}<meta name=\"twitter:site\" content=\"@{{ site.twitter.username | remove: \"@\" }}\" />\n{% endif %}{% if site.facebook.publisher %}<meta property=\"article:publisher\" content=\"{{ site.facebook.publisher }}\" />\n{% endif %}<script type=\"application/ld+json\">\n{\"@context\":\"https://schema.org\",\"@type\":{{ ld_type | jsonify }}{% if published %},\"dateModified\":{{ published | jsonify }},\"datePublished\":{{ published | jsonify }}{% endif %}{% if about %},\"description\":{{ about | jsonify }}{% endif %},\"headline\":{{ page_title | jsonify }}{% if image_url %},\"image\":{{ image_url | jsonify }}{% endif %}{% if ld_type == \"BlogPosting\" %},\"mainEntityOfPage\":{\"@type\":\"WebPage\",\"@id\":{{ canonical | jsonify }}}{% endif %}{% if ld_type == \"WebSite\" %},\"name\":{{ site_title | jsonify }}{% endif %}{% if site.logo %},\"publisher\":{\"@type\":\"Organization\",\"logo\":{\"@type\":\"ImageObject\",\"url\":{{ site.url | append: site.logo | jsonify }}}}{% endif %},\"url\":{{ canonical | jsonify }}}</script>\n<!-- End Jekyll SEO tag -->\n";

/** jekyll-redirect-from 0.16's page for an old URL, as an ssqch redirect hook (`redirect.to`). */
const JEKYLL_REDIRECT_PAGE = `{%- comment -%} jekyll-redirect-from writes the new URL whole: site.url in front of a path. {%- endcomment -%}
{%- assign to = redirect.to -%}{%- unless to contains "://" -%}{%- assign to = site.url | append: redirect.to -%}{%- endunless -%}
<!DOCTYPE html>
<html lang="en-US">
  <meta charset="utf-8">
  <title>Redirecting&hellip;</title>
  <link rel="canonical" href="{{ to }}">
  <script>location="{{ to }}"</script>
  <meta http-equiv="refresh" content="0; url={{ to }}">
  <meta name="robots" content="noindex">
  <h1>Redirecting&hellip;</h1>
  <a href="{{ to }}">Click here if you are not redirected.</a>
</html>
`;

/** jekyll-redirect-from's `/redirects.json`: each old URL and the new one, whole. */
const JEKYLL_REDIRECTS_JSON = `---
permalink: /redirects.json
excludeFromCollections: true
---
{%- comment -%} jekyll-redirect-from's redirects.json: each old URL and the new one. {%- endcomment -%}
{%- assign docs = collections.all | sort: "inputPath" -%}
{%- assign first = true -%}
{ {%- for doc in docs -%}{%- for from in doc.data.aliases -%}{%- unless first %},{% endunless -%}{{ from | jsonify }}:{{ site.url | append: doc.url | jsonify }}{%- assign first = false -%}{%- endfor -%}{%- endfor -%} }`;

/** jekyll-sitemap's `/robots.txt`, which it wrote when the site had none. */
const JEKYLL_ROBOTS = `---
permalink: /robots.txt
excludeFromCollections: true
---
Sitemap: {{ site.url }}/sitemap.xml
`;

/** Rouge's wrapper for a code block, as GitHub Pages' kramdown writes one (`default_lang: plaintext`). */
const ROUGE_FENCE = `<div class="language-{% if fence.lang != "" %}{{ fence.lang }}{% else %}plaintext{% endif %} highlighter-rouge"><div class="highlight"><pre class="highlight"><code>{{ fence.code | escape }}</code></pre></div></div>`;


/** github-pages' gem turns these on by itself. */
const GITHUB_PAGES_PLUGINS = ["jekyll-github-metadata", "jekyll-relative-links", "jekyll-optional-front-matter", "jekyll-titles-from-headings", "jekyll-default-layout", "jekyll-readme-index"];

/**
 * A Jekyll permalink style or pattern, as an ssqch permalink (Liquid, for the folder's directory
 * data), or undefined for a placeholder it can't write.
 */
export function jekyllPermalink(pattern: string, folder: string): string | undefined {
	const styles: Record<string, string> = {
		date: "/:categories/:year/:month/:day/:title:output_ext",
		pretty: "/:categories/:year/:month/:day/:title/",
		ordinal: "/:categories/:year/:y_day/:title:output_ext",
		none: "/:categories/:title:output_ext",
	};
	const p = styles[pattern] ?? pattern;
	const strip = folder === "" ? "" : ` | remove_first: '/${folder}'`;
	const parts: Record<string, string> = {
		":year": "{{ page.date | date: '%Y' }}",
		":month": "{{ page.date | date: '%m' }}",
		":day": "{{ page.date | date: '%d' }}",
		":i_month": "{{ page.date | date: '%-m' }}",
		":i_day": "{{ page.date | date: '%-d' }}",
		":short_year": "{{ page.date | date: '%y' }}",
		":y_day": "{{ page.date | date: '%j' }}",
		":title": "{{ page.fileSlug }}",
		":name": "{{ page.fileSlug }}",
		":slug": "{{ page.fileSlug }}",
		":path": `{{ page.filePathStem${strip} }}`,
		":collection": folder.replace(/^_/, ""),
		":output_ext": ".html",
		":categories": "{% if categories %}/{{ categories | join: '/' | downcase }}{% endif %}",
	};
	let unknown = false;
	const out = p.replace(/:[a-z_]+/g, (m) => {
		if (Object.hasOwn(parts, m)) return parts[m];
		unknown = true;
		return m;
	});
	if (unknown) return undefined;
	// `:path` is `filePathStem`, which starts with its own `/` (opensource.guide's URLs came out
	// `//ar/metrics/`).
	const stem = "{{ page.filePathStem";
	let joined = out;
	while (joined.includes(`/${stem}`)) joined = joined.replace(`/${stem}`, stem);
	// `/:categories` writes its own `/`, and nothing when there are none.
	return joined.replace(/^\/(\{% if categories %\})/, "$1").replace(/\/\.html$/, "/index.html");
}

/**
 * What a Jekyll template reads that ssqch's Jekyll compatibility (`jekyllTemplates: true`) doesn't
 * give, or gives otherwise: the importer lists these and edits nothing, since a rewrite of
 * someone's Liquid breaks a new way on every site. `lists` are `posts` and the collections.
 */
export function jekyllTemplateNotes(text: string, lists: readonly string[]): string[] {
	const notes: string[] = [];
	const tags = [...text.matchAll(/\{\{[^}]*?\}\}|\{%[^%]*?%\}/g)].map((m) => m[0]);
	const pageKeys = new Map<string, number>();
	for (const tag of tags) for (const m of tag.matchAll(/(?<![\w.])page\.([A-Za-z_][\w-]*)/g)) if (Object.hasOwn(JEKYLL_PAGE, m[1])) pageKeys.set(m[1], (pageKeys.get(m[1]) ?? 0) + 1);
	for (const [key, n] of pageKeys) notes.push(`\`page.${key}\` (${n}): ${JEKYLL_PAGE[key]}`);
	// Over a collection, `excerpt` and `sort` mean something else in ssqch.
	const list = new RegExp(`(?:site|collections)\\.(?:${lists.join("|")})\\b`);
	if (tags.some((t) => /\.excerpt\b/.test(t))) notes.push("`excerpt` isn't Jekyll's: Jekyll's is the source up to `excerpt_separator` (the first blank line), rendered; ssqch's is the page up to `<!-- more -->`, or else its first paragraph. They differ when a page starts with something else than a paragraph");
	for (const tag of tags) {
		const sorted = /\|\s*(sort(?:_natural)?)\s*:\s*(["'])([A-Za-z_][\w-]*)\2/.exec(tag);
		if (sorted && list.test(tag)) notes.push(`\`${sorted[1]}: ${sorted[2]}${sorted[3]}${sorted[2]}\` on a collection: Jekyll's \`sort\` puts the items without \`${sorted[3]}\` first, ssqch's (Liquid's) last; with some missing it, sort them in the config, or a filter of your own`);
	}
	return [...new Set(notes)];
}

// Keep offsets intact so a report points to the original line and an edit can
// distinguish a live tag from the same tag in an example.
function activeLiquid(text: string): string {
	let comments = 0, raw = false, start = 0, result = "";
	for (const tag of text.matchAll(/\{%-?\s*(comment|endcomment|raw|endraw)\s*-?%\}/g)) {
		const name = tag[1];
		if (raw) {
			if (name !== "endraw") continue;
			raw = false;
		} else if (name === "comment" || name === "raw") {
			if (!comments) {
				result += text.slice(start, tag.index);
				start = tag.index;
			}
			if (name === "comment") comments++;
			else raw = true;
			continue;
		} else if (name === "endcomment" && comments) comments--;
		else continue;
		if (!comments) {
			const end = tag.index + tag[0].length;
			result += text.slice(start, end).replace(/[^\r\n]/g, " ");
			start = end;
		}
	}
	return result + (comments || raw ? text.slice(start).replace(/[^\r\n]/g, " ") : text.slice(start));
}

export function jekyll(dir: string): Plan {
	const configFile = ["_config.yml", "_config.yaml", "_config.toml"].find((f) => isFile(path.join(dir, f)));
	if (configFile === undefined) fail(`there's no _config.yml in ${dir}: is this the Jekyll site's folder?`);
	const configText = readStrict(path.join(dir, configFile!));
	let config: Data = {};
	try { config = configFile!.endsWith(".toml") ? (readToml(configText) as Data) : parseYaml(configText); } catch (e) { fail(`${configFile}: ${e instanceof Error ? e.message : String(e)}`); }
	const plan: Plan = { from: "Jekyll", renames: [], edits: [], newFiles: [], byHand: [] };
	const list = (key: string) => (Array.isArray(config[key]) ? (config[key] as unknown[]).filter((v): v is string => typeof v === "string") : []);
	const layoutsDir = typeof config.layouts_dir === "string" ? config.layouts_dir : "_layouts";
	const includesDir = typeof config.includes_dir === "string" ? config.includes_dir : "_includes";
	const dataDir = typeof config.data_dir === "string" ? config.data_dir : "_data";
	const output = typeof config.destination === "string" ? config.destination.replace(/^\.\//, "") : "_site";
	const collections = isPlainObject(config.collections) ? config.collections : Array.isArray(config.collections) ? Object.fromEntries((config.collections as unknown[]).map((c) => [String(c), {}])) : {};
	const collectionsDir = typeof config.collections_dir === "string" ? config.collections_dir.replace(/\/$/, "") : "";
	const excluded = [...JEKYLL_EXCLUDES, ...list("exclude")];
	const included = new Set(list("include"));
	const isExcluded = (rel: string) => excluded.some((e) => {
		const glob = e.replace(/^\.\//, "").replace(/\/$/, "");
		return rel === glob || rel.startsWith(`${glob}/`) || (glob.includes("*") && new RegExp(`^${glob.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*\*/g, "\u0000").replace(/\*/g, "[^/]*").replace(/\u0000/g, ".*")}$`).test(rel));
	});
	// Jekyll reads `_`-folders it knows, and skips the rest (and dot files) unless `include` names them.
	const collectionFolder = (name: string) => collectionsDir ? `${collectionsDir}/_${name}` : `_${name}`;
	const collectionFolders = Object.keys(collections).filter((name) => name !== "posts").map(collectionFolder);
	const special = new Set([layoutsDir, includesDir, dataDir, "_posts", "_drafts", "_sass", ...collectionFolders]);
	// `_posts` and `_drafts` count in any folder, as Jekyll reads them (`en/news/_posts`).
	const entries = walk(dir, (name, rel) => rel === output || name === ".git" || name === "node_modules" || name === ".cache" || isExcluded(rel) || ((name.startsWith(".") || name.startsWith("_")) && !included.has(name) && !special.has(rel) && name !== "_posts" && name !== "_drafts" && !(collectionsDir && rel === collectionsDir)), true);

	// Templates: `page.<key>` renamed, the tags no one defines counted, and kramdown's habits.
	// The collections (`site.articles`), for the notes on what reads them.
	const collectionList = Object.keys(collections);
	const tags = new Map<string, [number, string]>();
	let markdownAttr = 0, ial = 0, seo = 0;
	const hasFrontMatter = (text: string) => /^---\s*\r?\n/.test(text);
	const statics: string[] = [];
	const frontMatterOther: string[] = [];
	for (const entry of entries) {
		if (!entry.isFile) continue;
		const ext = asciiLower(extensionOf(entry.name));
		const text = readUtf8(entry.abs);
		const templateDir = entry.rel.startsWith(`${layoutsDir}/`) || entry.rel.startsWith(`${includesDir}/`);
		// Data files and Sass partials are never pages, and a YAML file's `---` is YAML's document
		// marker, not front matter (www.ruby-lang.org's 18 `_data/*.yml` got front matter written
		// into them, and the build failed).
		if (entry.rel.startsWith(`${dataDir}/`) || entry.rel.startsWith("_sass/")) continue;
		const front = text !== undefined && hasFrontMatter(text);
		if (!templateDir && !front) {
			// Jekyll copies a file without front matter as it is; ssqch renders `.md` and `.html`.
			if (!["md", "markdown"].includes(ext)) statics.push(entry.rel);
			continue;
		}
		if (text === undefined) continue;
		if (front && !["md", "markdown", "html", "liquid", "scss", "sass"].includes(ext)) frontMatterOther.push(entry.rel);
		if (!(templateDir || front) || ["scss", "sass"].includes(ext)) continue;
		let next = text;
		let changes: string[] = [];
		const active = activeLiquid(text);
		const left = jekyllTemplateNotes(active, ["posts", ...collectionList]);
		// `{% seo %}` is jekyll-seo-tag's: the include written below.
		if (/\{%-?\s*seo\b[^%]*%\}/.test(active)) {
			next = next.replace(/\{%(-?)\s*seo\b[^%]*?(-?)%\}/g, (tag, l, r, offset) => active[offset] === "{" ? "{%" + l + " include seo.liquid " + r + "%}" : tag);
			changes = [...changes, "{% seo %} -> {% include seo.liquid %}"];
		}
		// Jekyll dropped the blank lines after the closing `---`; ssqch keeps them, as other
		// generators do. In HTML that's whitespace browsers don't see, but a feed has to start with
		// `<?xml`, and a text file's first line is its first line: take them out there.
		const trimmed = withoutBlankAfterFrontMatter(next);
		if (trimmed !== undefined && !templateDir && !writesHtml(entry.rel, next)) {
			next = trimmed;
			changes = [...changes, "the blank line after the front matter out (Jekyll dropped it; here it would be the file's first line)"];
		}
		if (changes.length) plan.edits.push([entry.rel, changes, next]);
		for (const what of left) plan.byHand.push([entry.rel, what]);
		for (const m of active.matchAll(/\{%-?\s*([a-z_](?:\w|-(?!%))*)/g)) {
			const name = m[1];
			if (LIQUID_TAGS.has(name) || name.startsWith("end")) continue;
			if (name === "seo") seo++;
			const had = tags.get(name);
			tags.set(name, had ? [had[0] + 1, had[1]] : [1, `${entry.rel}:${occurrences(text.slice(0, m.index), "\n") + 1}`]);
		}
		if (["md", "markdown"].includes(ext)) {
			markdownAttr += (text.match(/\smarkdown\s*=\s*["']?(?:1|block|span)/g) ?? []).length;
			ial += (text.match(/\{:\s*[.#][^}]*\}/g) ?? []).length;
		}
	}
	if (seo) {
		if (isFile(path.join(dir, includesDir, "seo.liquid"))) plan.newFiles.push([`${includesDir}/seo.liquid`, "jekyll-seo-tag's tags, for `{% seo %}`", ""]);
		else {
			// Jekyll's version in the generator tag, as jekyll-seo-tag wrote it, so the first build
			// matches; `{{ ssqch.generator }}` once the move is done.
			const lock = readUtf8(path.join(dir, "Gemfile.lock")) ?? "";
			const version = /^\s{4}jekyll \(([\d.]+)\)$/m.exec(lock)?.[1];
			const include = version ? SEO_INCLUDE.replace("{{ ssqch.generator }}", `Jekyll v${version}`) : SEO_INCLUDE;
			plan.newFiles.push([`${includesDir}/seo.liquid`, `jekyll-seo-tag's tags, for \`{% seo %}\`${version ? `, with Jekyll v${version} as the generator (\`{{ ssqch.generator }}\` once the move is done)` : ""}: add the ones your site's options turn on (\`ssqch docs "From jekyll-seo-tag"\`)`, include]);
		}
		tags.delete("seo");
	}
	for (const [name, [n, at]] of [...tags].sort(([a], [b]) => compareText(a, b))) {
		plan.byHand.push([at, name === "seo" ? `\`{% seo %}\` (in ${n} ${n === 1 ? "place" : "places"}; this is the first): jekyll-seo-tag's tag becomes an include, \`{% include seo.liquid %}\`: \`ssqch docs "From jekyll-seo-tag"\` has one that writes its tags` : `\`{% ${name} %}\` (in ${n} ${n === 1 ? "place" : "places"}; this is the first) is a plugin's tag: a function in \`filters\` is a Liquid tag too (\`{% ${name} x %}\` calls \`${name}(x)\`), or an include`]);
	}
	if (ial) plan.byHand.push([".", `${ial} kramdown attribute lists (\`{: .class}\`): ssqch's Markdown doesn't read them, so they print as text. A \`{.class}\` on a heading works (\`## Title {#id .class}\`); for the others, HTML, or a container (\`::: name\`)`]);
	if (markdownAttr) plan.byHand.push([".", `${markdownAttr} \`markdown="1"\` elements: \`htmlMarkdown: "kramdown"\` (in the draft) reads them as kramdown does`, { code: "jekyll-other", status: "option", option: 'markdown: { htmlMarkdown: "kramdown" }', defines: ["plugin:fromJekyll"] }]);
	// Jekyll renders any file with front matter (`assets/js/search_worker.js`, `feed.xml`): in ssqch
	// that's an engine for its extension that hands the text back, the extension in
	// `templateFormats`, and in the file's front matter, Liquid first and a permalink that keeps
	// its name. A collection's directory route takes precedence over that filename fallback.
	const otherFormats = [...new Set(frontMatterOther.map((rel) => asciiLower(extensionOf(rel.split("/").pop()!))))].sort(compareText);
	for (const rel of frontMatterOther) {
		const ext = asciiLower(extensionOf(rel.split("/").pop()!));
		const at = plan.edits.findIndex(([file]) => file === rel);
		const text = at >= 0 ? plan.edits[at][2] : readUtf8(path.join(dir, ...rel.split("/")));
		if (text === undefined) continue;
		const fence = /^---[ \t]*\r?\n/.exec(text)!;
		const body = text.slice(fence[0].length);
		const has = (key: string) => new RegExp(`^${key}\\s*:`, "m").test(body.slice(0, Math.max(0, body.search(/^---[ \t]*$/m))));
		// Done already (a second run, during the move): nothing to change.
		if (has("render")) continue;
		const keepName = !has("permalink") && !collectionFolders.some((folder) => rel.startsWith(folder + "/"));
		const keys = [`render: liquid,${ext}`, ...(keepName ? [`permalink: "{{ page.filePathStem }}.${ext}"`] : [])];
		const next = `${fence[0]}${keys.join("\n")}\n${body}`;
		const change = `front matter: render: liquid,${ext}${keepName ? ", and a permalink that keeps its name" : ""} (Jekyll rendered it)`;
		if (at >= 0) plan.edits[at] = [rel, [...plan.edits[at][1], change], next];
		else plan.edits.push([rel, [change], next]);
	}

	// Collections and posts: directory data with the tag, the layout `defaults` gave, and the permalink.
	const defaults = Array.isArray(config.defaults) ? (config.defaults as unknown[]).filter(isPlainObject) : [];
	const defaultsFor = (folder: string, type: string) => {
		const values: Data = {};
		for (const d of defaults) {
			const scope = isPlainObject(d.scope) ? d.scope : {};
			const scopePath = typeof scope.path === "string" ? scope.path.replace(/^\.\//, "").replace(/\/$/, "") : "";
			if ((scopePath === "" || scopePath === folder) && (scope.type === undefined || scope.type === type) && isPlainObject(d.values)) Object.assign(values, d.values);
		}
		return values;
	};
	// `defaults` for every page: global data, below what a page and its folder set.
	const everyPage: Data = {};
	const collectionNames: string[] = [];
	const directoryData = (folder: string, data: Data, from: string) => {
		const name = `${folder}/${folder.split("/").pop()!}.json`;
		const there = readUtf8(path.join(dir, ...name.split("/")));
		// The same data (a draft written earlier) is the draft, there already; other data is the site's own.
		if (there !== undefined) {
			let same = false;
			try { same = JSON.stringify(sortedKeys(JSON.parse(there))) === JSON.stringify(sortedKeys(data)); } catch { /* not JSON */ }
			if (!same) return plan.byHand.push([name, `it's there already, so ${from} wasn't written into it: ${JSON.stringify(data)}`]);
		}
		plan.newFiles.push([name, from, `${JSON.stringify(data, null, 2)}\n`]);
	};
	// Every `_posts` folder (www.ruby-lang.org has one for each language, `en/news/_posts`, and
	// 4,787 posts were at `/en/news/_posts/<file>/`): the `posts` tag, and the permalink, with the
	// folders above it as the first categories, as Jekyll makes them.
	const postFolders = entries.filter((e) => !e.isFile && e.name === "_posts").map((e) => e.rel);
	for (const folder of postFolders) {
		const above = folder.split("/").slice(0, -1);
		let permalink = jekyllPermalink(typeof config.permalink === "string" ? config.permalink : "date", "");
		if (permalink && above.length) permalink = permalink.replace("{% if categories %}", `/${above.map((f) => f.toLowerCase()).join("/")}{% if categories %}`);
		const data: Data = { tags: "posts", ...defaultsFor(folder, "posts") };
		if (permalink) data.permalink = permalink;
		else plan.byHand.push([configFile!, `permalink: ${String(config.permalink)}: a placeholder ssqch can't write; give ${folder}/_posts.json a \`permalink\` of your own`]);
		directoryData(folder, data, `Jekyll's posts: the \`posts\` tag${permalink ? `, and the permalink${above.length ? ` (with ${above.join("/")} as categories)` : ""}` : ""}`);
	}
	if (postFolders.length) collectionNames.push("posts");
	if (isDir(path.join(dir, "_drafts"))) plan.byHand.push(["_drafts", "drafts: move them to `_posts` with `draft: true`, which `ssqch serve` builds and production builds leave out"]);
	for (const [name, settings] of Object.entries(collections)) {
		if (name === "posts") continue;
		const folder = collectionFolder(name);
		if (!isDir(path.join(dir, ...folder.split("/")))) continue;
		const s = isPlainObject(settings) ? settings : {};
		const data: Data = { tags: name, ...defaultsFor(folder, name) };
		if (s.output === true) {
			const permalink = jekyllPermalink(typeof s.permalink === "string" ? s.permalink : "/:collection/:path/", folder);
			if (permalink) data.permalink = permalink;
			else plan.byHand.push([folder, `permalink: ${String(s.permalink)}: a placeholder ssqch can't write; give the folder's directory data a \`permalink\` of your own`]);
		} else data.permalink = false;
		let route = ", and no pages (`output` isn't true)";
		if (s.output === true) {
			route = " and permalink";
			if (typeof s.permalink === "string" && typeof data.permalink === "string") route += ` \`${s.permalink}\` → \`${data.permalink}\``;
		}
		directoryData(folder, data, `the \`${name}\` collection: its tag${route}`);
		collectionNames.push(name);
	}
	// `defaults` for other folders: directory data there too.
	for (const d of defaults) {
		const scope = isPlainObject(d.scope) ? d.scope : {};
		const folder = typeof scope.path === "string" ? scope.path.replace(/^\.\//, "").replace(/\/$/, "") : "";
		if (!isPlainObject(d.values)) continue;
		if (folder === "" && scope.type === undefined) Object.assign(everyPage, d.values);
		else if (folder === "") { if (scope.type !== "posts" && !Object.hasOwn(collections, String(scope.type))) plan.byHand.push([configFile!, `defaults for \`type: ${String(scope.type)}\`: directory data in the folders those pages are in`]); }
		else if (!folder.includes("*") && folder !== "_posts" && !collectionNames.some((c) => folder === `_${c}` || folder === `${collectionsDir}/_${c}`) && isDir(path.join(dir, ...folder.split("/")))) directoryData(folder, { ...d.values }, `\`defaults\` for ${folder}`);
		else if (folder.includes("*")) plan.byHand.push([configFile!, `defaults for \`${folder}\`: directory data in each folder it matches`]);
	}

	// Files git doesn't track (notes, a scratch folder) aren't the site's: a fresh checkout doesn't
	// have them (the fresh opensource.guide move's notes went into `passthrough`).
	const tracked = spawnSync("git", ["-C", dir, "ls-files", "-z", "--others", "--exclude-standard"], { encoding: "utf8" });
	const untracked = tracked.status === 0 ? new Set(tracked.stdout.split("\0").filter(Boolean)) : new Set<string>();
	// The config scout drafted is untracked too, until the move is committed.
	const skipped = statics.filter((rel) => untracked.has(rel));
	for (const rel of skipped) statics.splice(statics.indexOf(rel), 1);
	// What the move itself writes (the package files, the patch, the editor types) isn't a file
	// Jekyll copied.
	const left = skipped.filter((rel) => !/^(ssqch\.config\.[cm]?[jt]s|ssqch\.d\.ts|jsconfig\.json|package(-lock)?\.json)$|\.patch$/.test(rel));
	if (left.length) {
		const folders = [...new Set(left.map((rel) => (rel.includes("/") ? `${rel.slice(0, rel.indexOf("/"))}/` : rel)))].sort(compareText);
		plan.byHand.push([folders[0], `${left.length} ${left.length === 1 ? "file" : "files"} git doesn't track (${folders.slice(0, 4).join(", ")}${folders.length > 4 ? ", ..." : ""}) left out of \`passthrough\`: Jekyll copied ${left.length === 1 ? "it" : "them"} from this folder, a fresh checkout wouldn't have ${left.length === 1 ? "it" : "them"}. Add ${left.length === 1 ? "it" : "them"} to git if ${left.length === 1 ? "it's" : "they're"} the site's`]);
	}
	// What Jekyll copies as it is: the folders with no front matter in them, and the other files.
	const passthrough: string[] = [];
	const front = new Set(entries.filter((e) => e.isFile && !statics.includes(e.rel) && !untracked.has(e.rel)).map((e) => e.rel));
	const topLevel = new Map<string, string[]>();
	for (const rel of statics) {
		const top = rel.includes("/") ? rel.slice(0, rel.indexOf("/")) : "";
		if (top.startsWith("_")) continue;
		topLevel.set(top, [...(topLevel.get(top) ?? []), rel]);
	}
	// A file without front matter in a collection that has pages is copied as it is, without the
	// collection's folder (`_articles/zh-hant/README.md` is `/zh-hant/README.md` with `/:path/`), or
	// under the collection's name otherwise. In ssqch a `.md` there would be a page.
	const copied: Array<[string, string]> = [];
	for (const [name, settings] of Object.entries(collections)) {
		const st = isPlainObject(settings) ? settings : {};
		if (st.output !== true) continue;
		const folder = collectionFolder(name);
		const pattern = typeof st.permalink === "string" ? st.permalink : "/:collection/:path/";
		const prefix = /^\/:path\b/.test(pattern) ? "" : `${name}/`;
		for (const e of entries) {
			if (!e.isFile || !e.rel.startsWith(`${folder}/`) || untracked.has(e.rel)) continue;
			const text = readUtf8(e.abs);
			if (text !== undefined && hasFrontMatter(text)) continue;
			copied.push([e.rel, `${prefix}${e.rel.slice(folder.length + 1)}`]);
		}
	}
	// Jekyll skips `_` and `.` entries inside a copied folder too (www.ruby-lang.org's
	// `images/_obsolete/`, 42 files): a folder with one is copied a file at a time, without it.
	const hidden = (rel: string): boolean => {
		try {
			return fs.readdirSync(path.join(dir, ...rel.split("/")), { withFileTypes: true }).some((d) => d.name.startsWith("_") || d.name.startsWith(".") || (d.isDirectory() && hidden(`${rel}/${d.name}`)));
		} catch {
			return false;
		}
	};
	for (const [top, files] of [...topLevel].sort(([a], [b]) => compareText(a, b))) {
		const whole = top !== "" && ![...front].some((f) => f.startsWith(`${top}/`)) && !hidden(top);
		if (whole) passthrough.push(top);
		else {
			// A folder with templates in it: its subfolders without any, and its other files.
			const sub = new Map<string, string[]>();
			for (const f of files) {
				const rest = top === "" ? f : f.slice(top.length + 1);
				const key = rest.includes("/") ? `${top === "" ? "" : `${top}/`}${rest.slice(0, rest.indexOf("/"))}` : f;
				sub.set(key, [...(sub.get(key) ?? []), f]);
			}
			for (const [key] of [...sub].sort(([a], [b]) => compareText(a, b))) {
				if (key.includes("/") && !isFile(path.join(dir, ...key.split("/"))) && ([...front].some((f) => f.startsWith(`${key}/`)) || hidden(key))) for (const f of sub.get(key)!) passthrough.push(f);
				else passthrough.push(key);
			}
		}
	}
	// A folder is everything in it; a file or a glob is as it's written.
	const ignores = [...new Set([...list("exclude").map((e) => {
		const rel = e.replace(/^\.\//, "").replace(/\/$/, "");
		return !rel.includes("*") && isDir(path.join(dir, ...rel.split("/"))) ? `${rel}/**` : rel;
	}), "Gemfile", "Gemfile.lock"])];

	// Plugins: the config's `plugins` (or `gems`), the Gemfile's, and github-pages' own.
	const gemfile = readUtf8(path.join(dir, "Gemfile")) ?? "";
	const named = new Set([...list("plugins"), ...list("gems"), ...[...gemfile.matchAll(/^\s*gem\s+["']([^"']+)["']/gm)].map((m) => m[1])]);
	if (named.has("github-pages")) for (const p of GITHUB_PAGES_PLUGINS) named.add(p);
	const imports = ["import { defineConfig, readData } from \"ssqch\";", "import { fromJekyll } from \"ssqch/from-jekyll\";"];
	// Templates see Jekyll's `page` and `site`, and pages read as kramdown reads them.
	const plugins: string[] = ["fromJekyll()"];
	for (const name of [...named].sort(compareText)) {
		const known = JEKYLL_PLUGINS[name];
		if (!known) {
			if (name.startsWith("jekyll-") || name.startsWith("jekyll_")) plan.byHand.push(["Gemfile", `${name}: a plugin ssqch has no word for; what it adds to the output is a filter, a transform or a template of the site's`]);
			continue;
		}
		if (known.use) {
			imports.push(known.use[0]);
			plugins.push(known.use[1]);
		}
		// Done already when the include is there (a second run, after the patch).
		if (name !== "jekyll-seo-tag" || (seo === 0 && !isFile(path.join(dir, includesDir, "seo.liquid")))) plan.byHand.push(["Gemfile", `${name} -> ${known.say}`]);
	}
	// GitHub Pages' kramdown puts Rouge's classes on inline code (`default_lang: plaintext`): a
	// `code` hook writes them, so the pages match and the site's CSS for them keeps working.
	const rouge = named.has("github-pages") || (isPlainObject(config.kramdown) && isPlainObject(config.kramdown.syntax_highlighter_opts) && config.kramdown.syntax_highlighter_opts.default_lang !== undefined);
	if (rouge && !entries.some((e) => e.rel.startsWith(`${includesDir}/hooks/code.`))) {
		plan.newFiles.push([`${includesDir}/hooks/code.liquid`, "Rouge's classes on inline code, as GitHub Pages' kramdown wrote them", "<code class=\"language-plaintext highlighter-rouge\">{{ code.code | escape }}</code>"]);
	}
	if (rouge && !entries.some((e) => e.rel.startsWith(`${includesDir}/hooks/fence.`))) {
		plan.newFiles.push([`${includesDir}/hooks/fence.liquid`, "Rouge's wrapper for code blocks, as GitHub Pages' kramdown wrote it (the code itself isn't highlighted Rouge's way)", ROUGE_FENCE]);
	}
	// What the plugins wrote beside the pages: `/redirects.json`, and `/robots.txt` when the site has none.
	const has = (rel: string) => entries.some((e) => e.rel === rel);
	if (named.has("jekyll-redirect-from") && !has("redirects.liquid") && !has("redirects.json")) plan.newFiles.push(["redirects.liquid", "jekyll-redirect-from's /redirects.json", JEKYLL_REDIRECTS_JSON]);
	if (named.has("jekyll-sitemap") && !has("robots.txt") && !has("robots.liquid")) plan.newFiles.push(["robots.liquid", "jekyll-sitemap's /robots.txt (the site has none)", JEKYLL_ROBOTS]);
	// jekyll-redirect-from's own page for each old URL, as ssqch's redirect hook, so the pages match.
	if (named.has("jekyll-redirect-from") && !entries.some((e) => e.rel.startsWith(`${includesDir}/hooks/redirect.`))) {
		plan.newFiles.push([`${includesDir}/hooks/redirect.liquid`, "jekyll-redirect-from's page for each old URL", JEKYLL_REDIRECT_PAGE]);
	}
	// A layout in another extension (`_layouts/news_feed.rss`) would run that extension's engine only,
	// never Liquid (www.ruby-lang.org's 17 feeds printed their `{% for %}`): it's a `.liquid` layout, and
	// `layout: news_feed` still names it.
	for (const e of entries) {
		if (!e.isFile || !e.rel.startsWith(`${layoutsDir}/`)) continue;
		const ext = asciiLower(extensionOf(e.name));
		if (["html", "liquid", "md", "markdown"].includes(ext)) continue;
		const to = e.rel.replace(/\.[^./]+$/, ".liquid");
		if (entries.some((o) => o.rel === to)) plan.byHand.push([e.rel, `a layout in .${ext}, which wouldn't run Liquid in ssqch; ${to} is there already, so rename it by hand`]);
		else plan.renames.push([e.rel, to]);
	}
	// The site's own Ruby plugins, which ssqch can't run: what each registers, and ssqch's way to do
	// it, so an `unknown filter` at build time isn't the first sign (www.ruby-lang.org's 8 files).
	const pluginsDir = typeof config.plugins_dir === "string" ? config.plugins_dir : "_plugins";
	let pluginFiles: string[] = [];
	try { pluginFiles = fs.readdirSync(path.join(dir, pluginsDir)).filter((f) => f.endsWith(".rb")).sort(compareText); } catch { /* none */ }
	for (const file of pluginFiles) {
		const ruby = readUtf8(path.join(dir, pluginsDir, file)) ?? "";
		const parts: string[] = [];
		if (/register_filter/.test(ruby)) {
			const filters = [...ruby.matchAll(/^\s*def\s+([a-z_][\w]*[?!]?)/gm)].map((m) => m[1]).filter((n) => !n.startsWith("self.") && n !== "initialize");
			parts.push(`filters ${filters.map((f) => `\`${f}\``).join(", ")}: functions in the config's \`filters\` (a function sees only its arguments, so pass what it read from \`@context\`, like \`page.lang\`)`);
		}
		for (const m of ruby.matchAll(/register_tag\(\s*["':]?([\w]+)["']?/g)) parts.push(`the tag \`{% ${m[1]} %}\`: a function in \`filters\` is a Liquid tag too, and returns its HTML`);
		for (const m of ruby.matchAll(/register_block\(\s*["':]?([\w]+)["']?/g)) parts.push(`the block \`{% ${m[1]} %}...{% end${m[1]} %}\`: a function in \`filters\` gets what's between them first`);
		if (/<\s*(?:Jekyll::)?Generator\b/.test(ruby)) parts.push("a generator (pages made from data): a collection of what to make, and one template with `pagination` over it, or a `.data.js` file");
		if (/<\s*(?:Jekyll::)?Page\b/.test(ruby) && !/<\s*(?:Jekyll::)?Generator\b/.test(ruby)) parts.push("pages of its own: a template with `pagination` over data");
		for (const m of ruby.matchAll(/Hooks\.register\s+:(\w+),\s*:(\w+)/g)) parts.push(`a \`${m[1]}\` \`${m[2]}\` hook: ${m[2] === "post_write" ? "`afterBuild` (a function, or `{ run: \"...\" }`)" : m[2].startsWith("pre") || m[2] === "post_read" || m[2] === "after_init" ? "`beforeBuild`, `computed` or a `.data.js` file" : "a transform (`transforms`) or `afterBuild`"}`);
		if (/<\s*(?:Jekyll::)?Converter\b/.test(ruby)) parts.push("a converter: an engine for its extension (`engines`)");
		plan.byHand.push([`${pluginsDir}/${file}`, `a Ruby plugin, which ssqch doesn't run: ${parts.length ? parts.join("; ") : "read it for what it adds to the output, then do that with a filter, a transform, a collection or `afterBuild`"}. "Porting a site's own plugins" in \`ssqch docs --from jekyll\` has a table of each kind`]);
	}
	if (named.has("github-pages")) plan.byHand.push(["Gemfile", "github-pages' default theme (jekyll-theme-primer) writes `/assets/css/style.css`: nothing in ssqch, so check whether a page links to it"]);
	const sass = isDir(path.join(dir, "_sass")) || entries.some((e) => e.isFile && /\.s[ac]ss$/.test(e.name) && front.has(e.rel));
	if (sass) {
		imports.push("import { sassPlugin } from \"ssqch/sass\";");
		const sources = entries.filter((e) => e.isFile && /\.s[ac]ss$/.test(e.name) && front.has(e.rel) && !e.rel.startsWith("_"));
		const files = sources.map((e) => `"${e.rel}": "/${e.rel.replace(/\.s[ac]ss$/, ".css")}"`);
		const loadPaths = isPlainObject(config.sass) && Array.isArray(config.sass.load_paths) ? (config.sass.load_paths as unknown[]).map(String) : isDir(path.join(dir, "_sass")) ? ["_sass"] : [];
		plugins.push(`sassPlugin({ files: { ${files.join(", ")} }${loadPaths.length ? `, loadPaths: ${JSON.stringify(loadPaths)}` : ""}, charset: false })`);
	}

	// kramdown's habits (markdown="1", its heading ids, smart quotes, no bare-URL links) are fromJekyll()'s.
	const markdown: string[] = [];
	const kramdown = isPlainObject(config.kramdown) ? config.kramdown : {};
	if (kramdown.auto_ids === false) markdown.push("headingIds: false");
	if (kramdown.smart_quotes !== undefined || kramdown.input === "GFM" && kramdown.hard_wrap === true) plan.byHand.push([configFile!, "kramdown's `smart_quotes` or `hard_wrap`: check the draft's `markdown` against them (`breaks: true` for `hard_wrap`)"]);
	if (typeof config.markdown === "string" && !/kramdown/i.test(config.markdown)) plan.byHand.push([configFile!, `markdown: ${config.markdown}: the draft's options are kramdown's; ssqch's Markdown is CommonMark with extensions (\`ssqch docs markdown\`)`]);
	let out = `// A first draft, written by \`ssqch scout\` from ${configFile}.\n// \`ssqch docs --from jekyll\` has the whole mapping.\n${[...new Set(imports)].join("\n")}\n\n`;
	// On GitHub Pages, jekyll-github-metadata gives `site.url` from the CNAME when the config has
	// none: opensource.guide's 381 pages had it in their canonical links, feeds and sitemap.
	const cname = (readUtf8(path.join(dir, "CNAME")) ?? "").trim().split(/\s+/)[0];
	const urlFromCname = (typeof config.url !== "string" || config.url === "") && cname !== "" && (named.has("github-pages") || named.has("jekyll-github-metadata"));
	out += urlFromCname
		? `// \`site.title\` and every other key of ${configFile} in templates read this. GitHub Pages gave\n// \`site.url\` from the CNAME (jekyll-github-metadata).\nconst site = { ...readData(${JSON.stringify(configFile)}), url: ${JSON.stringify(`https://${cname}`)} };\n\nexport default defineConfig({\n`
		: `// \`site.title\` and every other key of ${configFile} in templates read this.\nconst site = readData(${JSON.stringify(configFile)});\n\nexport default defineConfig({\n`;
	// jekyll-sitemap wrote paths without a `url`; sitemapPlugin() needs the address, so the draft
	// leaves it out until the config has one (the first build works either way).
	const SITEMAP = "sitemapPlugin({ url: site.url })";
	if (plugins.includes(SITEMAP) && (typeof config.url !== "string" || config.url === "") && !urlFromCname) {
		plugins[plugins.indexOf(SITEMAP)] = `/* ${SITEMAP}: needs \`url\` in ${configFile} */`;
		plan.byHand.push([configFile!, "no `url`: `sitemapPlugin()` needs the site's address (`url: https://example.com`), so it's commented out in the draft until there is one"]);
	}
	const builtIn = new Set(["txt"]);
	out += `  // Markdown and HTML pages run through Liquid first, as in Jekyll.\n  templateFormats: ${JSON.stringify(["liquid", "md", "html", ...otherFormats]).replaceAll(",", ", ")},\n  markdownEngine: "liquid",\n  htmlEngine: "liquid",\n`;
	if (config.future === true) out += "  // future: true: a post dated in the future is published.\n  holdFutureDates: false,\n";
	const own = otherFormats.filter((e) => !builtIn.has(e));
	if (own.length) out += `  // Files with front matter that Jekyll rendered (their front matter puts Liquid first): the text as it is.\n  engines: { ${own.map((e) => `${/^[a-z_]\w*$/.test(e) ? e : JSON.stringify(e)}: (text) => text`).join(", ")} },\n`;
	const dirs = [`layouts: ${JSON.stringify(layoutsDir)}`];
	if (includesDir !== "_includes") dirs.push(`includes: ${JSON.stringify(includesDir)}`);
	if (dataDir !== "_data") dirs.push(`data: ${JSON.stringify(dataDir)}`);
	if (output !== "_site") dirs.push(`output: ${JSON.stringify(output)}`);
	out += `  dirs: { ${dirs.join(", ")} },\n`;
	if (markdown.length) out += `  // kramdown's auto_ids is off in ${configFile}.\n  markdown: { ${markdown.join(", ")} },\n`;
	out += `  // ${configFile}'s \`exclude\`, and what Jekyll leaves out by itself.\n  ignore: [${ignores.map((g) => JSON.stringify(g)).join(", ")}],\n`;
	const passed = [...passthrough.map((p) => JSON.stringify(p)), ...copied.map(([from, to]) => `{ ${JSON.stringify(from)}: ${JSON.stringify(to)} }`)];
	if (passed.length) out += `  // What Jekyll copied as it is: files without front matter.\n  passthrough: [${passed.join(", ")}],\n`;
	const pageDefaults = Object.entries(everyPage).map(([k, v]) => `${/^[A-Za-z_$][\w$]*$/.test(k) ? k : JSON.stringify(k)}: ${JSON.stringify(v)}`);
	out += pageDefaults.length ? `  // ${configFile}'s \`defaults\` for every page.\n  data: { site, ${pageDefaults.join(", ")} },\n` : "  data: { site },\n";
	out += `  filters: {\n    // Plugins' tags and filters go here: name: (...args) => result\n  },\n  plugins: [${plugins.join(", ")}],\n});\n`;
	plan.newFiles.unshift(["ssqch.config.js", `a first draft, from ${configFile}`, out]);
	if (!isFile(path.join(dir, "package.json"))) plan.byHand.push([".", "no package.json: `npm init -y && npm pkg set type=module && npm install -D ssqch` pins the version the site builds with (`npm init` may write `commonjs`, and Node then warns as it loads the config)"]);
	if (typeof config.url === "string" && config.url !== "" && !config.url.startsWith("http")) plan.byHand.push([configFile!, `url: ${config.url}: the site's address starts with https://`]);
	return plan;
}

export function zola(dir: string): Plan {
	const configPath = path.join(dir, "config.toml");
	if (!isFile(configPath)) fail(`there's no config.toml in ${dir}: is this the Zola site's folder?`);
	const configText = readStrict(configPath);
	let config: Data = {};
	try { config = readToml(configText) as Data; } catch (e) { fail(`config.toml: ${tomlError(e, configText)}`); }
	const plan: Plan = { from: "Zola", renames: [], edits: [], newFiles: [], byHand: [] };
	const sections: string[] = [];
	// `[languages.ca]`: a page's language is in its file's name (`pine.ca.md`).
	const languages = isPlainObject(config.languages) ? Object.keys(config.languages) : [];
	const shortcodes = new Set<string>();
	const components = new Map<string, number>();
	const translated: string[] = [];
	let aliases = false, bundles = false;
	for (const entry of walk(path.join(dir, "content"), () => false, false)) {
		if (!entry.isFile || extensionOf(entry.name) !== "md") continue;
		const rel = `content/${entry.rel}`;
		const text = readUtf8(entry.abs);
		if (text === undefined) continue;
		if (ZOLA_SECTION.test(entry.name)) {
			sections.push(rel);
			continue;
		}
		if (languages.some((lang) => entry.name.endsWith(`.${lang}.md`))) translated.push(rel);
		if (entry.name === "index.md") {
			let count = 0;
			try { count = fs.readdirSync(path.dirname(entry.abs)).length; } catch { /* not a bundle, as 0.7 read it */ }
			if (count > 1) bundles = true;
		}
		aliases ||= text.includes("\naliases");
		for (const c of text.matchAll(SHORTCODE_CALL)) shortcodes.add(c[1]);
		for (const [, name] of text.matchAll(COMPONENT_CALL)) components.set(name, (components.get(name) ?? 0) + 1);
		if (text.startsWith("---") && text.includes("taxonomies:")) plan.byHand.push([rel, "YAML front matter with `taxonomies`: move `tags` to the top level"]);
		const [next, changes] = rewriteZolaFrontMatter(text);
		if (changes.length) plan.edits.push([rel, changes, next]);
	}
	for (const section of sections) {
		const folder = path.posix.dirname(section);
		const lang = ZOLA_SECTION.exec(path.posix.basename(section))?.[1];
		if (lang !== undefined) {
			plan.byHand.push([section, `a section's ${lang} translation: an index page of its own that lists the folder's ${lang} pages, with its \`title\` and settings`]);
			continue;
		}
		const name = folder.split("/").pop();
		plan.byHand.push([section, `a section: its settings (\`sort_by\`, \`paginate_by\`, \`page_template\`) become directory data (${folder}/${name}.json: \`layout\`, \`tags\`, \`permalink\`) and an index page that lists the folder's pages`]);
	}
	for (const name of [...shortcodes].sort(compareText)) {
		const shortcode = (ext: string) => isFile(path.join(dir, "templates", "shortcodes", `${name}.${ext}`));
		if (shortcode("html") || shortcode("md")) plan.byHand.push([`templates/shortcodes/${name}.html`, `a shortcode used in content: make it a config filter (\`filters: { ${name}: ... }\`) or a macro; a body shortcode (\`{% ${name}() %}...{% end %}\`) becomes a \`::: ${name}\` container`]);
	}
	for (const [name, uses] of [...components].sort(([a], [b]) => compareText(a, b))) {
		plan.byHand.push(["content/", `${uses} x \`{{< ${name} />}}\`, a component used in content: a macro (\`{{ ${name}(...) }}\`, imported in the page) or a config filter, and a \`::: ${name}\` container where it has a body`]);
	}
	if (translated.length) plan.byHand.push([translated[0], `${translated.length} ${translated.length === 1 ? "page" : "pages"} with a language in the file's name: ssqch doesn't read one there, so a computed \`permalink\` gives each its address (\`ssqch docs --from zola\`, "Keep Zola's addresses")`]);
	const tera = new Map<string, number>();
	let stuck = 0;
	let templateCount = 0;
	for (const entry of walk(path.join(dir, "templates"), () => false, false)) {
		if (!entry.isFile) continue;
		const text = readUtf8(entry.abs);
		if (text === undefined) continue;
		templateCount++;
		if (TERA_ONLY.some(([, pattern]) => text.search(pattern) !== -1)) stuck++;
		const count = (what: string, n: number) => {
			if (n > 0) tera.set(what, (tera.get(what) ?? 0) + n);
		};
		for (const [what, pattern] of TERA_ONLY) count(what, text.match(pattern)?.length ?? 0);
		count("Tera functions (get_url, get_section, load_data, resize_image...): filters or data in the config", text.match(TERA_CALLS)?.length ?? 0);
		count("filters with named arguments (`| date(format=\"%Y\")`): positional in ssqch (`| dateformat(\"%Y\")`)", text.match(NAMED_ARGUMENT)?.length ?? 0);
		count("`page.content`, `section.content`: `content` in a layout", occurrences(text, "page.content") + occurrences(text, "section.content"));
		count("`section.pages`, `paginator.pages`: a collection (`collections.<tag>`), and `pagination.items`", occurrences(text, "section.pages") + occurrences(text, "paginator."));
		count("`page.title`, `page.extra`, `page.taxonomies`: front matter is at the top level (`title`, `extra`, `tags`)", occurrences(text, "page.title") + occurrences(text, "page.extra") + occurrences(text, "page.taxonomies"));
		count("`page.permalink`: `page.url`", occurrences(text, "page.permalink") + Math.max(0, occurrences(text, ".permalink") - occurrences(text, "page.permalink")));
	}
	if (templateCount > 0) {
		plan.byHand.push(["templates/", `${templateCount} Tera templates: they run as Jinja (\`htmlEngine: "jinja"\` in the draft config) ${tera.size ? "once these are changed" : "as they are"}${stuck ? `. ${stuck} of them ${stuck === 1 ? "has" : "have"} syntax Jinja can't read, and the build stops at ${stuck === 1 ? "it" : "each"} until then` : ""}`]);
		for (const [what, n] of [...tera].sort(([a], [b]) => compareText(a, b))) plan.byHand.push(["templates/", `${n} x ${what}`]);
	}

	const text = (key: string) => (typeof config[key] === "string" ? config[key] as string : undefined);
	const flag = (key: string) => config[key] === true || (isPlainObject(config.markdown) && config.markdown[key] === true);
	const baseUrl = text("base_url") ?? "";
	const site: Data = {};
	for (const key of ["base_url", "title", "description", "default_language"]) {
		const value = text(key);
		if (value !== undefined) site[key] = value;
	}
	if (config.extra !== undefined) site.extra = sortedKeys(config.extra);
	const imports = ["import { defineConfig } from \"ssqch\";", "import { linksPlugin } from \"ssqch/links\";"];
	const plugins: string[] = [];
	if (baseUrl.startsWith("http")) {
		imports.push("import { sitemapPlugin } from \"ssqch/sitemap\";");
		plugins.push(`sitemapPlugin({ url: ${JSON.stringify(baseUrl)} })`);
	}
	if (aliases) {
		imports.push("import { redirectsPlugin } from \"ssqch/redirects\";");
		plugins.push("redirectsPlugin()");
	}
	if (flag("compile_sass") && isDir(path.join(dir, "sass"))) {
		imports.push("import { sassPlugin } from \"ssqch/sass\";");
		plugins.push("sassPlugin({ files: { sass: \"/\" } })");
	}
	plugins.push("linksPlugin()");
	const markdown = ["headingIds: \"ascii\""];
	if (flag("highlight_code")) markdown.push("highlight: true");
	if (flag("smart_punctuation")) markdown.push("smartPunctuation: true");
	let out = `// A first draft, written by \`ssqch scout\` from config.toml.\n// \`ssqch docs --from zola\` has the whole mapping.\n${imports.join("\n")}\n\nexport default defineConfig({\n`;
	out += `  dirs: { input: "content", output: ${JSON.stringify(text("output_dir") ?? "public")}, includes: "../templates" },\n`;
	if (stuck || components.size) out += "  // This site has Tera that Jinja can't read (components, `set_global`): the build stops at it until\n  // it's changed. `ssqch scout` lists what and how many.\n";
	out += "  // Tera templates are close to Jinja: Markdown and the .html templates run through it.\n  templateFormats: [\"md\"],\n  markdownEngine: \"jinja\",\n  htmlEngine: \"jinja\",\n";
	if (sections.length) out += `  // Section files: their settings go in directory data (see the list \`ssqch scout\` printed).\n  ignore: [${sections.some((s) => !s.endsWith("/_index.md")) ? "\"**/_index.md\", \"**/_index.*.md\"" : "\"**/_index.md\""}],\n`;
	if (bundles) out += "  // Pages that are a folder (`post/index.md`) keep the files next to them.\n  pageBundles: true,\n";
	out += `  markdown: { ${markdown.join(", ")} },\n`;
	if (isDir(path.join(dir, "static"))) out += "  passthrough: [{ static: \".\" }],\n";
	out += `  // \`config.title\` and \`config.extra.*\` in templates read this.\n  data: {\n    config: ${JSON.stringify(site, null, 2).replaceAll("\n", "\n    ")},\n  },\n`;
	out += `  filters: {\n    // Port shortcodes and Tera functions here: name: (...args) => result\n  },\n  plugins: [${plugins.join(", ")}],\n});\n`;
	if (config.taxonomies !== undefined) plan.byHand.push(["config.toml", "taxonomies: tags are built in (`collections.<tag>`); tag pages are a template paginated over the tags (the `blog-tags` example), and other taxonomies are custom `collections`"]);
	if (flag("build_search_index")) plan.byHand.push(["config.toml", "build_search_index: Pagefind after the build (`afterBuild: { run: \"npx -y pagefind --site public\" }`)"]);
	if (flag("generate_feeds") || flag("generate_feed")) plan.byHand.push(["config.toml", "generate_feeds: a feed template with `rssPlugin()`'s filters (the `blog-tags` example has one)"]);
	plan.newFiles.push(["ssqch.config.js", "a first draft, from config.toml", out]);
	return plan;
}

// ---- Hugo, MkDocs and the rest: listing only ------------------------------------------------
//
// From the fresh moves of gohugo.io and Material for MkDocs' docs (2026-11-20): neither needed a
// content file changed, and both agents spent their first hour finding what the site used. These
// detectors list that, with counts and the first file and line of each, and write nothing.

/** Where a match is: `file:line`. */
const lineAt = (entry: Entry, text: string, index: number) => `${entry.rel}:${occurrences(text.slice(0, index), "\n") + 1}`;

/** Counts each name's uses across files, keeping the first place it's used. */
class Tally {
	readonly seen = new Map<string, { count: number; files: Set<string>; first: string }>();
	add(name: string, entry: Entry, text: string, index: number): void {
		const known = this.seen.get(name);
		if (known) { known.count++; known.files.add(entry.rel); return; }
		this.seen.set(name, { count: 1, files: new Set([entry.rel]), first: lineAt(entry, text, index) });
	}
	/** Most used first, then by name. */
	sorted(): Array<[string, { count: number; files: Set<string>; first: string }]> {
		return [...this.seen].sort((a, b) => b[1].count - a[1].count || compareText(a[0], b[0]));
	}
}

const uses = (count: number, files: number) => `${count} ${count === 1 ? "use" : "uses"} in ${files} ${files === 1 ? "file" : "files"}; this is the first`;

const HUGO_SHORTCODE = /\{\{([<%])\s*(?!\/)([\w./-]+)/g;
const HUGO_BUILT_IN_SHORTCODES = new Set(["details", "figure", "gist", "highlight", "instagram", "param", "qr", "ref", "relref", "vimeo", "x", "twitter", "youtube"]);
const HUGO_HOOKS: Record<string, string> = { heading: "heading", link: "link", image: "image", codeblock: "fence" };
const HUGO_FUNCTIONS: Array<[RegExp, string, string, NonNullable<Todo["status"]>]> = [
	[/\.GetPage\b/, "`.GetPage`: not in ssqch yet as a function; a collection, or `collections.all` filtered by `url`, finds a page", "hugo-getpage", "not-yet"],
	[/\bjs\.Build\b/, "`js.Build` (esbuild): ssqch bundles scripts with `ssqch/assets`, or keep esbuild as a `beforeBuild` step", "hugo-js-build", "ssqch"],
	[/\bcss\.TailwindCSS\b/, "`css.TailwindCSS`: run Tailwind's CLI as a `beforeBuild` step (`ssqch docs beforeBuild`)", "hugo-tailwind", "ssqch"],
	[/\b(?:toCSS|css\.Sass)\b/, "Sass (`toCSS`, `css.Sass`): ssqch compiles Sass with `sassPlugin()` from \"ssqch/sass\"", "hugo-sass", "ssqch"],
	[/\|\s*fingerprint\b|\bresources\.Fingerprint\b/, "`fingerprint`: ssqch's is `assetsPlugin({ fingerprint: true })` (`ssqch docs fingerprint`)", "hugo-fingerprint", "ssqch"],
	[/\.(?:Resize|Fill|Fit|Crop)\s+"/, "image processing (`.Resize`, `.Fill`): ssqch's is `imagePlugin()` from \"ssqch/image\"", "hugo-images", "ssqch"],
	[/\.Related\b/, "related content (`.Related`): not in ssqch yet; a filter of your own over a collection", "hugo-related", "not-yet"],
	[/\btransform\.Highlight\b|\bhighlight\s+\(/, "`transform.Highlight`: ssqch's highlighter is `highlight(code, lang)`, with Pygments' classes in the draft", "hugo-highlight", "ssqch"],
	[/\bi18n\b|\bT\s+"/, "translations (`i18n`, `T`): ssqch's are a filter over `_data` (`ssqch docs multilingual`)", "hugo-i18n", "ssqch"],
	[/\.Paginate\b|\.Paginator\b/, "`.Paginate`: ssqch's pagination is `pagination` in front matter (`ssqch docs pagination`)", "hugo-paginate", "ssqch"],
];

/** What in a site's config does the work of a Hugo function (`Todo.defines`), by its to-do's code. `.GetPage` has none: nothing in a config says a page finds another. */
const HUGO_DONE: Record<string, string[]> = {
	"hugo-js-build": ["plugin:ssqch/assets", "import:esbuild", "beforeBuild"],
	"hugo-tailwind": ["beforeBuild"],
	"hugo-sass": ["plugin:ssqch/sass", "import:sass"],
	"hugo-fingerprint": ["plugin-option:ssqch/assets.fingerprint"],
	"hugo-images": ["plugin:ssqch/image", "import:sharp"],
	"hugo-related": ["filters.related", "collections.related"],
	"hugo-i18n": ["filters.i18n", "filters.t", "filters.T", "data.i18n"],
	"hugo-highlight": ["markdown.highlight"],
	"hugo-paginate": ["reads:_includes:pagination."],
};

/** Hugo's config, from whichever file the site has, or `{}`. */
function readHugoConfig(dir: string): [string | undefined, Data] {
	for (const file of ["hugo.toml", "hugo.yaml", "hugo.yml", "hugo.json", "config.toml", "config/_default/hugo.toml", "config/_default/config.toml", "config/_default/hugo.yaml"]) {
		const text = readUtf8(path.join(dir, file));
		if (text === undefined) continue;
		try {
			const data = file.endsWith(".toml") ? (readToml(text) as Data) : file.endsWith(".json") ? JSON.parse(text) : parseYaml(text);
			return [file, isPlainObject(data) ? data : {}];
		} catch (e) { return fail(`${file}: ${e instanceof Error ? e.message : String(e)}`); }
	}
	return [undefined, {}];
}

/** A key of Hugo's config, which reads keys in any case (`baseURL`, `baseurl`). */
const hugoKey = (config: Data, key: string): unknown => Object.entries(config).find(([k]) => k.toLowerCase() === key.toLowerCase())?.[1];

/** The names Hugo reads a page's publishing dates by, in any case, and ssqch's name for each. */
const HUGO_DATES: Record<string, "publishDate" | "expiryDate"> = { publishdate: "publishDate", pubdate: "publishDate", published: "publishDate", expirydate: "expiryDate", unpublishdate: "expiryDate" };

/** The keys a Hugo page's front matter sets its publishing dates with, as written. */
function hugoDateKeys(text: string): string[] {
	let front: Data;
	try { front = parseFrontMatter(text).data; } catch { return []; }
	return Object.entries(front).filter(([k, v]) => Object.hasOwn(HUGO_DATES, k.toLowerCase()) && (v instanceof Date || (typeof v === "string" && parseDate(v) !== undefined))).map(([k]) => k);
}

/** What a Hugo site uses that needs doing in ssqch, and a draft with the options that read its content as it is. Hugo's templates are Go's, which ssqch doesn't run: they're listed, not rewritten. */
export function hugo(dir: string): Plan {
	const plan: Plan = { from: "Hugo", renames: [], edits: [], newFiles: [], byHand: [] };
	const [configFile, config] = readHugoConfig(dir);
	const contentDir = typeof hugoKey(config, "contentDir") === "string" ? (hugoKey(config, "contentDir") as string) : "content";
	const output = typeof hugoKey(config, "publishDir") === "string" ? (hugoKey(config, "publishDir") as string) : "public";
	const entries = walk(dir, (name, rel) => name.startsWith(".git") || name === "node_modules" || name === ".cache" || rel === output || name === "resources" || rel === "_vendor", false);
	const inContent = new RegExp(`^${contentDir.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}/`);
	const content = entries.filter((e) => e.isFile && inContent.test(e.rel) && /\.(md|markdown|html)$/.test(e.name));
	plan.pages = content.length;
	const layouts = entries.filter((e) => e.isFile && /^(?:layouts|themes\/[^/]+\/layouts)\//.test(e.rel) && /\.(html|xml|json|txt)$/.test(e.name));
	const blockCalls = new Tally();
	const inlineCalls = new Tally();
	let sections = 0;
	let cascades = 0;
	const publishing = { first: undefined as string | undefined, dated: 0, renamed: undefined as [string, string] | undefined, toRename: 0 };
	const buildsAll = (key: string) => hugoKey(config, key) === true;
	let templated: string | undefined;
	let templatedCount = 0;
	for (const entry of content) {
		const text = readUtf8(entry.abs) ?? "";
		if (entry.name === "_index.md") sections++;
		if (/^cascade\s*:/m.test(text.slice(0, 4000))) cascades++;
		const dates = hugoDateKeys(text);
		if (dates.length) { publishing.first ??= entry.rel; publishing.dated++; }
		const renamed = dates.find((key) => HUGO_DATES[key.toLowerCase()] !== key);
		if (renamed !== undefined) { publishing.renamed ??= [entry.rel, renamed]; publishing.toRename++; }
		for (const m of text.matchAll(HUGO_SHORTCODE)) {
			const lineStart = text.lastIndexOf("\n", m.index!) + 1;
			const lineEnd = text.indexOf("\n", m.index!);
			const line = text.slice(lineStart, lineEnd === -1 ? undefined : lineEnd);
			(/^[ \t]*\{\{[<%][^\n]*[>%]\}\}[ \t]*$/.test(line) && (line.match(/\{\{[<%]/g) ?? []).length === 1 ? blockCalls : inlineCalls).add(m[2], entry, text, m.index!);
		}
		// Hugo doesn't run template code in content, so `{{ x }}` in a page is text, as in a code sample.
		const plain = text.replace(/\{\{[<%][\s\S]*?[%>]\}\}/g, "");
		if (/\{\{|\{%/.test(plain)) { templatedCount++; templated ??= lineAt(entry, plain, plain.search(/\{\{|\{%/)); }
	}
	// First in the list: under another name, a page the site keeps back would be published.
	const pagesHave = (n: number) => (n === 1 ? "1 page has" : `${n} pages have`);
	if (publishing.renamed) {
		const [at, key] = publishing.renamed;
		plan.byHand.push([at, `${pagesHave(publishing.toRename)} a publishing date under a name ssqch doesn't read (this is the first: \`${key}\`): write \`${HUGO_DATES[key.toLowerCase()]}\`, or a production build publishes the page`, { code: "hugo-date-names", status: "site", files: publishing.toRename, docs: "Expired and scheduled pages" }]);
	}
	if (publishing.first) plan.byHand.push([publishing.first, `${pagesHave(publishing.dated)} a \`publishDate\` or an \`expiryDate\` (this is the first): production builds leave a page out before the one and after the other, as Hugo does${buildsAll("buildExpired") ? ". The site sets `buildExpired`, which ssqch has no option for: take `expiryDate` out of the pages to keep" : ""}`, { code: "hugo-publish-dates", status: buildsAll("buildExpired") ? "site" : "ssqch", files: publishing.dated, docs: "Expired and scheduled pages", ...(buildsAll("buildExpired") ? {} : { defines: ["plugin:fromHugo"] }) }]);
	// A container's template, wherever the config says the templates are, is a shortcode done.
	const container = (name: string) => ({ defines: [`file:_includes/containers/${name}.*`] });
	const shortcodeFiles = new Map(entries.filter((e) => e.isFile && /(?:^|\/)layouts\/_?shortcodes\//.test(e.rel)).map((e) => [e.rel.replace(/^.*\/_?shortcodes\//, "").replace(/\.[^./]+$/, "").replace(/\.[^./]+$/, ""), e.rel]));
	const calls = blockCalls.sorted();
	if (calls.length || inlineCalls.seen.size) {
		const pages = new Set([...calls, ...inlineCalls.sorted()].flatMap(([, { files }]) => [...files])).size;
		plan.byHand.push([contentDir, `${new Set([...blockCalls.seen.keys(), ...inlineCalls.seen.keys()]).size} shortcodes, called in ${pages} ${pages === 1 ? "page" : "pages"}: \`fromHugo()\` (in the draft) reads each call as a container, rendered by \`_includes/containers/<name>.*\` (one inside a line of text too, in its place); the draft has a template to port for each of the site's own`, { code: "hugo-shortcodes", status: "option", files: pages, option: "markdown: { shortcodes: \"hugo\" }", defines: ["plugin:fromHugo"], docs: "shortcodes" }]);
	}
	for (const [name, { count, files, first }] of calls) {
		const own = shortcodeFiles.get(name);
		const whose = own ? `the site's own (${own})` : HUGO_BUILT_IN_SHORTCODES.has(name) ? "Hugo's" : "nobody's (no template for it)";
		const draft = own && /^[\w-]+$/.test(name) ? `_includes/containers/${name}.jinja` : undefined;
		plan.byHand.push([first, `\`{{< ${name} >}}\`, ${whose} (${uses(count, files.size)}): a container${draft ? `; port its template into ${draft} (in the draft)` : `; write \`_includes/containers/${name}.jinja\``}`, { code: "hugo-shortcode", status: own ? "site" : "ssqch", count, files: files.size, docs: "containers", ...container(name) }]);
		if (draft) plan.newFiles.push([draft, `a container for the ${name} shortcode, to port from ${own}`, `{#- The ${name} shortcode (${own}), as a container: port its Go template here.\n    container.args is what the call wrote after the name, container.props its named\n    parameters (key="value"), and container.content the inside, rendered. -#}\n<div class="${name}">{{ container.content | safe }}</div>\n`]);
	}
	// Inside a line of text, the same template renders it in place, with `container.inline` true.
	for (const [name, { count, files, first }] of inlineCalls.sorted()) {
		const own = shortcodeFiles.get(name);
		const whose = own ? `the site's own (${own})` : HUGO_BUILT_IN_SHORTCODES.has(name) ? "Hugo's" : "nobody's (no template for it)";
		const draft = own && /^[\w-]+$/.test(name) ? `_includes/containers/${name}.jinja` : undefined;
		const drafted = draft !== undefined && plan.newFiles.some(([file]) => file === draft);
		plan.byHand.push([first, `\`{{< ${name} >}}\` inside a line of text, ${whose} (${uses(count, files.size)}): its container template renders it in place, with \`container.inline\` true${draft ? `; port its template into ${draft} (in the draft)` : `; write \`_includes/containers/${name}.jinja\``}`, { code: "hugo-inline-shortcode", status: own ? "site" : "ssqch", count, files: files.size, docs: "shortcodes", ...container(name) }]);
		if (draft && !drafted) plan.newFiles.push([draft, `a container for the ${name} shortcode, to port from ${own}`, `{#- The ${name} shortcode (${own}), as a container: port its Go template here.\n    It's called inside a line of text, so container.inline is true and what it writes goes in\n    the line. container.args is what the call wrote after the name, container.props its\n    named parameters (key="value"), and container.content what's between its tags, rendered. -#}\n<span class="${name}">{{ container.content | safe }}</span>\n`]);
	}
	if (templated) plan.byHand.push([templated, `\`{{ }}\` or \`{% %}\` as text in ${templatedCount} ${templatedCount === 1 ? "page" : "pages"} (this is the first): Hugo prints them as they are, and so does ssqch with \`markdownEngine: false\` (in the draft)`, { code: "hugo-template-text", status: "option", files: templatedCount, option: "markdownEngine: false" }]);
	if (sections) plan.byHand.push([contentDir, `${sections} ${sections === 1 ? "section" : "sections"} (\`_index.md\`): ssqch's sections are folders with directory data (\`<folder>/<folder>.json\` for layout and permalink) and a collection (\`tags\`), and the section page a page of its own`, { code: "hugo-sections", status: "ssqch", count: sections, files: sections, docs: "directory data", defines: ["collections"] }]);
	if (cascades) plan.byHand.push([contentDir, `\`cascade\` in ${cascades} ${cascades === 1 ? "page's" : "pages'"} front matter: ssqch's is directory data, which every page below it gets`, { code: "hugo-cascade", status: "ssqch", files: cascades, docs: "directory data" }]);
	for (const entry of entries.filter((e) => e.isFile && /(?:^|\/)layouts\/(?:_default\/)?_markup\/render-/.test(e.rel))) {
		const kind = /render-([a-z]+)(?:-([\w-]+))?\./.exec(entry.name);
		const ours = kind && HUGO_HOOKS[kind[1]];
		plan.byHand.push([entry.rel, ours ? `a render hook: ssqch's is \`_includes/hooks/${ours}${kind![2] ? `-${kind![2]}` : ""}.<ext>\` (\`ssqch docs hooks\`), written in the site's template language` : `a ${kind?.[1] ?? "render"} hook: not in ssqch yet (its hooks are heading, link, image, code, fence and footnotes)`, { code: "hugo-render-hook", status: ours ? "site" : "not-yet", docs: "hooks", ...(ours ? { defines: [`file:_includes/hooks/${ours}${kind![2] ? `-${kind![2]}` : ""}.*`] } : {}) }]);
	}
	if (layouts.length) plan.byHand.push([layouts[0].rel.replace(/\/.*$/, ""), `${layouts.length} Go ${layouts.length === 1 ? "template" : "templates"} to port: ssqch doesn't run Go templates. Jinja is closest: \`define\` and \`block\` map onto \`extends\` and \`block\`, and \`{{- -}}\` trims the same way, so the minifier sees the same text`, { code: "hugo-templates", status: "site", files: layouts.length, docs: "--from hugo", defines: ["reads:_includes:<html"] }]);
	for (const [pattern, what, code, status] of HUGO_FUNCTIONS) {
		let first: string | undefined;
		const files = new Set<string>();
		for (const entry of layouts) {
			const text = readUtf8(entry.abs) ?? "";
			const m = pattern.exec(text);
			if (!m) continue;
			files.add(entry.rel);
			first ??= lineAt(entry, text, m.index);
		}
		if (first) plan.byHand.push([first, `${what} (in ${files.size} ${files.size === 1 ? "template" : "templates"})`, { code, status, files: files.size, ...(HUGO_DONE[code] ? { defines: [...HUGO_DONE[code], ...(code === "hugo-paginate" ? [`reads:${contentDir}:pagination:`] : [])] } : {}) }]);
	}
	const highlight = hugoKey(config, "markup") as Data | undefined;
	const noClasses = isPlainObject(highlight) && isPlainObject(highlight.highlight) ? highlight.highlight.noClasses !== false : true;
	if (noClasses && entries.some((e) => e.isFile && /\.(md|markdown)$/.test(e.name) && /^```/m.test(readUtf8(e.abs) ?? ""))) plan.byHand.push([configFile ?? ".", "code is highlighted with inline styles (Hugo's `noClasses`, its default): not in ssqch yet; the draft uses classes with Pygments' (and Chroma's) names, for a stylesheet (`hugo gen chromastyles`)", { code: "hugo-inline-styles", status: "not-yet", defines: ["reads:_includes:highlight.css", "reads:_includes:.chroma", "reads:assets:.chroma", "reads:static:.chroma"] }]);
	const hasDir = (rel: string) => entries.some((e) => e.rel === rel && !e.isFile);
	if (hasDir("assets")) plan.byHand.push(["assets", "Hugo Pipes' sources: ssqch copies files with `passthrough` and processes them with its plugins (`ssqch docs assets`)", { code: "hugo-assets", status: "ssqch", docs: "assets", defines: ["plugin:ssqch/assets", "plugin:ssqch/sass", "import:esbuild", "beforeBuild"] }]);

	// The draft: Hugo's content read as it's written, the site's settings as data.
	const baseURL = typeof hugoKey(config, "baseURL") === "string" ? (hugoKey(config, "baseURL") as string).replace(/\/$/, "") : undefined;
	const site: Data = {};
	for (const key of ["title", "languageCode", "copyright"]) if (hugoKey(config, key) !== undefined) site[key] = hugoKey(config, key);
	if (baseURL) site.url = baseURL;
	if (isPlainObject(hugoKey(config, "params"))) site.params = hugoKey(config, "params");
	const dirs = [`input: ${JSON.stringify(contentDir)}`, `output: ${JSON.stringify(output)}`, "includes: \"../_includes\"", ...(hasDir("data") ? ["data: \"../data\""] : [])];
	const imports = ["import { defineConfig } from \"ssqch\";", "import { fromHugo } from \"ssqch/from-hugo\";", "import { linksPlugin } from \"ssqch/links\";", ...(baseURL ? ["import { sitemapPlugin } from \"ssqch/sitemap\";"] : [])];
	let out = `// A first draft, written by \`ssqch scout\` from ${configFile ?? "the Hugo site"}.\n// \`ssqch docs --from hugo\` has the whole mapping.\n${imports.join("\n")}\n\nexport default defineConfig({\n`;
	out += `  dirs: { ${dirs.join(", ")} },\n`;
	if (basePath(baseURL) !== undefined) out += `  // baseURL's path: the site is served under it.\n  base: ${JSON.stringify(basePath(baseURL))},\n`;
	out += "  // Hugo doesn't run template code in content, and its shortcodes on a line of their own are\n  // containers (_includes/containers/<name>.jinja).\n  markdownEngine: false,\n";
	// Chroma's classes (Hugo's highlighter) are Pygments' names, which the theme's CSS styles.
	out += "  markdown: { highlight: { classes: \"pygments\" } },\n";
	if (buildsAll("buildFuture")) out += "  // buildFuture: a page dated in the future is published.\n  holdFutureDates: false,\n";
	if (hasDir("static")) out += "  passthrough: [{ static: \".\" }],\n";
	out += `  data: { site: ${JSON.stringify(sortedKeys(site))} },\n`;
	out += `  plugins: [${["fromHugo()", ...(baseURL ? [`sitemapPlugin({ url: ${JSON.stringify(baseURL)} })`] : []), // Hugo doesn't check links, so one that was broken there warns rather than failing the move's build.
		"linksPlugin({ fail: false })"].join(", ")}],\n});\n`;
	plan.newFiles.unshift(["ssqch.config.js", `a first draft, from ${configFile ?? "the Hugo site"}`, out]);
	return plan;
}

/** mkdocs.yml as plain YAML: MkDocs' tags (`!ENV`, `!!python/name:`) make plain readers fail. */
function readMkdocsYaml(text: string): Data {
	try { return readMkdocsData(text); } catch (e) { return fail(e instanceof Error ? e.message : String(e)); }
}

type Mapping = { say: string; status: NonNullable<Todo["status"]>; option?: string };

const MKDOCS_PLUGINS: Record<string, Mapping> = {
	search: { say: "MkDocs writes `search/search_index.json`, which the theme's search box reads (MkDocs turns `search` on when `plugins` isn't set): not in ssqch yet in that format; a page that loops over `collections.all` can write it, and Pagefind indexes the built site for a search of ssqch's own (`ssqch docs search`)", status: "not-yet" },
	mkdocstrings: { say: "API pages from Python docstrings (`::: package.module`): Python writes them, so it's not in ssqch yet; its `:::` lines would read as ssqch's containers, so the draft sets `markdown: { containers: false }`", status: "not-yet" },
	blog: { say: "a blog is a collection in ssqch: posts in a folder with directory data, with pagination for the index and categories", status: "ssqch" },
	redirects: { say: "`redirectsPlugin({ redirects })` from \"ssqch/redirects\", with `redirect_maps` (in the draft)", status: "option" },
	minify: { say: "`minifyPlugin()` from \"ssqch/minify\"", status: "ssqch" },
	tags: { say: "tags are a collection in ssqch (`tags` in front matter, and a page per tag by pagination)", status: "ssqch" },
	social: { say: "not in ssqch yet: social cards are images drawn per page (the `<meta>` tags are a layout's)", status: "not-yet" },
	privacy: { say: "not in ssqch yet: fetching external assets at build time", status: "not-yet" },
	offline: { say: "not in ssqch yet", status: "not-yet" },
	"git-revision-date-localized": { say: "`page.lastModified` (`ssqch docs lastModified`), formatted with a date filter", status: "ssqch" },
	"awesome-pages": { say: "the sidebar's order is `_data/nav.yml`'s (`navTree`)", status: "ssqch" },
	macros: { say: "Markdown runs through a template engine in ssqch (`markdownEngine`): the macros become the engine's, with the site's variables as data", status: "site" },
	i18n: { say: "`ssqch docs multilingual`", status: "ssqch" },
};
const MKDOCS_EXTENSIONS: Record<string, Mapping> = {
	admonition: { say: "`!!!` admonitions: `fromMkdocs()` (in the draft) writes them as Python-Markdown does", status: "option", option: "markdown: { admonitions: \"mkdocs\" }" },
	"pymdownx.details": { say: "`???` collapsible admonitions: `fromMkdocs()` (in the draft)", status: "option", option: "markdown: { admonitions: \"mkdocs\" }" },
	"pymdownx.tabbed": { say: "`===` tabs: `fromMkdocs()` (in the draft) writes them in the alternate style", status: "option", option: "markdown: { tabs: \"mkdocs\" }" },
	"pymdownx.superfences": { say: "fences, built in; custom fences (mermaid) are a fence hook (`_includes/hooks/fence-mermaid.<ext>`)", status: "ssqch" },
	"pymdownx.highlight": { say: "`markdown: { highlight: { classes: \"pygments\" } }` (in the draft): Pygments' class names, cut by ssqch's grammars (the tokens can differ from Pygments', and the wrapper is a fence hook's: `_includes/hooks/fence.*`)", status: "option", option: "markdown: { highlight: { classes: \"pygments\" } }" },
	codehilite: { say: "`markdown: { highlight: { classes: \"pygments\" } }` (in the draft) gives tokens Pygments' class names, cut by ssqch's grammars; codehilite's markup isn't the same (`<div class=\"codehilite\"><pre><span></span><code>`), and its tokens are Pygments', so a byte-for-byte move needs Pygments itself, or a fence hook (`_includes/hooks/fence.*`) for the wrapper", status: "option", option: "markdown: { highlight: { classes: \"pygments\" } }" },
	mkautodoc: { say: "API pages from Python docstrings (`::: package.module`): Python writes them, so it's not in ssqch yet; its `:::` lines would read as ssqch's containers, so the draft sets `markdown: { containers: false }`", status: "not-yet" },
	"pymdownx.inlinehilite": { say: "not in ssqch yet: inline code with a language", status: "not-yet" },
	"pymdownx.snippets": { say: "`--8<--` snippets: not in ssqch yet as written; an include in a template engine (`markdownEngine`)", status: "not-yet" },
	"pymdownx.emoji": { say: "`:icon:` shortcodes: not in ssqch yet", status: "not-yet" },
	"pymdownx.keys": { say: "`++ctrl+c++` keys: not in ssqch yet", status: "not-yet" },
	"pymdownx.critic": { say: "not in ssqch yet", status: "not-yet" },
	"pymdownx.arithmatex": { say: "math: not in ssqch yet as written; KaTeX as a filter or a fence hook", status: "not-yet" },
	"pymdownx.tasklist": { say: "task lists, built in", status: "ssqch" },
	"pymdownx.caret": { say: "`^^insert^^` and `^sup^`: not in ssqch yet", status: "not-yet" },
	"pymdownx.mark": { say: "`==mark==`: not in ssqch yet", status: "not-yet" },
	"pymdownx.tilde": { say: "`~~delete~~`, built in (`~sub~` isn't)", status: "ssqch" },
	"pymdownx.magiclink": { say: "bare URLs, built in (`autolinks`); its repository shorthands aren't", status: "ssqch" },
	"pymdownx.smartsymbols": { say: "not in ssqch yet (`smartPunctuation` does quotes and dashes)", status: "not-yet" },
	"pymdownx.betterem": { say: "emphasis, built in (CommonMark's rules)", status: "ssqch" },
	smarty: { say: "`markdown: { smartPunctuation: true }` (in the draft)", status: "option", option: "markdown: { smartPunctuation: true }" },
	attr_list: { say: "attributes (`{#id .class}`), built in; on headings, ssqch keeps ids and classes", status: "ssqch" },
	md_in_html: { say: "Markdown inside HTML with the bare `markdown` attribute: not in ssqch yet as written; `markdown: { htmlMarkdown: \"kramdown\" }` reads `markdown=\"1\"`", status: "not-yet" },
	footnotes: { say: "footnotes, built in (their markup is a `footnotes` hook's)", status: "ssqch" },
	toc: { say: "`fromMkdocs()` (in the draft): toc's default ids (a repeated heading's `_1` too; a `slugify` of the site's own needs a function). The table of contents is `page.headings` and the `toc` filter", status: "option", option: "markdown: { headingIds: \"python-markdown\" }" },
	def_list: { say: "`markdown: { definitionLists: true }` (in the draft)", status: "option", option: "markdown: { definitionLists: true }" },
	abbr: { say: "abbreviations: not in ssqch yet", status: "not-yet" },
	tables: { say: "tables, built in", status: "ssqch" },
	meta: { say: "front matter, built in", status: "ssqch" },
};

/** The path a site is served under, from its full URL (`https://x.github.io/repo/` is served under `/repo/`), as the draft's \`base\`. */
function basePath(url: string | undefined): string | undefined {
	if (url === undefined) return undefined;
	const m = /^[a-z]+:\/\/[^/]+(\/.*)$/i.exec(url.endsWith("/") ? url : `${url}/`);
	return m && m[1] !== "/" ? m[1] : undefined;
}

/** A page's URL as MkDocs makes it with `use_directory_urls`: `setup/index.md` and `setup/README.md` as `/setup/`, `setup/install.md` as `/setup/install/`. */
function mkdocsUrl(file: string, directoryUrls: boolean): string {
	const stem = file.replace(/\.md$/, "");
	if (/(?:^|\/)(?:index|README)$/.test(stem)) return `/${stem.replace(/(?:^|\/)?(?:index|README)$/, "")}${stem.includes("/") ? "/" : ""}`.replace(/\/+/g, "/");
	return directoryUrls ? `/${stem}/` : `/${stem}.html`;
}

/** What an MkDocs site uses that needs doing in ssqch, from mkdocs.yml and the docs' Markdown, and a draft with the options that read the pages as they are. */
export function mkdocs(dir: string): Plan {
	const configFile = ["mkdocs.yml", "mkdocs.yaml"].find((f) => isFile(path.join(dir, f))) ?? fail(`there's no mkdocs.yml in ${dir}: is this the MkDocs site's folder?`);
	const config = readMkdocsYaml(readStrict(path.join(dir, configFile)));
	const plan: Plan = { from: "MkDocs", renames: [], edits: [], newFiles: [], byHand: [] };
	const docsDir = typeof config.docs_dir === "string" ? config.docs_dir : "docs";
	const siteDir = typeof config.site_dir === "string" ? config.site_dir : "site";
	const directoryUrls = config.use_directory_urls !== false;
	const pages = walk(path.join(dir, docsDir), (name) => name.startsWith(".") || name === "node_modules", false).filter((e) => e.isFile && /\.md$/.test(e.name)).map((e) => ({ ...e, rel: `${docsDir}/${e.rel}`, page: e.rel }));
	plan.pages = pages.length;
	const named = (list: unknown) => (Array.isArray(list) ? list.map((item) => (isPlainObject(item) ? Object.keys(item)[0] : String(item))) : isPlainObject(list) ? Object.keys(list) : []);
	const extensions = named(config.markdown_extensions);
	// MkDocs turns on `search` when the config names no plugins.
	const plugins = config.plugins === undefined ? ["search"] : named(config.plugins);
	const theme = isPlainObject(config.theme) ? config.theme.name : config.theme;
	if (typeof theme === "string") plan.byHand.push([`${configFile}: theme`, `the ${theme === "material" ? "Material" : theme} theme's templates are Jinja, which ssqch runs as written with \`fromMkdocs({ templates: true })\` (in the draft, to turn on once they're there): it gives them MkDocs' context (\`config\`, \`nav\`, \`page\`, \`base_url\`, the \`url\` filter). Copy the theme's templates from its Python package into an ssqch theme first (\`ssqch docs --from mkdocs\`, "The theme")`, { code: "mkdocs-theme", status: "option", option: "fromMkdocs({ templates: true })", docs: "fromMkdocs", defines: ["plugin-option:fromMkdocs.templates"] }]);
	for (const name of plugins) {
		const known = MKDOCS_PLUGINS[name.replace(/^material\//, "")];
		plan.byHand.push([`${configFile}: plugins`, `\`${name}\`: ${known?.say ?? "not in ssqch yet: port it as a plugin (`ssqch docs plugins`)"}`, { code: "mkdocs-plugin", status: known?.status ?? "site" }]);
	}
	for (const name of extensions) {
		const known = MKDOCS_EXTENSIONS[name];
		plan.byHand.push([`${configFile}: markdown_extensions`, `\`${name}\`: ${known?.say ?? "not in ssqch yet"}`, { code: "mkdocs-extension", status: known?.status ?? "not-yet", ...(known?.option ? { option: known.option } : {}) }]);
	}
	const customDir = isPlainObject(config.theme) && typeof config.theme.custom_dir === "string" ? config.theme.custom_dir : undefined;
	if (customDir) {
		const overrides = walk(path.join(dir, customDir), (name) => name.startsWith("."), false).filter((e) => e.isFile).length;
		plan.byHand.push([`${configFile}: theme.custom_dir`, `\`${customDir}\` (${overrides} ${overrides === 1 ? "file" : "files"}) overrides the theme's templates: in ssqch it's the includes folder (\`dirs.includes\`, in the draft), which is read before a theme's, so a template there replaces the theme's of the same name and \`{% extends %}\` reaches the theme's`, { code: "mkdocs-custom-dir", status: "option", files: overrides, option: `dirs: { includes: ${JSON.stringify(path.posix.relative(docsDir, customDir))} }` }]);
	}
	plan.byHand.push([`${configFile}: theme`, "MkDocs writes `404.html` from the theme's `404.html` template, with absolute URLs: a page of its own in ssqch (`404.md` or `404.jinja` with `permalink: /404.html`)", { code: "mkdocs-404", status: "ssqch", docs: "404" }]);
	plan.byHand.push([`${configFile}: site_url`, "MkDocs writes `sitemap.xml.gz` beside `sitemap.xml`: `sitemapPlugin()` writes the `.xml`; the gzipped copy isn't in ssqch yet (an `afterBuild` step with `node:zlib`)", { code: "mkdocs-sitemap-gz", status: "not-yet" }]);
	if (isFile(path.join(dir, "hooks.py")) || config.hooks) plan.byHand.push([`${configFile}: hooks`, "Python hooks don't run in ssqch: port each as a plugin or a filter (`ssqch docs plugins`)", { code: "mkdocs-hooks", status: "site", docs: "plugins" }]);
	// The syntax the pages use, counted: what each option reads, and what nothing does yet.
	const syntax: Array<[string, RegExp, string, string, NonNullable<Todo["status"]>]> = [
		["links to .md files", /\]\((?![a-z]+:)[^)\s#]*\.md(?:#[^)\s]*)?\)|^[ \t]*\[[^\]\n]+\]:[ \t]*(?![a-z]+:)[^\s#]*\.md(?:#\S*)?[ \t]*$/gm, "`fromMkdocs()` (in the draft) links each to its page's URL, as MkDocs does", "mkdocs-md-links", "option"],
		["admonitions (`!!!`, `???`)", /^[ \t]*(?:!!!|\?\?\?\+?)[ \t]+\w/gm, "`fromMkdocs()` (in the draft)", "mkdocs-admonitions", "option"],
		["tabs (`===`)", /^[ \t]*===[+!]{0,2}[ \t]+"/gm, "`fromMkdocs()` (in the draft)", "mkdocs-tabs", "option"],
		["snippets (`--8<--`)", /^[ \t]*-+8<-+/gm, "not in ssqch yet as written", "mkdocs-snippets", "not-yet"],
		["icons and emoji (`:name:`)", /:(?:material|fontawesome|octicons|simple)-[\w-]+:/g, "not in ssqch yet", "mkdocs-icons", "not-yet"],
		["bare `markdown` attributes", /<[a-z][^>]*\smarkdown(?=[\s>])/g, "not in ssqch yet as written: `htmlMarkdown: \"kramdown\"` reads `markdown=\"1\"`", "mkdocs-md-in-html", "not-yet"],
		["API docs (`::: package.name`)", /^:::[ \t]+[\w.]+\.[\w.]+/gm, "mkautodoc's or mkdocstrings' blocks, which Python writes, so they're not in ssqch yet; `:::` is how ssqch's containers start, so the draft sets `markdown: { containers: false }`", "mkdocs-autodoc", "not-yet"],
	];
	for (const [what, pattern, say, code, status] of syntax) {
		let count = 0;
		let first: string | undefined;
		const files = new Set<string>();
		for (const entry of pages) {
			const text = readUtf8(entry.abs) ?? "";
			for (const m of text.matchAll(pattern)) { count++; files.add(entry.rel); first ??= lineAt(entry, text, m.index!); }
		}
		const option = { "mkdocs-md-links": "markdown: { sourceLinks: \"relative\" }", "mkdocs-admonitions": "markdown: { admonitions: \"mkdocs\" }", "mkdocs-tabs": "markdown: { tabs: \"mkdocs\" }" }[code];
		if (first) plan.byHand.push([first, `${what} (${uses(count, files.size)}): ${say}`, { code, status, count, files: files.size, ...(option ? { option } : {}) }]);
	}
	const blogDates = pages.filter((e) => /^date:\s*\n\s+created:/m.test((readUtf8(e.abs) ?? "").slice(0, 2000)));
	if (blogDates.length) plan.byHand.push([blogDates[0].rel, `\`date: { created, updated }\` front matter (Material's blog) in ${blogDates.length} ${blogDates.length === 1 ? "page" : "pages"}: ssqch's \`date\` is one date; not in ssqch yet as written`, { code: "mkdocs-blog-dates", status: "not-yet", files: blogDates.length }]);

	// The draft: the config, the nav as data, and the pages read as they're written.
	const site: Data = {};
	for (const [from, to] of [["site_name", "name"], ["site_url", "url"], ["site_description", "description"], ["site_author", "author"], ["repo_url", "repo_url"], ["edit_uri", "edit_uri"], ["copyright", "copyright"]] as const) if (typeof config[from] === "string") site[to] = config[from];
	if (isPlainObject(config.extra)) site.extra = config.extra;
	// MkDocs' own Markdown (Python-Markdown, admonitions, tabs, toc's ids, `.md` links) is fromMkdocs()'s.
	const markdown: string[] = [];
	if (extensions.some((e) => e === "pymdownx.highlight" || e === "codehilite")) markdown.push("highlight: { classes: \"pygments\" }");
	if (extensions.includes("def_list")) markdown.push("definitionLists: true");
	if (extensions.includes("smarty")) markdown.push("smartPunctuation: true");
	if (!extensions.includes("footnotes")) markdown.push("footnotes: false");
	if (pages.some((e) => /^:::[ \t]+[\w.]+\.[\w.]+/m.test(readUtf8(e.abs) ?? ""))) markdown.push("containers: false");
	const redirects = (() => {
		const entry = Array.isArray(config.plugins) ? (config.plugins as unknown[]).find((p) => isPlainObject(p) && "redirects" in p) as Data | undefined : undefined;
		const maps = entry && isPlainObject(entry.redirects) && isPlainObject(entry.redirects.redirect_maps) ? entry.redirects.redirect_maps : undefined;
		if (!maps) return undefined;
		const out: Record<string, string> = {};
		for (const [from, to] of Object.entries(maps)) if (typeof to === "string") out[mkdocsUrl(from, directoryUrls)] = /^[a-z]+:/.test(to) ? to : mkdocsUrl(to.replace(/#.*$/, ""), directoryUrls) + (to.includes("#") ? to.slice(to.indexOf("#")) : "");
		return out;
	})();
	const url = typeof config.site_url === "string" ? config.site_url.replace(/\/$/, "") : undefined;
	const imports = ["import { defineConfig } from \"ssqch\";", "import { fromMkdocs } from \"ssqch/from-mkdocs\";", "import { linksPlugin } from \"ssqch/links\";", ...(url ? ["import { sitemapPlugin } from \"ssqch/sitemap\";"] : []), ...(redirects ? ["import { redirectsPlugin } from \"ssqch/redirects\";"] : [])];
	let out = `// A first draft, written by \`ssqch scout\` from ${configFile}.\n// \`ssqch docs --from mkdocs\` has the whole mapping. The sidebar is _data/nav.yml (navTree).\n${imports.join("\n")}\n\nexport default defineConfig({\n`;
	if (customDir) out += `  // theme.custom_dir: the theme's overrides, read before the theme's own templates.\n`;
	out += `  dirs: { input: ${JSON.stringify(docsDir)}, output: ${JSON.stringify(siteDir)}, includes: ${JSON.stringify(customDir ? path.posix.relative(docsDir, customDir) : "../_includes")}, data: "../_data" },\n`;
	if (basePath(url) !== undefined) out += `  // site_url's path: the site is served under it.\n  base: ${JSON.stringify(basePath(url))},\n`;
	out += "  // MkDocs doesn't run template code in pages; its blocks and links read as it writes them.\n  markdownEngine: false,\n";
	if (typeof theme === "string") out += `  // The ${theme} theme's templates as they are: copy them into theme/ (\`ssqch docs --from mkdocs\`,\n  // "The theme"), then turn on \`theme\` here and \`fromMkdocs({ templates: true })\` in plugins.\n  // theme: "theme",\n`;
	if (markdown.length) out += `  markdown: { ${markdown.join(", ")} },\n`;
	// MkDocs copies every file in the docs folder that isn't Markdown, at its own path.
	const copied = walk(path.join(dir, docsDir), (name) => name.startsWith(".") || name === "node_modules", false).filter((e) => e.isFile && !/\.md$/i.test(e.name) && !(customDir && path.join(dir, docsDir, e.rel).startsWith(path.join(dir, customDir) + path.sep)));
	const others = [...new Set(copied.filter((e) => /\.[A-Za-z0-9]+$/.test(e.name)).map((e) => extensionOf(e.name).toLowerCase()))].sort(compareText);
	// A file with no extension (CNAME) is copied by its name.
	const bare = copied.filter((e) => !/\.[A-Za-z0-9]+$/.test(e.name)).map((e) => `${docsDir}/${e.rel}`).sort(compareText);
	const entries = [...others.map((ext) => `{ ${JSON.stringify(`${docsDir}/**/*.${ext}`)}: "." }`), ...bare.map((file) => `{ ${JSON.stringify(file)}: ${JSON.stringify(file.slice(docsDir.length + 1))} }`)];
	if (entries.length) out += `  passthrough: [${entries.join(", ")}],\n`;
	out += `  data: { site: ${JSON.stringify(sortedKeys(site))} },\n`;
	// MkDocs warns about a broken link unless `strict: true`, and so does the draft.
	const pluginCalls = ["fromMkdocs()", ...(url ? [`sitemapPlugin({ url: ${JSON.stringify(url)} })`] : []), ...(redirects ? [`redirectsPlugin({ redirects: ${JSON.stringify(redirects)} })`] : []), config.strict === true ? "linksPlugin()" : "linksPlugin({ fail: false })"];
	out += `  plugins: [${pluginCalls.join(", ")}],\n});\n`;
	plan.newFiles.push(["ssqch.config.js", `a first draft, from ${configFile}`, out]);
	// The wrapper codehilite or pymdownx.highlight writes around the code, which the theme's CSS
	// reads, around ssqch's highlighted code (its tokens are ssqch's grammars', with Pygments' names).
	const highlighter = extensions.includes("pymdownx.highlight") ? "pymdownx.highlight" : extensions.includes("codehilite") ? "codehilite" : undefined;
	if (highlighter) {
		const open = highlighter === "codehilite" ? "<div class=\"codehilite\">" : "<div class=\"{% if fence.lang %}language-{{ fence.lang }} {% endif %}highlight\">";
		plan.newFiles.push([path.posix.join(customDir ?? "_includes", "hooks/fence.jinja"), `${highlighter}'s wrapper around highlighted code`, `{# ${highlighter}'s markup around a code block, by ssqch scout: the theme's CSS reads it. #}\n${open}<pre><span></span><code>{% if fence.highlighted %}{{ fence.highlighted | safe }}{% else %}{{ fence.code | e }}{% endif %}</code></pre></div>\n`]);
	}
	if (Array.isArray(config.nav)) {
		const titleOf = (file: string) => /^#[ \t]+(.+?)[ \t#]*$/m.exec(readUtf8(path.join(dir, docsDir, file)) ?? "")?.[1] ?? file.replace(/\.md$/, "").split("/").pop()!;
		let entries = 0;
		const convert = (list: unknown[]): Data[] => list.flatMap((item): Data[] => {
			if (typeof item === "string") { entries++; return [/^[a-z]+:/.test(item) ? { title: item, url: item } : { title: titleOf(item), url: mkdocsUrl(item, directoryUrls) }]; }
			if (!isPlainObject(item)) return [];
			return Object.entries(item).map(([title, value]) => {
				if (Array.isArray(value)) return { title, children: convert(value) };
				entries++;
				return { title, url: typeof value === "string" && !/^[a-z]+:/.test(value) ? mkdocsUrl(value, directoryUrls) : String(value) };
			});
		});
		const nav = convert(config.nav as unknown[]);
		plan.newFiles.push(["_data/nav.yml", `the nav from ${configFile} (${entries} entries), for \`navTree\``, `# From ${configFile}'s nav, by ssqch scout: titles as the nav gives them, or each page's first heading.\n${dumpYaml(nav)}`]);
	} else plan.byHand.push([configFile, "no `nav`: MkDocs builds the sidebar from the folders; ssqch's is `_data/nav.yml` (`navTree`) or `pagesTree(collections.all)`", { code: "mkdocs-nav", status: "ssqch", docs: "navTree" }]);
	// What fromMkdocs() turns on is done with it in the plugins, as with the options themselves.
	for (const entry of plan.byHand) {
		const meta = entry[2];
		if (meta?.option && /admonitions: "mkdocs"|tabs: "mkdocs"|sourceLinks: "relative"|headingIds: "python-markdown"|dialect: "python-markdown"/.test(meta.option)) entry[2] = { ...meta, defines: ["plugin:fromMkdocs", ...(meta.defines ?? [])] };
	}
	return plan;
}

/** A list of nav entries as YAML, the way a person would write it. */
function dumpYaml(nav: Data[], indent = ""): string {
	const scalar = (v: string) => (/^[\w./ -]+$/.test(v) && !/^\s|\s$|^(?:true|false|null|yes|no|on|off|~|-?\d[\d.]*)$/i.test(v) && !v.startsWith("- ") ? v : JSON.stringify(v));
	let out = "";
	for (const entry of nav) {
		out += `${indent}- title: ${scalar(String(entry.title))}\n`;
		if (entry.url !== undefined) out += `${indent}  url: ${scalar(String(entry.url))}\n`;
		if (Array.isArray(entry.children)) out += `${indent}  children:\n${dumpYaml(entry.children as Data[], `${indent}    `)}`;
	}
	return out;
}

const TRAILHEADS: Record<string, string> = { docusaurus: "from-docusaurus", hexo: "from-hexo", astro: "from-component-frameworks", gatsby: "from-component-frameworks", next: "from-component-frameworks", vitepress: "from-vitepress" };

/** Counts a pattern across files: how many uses, in how many files, and the first. */
function countIn(entries: Entry[], pattern: RegExp, prose = false): { count: number; files: number; first?: string } {
	let count = 0;
	let first: string | undefined;
	const files = new Set<string>();
	for (const entry of entries) {
		const read = readUtf8(entry.abs) ?? "";
		// With `prose`, what's in code (fences, and spans) is blanked: a page about the tags isn't a use of them.
		const text = prose ? read.replace(/^(\s*)(`{3,}|~{3,})[^\n]*\n[\s\S]*?^\1\2[ \t]*$/gm, (m) => m.replace(/[^\n]/g, " ")).replace(/`[^`\n]+`/g, (m) => " ".repeat(m.length)) : read;
		for (const m of text.matchAll(pattern)) { count++; files.add(entry.rel); first ??= lineAt(entry, text, m.index!); }
	}
	return { count, files: files.size, first };
}

/** One row per pattern that turns up: what it is, and ssqch's way. */
function listSyntax(plan: Plan, entries: Entry[], rows: Array<[string, RegExp, string, string, NonNullable<Todo["status"]>]>, prose = false): void {
	for (const [what, pattern, say, code, status] of rows) {
		const { count, files, first } = countIn(entries, new RegExp(pattern.source, pattern.flags.includes("g") ? pattern.flags : `${pattern.flags}g`), prose);
		if (first) plan.byHand.push([first, `${what} (${uses(count, files)}): ${say}`, { code, status, count, files }]);
	}
}

/** The packages a site's package.json lists, matching `pattern`. */
function packagesLike(dir: string, pattern: RegExp): string[] {
	try {
		const pkg = JSON.parse(readUtf8(path.join(dir, "package.json")) ?? "{}");
		return Object.keys({ ...pkg.dependencies, ...pkg.devDependencies }).filter((name) => pattern.test(name)).sort(compareText);
	} catch { return []; }
}

const SKIP_BUILT = (name: string) => name.startsWith(".git") || name === "node_modules" || name === ".cache" || name === "build" || name === "dist" || name === ".docusaurus" || name === ".astro" || name === ".next";

const VITEPRESS_CONFIGS = ["", "docs/"].flatMap((at) => ["config", "config/index"].flatMap((name) => ["ts", "mts", "js", "mjs"].map((ext) => `${at}.vitepress/${name}.${ext}`)));

/** A VitePress config's text without its comments. One that's a folder (`config/index.ts`) is every file in it: the index often only joins the languages. */
function vitepressConfigText(dir: string, file: string): string {
	const folder = path.posix.dirname(file);
	const files = folder.endsWith("/config") ? [file, ...fs.readdirSync(path.join(dir, folder)).filter((f) => /\.[cm]?[jt]s$/.test(f)).sort().map((f) => `${folder}/${f}`).filter((f) => f !== file)] : [file];
	return files.map((f) => blankComments(readUtf8(path.join(dir, f)) ?? "")).join("\n");
}

/** A page's text with its fenced code, inline code and HTML comments blanked (newlines kept): what VitePress reads as Markdown and Vue. All 41 uses of the biggest component on pinia.vuejs.org's list were in comments. */
function prose(text: string): string {
	return text
		.replace(/^([ \t]*)(`{3,}|~{3,})[^\n]*\n[\s\S]*?^\1\2[ \t]*$/gm, (m) => m.replace(/[^\n]/g, " "))
		.replace(/`[^`\n]+`/g, (m) => " ".repeat(m.length))
		.replace(/<!--[\s\S]*?-->/g, (m) => m.replace(/[^\n]/g, " "));
}

/** A glob from VitePress's `srcExclude` (`tutorial/**\/description.md`) as a test of a path from the source folder. */
const vitepressGlob = (glob: string) => new RegExp(`^${glob.replace(/[.+^$()|[\]\\]/g, "\\$&").replace(/\*\*\/?/g, "\0").replace(/\*/g, "[^/]*").replace(/\0/g, ".*")}$`);

/**
 * VitePress, from the vuejs.org move: its config (`srcDir`, `srcExclude`, `cleanUrls`, the
 * sitemap's hostname, `head`, markdown-it plugins), the pages it builds, what they use, and a
 * draft config with `fromVitepress()`. Each to-do says what in ssqch does it, and counts as
 * done once the config or a template does (`Todo.defines`), so a second run shows what's left.
 */
export function vitepress(dir: string): Plan {
	const plan: Plan = { from: "VitePress", renames: [], edits: [], newFiles: [], byHand: [] };
	const configFile = VITEPRESS_CONFIGS.find((f) => isFile(path.join(dir, f)));
	const configText = configFile === undefined ? "" : vitepressConfigText(dir, configFile);
	// VitePress's root is the folder that holds `.vitepress`; `srcDir` is from there.
	const root = configFile?.startsWith("docs/") ? "docs" : ".";
	const fromRoot = (rel: string) => (root === "." ? rel : `${root}/${rel}`).replace(/^\.\//, "").replace(/\/\.$/, "") || ".";
	const srcSetting = /\bsrcDir\s*:\s*["'`]([^"'`]+)["'`]/.exec(configText)?.[1]?.replace(/^\.\//, "").replace(/\/+$/, "");
	const src = fromRoot(srcSetting ?? ".");
	const excludes = [...(/\bsrcExclude\s*:\s*\[([^\]]*)\]/.exec(configText)?.[1] ?? "").matchAll(/["'`]([^"'`]+)["'`]/g)].map((m) => m[1]);
	const excluded = excludes.map(vitepressGlob);
	const inSrc = (rel: string) => src === "." || rel.startsWith(`${src}/`);
	const fromSrc = (rel: string) => (src === "." ? rel : rel.slice(src.length + 1));
	const entries = walk(dir, (n, rel) => SKIP_BUILT(n) || /(?:^|\/)\.vitepress\/(?:cache|dist)$/.test(rel), false).filter((e) => e.isFile && inSrc(e.rel));
	// VitePress's pages: the Markdown in the source folder, but `srcExclude` and what's under `.vitepress` or `public`.
	const isPage = (e: Entry) => /\.md$/i.test(e.name) && !/(?:^|\/)(?:\.vitepress|public|node_modules)\//.test(fromSrc(e.rel)) && !excluded.some((re) => re.test(fromSrc(e.rel)));
	const pages = entries.filter(isPage);
	plan.pages = pages.filter((e) => !/\[[^\]]+\]\.md$/.test(e.name)).length;
	const texts = new Map(pages.map((e) => [e.rel, readUtf8(e.abs) ?? ""]));
	const proseOf = new Map([...texts].map(([rel, text]) => [rel, prose(text)]));
	const includes = `${src === "." ? "" : `${src}/`}_includes`;
	const where = (rel: string, text: string, index: number) => `${rel}:${occurrences(text.slice(0, index), "\n") + 1}`;
	/** Counts `pattern` in the pages' prose (or text): uses, files, the first. */
	const count = (pattern: RegExp, inProse = true) => {
		let n = 0;
		let first: string | undefined;
		const files = new Set<string>();
		for (const [rel, text] of inProse ? proseOf : texts) {
			for (const m of text.matchAll(new RegExp(pattern.source, pattern.flags.includes("g") ? pattern.flags : `${pattern.flags}g`))) { n++; files.add(rel); first ??= where(rel, text, m.index!); }
		}
		return { n, files: files.size, first };
	};
	const dialect = 'markdown: { dialect: "vitepress" }';
	const item = (pattern: RegExp, what: string, say: string, todo: Todo, inProse = true) => {
		const { n, files, first } = count(pattern, inProse);
		// What fromVitepress() does is done with it in the plugins (or the old option, until it's retired).
		const own = todo.option === dialect ? { defines: ["plugin:fromVitepress", ...(todo.defines ?? [])] } : {};
		if (first) plan.byHand.push([first, `${what} (${uses(n, files)}): ${say}`, { ...todo, ...own, count: n, files }]);
	};

	// What the dialect reads as VitePress does.
	item(/^<script\b[^>]*>/m, "Vue's `<script setup>` and `<script>` blocks in pages", "VitePress compiles them and writes none of it; `fromVitepress()` leaves them out (the components they import are listed one by one)", { code: "vitepress-script-setup", status: "option", option: dialect });
	item(/^<style\b[^>]*>/m, "`<style>` blocks in pages", "left out by `fromVitepress()`; put the CSS in the site's stylesheet", { code: "vitepress-style", status: "option", option: dialect });
	item(/<ClientOnly>/, "`<ClientOnly>`", "renders nothing on the server: `fromVitepress()` leaves it out; what's inside needs JavaScript in the browser (a custom element from `ssqch/elements`)", { code: "vitepress-client-only", status: "option", option: dialect });
	item(/^[ \t]{1,3}:{3,}[ \t]*$/m, "a container's closing `:::` indented under a list (Prettier's)", "markdown-it-container closes the container there, and so does ssqch's `:::`", { code: "vitepress-indented-container", status: "option", option: dialect });
	item(/^:::+\s*(?:tip|info|warning|danger|details|raw)\b/m, "containers (`::: tip`)", "VitePress's markup and default titles, built into `fromVitepress()`", { code: "vitepress-containers", status: "option", option: dialect });
	item(/^:::+\s*code-group\b/m, "code groups (`::: code-group`)", "built into `fromVitepress()`", { code: "vitepress-code-group", status: "option", option: dialect });
	item(/^\s*(?:`{3,}|~{3,})\s*[\w-]+-vue\b/m, "`-vue` fences (Vue's `{{ }}` evaluated in them)", "`fromVitepress()` prints their string literals; anything else stays as written", { code: "vitepress-vue-fences", status: "option", option: dialect }, false);
	item(/^\[\[toc\]\]\s*$/im, "`[[toc]]`", "markdown-it-table-of-contents' list, built into `fromVitepress()`", { code: "vitepress-toc", status: "option", option: dialect });
	item(/^<<<\s*@\//m, "`<<< @/` code snippets from files", "not in ssqch yet as written: an include in a template engine, or the code copied into a fence", { code: "vitepress-snippets", status: "not-yet" });
	item(/\{\{[^}]*\}\}/, "Vue interpolations in pages (`{{ count }}`, `{{ $frontmatter.title }}`)", "Vue renders these; with `markdownEngine: false` (in the draft) ssqch prints them as written. Write the text itself, or move the part into a `.vue` component of its own that `vuePlugin()` renders (`ssqch docs \"inline vue in pages\"`)", { code: "vitepress-interpolations", status: "site", docs: "inline vue in pages" });
	item(/^<(?![A-Z])[a-z][\w-]*\b[^>\n]*\s(?:v-[\w:-]+|@[\w.-]+)(?:=|[\s>])/m, "Vue directives on HTML in pages (`v-if`, `@click`)", "they do something in the browser that ssqch's HTML doesn't: a custom element from `ssqch/elements` for that part", { code: "vitepress-directives", status: "site" });

	// Components by name: a template for each makes it done.
	const used = new Map<string, { n: number; files: Set<string>; first: string }>();
	for (const [rel, text] of proseOf) {
		for (const m of text.matchAll(/<([A-Z][A-Za-z0-9]*[a-z][A-Za-z0-9]*)(?=[\s/>])/g)) {
			if (m[1] === "ClientOnly") continue;
			const u = used.get(m[1]) ?? { n: 0, files: new Set<string>(), first: where(rel, text, m.index!) };
			u.n++;
			u.files.add(rel);
			used.set(m[1], u);
		}
	}
	// Where each comes from: a page's `<script setup>` import, or the theme's `app.component()`.
	const sources = new Map<string, string>();
	for (const [rel, text] of texts) {
		for (const m of text.matchAll(/import\s+([A-Z]\w*)\s+from\s+['"]([^'"]+\.vue)['"]/g)) if (!sources.has(m[1])) sources.set(m[1], path.posix.normalize(path.posix.join(path.posix.dirname(rel), m[2])));
	}
	const themeIndex = [".vitepress/theme/index.ts", ".vitepress/theme/index.js", ".vitepress/theme/index.mts"].map(fromRoot).find((f) => isFile(path.join(dir, f)));
	const themeText = themeIndex === undefined ? "" : readUtf8(path.join(dir, themeIndex)) ?? "";
	// The theme's `app.component()`s: every page can use them without importing them.
	const themeGlobals = new Map<string, string>();
	for (const m of themeText.matchAll(/app\.component\(\s*['"](\w+)['"]\s*,\s*(\w+)/g)) {
		const imported = new RegExp(`import\\s+${m[2]}\\s+from\\s+['"]([^'"]+)['"]`).exec(themeText)?.[1];
		const file = imported === undefined ? undefined : imported.startsWith(".") ? path.posix.normalize(path.posix.join(path.posix.dirname(themeIndex!), imported)) : imported;
		if (file !== undefined) themeGlobals.set(m[1], file);
		if (file !== undefined && !sources.has(m[1])) sources.set(m[1], file);
	}
	let stateful = false;
	for (const [name, u] of [...used].sort(([a, x], [b, y]) => y.files.size - x.files.size || y.n - x.n || compareText(a, b))) {
		const from = sources.get(name);
		const vue = from !== undefined && from.endsWith(".vue") ? readUtf8(path.join(dir, ...from.split("/"))) : undefined;
		const state = vue !== undefined && /\b(?:ref|reactive|computed|onMounted|watch)\s*\(|v-model|@click|v-on:/.test(vue);
		if (state) stateful = true;
		const known = from !== undefined && from.endsWith(".vue");
		// The default theme registers <Badge> itself, unless the site has its own.
		const themes = name === "Badge" && from === undefined;
		const say = themes ? "the default theme's: `vuePlugin({ theme: true })` has it (in the draft)" : !known
			? "a template for its HTML: `_includes/components/" + name + ".*` gets `component.props` and `component.content`"
			: state
				? "it has state (it runs in the browser): `vuePlugin()` from \"ssqch/vue\" renders it with Vue, and `hydrate` runs it in the browser too (both in the draft); or a template for its HTML and a custom element from `ssqch/elements` for what it does"
				: "`vuePlugin()` from \"ssqch/vue\" renders it with Vue (in the draft); or a template for its HTML, `_includes/components/" + name + ".*`, which gets `component.props` and `component.content`";
		plan.byHand.push([u.first, `\`<${name}>\`${from ? ` (${from})` : ""} (${uses(u.n, u.files.size)}): ${say}`, { code: "vitepress-component", status: known || themes ? "ssqch" : "site", count: u.n, files: u.files.size, docs: known || themes ? "vuePlugin" : "components", defines: [`file:${includes}/components/${name}.*`, ...(known || themes ? ["plugin:ssqch/vue"] : [])] }]);
	}

	// The theme reads these from front matter; ssqch's layouts get them as they are, but one.
	const keys: Array<[string, string]> = [["layout", "layout: home and page: the theme's; ssqch's `layout` names a template, so `layoutAliases` points these names at the theme's (in the draft), or give the pages one of their own (`layout: home.jinja`)"], ["hero", "the home layout's"], ["features", "the home layout's"], ["aside", "the layout's"], ["outline", "the layout's (`toc()` makes it)"], ["sidebar", "the layout's"], ["footer", "the layout's"], ["editLink", "the layout's"], ["prev", "the pager's"], ["next", "the pager's"], ["lastUpdated", "the layout's (`lastModified: \"git\"`)"]];
	for (const [key, say] of keys) {
		const files = [...texts].filter(([, t]) => new RegExp(`^---[\\s\\S]*?^${key}\\s*:[\\s\\S]*?^---`, "m").test(t)).map(([rel]) => rel);
		if (files.length) plan.byHand.push([files[0], `\`${key}\` front matter (in ${files.length} ${files.length === 1 ? "page" : "pages"}; this is the first): ${say}; the theme reads it (\`vuePlugin({ theme: true })\`), and a layout of your own reads it as \`${key}\``, { code: "vitepress-front-matter", status: "site", files: files.length, defines: [`reads:${includes}:${key}`, `reads:${includes}:<VitePressTheme`] }]);
	}
	const pageKey = [...texts].filter(([, t]) => /^---[\s\S]*?^page\s*:\s*true\b[\s\S]*?^---/m.test(t)).map(([rel]) => rel);
	if (pageKey.length) plan.byHand.push([pageKey[0], `\`page: true\` (in ${pageKey.length} ${pageKey.length === 1 ? "page" : "pages"}; this is the first): a page without the docs layout, and the theme reads it (\`vuePlugin({ theme: true })\`). \`page\` is ssqch's own in a template, so it's replaced there (and warned about): \`layout: page\` says the same without the warning`, { code: "vitepress-page", status: "site", files: pageKey.length }]);

	// Data loaders and dynamic routes.
	const loaders = entries.filter((e) => /\.data\.[cm]?[jt]s$/.test(e.name));
	if (loaders.length) {
		const named = loaders.filter((e) => { const folder = path.posix.basename(path.posix.dirname(e.rel)); return e.name.startsWith(`${folder}.data.`) || pages.some((p) => p.rel === e.rel.replace(/\.data\.[cm]?[jt]s$/, ".md")); });
		// Each one by its path, not a glob: the move's own `.data.js` files (a dynamic route's pagination) are ssqch's data.
		plan.byHand.push([loaders[0].rel, `${loaders.length} VitePress data ${loaders.length === 1 ? "loader" : "loaders"} (\`*.data.ts\`)${named.length ? `, ${named.length} named like a folder's or a page's data, which ssqch would read as data` : ""}: \`ignore\` lists them (in the draft), by their paths, so the data files the move adds stay ssqch's. \`vuePlugin()\` runs them for the components and pages that import their \`data\`, as VitePress does`, { code: "vitepress-loaders", status: "option", files: loaders.length, defines: [`has:ignore:${fromSrc(loaders[0].rel)}`] }]);
	}
	for (const route of pages.filter((e) => /\[[^\]]+\]\.md$/.test(e.name))) {
		const paths = entries.find((e) => e.rel === route.rel.replace(/\.md$/, ".paths.ts") || e.rel === route.rel.replace(/\.md$/, ".paths.js"));
		plan.byHand.push([route.rel, `a dynamic route${paths ? ` (its pages from ${paths.rel})` : ""}: in ssqch, \`pagination\` over the same list, with \`size: 1\`, a \`permalink\` with the item's value, and \`addAllPagesToCollections: true\`, in a \`.data.js\` beside it (\`ssqch docs pagination\`)`, { code: "vitepress-dynamic-route", status: "site", docs: "pagination", defines: [`file:${route.rel.replace(/\.md$/, ".data.*")}`] }]);
	}

	// The config.
	if (configFile !== undefined) {
		const clean = /\bcleanUrls\s*:\s*true\b/.test(configText);
		if (!clean) plan.byHand.push([configFile, "`cleanUrls` is off (VitePress's default), so pages are `/guide/intro.html`: `urls: \"html\"` (in the draft)", { code: "vitepress-urls", status: "option", option: 'urls: "html"' }]);
		const hostname = /\bsitemap\s*:\s*\{[^}]*\bhostname\s*:\s*["'`]([^"'`]+)["'`]/.exec(configText)?.[1];
		if (hostname) plan.byHand.push([configFile, `\`sitemap\`: \`sitemapPlugin({ url: "${hostname}" })\` (in the draft) lists the same URLs; the file is ssqch's own, so \`ssqch diff\` shows sitemap.xml as changed`, { code: "vitepress-sitemap", status: "ssqch", defines: ["plugin:ssqch/sitemap"] }]);
		// The site's `head`, and each locale's.
		const body = [...configText.matchAll(/\bhead\s*:\s*\[/g)].map((head) => configText.slice(head.index, closingBracket(configText, head.index + head[0].length - 1) ?? head.index)).join("\n");
		if (body) {
			const tags = (body.match(/\[\s*["'`](?:meta|link|script|style|base|noscript)["'`]/g) ?? []).length;
			// A layout that writes the tags by hand has what each one says. A `<head>` alone was enough
			// before, and a draft with none of Pinia's 13 tags counted as done.
			const said = [...new Set([...body.matchAll(/["']?\b(?:content|href|src)["']?\s*:\s*(["'])((?:(?!\1)[^\\\n])+)\1/g)].map((m) => m[2]))];
			if (tags) plan.byHand.push([configFile, `\`head\` (${tags} ${tags === 1 ? "tag" : "tags"}${/["'`]script["'`]/.test(body) ? ", scripts among them" : ""}): \`<VitePressHead />\` in the layout (in the draft) writes them, with each page's title, description and language, from this config; or write them in the layout`, { code: "vitepress-head", status: "ssqch", count: tags, docs: "keeping your vitepress theme", defines: [`reads:${includes}:<VitePressHead`, ...(said.length ? [`reads:${includes}:${said.join("\n")}`] : [])] }]);
		}
		if (VITEPRESS_IDS.slugify.test(configText)) plan.byHand.push([configFile, "`markdown.anchor.slugify`, the site's own heading ids: `vuePlugin()` with `fromVitepress()` (both in the draft) uses it from here", { code: "vitepress-slugify", status: "ssqch", defines: ["plugin:ssqch/vue", "markdown.headingIds"] }]);
		if (VITEPRESS_IDS.attrs.test(configText)) plan.byHand.push([configFile, "`markdown.attrs`, the site's own delimiters for attributes: `vuePlugin()` with `fromVitepress()` (both in the draft) reads them on headings; anywhere else they print as text", { code: "vitepress-attrs", status: "ssqch", defines: ["plugin:ssqch/vue"] }]);
		for (const m of configText.matchAll(/\bmd\.use\(\s*([\w$]+)/g)) plan.byHand.push([configFile, `\`md.use(${m[1]})\`: a markdown-it plugin of the site's (or a package's). In ssqch, what it writes is a render hook, a container, or \`markdown.preprocess\``, { code: "vitepress-markdown-plugin", status: "site", defines: [`file:${includes}/hooks/heading.*`, `file:${includes}/hooks/link.*`, `file:${includes}/hooks/fence.*`, "markdown.preprocess"] }]);
		if (/\bthemeConfig\b[\s\S]*\b(?:sidebar|nav)\s*:/.test(configText)) plan.byHand.push([configFile, "`themeConfig`'s `nav` and `sidebar`: the theme reads them from here (`vuePlugin({ theme: true })`). For a layout of your own they're data: move them to a `_data/*.js` file that the VitePress config imports too, so both read one list; `navTree` marks the page you're on (a sidebar keyed by path picks the longest key that the page's URL starts with)", { code: "vitepress-sidebar", status: "site", docs: "navTree", defines: [`reads:${includes}:<VitePressTheme`] }]);
	}
	for (const pkg of packagesLike(dir, /^vitepress-plugin-|^@?[\w-]*\/?vitepress-plugin-/)) {
		const say = /llms/.test(pkg) ? "`llms.txt`, a Markdown copy of each page and `llms-full.txt`: `llmsPlugin()` from \"ssqch/llms\"" : /group-icons/.test(pkg) ? "icons on code groups' tabs: its CSS keyed by the tab's label (`data-title`), which `fromVitepress()` writes" : "not in ssqch yet: port what it does as a hook, a transform or a plugin";
		plan.byHand.push(["package.json", `${pkg}: ${say}`, { code: "vitepress-plugin", status: /group-icons|llms/.test(pkg) ? "ssqch" : "site", ...(/llms/.test(pkg) ? { defines: ["plugin:ssqch/llms"] } : {}) }]);
	}
	if (themeIndex !== undefined) {
		const extendsDefault = /\bextends\s*:\s*DefaultTheme\b|from\s+['"]vitepress\/theme['"]/.test(themeText);
		const slots = [...themeText.matchAll(/['"]?([a-z][\w-]*)['"]?\s*:\s*\(\)\s*=>\s*h\(/g)].map((m) => m[1]);
		plan.byHand.push([themeIndex, `a ${extendsDefault ? "theme that extends VitePress's default one" : "custom theme"}${slots.length ? ` (with ${slots.map((sl) => `\`${sl}\``).join(", ")} slots)` : ""}: keep it: \`vuePlugin({ theme: true })\` renders it around each page, in a layout with \`<VitePressTheme>\` (both in the draft; \`ssqch docs "keeping your vitepress theme"\`); or rebuild the layout as a template from the reference build's HTML, with \`navTree\`, \`navPager\` and \`toc()\``, { code: "vitepress-theme", status: "site", docs: "keeping your vitepress theme", defines: [`reads:${includes}:<html`] }]);
	} else if (configFile !== undefined) {
		plan.byHand.push([configFile, "VitePress's default theme: keep it, with `vuePlugin({ theme: true })` and a layout with `<VitePressTheme>` (both in the draft; `ssqch docs \"keeping your vitepress theme\"`), and vitepress in `devDependencies`", { code: "vitepress-theme", status: "ssqch", docs: "keeping your vitepress theme", defines: [`reads:${includes}:<html`] }]);
	}
	const publicDir = src === "." ? "public" : `${src}/public`;
	if (isDir(path.join(dir, ...publicDir.split("/")))) plan.byHand.push([publicDir, `\`public/\`, copied to the site's root: \`passthrough: { "${publicDir}/**": "." }\` (in the draft; \`{ "${publicDir}": "." }\` would copy the folder by its name)`, { code: "vitepress-public", status: "option", defines: [`passthrough`] }]);

	// The draft.
	if (configFile !== undefined) {
		const hostname = /\bsitemap\s*:\s*\{[^}]*\bhostname\s*:\s*["'`]([^"'`]+)["'`]/.exec(configText)?.[1];
		const clean = /\bcleanUrls\s*:\s*true\b/.test(configText);
		const ignore = [...loaders.map((e) => fromSrc(e.rel)), ...excludes, ".vitepress/**", "public/**"].map((g) => JSON.stringify(g));
		const vueGlobals = [...themeGlobals].filter(([name]) => used.has(name) && themeGlobals.get(name)!.endsWith(".vue"));
		const vue = [...used.keys()].some((name) => sources.get(name)?.endsWith(".vue"));
		// vitepress-plugin-llms: ssqch's llmsPlugin(), with the config's title and description.
		const llms = packagesLike(dir, /vitepress-plugin-llms/).length > 0;
		const siteTitle = /\btitle\s*:\s*["'`]([^"'`]+)["'`]/.exec(configText)?.[1];
		const siteDescription = /\bdescription\s*:\s*["'`]([^"'`]+)["'`]/.exec(configText)?.[1];
		const lines = [
			`// A first draft, from ${configFile} (\`ssqch scout\`): VitePress's pages, Markdown and theme.`,
			"// What's left is the move's own; `ssqch scout` lists it.",
			...(hostname ? ["import { sitemapPlugin } from \"ssqch/sitemap\";"] : []),
			"import { vuePlugin } from \"ssqch/vue\";",
			...(llms ? ["import { llmsPlugin } from \"ssqch/llms\";"] : []),
			"import { fromVitepress } from \"ssqch/from-vitepress\";",
			"",
			"export default {",
			`\tdirs: { input: ${JSON.stringify(src)}, output: "dist" },`,
			"\t// VitePress's pages are its Markdown, and Vue's `{{ }}` in them isn't a template language's.",
			"\ttemplateFormats: [\"md\", \"njk\"],",
			"\tmarkdownEngine: false,",
			"\t// The theme goes around each page. A page's `layout: home` is the theme's, in the same file.",
			"\tdata: { layout: \"vitepress.njk\" },",
			"\tlayoutAliases: { doc: \"vitepress.njk\", home: \"vitepress.njk\", page: \"vitepress.njk\" },",
			...(clean ? [] : ["\t// `cleanUrls` is off: /guide/intro.html.", "\turls: \"html\","]),
			"\t// VitePress's data loaders, `srcExclude`, its own folder, and `public/` (copied below).",
			`\tignore: [${ignore.join(", ")}],`,
			...(isDir(path.join(dir, ...publicDir.split("/"))) ? [`\tpassthrough: { ${JSON.stringify(`${publicDir}/**`)}: "." },`] : []),
			"\tmarkdown: { highlight: true },",
			...[
				"\tplugins: [",
				"\t\t// VitePress's Markdown: its containers, headings, links, code blocks and `[[toc]]`.",
				"\t\tfromVitepress(),",
				"\t\t// The site's theme and the Vue components its pages use, rendered with its own VitePress, Vite and Vue, and run in the browser too.",
				`\t\tvuePlugin({ theme: true, hydrate: "load"${vueGlobals.length ? `, components: { ${vueGlobals.map(([n, f]) => `${n}: ${JSON.stringify(f)}`).join(", ")} }` : ""} }),`,
				...(hostname ? [`\t\tsitemapPlugin({ url: ${JSON.stringify(hostname)} }),`] : []),
				...(llms ? [`\t\tllmsPlugin({ ${[siteTitle ? `title: ${JSON.stringify(siteTitle)}` : "", siteDescription ? `description: ${JSON.stringify(siteDescription)}` : "", hostname ? `url: ${JSON.stringify(hostname)}` : ""].filter(Boolean).join(", ")} }),`] : []),
				"\t],",
			],
			"};",
			"",
		];
		plan.newFiles.push(["ssqch.config.js", `a first draft, from ${configFile}`, lines.join("\n")]);
		plan.newFiles.push([`${includes}/vitepress.njk`, "the layout: the theme around each page", VITEPRESS_LAYOUT]);
		if (!entries.some((e) => fromSrc(e.rel) === "404.md")) plan.newFiles.push([src === "." ? "404.njk" : `${src}/404.njk`, "the theme's \"page not found\"", "---\npermalink: /404.html\n---\n"]);
	} else {
		plan.byHand.push([".", `no VitePress config here (${VITEPRESS_CONFIGS.slice(0, 4).join(", ")}): is this the site's folder?`]);
	}
	return plan;
}

/** The layout for `vuePlugin({ theme: true })`: VitePress's `<head>`, from the site's config, and the theme. */
const VITEPRESS_LAYOUT = [
	"<!DOCTYPE html>",
	"<html>",
	"<head>",
	"\t<meta charset=\"utf-8\">",
	"\t<VitePressHead />",
	"\t<link rel=\"stylesheet\" href=\"/assets/vue.css\">",
	"</head>",
	"<body>",
	"\t<div id=\"app\"><VitePressTheme>{{ content | safe }}</VitePressTheme></div>",
	"</body>",
	"</html>",
	"",
].join("\n");

/**
 * Docusaurus, Astro, Hexo, Gatsby and Next.js: what their pages use, counted, with ssqch's way to do
 * each. These are lighter than the others (no draft yet): a fresh move of each is the next step
 * to find what an agent needs listed.
 */
export function other(dir: string, id: string): Plan {
	const name = GENERATORS[id].name;
	const plan: Plan = { from: name, renames: [], edits: [], newFiles: [], byHand: [] };
	const entries = walk(dir, (n, rel) => SKIP_BUILT(n) || (id === "vitepress" && /(?:^|\/)\.vitepress\/(?:cache|dist)$/.test(rel)) || (id === "hexo" && rel === "public"), false).filter((e) => e.isFile);
	const pages = entries.filter((e) => /\.(md|mdx|markdown)$/.test(e.name));
	plan.pages = pages.length;
	if (id === "docusaurus") {
		const mdx = pages.filter((e) => e.name.endsWith(".mdx"));
		if (mdx.length) plan.byHand.push([mdx[0].rel, `${mdx.length} MDX ${mdx.length === 1 ? "page" : "pages"}: as \`.md\` pages, \`reactPlugin()\` from "ssqch/react" renders the components they import with the site's own React; MDX's expressions and \`export\`s need the site's \`@mdx-js/mdx\` as an engine (\`ssqch docs --from docusaurus\`)`, { code: "docusaurus-mdx", status: "site", files: mdx.length }]);
		listSyntax(plan, pages, [
			["`import` of components in pages", /^import\s+[\w{},\s*]+\s+from\s+['"][^'"]+['"];?\s*$/m, "the site's own components: `reactPlugin()` from \"ssqch/react\" reads them as they're written, in a `.md` page (`@site/` through its `esbuild.alias`, and a stand-in for each `@docusaurus/` module they import); Docusaurus's own `@theme/` components don't run outside it, and become containers (`ssqch docs --from docusaurus`)", "docusaurus-imports", "site"],
			["`<Tabs>` and `<TabItem>`", /<Tabs\b/, "tabs from containers (the versioned-docs example has them)", "docusaurus-tabs", "ssqch"],
			["admonitions (`:::note`)", /^:::(?:note|tip|info|warning|danger|caution)\b/m, "containers, built in: `_includes/containers/note.*` gives each its markup", "docusaurus-admonitions", "ssqch"],
			["`<!-- truncate -->` and `{/* truncate */}`", /<!--\s*truncate\s*-->|\{\/\*\s*truncate\s*\*\/\}/, "an excerpt's end: ssqch's marker is `<!-- more -->`", "docusaurus-truncate", "not-yet"],
			["`@site/` and `@theme/` paths", /@(?:site|theme)\//, "`@site/` in a component's import is `reactPlugin({ esbuild: { alias: { \"@site\": \".\" } } })`, and in a page's link or image the path from the output's root (`@site/static/img/a.png` is `/img/a.png`); `@theme/` components become containers (`ssqch docs --from docusaurus`)", "docusaurus-aliases", "site"],
			// What's in code (a page that shows an import, as most of a library's docs do) isn't a use
			// of it: 2,188 imports counted where 95 were real (rdx2 #10).
		], true);
		for (const file of ["sidebars.js", "sidebars.ts"]) if (isFile(path.join(dir, file))) plan.byHand.push([file, "the sidebar: ssqch's is `_data/nav.yml` and `navTree`, or `pagesTree(collections.all)` from front matter", { code: "docusaurus-sidebar", status: "ssqch", docs: "navTree" }]);
		if (isDir(path.join(dir, "versioned_docs"))) plan.byHand.push(["versioned_docs", "versions as folders, each with its own sidebar: directory data per version (the versioned-docs example)", { code: "docusaurus-versions", status: "ssqch" }]);
		if (isDir(path.join(dir, "i18n"))) plan.byHand.push(["i18n", "translations: `ssqch docs multilingual`", { code: "docusaurus-i18n", status: "ssqch", docs: "multilingual" }]);
		for (const pkg of packagesLike(dir, /^@docusaurus\/plugin-|docusaurus-plugin-/)) plan.byHand.push(["package.json", `${pkg}: ${/sitemap/.test(pkg) ? "`sitemapPlugin()` from \"ssqch/sitemap\"" : /content-blog/.test(pkg) ? "a blog is a collection with directory data" : /client-redirects/.test(pkg) ? "`redirectsPlugin()` from \"ssqch/redirects\"" : /ideal-image/.test(pkg) ? "`imagePlugin()` from \"ssqch/image\"" : "not in ssqch yet: port it as a plugin"}`, { code: "docusaurus-plugin", status: /sitemap|content-blog|client-redirects|ideal-image/.test(pkg) ? "ssqch" : "site" }]);
	} else if (id === "astro") {
		const astro = entries.filter((e) => e.name.endsWith(".astro"));
		if (astro.length) plan.byHand.push([astro[0].rel, `${astro.length} \`.astro\` ${astro.length === 1 ? "component" : "components"} to port: ssqch doesn't run them; layouts and components become templates (Edge's components are closest), and their scripts custom elements from \`ssqch/elements\``, { code: "astro-components", status: "site", files: astro.length, docs: "--from astro" }]);
		const islands = entries.filter((e) => /\.(jsx|tsx|vue|svelte)$/.test(e.name) && !e.rel.startsWith("node_modules"));
		if (islands.length) plan.byHand.push([islands[0].rel, `${islands.length} framework ${islands.length === 1 ? "component" : "components"} (React, Vue, Svelte): React's render with \`reactPlugin()\` from "ssqch/react" (\`hydrate\` for islands), Vue's with \`vuePlugin()\`, and the others become custom elements whose scripts load where they're used (the islands example)`, { code: "astro-islands", status: "site", files: islands.length }]);
		const collections = ["src/content/config.ts", "src/content.config.ts", "src/content/config.mjs"].find((f) => isFile(path.join(dir, f)));
		if (collections) plan.byHand.push([collections, "content collections with schemas: ssqch's are collections and `schemas` (`ssqch docs schemas`)", { code: "astro-content-collections", status: "ssqch", docs: "schemas" }]);
		listSyntax(plan, pages, [["`import` in MDX pages", /^import\s+.+\s+from\s+['"][^'"]+['"]/m, "React components: `reactPlugin()` from \"ssqch/react\" reads the imports in a `.md` page; other frameworks' become templates or custom elements", "astro-mdx-imports", "ssqch"]], true);
		for (const pkg of packagesLike(dir, /^@astrojs\//)) plan.byHand.push(["package.json", `${pkg}: ${/sitemap/.test(pkg) ? "`sitemapPlugin()` from \"ssqch/sitemap\"" : /mdx/.test(pkg) ? "MDX pages: rename them to `.md` (`reactPlugin()` reads their imports): `ssqch docs --from astro`, \"MDX and components\"" : /rss/.test(pkg) ? "`rssPlugin()` from \"ssqch/rss\"" : /react/.test(pkg) ? "`reactPlugin()` from \"ssqch/react\"" : /vue/.test(pkg) ? "`vuePlugin()` from \"ssqch/vue\"" : /svelte|preact|solid/.test(pkg) ? "framework islands: custom elements" : "not in ssqch yet: port it as a plugin"}`, { code: "astro-integration", status: /sitemap|rss/.test(pkg) ? "ssqch" : "site" }]);
	} else if (id === "hexo") {
		// Hexo's pages are in `source/`: its scaffolds, the theme's own Markdown and a README aren't.
		const sourcePages = pages.filter((e) => e.rel.startsWith("source/"));
		if (sourcePages.length) plan.pages = sourcePages.length;
		listSyntax(plan, sourcePages, [
			// `{% raw %}` is the same in ssqch, and tags written in code (a page about them) don't run.
			["tag plugins (`{% codeblock %}`, `{% asset_img %}`, `{% post_link %}`, `{% youtube %}`)", /\{%\s*(?:codeblock|asset_img|asset_link|asset_path|post_link|post_path|blockquote|youtube|iframe|img|link|include_code|note|pullquote|vimeo)\b/, "not in ssqch yet as written: filters, components or shortcodes of the site's own, with their arguments quoted (`ssqch docs --from hexo`, \"Tag plugins\")", "hexo-tag-plugins", "not-yet"],
			["`<!-- more -->`", /<!--\s*more\s*-->/, "an excerpt's end, as in ssqch", "hexo-more", "ssqch"],
		], true);
		if (isDir(path.join(dir, "themes"))) {
			// What the theme is written in, by its files: hexo.io's was Nunjucks alone, and scout said "EJS, Nunjucks, Pug".
			const theme = entries.filter((e) => e.rel.startsWith("themes/"));
			const kinds: Array<[string, RegExp]> = [["EJS", /\.ejs$/], ["Nunjucks", /\.(?:njk|swig)$/], ["Pug", /\.pug$/], ["Stylus", /\.styl$/]];
			const found = kinds.map(([what, ext]) => [what, theme.filter((e) => ext.test(e.name)).length] as const).filter(([, n]) => n > 0);
			const says = found.map(([what, n]) => `${n} ${what}`).join(", ");
			plan.byHand.push(["themes", `the theme's files (${says || "none ssqch reads"}): its layouts become ssqch layouts. Hexo's \`body\`, \`partial()\` and \`page\` are ssqch's \`content\`, includes and the page's own data; Hexo's Nunjucks doesn't escape and ssqch's \`.njk\` does${found.some(([w]) => w === "Pug") ? "; Pug isn't in ssqch" : ""}${found.some(([w]) => w === "Stylus") ? "; Stylus runs as a `beforeBuild` command" : ""} (\`ssqch docs --from hexo\`)`, { code: "hexo-theme", status: "site", docs: "--from hexo" }]);
			const languages = entries.filter((e) => /^themes\/[^/]+\/languages\//.test(e.rel));
			if (languages.length) plan.byHand.push([languages[0].rel, `${languages.length} theme language files (Hexo's \`__()\`): a filter of the site's own that reads them as data (\`ssqch docs multilingual\`)`, { code: "hexo-i18n", status: "site", files: languages.length, docs: "multilingual" }]);
		}
		const scripts = entries.filter((e) => e.rel.startsWith("scripts/") && /\.[cm]?js$/.test(e.name));
		if (scripts.length) {
			const text = scripts.map((e) => readUtf8(e.abs) ?? "").join("\n");
			const count = (kind: string) => (text.match(new RegExp(`hexo\\.extend\\.${kind}\\.register\\(`, "g")) ?? []).length;
			const parts = [["helper", count("helper"), "filters"], ["tag", count("tag"), "components or filters"], ["filter", count("filter"), "transforms or hooks"], ["generator", count("generator"), "pages with pagination, or `afterBuild`"]].filter(([, n]) => (n as number) > 0).map(([what, n, as]) => `${n} ${what}${n === 1 ? "" : "s"} (${as})`);
			plan.byHand.push([scripts[0].rel, `the site's own Hexo code in \`scripts/\` (${scripts.length} ${scripts.length === 1 ? "file" : "files"}${parts.length ? `: ${parts.join(", ")}` : ""}): each becomes ssqch's own`, { code: "hexo-scripts", status: "site", files: scripts.length, docs: "--from hexo" }]);
		}
		const hexoConfig = readUtf8(path.join(dir, "_config.yml")) ?? "";
		if (/^post_asset_folder:\s*true/m.test(hexoConfig)) plan.byHand.push(["_config.yml", "`post_asset_folder: true`: each post's folder of files beside it, copied with `passthrough` (`ssqch docs --from hexo`)", { code: "hexo-asset-folders", status: "site", docs: "--from hexo" }]);
		if (isDir(path.join(dir, "scaffolds"))) plan.byHand.push(["scaffolds", "scaffolds are ssqch's blueprints: `_blueprints/` and `ssqch new posts/pine.md`", { code: "hexo-scaffolds", status: "ssqch", docs: "blueprints" }]);
		const said = (pkg: string): [string, NonNullable<Todo["status"]>, string[] | undefined] => {
			if (/generator-sitemap/.test(pkg)) return ["`sitemapPlugin()` from \"ssqch/sitemap\"", "ssqch", ["plugin:ssqch/sitemap"]];
			if (/generator-feed/.test(pkg)) return ["`feedPlugin()` from \"ssqch/rss\"", "ssqch", ["plugin:ssqch/feed", "plugin:ssqch/rss"]];
			if (/renderer-(?:ejs|nunjucks|marked|markdown-it)/.test(pkg)) return ["ssqch renders it itself", "ssqch", undefined];
			if (/renderer-stylus/.test(pkg)) return ["Stylus runs as a `beforeBuild` command (`ssqch docs --from hexo`)", "site", undefined];
			if (/generator-archive/.test(pkg)) return ["an archive by year: pagination over `collections.posts`", "ssqch", undefined];
			if (/generator-(?:category|tag|index)/.test(pkg)) return ["a page per tag or category, by pagination", "ssqch", undefined];
			if (/^hexo-server$/.test(pkg)) return ["`ssqch serve`", "ssqch", undefined];
			if (/^hexo-(?:fs|util|log|i18n)$/.test(pkg)) return ["Hexo's own library: only the site's code uses it, and Node's `fs` (or the site's own code) does its part", "site", undefined];
			if (/clean-css|html-minifier|minify/.test(pkg)) return ["`minifyPlugin()` from \"ssqch/minify\" (`css: true` for CSS)", "ssqch", ["plugin:ssqch/minify"]];
			if (/uglify|terser/.test(pkg)) return ["JavaScript isn't minified by ssqch: terser in `afterBuild`", "site", undefined];
			if (/filter-nofollow/.test(pkg)) return ["a transform that adds `rel` to outside links", "site", undefined];
			if (/tag-embed/.test(pkg)) return ["its `{% youtube %}` and `{% vimeo %}` tags: see the tag plugins line", "site", undefined];
			return ["not in ssqch yet: port it as a plugin", "site", undefined];
		};
		for (const pkg of packagesLike(dir, /^hexo-|^hexo$/).filter((p) => p !== "hexo")) {
			const [say, status, defines] = said(pkg);
			plan.byHand.push(["package.json", `${pkg}: ${say}`, { code: "hexo-plugin", status, ...(defines ? { defines } : {}) }]);
		}
	} else if (id === "gatsby") {
		// The component-frameworks trailhead covers Gatsby: its React pages become templates, its
		// GraphQL queries collections and data, `createPages` pagination.
		const react = entries.filter((e) => /\.(?:jsx|tsx)$/.test(e.name) && !/\.(?:test|spec|stories)\.[jt]sx$/.test(e.name) && e.rel.startsWith("src/"));
		if (react.length) plan.byHand.push([react[0].rel, `${react.length} React ${react.length === 1 ? "component" : "components"} and pages: layouts and includes in ssqch's templates, and the interactive ones islands (\`reactPlugin()\` from "ssqch/react", or custom elements)`, { code: "gatsby-react", status: "site", files: react.length, docs: "--from gatsby" }]);
		const code = entries.filter((e) => /\.(?:[cm]?[jt]sx?)$/.test(e.name) && (e.rel.startsWith("src/") || /^gatsby-/.test(e.rel)));
		const queries = countIn(code, /\bgraphql`|useStaticQuery\(/g);
		if (queries.first) plan.byHand.push([queries.first, `GraphQL queries (${uses(queries.count, queries.files)}): the data they read is ssqch's collections (\`collections.posts\`), a page's front matter and data files`, { code: "gatsby-graphql", status: "site", count: queries.count, files: queries.files, docs: "collections" }]);
		const node = ["gatsby-node.js", "gatsby-node.ts", "gatsby-node.mjs"].find((f) => isFile(path.join(dir, f)));
		if (node && /createPages/.test(readUtf8(path.join(dir, node)) ?? "")) plan.byHand.push([node, "`createPages`: pages made from data become pagination (`pagination: { data: \"collections.posts\", size: 10 }`), and a page per tag pagination over `collections`", { code: "gatsby-create-pages", status: "ssqch", docs: "pagination" }]);
		if (isDir(path.join(dir, "static"))) plan.byHand.push(["static", "`static/` is copied as it is: `passthrough: [{ static: \"/\" }]`", { code: "gatsby-static", status: "option", option: "passthrough: [{ static: \"/\" }]" }]);
		listSyntax(plan, pages, [["`import` in MDX pages", /^import\s+.+\s+from\s+['"][^'"]+['"]/m, "`reactPlugin()` from \"ssqch/react\" reads them in a `.md` page; MDX's expressions need the site's `@mdx-js/mdx` as an engine (`ssqch docs --from gatsby`)", "gatsby-mdx-imports", "ssqch"]], true);
		const plugin = (pkg: string): [string, NonNullable<Todo["status"]>, string[] | undefined] => {
			if (/plugin-sitemap/.test(pkg)) return ["`sitemapPlugin()` from \"ssqch/sitemap\"", "ssqch", ["plugin:ssqch/sitemap"]];
			if (/plugin-feed/.test(pkg)) return ["`feedPlugin()` from \"ssqch/rss\"", "ssqch", ["plugin:ssqch/feed", "plugin:ssqch/rss"]];
			if (/plugin-(?:sharp|image)|transformer-sharp|remark-images/.test(pkg)) return ["`imagePlugin()` from \"ssqch/image\"", "ssqch", ["plugin:ssqch/image"]];
			if (/remark-prismjs/.test(pkg)) return ["`markdown: { highlight: { classes: \"prism\" } }`", "ssqch", undefined];
			if (/remark-katex/.test(pkg)) return ["`markdown: { math: true }`", "ssqch", undefined];
			if (/remark-autolink-headers/.test(pkg)) return ["heading ids are built in; the link inside each is a `heading` render hook", "ssqch", undefined];
			if (/remark-smartypants/.test(pkg)) return ["`markdown: { smartPunctuation: true }`", "ssqch", undefined];
			if (/^gatsby-link$|plugin-catch-links/.test(pkg)) return ["plain `<a>` links: ssqch's pages are whole pages", "ssqch", undefined];
			if (/remark-copy-linked-files/.test(pkg)) return ["files a page links to are copied with `passthrough`, or kept beside it in a bundle", "site", undefined];
			if (/remark-responsive-iframe/.test(pkg)) return ["a transform, or CSS (`aspect-ratio`) on the embeds", "site", undefined];
			if (/transformer-remark|source-filesystem|plugin-mdx/.test(pkg)) return ["ssqch reads the site's Markdown itself", "ssqch", undefined];
			if (/plugin-(?:react-helmet|manifest)/.test(pkg)) return ["what it writes in `<head>` (or the manifest file) goes in the layout, or a template", "site", undefined];
			if (/plugin-(?:sass|postcss)/.test(pkg)) return [/sass/.test(pkg) ? "`sassPlugin()` from \"ssqch/sass\"" : "PostCSS as a `beforeBuild` command", /sass/.test(pkg) ? "ssqch" : "site", /sass/.test(pkg) ? ["plugin:ssqch/sass"] : undefined];
			if (/plugin-offline/.test(pkg)) return ["a service worker of the site's own (Workbox's CLI in `afterBuild`)", "site", undefined];
			if (/plugin-(?:google-gtag|google-analytics|gtag)/.test(pkg)) return ["a script in the layout, for production only", "site", undefined];
			return ["not in ssqch yet: port it as a plugin", "site", undefined];
		};
		for (const pkg of packagesLike(dir, /^gatsby-/)) {
			const [say, status, defines] = plugin(pkg);
			plan.byHand.push(["package.json", `${pkg}: ${say}`, { code: "gatsby-plugin", status, ...(defines ? { defines } : {}) }]);
		}
	} else if (id === "next") {
		const configFile = ["next.config.js", "next.config.mjs", "next.config.ts"].find((f) => isFile(path.join(dir, f)));
		const config = configFile ? readUtf8(path.join(dir, configFile)) ?? "" : "";
		if (configFile && !/output\s*:\s*["']export["']/.test(config)) plan.byHand.push([configFile, "no `output: \"export\"`: only pages Next.js can export as files move; server routes, middleware and on-demand rendering stay a server's", { code: "next-export", status: "site", docs: "--from next" }]);
		const routes = entries.filter((e) => /^(?:src\/)?(?:app|pages)\//.test(e.rel) && /\.(?:jsx|tsx|js|ts|mdx)$/.test(e.name));
		if (routes.length) plan.byHand.push([routes[0].rel, `${routes.length} route ${routes.length === 1 ? "file" : "files"} (\`app/\` or \`pages/\`): each page becomes a template with a \`permalink\`, its layouts ssqch layouts, its interactive parts islands (\`reactPlugin()\` from "ssqch/react")`, { code: "next-routes", status: "site", files: routes.length, docs: "--from next" }]);
		const code = entries.filter((e) => /\.(?:[cm]?[jt]sx?)$/.test(e.name));
		listSyntax(plan, code, [
			["`getStaticProps` and `generateStaticParams`", /\b(?:getStaticProps|getStaticPaths|generateStaticParams)\b/, "a data file for the props, and pagination for the paths", "next-static-props", "site"],
			["`next/image` and `next/link`", /from\s+["']next\/(?:image|link)["']/, "`<img>` (with `imagePlugin()`) and `<a>`", "next-image-link", "site"],
		]);
		if (isDir(path.join(dir, "public"))) plan.byHand.push(["public", "`public/` is copied as it is: `passthrough: [{ public: \"/\" }]`", { code: "next-public", status: "option", option: "passthrough: [{ public: \"/\" }]" }]);
	}
	plan.byHand.push([".", `scout reads ${name} sites lightly (no draft yet): \`ssqch docs --from ${id}\` has ${name}'s words${TRAILHEADS[id] ? " and its trailhead" : ""}`, { code: `${id}-trailhead`, status: "ssqch", docs: `--from ${id}` }]);
	return plan;
}
