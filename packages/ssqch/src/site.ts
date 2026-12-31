import crypto from "node:crypto";
import v8 from "node:v8";
// The site model: everything up to the list of pages. Engines, global data, templates with
// their data (the cascade), pagination, computed data, permalinks and collections. It's what
// `build` renders, and what `ssqch trace` reports on.
//
// The cascade, lowest first: global data < layout front matter < directory data < template data
// file < front matter < `computed`.
import { progressed } from "./activity.ts";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import * as api from "./api.ts";
import type { Config, Dirs, Filter } from "./config.ts";
import { dirsOf, isLocaleTag } from "./config.ts";
import { builtBefore } from "./dirs.ts";
import { excerpt, headings } from "./content.ts";
import { bundledPath } from "./bundled.ts";
import { buildNav, loadMkdocs, mkdocsFilters, relativeUrl, sitePath } from "./mkdocs.ts";
import type { MkDocs, NavPage } from "./mkdocs.ts";
import { currentRendering, withPage } from "./rendering.ts";
import type { Data } from "./data.ts";
import { NOT_DATA, buildTime, decodeText, getPath, indentedLines, isPlainObject, loadDataFile, merge, normalizeTags, parseFrontMatter, readText, sameValue, setOwn, shownAsUtc, shownTime, sourceDateEpoch, STATIC_DATA_EXTENSIONS, toDate, dateAdvice } from "./data.ts";
import type { Diagnostic } from "./diagnostics.ts";
import { BuildError, Diagnostics, aliasUsed, bail, context, error as errorOf, messageOf, note, progress, warn, warning, warnedCount } from "./diagnostics.ts";
import { edgeEngine } from "./engines/edge.ts";
import { ejsEngine } from "./engines/ejs.ts";
import { Engines, plainEngine } from "./engines/engine.ts";
import type { EngineEnv, RenderContext } from "./engines/engine.ts";
import { handlebarsEngine } from "./engines/handlebars.ts";
import { liquidEngine } from "./engines/liquid.ts";
import { loadHookTemplates, markdownEngine } from "./engines/markdown.ts";
import type { HookTemplate, Markdown } from "./engines/markdown.ts";
import { nunjucksEngine } from "./engines/nunjucks.ts";
import * as equivalents from "./equivalents.ts";
import { builtinFilters } from "./filters.ts";
import { globSet, globToRegExp, isGlob } from "./glob.ts";
import { describeThrown, loadedFiles, settle } from "./modules.ts";
import { comparePaths, compareText, displayPath, inputPathOf, isDir, isFile, isInside, readFollowing, realPath, relative, shown, slashes, walkFiles } from "./paths.ts";
import { closest } from "./suggest.ts";
import { Profile } from "./profile.ts";
import type { DataOrigin, DataPath } from "./schema.ts";
import { checkDataSchemas, paginated } from "./schema.ts";
import { VERSION } from "./version.ts";
import * as voice from "./voice.ts";

export interface Layout {
	name: string;
	/** The file. */
	path: string;
	/** The engines it runs through: `.html` layouts get `htmlEngine` first, `.md` layouts `markdownEngine`, like pages. */
	engines: string[];
	body: string;
	data: Data;
}

export interface Tpl {
	/** The file, absolute. */
	input: string;
	/** Its path from the input folder (or its theme's), with `/`. */
	rel: string;
	body: string;
	/** Its data: the whole cascade but `computed`. */
	data: Data;
	engines: string[];
	/** Its layouts, innermost first. */
	layouts: Layout[];
	fileSlug: string;
	filePathStem: string;
	mtime: Date;
	/** The date at the start of the file name (`2024-06-01-post.md`). */
	fileDate: Date | undefined;
	/** `publishDate` and `expiryDate`: production builds have the page from the one to the other. */
	publishDate: Date | undefined;
	expiryDate: Date | undefined;
	/** `page.lastModified`, with the `lastModified` setting. */
	lastModified: Date | undefined;
	/** The file's line its body starts on (1 with no front matter), for a warning about the body. */
	bodyLine: number;
	/** `page.updated`, with `lastModified: "git"`: its last commit when an earlier one added it, or its file's time when it has changes that aren't committed. */
	updated: Date | undefined;
	/** When its file last changed in a commit, with `dateFallback: "git"`, for a page with no date of its own. */
	commitDate: Date | undefined;
	/** Whether git had a date for its file (with either setting): what `ssqch trace` says `page.lastModified` came from. */
	committed: boolean;
	/** Plain text with no front matter: copied as it is and kept out of collections. */
	plainCopy: boolean;
	/** The keys in the file's own front matter, for schemas' `unknown`. */
	frontKeys: string[];
	/** For `ssqch trace`: each level of the data cascade that set something, lowest first, by what to call it. Empty in a build. */
	layers: Array<[string, Data]>;
}

export interface Page {
	/** Its place in the list of pages. */
	index: number;
	tpl: Tpl;
	data: Data;
	url: string | null;
	/** The file it's written to, absolute. */
	output: string | null;
	date: Date;
	/** The date as collections order by it, in nanoseconds; `UNDATED` for a page whose date is its file's time. */
	when: bigint;
	inCollections: boolean;
	/** What collections hold for it (made once, when collections are first built). */
	item?: Data;
	/** Its own layout chain, when a computed `layout` that depends on the page chose it; otherwise it's its template's (`tpl.layouts`). */
	layouts?: Layout[];
}

const NO_TRANSLATIONS = Object.freeze([]);

/** The engines a file with extension `ext` runs through, unless its data says otherwise. */
export function enginesFor(config: Config, ext: string): string[] {
	const pre = ext === "md" || ext === "markdown" ? config.markdownEngine : ext === "html" ? config.htmlEngine : null;
	const own = ext === "markdown" ? "md" : ext;
	return pre === null ? [own] : [pre, own];
}

/** A template's format from its extension; a file named only `.html` has no stem, so its whole name is the extension. */
function templateExtension(file: string): string {
	const name = path.basename(file);
	const ext = path.extname(name);
	return (ext !== "" ? ext.slice(1) : name.startsWith(".") ? name.slice(1) : "").toLowerCase();
}

/** Template and directory data files (`hello.data.js`, `posts.data.json`) sit next to templates, but aren't templates themselves. */
const isDataFile = (name: string) => name.includes(".data.");

export class Timer {
	last = performance.now();
	timings: Array<[string, number]> = [];
	lap(label: string): void {
		// A phase done (setup, data, read, paginate) is progress, for `ssqch serve`'s limit.
		progressed();
		const now = performance.now();
		this.timings.push([label, now - this.last]);
		this.last = now;
	}
}

/** A file to copy, and where to. */
export type CopyJob = [from: string, to: string];

/** A template source excluded before pages were made. */
export interface SkippedPage {
	inputPath: string;
	reason: "draft" | "scheduled" | "expired" | "ignore" | "passthrough" | "template-formats";
	file?: string;
	line?: number;
	pattern?: string;
	format?: string;
	/** What held it back, and until (or since) when: `publishDate`, `expiryDate`, or `date` with `holdFutureDates`. */
	field?: "publishDate" | "expiryDate" | "date";
	at?: string;
}

type DraftSource = { file: string; kind: "front-matter" | "data" | "global" | "config" };

/** Locate a direct declaration only when that spot changes the parsed draft value. */
function draftLine({ file, kind }: DraftSource, text?: string): number | undefined {
	if (kind === "config") return undefined;
	const ext = path.extname(file).slice(1);
	if (kind !== "front-matter" && !STATIC_DATA_EXTENSIONS.includes(ext)) return undefined;
	try {
		const source = text ?? readText(file);
		if (kind === "global") {
			// _data/draft.* is itself the value, not a mapping containing a draft key.
			const scalar = /^(\s*)(?:true|True|TRUE)[\t ]*(?:#[^\r\n]*)?\s*$/.exec(source);
			return scalar ? scalar[1].split("\n").length : undefined;
		}
		const front = kind === "front-matter";
		const body = front ? parseFrontMatter(source).body : "";
		const data = source.slice(0, source.length - body.length);
		const declaration = /(?:^|[{,])[^\S\r\n]*(?:draft|"draft"|'draft')[^\S\r\n]*[:=][^\S\r\n]*(true|True|TRUE)\b/gm;
		let attempts = 0;
		for (const match of data.matchAll(declaration)) {
			// A data file can contain an entire collection of nested draft keys.
			if (++attempts > 8) break;
			const offset = match.index + match[0].length - match[1].length;
			const changed = data.slice(0, offset) + "false" + data.slice(offset + match[1].length);
			try {
				if (parseFrontMatter(front ? changed : `---${ext}\n${changed}\n---\n`).data.draft === false) return data.slice(0, offset).split("\n").length;
			} catch { /* An indirect or differently formatted declaration can lack a line. */ }
		}
	} catch { /* The file can change after it was loaded; a line is optional. */ }
	return undefined;
}

/** The line a file's front matter sets `key` on, when it's written plainly. */
function keyLine(src: string, key: string): number | undefined {
	const i = src.split("\n").findIndex((line) => new RegExp(`^\\s*["']?${key}["']?\\s*[:=]`).test(line));
	return i === -1 ? undefined : i + 1;
}

/** Track only the requested source, and prefer the project-relative spelling when both exist. */
class TraceSelection {
	private paths: Array<{ file: string; real: string }>;
	private names: Set<string>;
	private selected?: { file: string; rank: number; page: SkippedPage };

	constructor(root: string, input: string, target: string) {
		this.paths = [root, input].map((base) => {
			const file = path.resolve(base, target);
			return { file, real: realPath(file) };
		});
		this.names = new Set(this.paths.map(({ real }) => path.basename(real)));
	}

	rank(file: string, real?: string): number {
		const exact = this.paths.findIndex((candidate) => candidate.file === file);
		if (exact !== -1) return exact;
		if (!this.names.has(path.basename(file))) return -1;
		real ??= realPath(file);
		const resolved = this.paths.findIndex((candidate) => candidate.real === real);
		return resolved === -1 ? -1 : this.paths.length + resolved;
	}

	record(file: string, rank: number, page: SkippedPage): void {
		if (rank < 0) return;
		const old = this.selected;
		if (!old || rank < old.rank || (rank === old.rank && comparePaths(file, old.file) < 0)) this.selected = { file, rank, page };
	}

	/** Check just the named source under a pruned passthrough folder. */
	under(file: string, real: string): string[] {
		return this.paths.flatMap((candidate) => isInside(file, candidate.file) ? [candidate.file]
			: isInside(real, candidate.real) ? [path.join(file, path.relative(real, candidate.real))] : []);
	}

	get skipped(): SkippedPage | undefined { return this.selected?.page; }
}

/** A file's modification time, or the pinned build time when `SOURCE_DATE_EPOCH` is set. */
const fileTime = (mtime: Date): Date => (sourceDateEpoch() === undefined ? mtime : new Date(sourceDateEpoch()!));

/** The lists `lookupsNote` has said already: a rebuild while serving doesn't say them again. */
const saidLookups = new Set<string>();

/** Why a production build made at `now` leaves a page out, by its dates. An expired page stays expired, whatever its `publishDate` says. */
function heldBack(t: Pick<Tpl, "publishDate" | "expiryDate" | "fileDate" | "data">, config: Config, now: number): { reason: "scheduled" | "expired"; field: "publishDate" | "expiryDate" | "date"; at: Date } | undefined {
	if (t.expiryDate && t.expiryDate.getTime() <= now) return { reason: "expired", field: "expiryDate", at: t.expiryDate };
	if (t.publishDate) return t.publishDate.getTime() > now ? { reason: "scheduled", field: "publishDate", at: t.publishDate } : undefined;
	if (!config.holdFutureDates) return undefined;
	const at = toDate(givenDate(t.data)) ?? t.fileDate;
	return at && at.getTime() > now ? { reason: "scheduled", field: "date", at } : undefined;
}

/** A page's own `date`. Material for MkDocs' blog writes `date: { created, updated }`: the page's date is `created`, and `date.updated` stays in its data for a template that shows it. */
const givenDate = (data: Data): unknown => (isPlainObject(data.date) && data.date.created !== undefined ? data.date.created : data.date);

export class Site {
	config: Config;
	dirs: Dirs;
	markdown!: Markdown;
	engines = new Engines();
	themeIncludes: string[] = [];
	/** mkdocs.yml as MkDocs reads it, with `mkdocsTemplates`. */
	mkdocs: MkDocs | undefined;
	global: Data = {};
	/** The template files, in the order pages are made. */
	files: string[] = [];
	tpls: Tpl[] = [];
	pages: Page[] = [];
	themeCopies: CopyJob[] = [];
	/** Drafts a production build left out. */
	drafts = 0;
	/** Pages a production build left out until their `publishDate`, and ones past their `expiryDate`. */
	scheduled = 0;
	expired = 0;
	/** When a page is next published or expires, and which the first to be published is: the time to build again. */
	nextPublish: Date | undefined;
	nextChange: Date | undefined;
	/** The layouts the pages use, by name. */
	layouts = new Map<string, Layout>();
	collections: Data = {};
	/** Every file seen while looking for templates, so a data file next to a template is found without asking the disk. */
	private seen = new Set<string>();
	/** Every data file this build read (global, a theme's, directory data, a template's own), for `keptTemplates`. */
	private dataFilesRead = new Set<string>();
	/** While serving (`incremental`), what a template's data came from besides its own file, when it can be reused at all: `undefined` when it can't. */
	private shared: string | undefined;
	/**
	 * Templates made again this build whose data is what it was (the same front matter, shared
	 * inputs, layouts and commit date): only their bodies changed. For `incremental`.
	 */
	bodyOnly = new Set<string>();
	/**
	 * Templates made again this build from the same shared inputs and commit date whose front
	 * matter (or the file time their date is) changed: their own data did. For `incremental`.
	 */
	ownData = new Set<string>();
	/** Templates whose only change was their file's time, which is their date (no `date` of their own). */
	timeOnly = new Set<string>();
	/** Whether the shared inputs (the data files, the data's values) are what the last build had: when they aren't, every page's data may differ. */
	sameShared = false;
	/** Templates taken as the last build made them: a change named for one changed nothing (Windows can name a file before a delete is done, or with the folder it's in). */
	unchanged = new Set<string>();
	/** Templates new since the last build, and templates it had that this one doesn't (`lastPages`). */
	added = new Set<string>();
	gone = new Set<string>();
	/** Each layout's `fileMark`, asked once a build: 10,000 kept templates share a few layouts. */
	private layoutMarks = new Map<string, string>();
	private layoutMark(file: string): string {
		let mark = this.layoutMarks.get(file);
		if (mark === undefined) this.layoutMarks.set(file, mark = fileMark(file));
		return mark;
	}
	/** Why templates aren't kept this build, when they aren't: for the serve timeline. */
	notKept = "";
	get keepingTemplates(): boolean { return this.shared !== undefined; }
	private notKeeping(why: string): undefined {
		this.notKept = why;
		return undefined;
	}
	/** PascalCase tags the pages have with no template in `_includes/components/`, with the pages each is on. */
	unknownComponents = new Map<string, Set<string>>();
	/** Front matter dates that aren't dates, said with the schemas' errors (`checkPages`), so a page's other mistakes are said with them. */
	badDates: Diagnostic[] = [];
	private keepLayers: boolean;
	private traceTarget?: string;
	private traceSelection?: TraceSelection;
	private draftDirectories?: Map<string, string>;
	private globalDraft?: DraftSource;
	get skippedPage(): SkippedPage | undefined { return this.traceSelection?.skipped; }
	/**
	 * While serving: who reads a page's date, by the page's key. The renderer sets it while pages
	 * render (a page that shows another's date renders when that date moves); before then a read
	 * goes in `earlyDateReads` (a collection function or computed data that sorts by dates or copies
	 * them, whose readers can't be told); after, nothing is noted (generators run every build).
	 */
	dateRead: ((key: string) => void) | undefined;
	/** A changed page whose moved file-time date was read before the pages rendered (`undatedNote` in build.ts). */
	undatedFallback: string | undefined;
	earlyDateReads = new Set<string>();
	/** `obj`'s `keys` as getters that note the read of the page's dates. */
	private watchDates(obj: Data, key: string, keys: string[]): void {
		for (const name of keys) {
			if (!(name in obj)) continue;
			const value = obj[name];
			Object.defineProperty(obj, name, {
				enumerable: true,
				configurable: true,
				get: () => {
					if (this.dateRead) this.dateRead(key);
					else this.earlyDateReads.add(key);
					return value;
				},
				set: (next) => Object.defineProperty(obj, name, { value: next, enumerable: true, writable: true, configurable: true }),
			});
		}
	}
	/** Set by the build: a page's rendered body, on demand (for `templateContent`). */
	contentOf: (page: Page) => string | undefined = () => undefined;

	/** What `ssqch build --profile` reports, and the `slow-call` warnings (src/profile.ts). */
	profile: Profile;
	private locales?: Map<string, string>;

	constructor(config: Config, keepLayers = false, traceTarget?: string) {
		this.config = config;
		this.dirs = dirsOf(config);
		this.keepLayers = keepLayers;
		this.traceTarget = traceTarget;
		this.profile = new Profile(config.profile);
		this.locales = config.locales && new Map(config.locales.map((lang) => [lang.toLowerCase(), lang]));
	}

	/** A data file's value, timed with `--profile`. One that fetches can take a while on purpose, so it's no `slow-call`. */
	private ignoreGlobs: ((rel: string) => boolean) | undefined;
	/**
	 * Whether `ignore` lists a data file beside the templates. Data is read by its name
	 * (`api/api.data.ts` is `api/`'s), so another generator's file with that name (VitePress's
	 * loaders) would be imported as data: `ignore: ["**\/*.data.ts"]` keeps it out.
	 */
	private ignoredData(file: string): boolean {
		this.ignoreGlobs ??= globSet("ignore", this.config.ignore);
		return this.ignoreGlobs(relative(this.dirs.input, file));
	}

	/** A data file's error, saying why ssqch read it: a file is data by its name, which another generator's file can have too. */
	private async loadNamedData(file: string, why: string): Promise<unknown> {
		try {
			return await this.loadData(file);
		} catch (e) {
			const items = e instanceof Diagnostics || e instanceof BuildError ? e.items : undefined;
			throw new BuildError(`${messageOf(e)}. ssqch read ${shown(this.dirs.root, file)} as ${why}, by its name: if it isn't ssqch data (a VitePress loader is named this way too), list it in \`ignore\``, items);
		}
	}

	private loadData(file: string): ReturnType<typeof loadDataFile> {
		this.dataFilesRead.add(file);
		const load = () => loadDataFile(file, this.config.dataExtensions, this.display(file));
		return this.profile.detailed ? this.profile.time("data", shown(this.dirs.root, file), false, load) : load();
	}

	private seenLower: Set<string> | undefined;
	/** Why git gave no dates at all (`gitDates`), and the files it left out for changes not committed: for `ssqch trace`. */
	private gitNote: string | undefined;
	private gitChanged = new Set<string>();
	/** The folders git gave no dates for, by their real paths, and why (not a repository, no commits). */
	private gitLost = new Map<string, string>();
	/** Each folder's real path, once a build: a page's real path is its folder's and its own name. */
	private realDirs = new Map<string, string>();

	/** A page's file by its real path, as git names it: through its folder's, resolved once for all the files in it. */
	private realFile(file: string): string {
		const dir = path.dirname(file);
		let real = this.realDirs.get(dir);
		if (real === undefined) { real = realPath(dir); this.realDirs.set(dir, real); }
		return path.join(real, path.basename(file));
	}
	/** The files git has more than one commit for: their last commit changed them after they were added, which `page.updated` takes as an update. */
	private gitRevised = new Set<string>();
	private caseBlind: boolean | undefined;

	/**
	 * Whether a file next to a template is there, from what the walk saw (a page's own data file
	 * is looked for seven ways, for every page: asking the disk each time is most of a second on
	 * a big site). On a disk that doesn't tell `page.json` from `Page.json`, neither does this.
	 */
	private sawFile(file: string): boolean {
		if (this.seen.has(file)) return true;
		if (this.caseBlind === undefined) {
			// The input folder under another spelling is the same folder only on such a disk.
			const { input } = this.dirs;
			const other = input === input.toUpperCase() ? input.toLowerCase() : input.toUpperCase();
			this.caseBlind = other !== input && isDir(other);
		}
		if (!this.caseBlind) return false;
		this.seenLower ??= new Set([...this.seen].map((f) => f.toLowerCase()));
		return this.seenLower.has(file.toLowerCase());
	}

	/** From the project root with `./` in front: how templates and logs name a file. */
	display(file: string): string {
		return inputPathOf(this.dirs.root, this.dirs.input, file);
	}

	/** The folder `file` is a page of: the theme it's in, or the input folder. */
	rootOf(file: string): string {
		return this.config.themes.find((theme) => isInside(theme, file)) ?? this.dirs.input;
	}

	// ---- records a page names ------------------------------------------------------------------

	/** Global data that's a list of records, by name, and how many pages gave a list of ids under the same name. */
	private lookups = new Map<string, number>();

	private countLookups(own: Data): void {
		for (const [key, count] of this.lookups) {
			const ids = own[key];
			if (Array.isArray(ids) && ids.length > 0 && ids.every((id) => typeof id === "string" || typeof id === "number")) this.lookups.set(key, count + 1);
		}
	}

	/**
	 * `_data/authors.yml` with a list of people, and a post's `authors: [ada]`: the cascade joins the
	 * two, so the post has everyone and "ada" (a new magazine's; Docusaurus's own names are that
	 * pair). A note and not a warning, since a list of both is right for some (`scripts`).
	 */
	private lookupsNote(): void {
		if (this.config.quiet || this.keepLayers) return;
		for (const [key, pages] of this.lookups) {
			if (!pages || saidLookups.has(`${this.dirs.root}\0${key}`)) continue;
			saidLookups.add(`${this.dirs.root}\0${key}`);
			const all = this.global[key].length;
			note("joined-list", `\`${key}\` on ${pages} ${pages === 1 ? "page" : "pages"} is joined to the site's own \`${key}\` list, so ${pages === 1 ? "it has" : "each has"} ${all === 1 ? "that list's one record" : `all ${all} records in that list`} too. To look records up by what a page names, give the site's list another name (\`_data/people.yml\` for \`authors\`)`);
		}
	}

	// ---- engines and global data ---------------------------------------------------------------

	async prepare(timer: Timer): Promise<void> {
		const { config, dirs } = this;
		this.markdown = markdownEngine(config.markdown, dirs.root, dirs.input);
		// The `ssqch` module's `markdown()` has the site's options and no render hooks.
		Object.assign(api.site, { root: dirs.root, input: dirs.input, base: config.base, markdown: (text: string, inline: boolean) => this.markdown.plain(text, inline) });
		const globals = builtinFilters(this.markdown, config);
		// Other generators' filters that are aliases here: `url` and `relative_url` give the URL
		// back (the build adds `base` itself), and `markdownify` is `markdown`. A config filter with
		// the same name replaces one. An alias calls ssqch's name as the site has it, looked up when
		// it's called: a site with its own `markdown` (its markdown-it, with `engines: { md }`) gets
		// that from `markdownify` too.
		const pipeFilters = new Map<string, Filter>();
		for (const row of equivalents.TABLE) {
			if (row.kind !== "filter" || !row.alias || config.filters.has(row.word)) continue;
			// A plugin's function (`rssDate` is rssPlugin()'s `dateToRfc3339`): the plugin has the alias.
			if (row.ssqch !== "base" && !globals.has(row.ssqch)) continue;
			// `url` on a page with `permalink: false` (its url is `false`) printed `/false` in a11y's
			// sitemap: it prints nothing, and says so once.
			const takesUrl = row.ssqch === "base";
			let warned = false;
			pipeFilters.set(row.word, (...args: unknown[]) => {
				aliasUsed(row);
				if (takesUrl && args[0] === false) {
					if (!warned) {
						warned = true;
						warn(warning("template", `\`${row.word}\` got false, the url of a page with \`permalink: false\`, and printed nothing instead of "false". Leave such pages out first: \`{% if p.url %}\``));
					}
					return "";
				}
				const target = globals.get(row.ssqch);
				// Eleventy's `url` normalized the path it was given: `""` (and nothing) is `.`, and
				// `/a//b/../c/` is `/a/c/` (a11yproject.com's menus). A full URL stays as it is; the base is
				// ssqch's to add.
				if (row.word === "url" && (args[0] === undefined || args[0] === null || typeof args[0] === "string")) {
					const given = (args[0] ?? "") as string;
					if (given === "") args = [".", ...args.slice(1)];
					else if (given.startsWith("/") && !given.startsWith("//")) args = [path.posix.normalize(given), ...args.slice(1)];
				}
				// `collection | getNextCollectionItem(page)`: the page's neighbour in the list, or nothing.
				if (row.ssqch === "navPager") {
					// Without an argument Eleventy uses the page rendering this layout.
					const page = args.length === 1 ? currentRendering()?.data.page : args[1];
					const url = page !== null && typeof page === "object" && typeof (page as { url?: unknown }).url === "string" ? (page as { url: string }).url : "";
					const pager = target ? (target(args[0], url) as { previous: unknown; next: unknown }) : { previous: null, next: null };
					return (row.word === "getNextCollectionItem" ? pager.next : pager.previous) ?? undefined;
				}
				return target ? target(...args) : args[0];
			});
		}
		for (const [name, fn] of config.filters) globals.set(name, fn);
		// Timed for the profile: every filter with `--profile`, the site's own for `slow-call`.
		for (const [name, fn] of globals) {
			const own = config.siteFilters.has(name);
			if (this.profile.times(own)) globals.set(name, this.profile.wrap("filters", name, fn, own, config.definedIn.get(`filters.${name}`)));
		}
		this.themeIncludes = config.themes.map((theme) => path.join(theme, "_includes"));
		// MkDocs' context and filters for its theme's templates (src/mkdocs.ts). A filter of the
		// site's own with the same name wins.
		if (config.mkdocsTemplates !== null) {
			this.mkdocs = loadMkdocs(dirs.root, config.mkdocsTemplates, [dirs.includes, ...this.themeIncludes]);
			for (const [name, fn] of Object.entries(mkdocsFilters(this.mkdocs))) if (!config.filters.has(name)) globals.set(name, withPage(fn));
		}
		const env: EngineEnv = { config, dirs, includeDirs: [dirs.includes, ...this.themeIncludes], globals, pipeFilters, strict: config.strict };
		const byName = this.engines.byName;
		byName.set("md", this.markdown);
		byName.set("html", plainEngine);
		byName.set("txt", plainEngine);
		byName.set("edge", edgeEngine(env));
		byName.set("njk", nunjucksEngine(env, "njk"));
		const jinja = nunjucksEngine(env, "jinja");
		for (const name of ["jinja", "j2"]) byName.set(name, jinja);
		byName.set("liquid", liquidEngine(env));
		// Mustache templates render as Handlebars, which reads Mustache's tags, as in 0.7.
		const hbs = handlebarsEngine(env);
		for (const name of ["hbs", "handlebars", "mustache"]) byName.set(name, hbs);
		byName.set("ejs", ejsEngine(env));
		// A site's engine with `cache: true` keeps what this build renders, and forgets what the
		// build before rendered and this one doesn't.
		for (const cache of config.engineCaches) cache.startBuild();
		// A site's engine named `md` takes the place of ssqch's Markdown, set just above, for `.md`
		// files and `md` in a `render` chain. The `markdown` filter stays ssqch's.
		for (const [name, fn] of config.engines) {
			byName.set(name, {
				render: (source, data, ctx) => {
					try {
						// What's being rendered, and its file as `page.inputPath` names it (`./src/posts/pine.md`).
						const out = fn(source, data, ctx.name, { kind: ctx.kind ?? "body", path: this.display(ctx.inputPath) });
						return typeof out === "string" ? out : out.catch((e) => { throw new BuildError(describeThrown(e, dirs.root)); });
					} catch (e) {
						throw new BuildError(describeThrown(e, dirs.root));
					}
				},
			});
		}
		// With `--profile`, each engine's renders are timed, under the name a page's chain uses
		// (`jinja`, `j2`). The time includes the filters the template calls.
		if (this.profile.detailed) {
			for (const [name, engine] of byName) {
				const timed = Object.create(engine);
				timed.render = (source: string, data: Data, ctx: RenderContext) => this.profile.time("engines", name, false, () => engine.render(source, data, ctx));
				byName.set(name, timed);
			}
		}
		for (const format of config.templateFormats) {
			// The option as the site's config spells it: TOML's name in a `.toml`, the JavaScript one otherwise.
			try { this.engines.get(format); } catch (e) { throw context(e, config.file?.endsWith(".toml") ? "check `template_formats`" : "check `templateFormats`"); }
		}
		// Markdown's render hooks and containers: a theme's, then the site's own on top of them.
		const hooks = new Map<string, HookTemplate>();
		const chain = (ext: string) => enginesFor(config, ext);
		for (const dir of [...this.themeIncludes].reverse()) for (const [name, t] of loadHookTemplates(dir, "_includes (theme)", this.engines, chain)) hooks.set(name, t);
		for (const [name, t] of loadHookTemplates(dirs.includes, slashes(config.includes), this.engines, chain)) hooks.set(name, t);
		this.markdown.useHooks(hooks, this.engines);
		timer.lap("setup");

		// ---- global data
		if (this.traceTarget !== undefined) {
			this.traceSelection = new TraceSelection(dirs.root, dirs.input, this.traceTarget);
			if (config.env === "production") this.draftDirectories = new Map();
		}
		const skipped: string[] = [];
		const dataSchemas = config.schemas.filter((schema) => schema.data !== undefined);
		const siteFiles: GlobalDataFiles | undefined = dataSchemas.length ? new Map() : undefined;
		const siteSources = this.draftDirectories && new Map<string, string>();
		const siteData = await this.loadGlobalData(dirs.data, skipped, "", siteSources, siteFiles);
		// Themes' `_data` first (the one on top last), then the site's over it.
		let global: Data = {};
		let dataOrigin: DataOrigin = (parts) => ({ path: parts });
		for (const theme of [...config.themes].reverse()) {
			const files: GlobalDataFiles | undefined = siteFiles && new Map();
			const sources = this.draftDirectories && new Map<string, string>();
			const data = await this.loadGlobalData(path.join(theme, "_data"), [], "", sources, files);
			const draft = sources?.get("draft");
			if (draft !== undefined) this.globalDraft = { file: draft, kind: "global" };
			if (files) dataOrigin = mergeDataOrigin(global, data, config.deepMerge, dataOrigin, fileDataOrigin(files));
			global = merge(global, data, config.deepMerge);
		}
		if (siteFiles) dataOrigin = mergeDataOrigin(global, siteData, config.deepMerge, dataOrigin, fileDataOrigin(siteFiles));
		global = merge(global, siteData, config.deepMerge);
		const siteDraft = siteSources?.get("draft");
		if (siteDraft !== undefined) this.globalDraft = { file: siteDraft, kind: "global" };
		const provided = await Promise.all(config.globalData.map(async ({ name, value, fn }) => {
			if (!fn) return [name, value] as const;
			try {
				return [name, await settle(this.profile.detailed ? this.profile.time("data", `data.${name}`, false, fn) : fn(), `data.${name}`)] as const;
			} catch (e) {
				const items = e instanceof BuildError || e instanceof Diagnostics ? e.items : undefined;
				throw new BuildError(`global data \`${name}\` failed: data.${name}: ${describeThrown(e, dirs.root)}`, items);
			}
		}));
		for (const [name, value] of provided) {
			if (name === "draft" || name === "computed" || name === "eleventyComputed") this.checkDraftData({ [name]: value }, config.file ?? undefined, "data", config.definedIn.get(`data.${name}`));
			if (this.draftDirectories && name === "draft") {
				const where = config.definedIn.get("data.draft");
				this.globalDraft = config.file && where === path.basename(config.file) ? { file: config.file, kind: "config" } : undefined;
			}
			global[name] = value;
		}
		const dataAliases = siteFiles ? new Map(FRONT_MATTER_ALIASES.filter((row) => Object.hasOwn(global, row.word)).map((row) => [row.ssqch, row.word])) : undefined;
		try { aliasDataKeys(global); } catch (e) { throw context(e, "in global data"); }
		for (const file of skipped) {
			const stem = (file.split("/").pop() ?? file).split(".")[0];
			if (!(stem in global) && !config.quiet) {
				warn(warning("data", `skipped _data/${file} (no loader for that format; provide \`${stem}\` in the config's \`data\`)`, { file: this.display(path.join(dirs.data, file)) }));
			}
		}
		// `page` is ssqch's (url, inputPath, date and headings), set on every page after the cascade,
		// so a global `page` never reaches one: said, as a computed `page` is refused (hexo.io's move
		// gave Hexo's theme a `page` this way, and nothing said it didn't take).
		if (Object.hasOwn(global, "page") && !config.quiet) warn(warning("data", "global data `page` isn't used, because `page` is ssqch's: its url, inputPath, date and headings. Give the value another name (`data: { meta: ... }`, or `_data/meta.json`)"));
		global.ssqch = { version: VERSION, generator: `SiteSquatch v${VERSION}`, env: config.env, serving: config.serving, base: config.base };
		this.global = global;
		if (dataSchemas.length) {
			const providedData = new Map(provided);
			await checkDataSchemas(dataSchemas, global, dirs, config.verbose, (parts) => {
				if (parts[0] === "ssqch") return { path: parts.slice(1) };
				const key = String(parts[0]);
				const spelling = dataAliases?.get(key) ?? key;
				if (providedData.has(spelling)) return { file: config.file ?? undefined, path: parts.slice(1), value: providedData.get(spelling) };
				const origin = dataOrigin(spelling === key ? parts : [spelling, ...parts.slice(1)]);
				return origin.file === undefined ? { file: config.file ?? undefined, path: ["data", ...parts] } : origin;
			});
		}
		timer.lap("data");

		// ---- templates
		this.files = this.discover();
		// Pages and files from themes that the site doesn't have itself.
		const [themePages, themeCopies] = this.themeFiles();
		this.files.push(...themePages);
		this.themeCopies = themeCopies;
		const commitDates = config.lastModified === "git" || config.dateFallback === "git" ? this.gitDates(config.lastModified === "git" ? "lastModified" : "dateFallback") : new Map<string, Date>();
		const dirData = await this.loadDirectoryData();
		this.shared = this.sharedInputs(dirData);
		const sources = await readAll(this.files, config.serving ? new Set((config.changed ?? []).map(realPath)) : undefined);
		this.lookups = new Map(Object.keys(this.global).filter((key) => key !== "tags" && Array.isArray(this.global[key]) && this.global[key].length > 0 && this.global[key].every(isPlainObject)).map((key) => [key, 0]));
		const tpls = await collectErrors(this.files.map((file, i) => () => this.loadTemplate(file, sources[i], dirData, commitDates)));
		this.lookupsNote();
		// Drafts (`draft: true`), and pages before their `publishDate` or past their `expiryDate`,
		// are built in development only. One time for the whole build, so no page is on both sides of it.
		const now = buildTime().getTime();
		const sooner = (a: Date | undefined, b: Date) => (a === undefined || b < a ? b : a);
		this.tpls = config.env !== "production" ? tpls : tpls.filter((t) => {
			if (t.data.draft === true) {
				this.drafts++;
				if (config.verbose) progress(`[ssqch] Skipping draft ${t.rel}`);
				return false;
			}
			const held = heldBack(t, config, now);
			const publish = held?.reason === "scheduled" ? held.at : undefined;
			if (publish) this.nextPublish = sooner(this.nextPublish, publish);
			if (held?.reason !== "expired") for (const at of [publish, t.expiryDate]) if (at && at.getTime() > now) this.nextChange = sooner(this.nextChange, at);
			if (!held) return true;
			this[held.reason]++;
			if (config.verbose) progress(`[ssqch] Skipping ${t.rel}, ${held.reason === "scheduled" ? `scheduled for ${shownTime(held.at)}` : `expired ${shownTime(held.at)}`}`);
			return false;
		});
		// Pages added and gone since the last build from the same shared inputs, for
		// `incremental`: an added one only when its data is all its own (kept, as `loadTemplate`
		// keeps one: no data file of its own, no warning).
		this.sameShared = this.shared !== undefined && lastPages?.shared === this.shared;
		if (this.shared !== undefined && lastPages?.shared === this.shared) {
			const now = new Set(this.files);
			for (const file of this.files) if (!lastPages.files.has(file) && keptTemplates.has(file)) this.added.add(file);
			for (const file of lastPages.files) if (!now.has(file)) this.gone.add(file);
		}
		lastPages = this.shared === undefined ? undefined : { shared: this.shared, files: new Set(this.files) };
		timer.lap("read");

		// ---- pagination, computed data and permalinks
		const overCollections = (t: Tpl) => typeof t.data.pagination?.data === "string" && t.data.pagination.data.startsWith("collections");
		// A page whose `computed` reads `collections` waits for them too, and sees them as they are
		// without the pages that wait (the waiting pages' own computed values can change what's in
		// a collection). Expanded with the rest, it read `collections` as undefined, and a list
		// built from it came out empty, without a word (found in a migration).
		const waits = (t: Tpl) => overCollections(t) || readsCollections(t.data.computed);
		const immediate = this.tpls.filter((t) => !waits(t));
		const deferred = this.tpls.filter(waits);
		const add = (pages: Page[][]) => { for (const page of pages.flat()) { page.index = this.pages.length; this.pages.push(page); } };
		add(await collectErrors(immediate.map((t) => () => this.expand(t, undefined))));
		if (deferred.length) {
			await this.buildCollections();
			const shallow = this.collections;
			add(await collectErrors(deferred.map((t) => () => this.expand(t, shallow))));
		}
		this.checkConflicts();
		if (config.locales) this.groupTranslations(config.locales);
		this.checkDoubleSlashes();
	}

	private groupTranslations(locales: string[]): void {
		const groups = new Map<string, Map<string, { page: Page; url: string }>>();
		const report = (page: Page, field: string, problem: string, level: "error" | "warning") => {
			const file = this.display(page.tpl.input);
			const message = `${file}${paginated(page.data)}: ${problem}`;
			const at = isPlainObject(page.tpl.data.computed) && Object.hasOwn(page.tpl.data.computed, field) ? `computed.${field}` : undefined;
			const location = { file, field, at };
			if (level === "warning") warn(warning("translation", message, location));
			else throw new BuildError(message, [errorOf("translation", message, location)]);
		};
		for (const page of this.pages) {
			if (page.data.draft === true || page.url === null || !page.output?.endsWith(".html") || !Object.hasOwn(page.data, "translationKey")) continue;
			const { translationKey: key } = page.data;
			if (typeof key !== "string" || key.trim() === "") report(page, "translationKey", `\`translationKey\` must be a nonempty string, got ${show(key)}. Give every translation of this page the same key`, "error");
			const lang: string | undefined = page.data.page.lang;
			if (lang === undefined) {
				const given = Object.hasOwn(page.data, "lang");
				const fix = given ? "remove it and use a folder named for the language" : "put the page in a folder named for its language";
				report(page, given ? "lang" : "translationKey", `\`translationKey\` ${show(key)} needs a configured language${given ? ` (got \`lang\` ${show(page.data.lang)})` : ""}. Set \`lang\` to one of ${locales.join(", ")} or ${fix}`, "error");
				continue;
			}
			let group = groups.get(key);
			if (!group) groups.set(key, group = new Map());
			const earlier = group.get(lang);
			if (earlier) {
				const other = `${this.display(earlier.page.tpl.input)}${paginated(earlier.page.data)}`;
				report(page, "translationKey", `duplicate \`translationKey\` ${show(key)} for language ${show(lang)}: ${other} (${earlier.url}) already uses it. Give each page in this language a different key`, "error");
			}
			group.set(lang, { page, url: page.url });
		}
		for (const [key, group] of groups) {
			// The page, its collection item and the sitemap share the same group.
			const translations = Object.freeze(locales.flatMap((lang) => {
				const member = group.get(lang);
				return member ? [Object.freeze({ lang, url: member.url })] : [];
			}));
			for (const { page } of group.values()) page.data.page.translations = translations;
			const missing = locales.filter((lang) => !group.has(lang));
			if (missing.length) {
				const [{ page }] = group.values();
				report(page, "translationKey", `\`translationKey\` ${show(key)} is missing translations for ${missing.join(", ")}`, "warning");
			}
		}
	}

	/**
	 * A URL with `//` in it is almost always a permalink that puts a `/` before a value that starts
	 * with one (`/{{ page.filePathStem }}/`): the files land where they should, so nothing fails,
	 * but every link to the page is wrong (opensource.guide's `//ar/metrics/`). Said once a build.
	 */
	private checkDoubleSlashes(): void {
		const found = this.pages.filter((p) => p.url !== null && p.url.includes("//"));
		if (!found.length) return;
		const shown = found.slice(0, 3).map((p) => `${p.url} (${this.display(p.tpl.input)})`).join(", ");
		warn(warning("template", `${found.length === 1 ? "1 page has" : `${found.length} pages have`} \`//\` in ${found.length === 1 ? "its URL" : "their URLs"}: ${shown}${found.length > 3 ? ", ..." : ""}. Its permalink puts a \`/\` before a value that starts with one (\`page.filePathStem\` does): take one out`, found.length === 1 ? { file: this.display(found[0].tpl.input) } : {}));
	}

	/**
	 * Reads every data file in a global data folder. Subfolders become nested objects. Files in
	 * a format nothing reads are added to `skipped`.
	 */
	private async loadGlobalData(dir: string, skipped: string[], prefix: string, files?: Map<string, string>, sources?: GlobalDataFiles, parts?: string[]): Promise<Data> {
		const data: Data = {};
		if (!isDir(dir)) return data;
		for (const name of fs.readdirSync(dir).sort(comparePaths)) {
			if (name.startsWith(".")) continue;
			const file = path.join(dir, name);
			const directory = isDir(file);
			const key = directory ? name : name.slice(0, name.length - path.extname(name).length);
			const publicationKey = prefix === "" && (key === "draft" || key === "computed" || key === "eleventyComputed");
			const nested = publicationKey && directory ? new Map<string, string>() : undefined;
			const sourcePath = sources && [...(parts ?? []), key];
			// A file or folder named `__proto__` is a key like any other (setOwn).
			const value = directory ? await this.loadGlobalData(file, skipped, `${prefix}${name}/`, nested, sources, sourcePath) : await this.loadData(file);
			if (value === NOT_DATA) {
				skipped.push(`${prefix}${name}`);
				continue;
			}
			files?.set(key, file);
			if (!directory && sourcePath) sources?.set(JSON.stringify(sourcePath), { file, value });
			if (publicationKey) this.checkDraftData({ [key]: value }, nested?.get("draft") ?? file, "data");
			setOwn(data, key, value);
		}
		return data;
	}

	// ---- discover ------------------------------------------------------------------------------

	private formats(): Set<string> {
		const formats = new Set(this.config.templateFormats.map((f) => f.toLowerCase()));
		if (formats.has("md")) formats.add("markdown");
		return formats;
	}

	/** The template languages the site has engines for, rendered or not. */
	private engineLanguages(): Set<string> {
		return new Set([...this.engines.byName.keys()].filter((name) => !["md", "html", "txt"].includes(name)).map((name) => name.toLowerCase()));
	}

	/**
	 * Every template language the site has, listed in `templateFormats` or not, Markdown
	 * included. A file in one isn't copied as it is (from a theme or a page bundle) when it isn't
	 * rendered: its front matter may be a draft.
	 */
	templateLanguages(): Set<string> {
		return new Set([...this.config.templateFormats.map((f) => f.toLowerCase()), ...this.engineLanguages(), "markdown", "md"]);
	}

	private discover(): string[] {
		const { config, dirs } = this;
		const formats = this.formats();
		const ignore = globSet("ignore", config.ignore);
		const copyGlobs = config.passthrough.map((p) => p.from).filter(isGlob);
		const passthroughGlobs = globSet("passthrough", copyGlobs);
		// `_blueprints` holds the pages `ssqch new` starts from, which aren't pages of the site.
		// A theme folder inside the input folder is a theme, not pages of the site's own.
		// The config's own output, when `--output` names another folder. (One that is the input folder
		// can't be left out: that config only builds with `--output`.)
		const configured = config.configuredOutput === undefined ? undefined : path.resolve(dirs.root, config.configuredOutput);
		// What `--output` wrote before, file by file: the folder may have pages of the site's own by now.
		const earlier = builtBefore(config);
		const leftOut = new Map<string, number>();
		const reserved = [dirs.includes, dirs.layouts, dirs.data, dirs.output, path.join(dirs.input, "_blueprints"), ...(configured === undefined || configured === dirs.input ? [] : [configured]), ...config.themes].map(realPath);
		const copyPaths = config.passthrough.map((p) => realPath(path.resolve(dirs.root, p.from)));
		const skipDirs = new Set([...reserved, ...copyPaths]);
		// Files in a template language the site has but doesn't render, by extension: usually a
		// missing `templateFormats` entry.
		const engines = this.engineLanguages();
		const unrendered = new Map<string, string[]>();
		const files: string[] = [];
		const trace = this.traceSelection;
		const traceLiteralCopy = trace && ((file: string, real: string, directory: boolean) => {
			if (reserved.includes(real)) return;
			const index = copyPaths.findIndex((copyPath, i) => copyPath === real && !isGlob(config.passthrough[i].from));
			if (index < 0) return;
			for (const candidate of trace.under(file, real)) {
				if (!directory && candidate !== file) continue;
				const ext = path.extname(candidate).slice(1).toLowerCase();
				if ((!formats.has(ext) && !engines.has(ext) && !this.traceKnownFormat(ext)) || isDataFile(path.basename(candidate)) || candidate === config.file || loadedFiles.has(candidate) || !fs.existsSync(candidate) || !isFile(candidate)) continue;
				trace.record(candidate, trace.rank(candidate), { inputPath: relative(dirs.root, candidate), reason: "passthrough", pattern: config.passthrough[index].from });
			}
		});
		// Links are followed: a linked folder's pages are pages under the link's name too. A link
		// that leads back up to a folder it's inside, or to nothing, is an error.
		const lost = (problem: { path: string; loop?: string }): never => bail(problem.loop !== undefined ? `File system loop found: ${problem.path} points to an ancestor ${problem.loop}` : `IO error for operation on ${problem.path}: No such file or directory (os error 2)`);
		const walk = (dir: string, above: string[]) => {
			for (const entry of readFollowing(dir, above, lost)) {
				const { name, path: file } = entry;
				if (name.startsWith(".") || name === "node_modules") continue;
				if (skipDirs.has(entry.real)) {
					if (entry.isFile || entry.isDirectory) traceLiteralCopy?.(file, entry.real, entry.isDirectory);
					continue;
				}
				if (entry.isDirectory) {
					if (isBundlerInstall(file)) continue;
					// `_site` at the top is where Jekyll and Eleventy write: another generator's build,
					// not pages (opensource.guide's Jekyll build was read as 405 more pages when ssqch
					// wrote elsewhere). It's skipped as `node_modules` is; ssqch's own output already is.
					if (name === "_site" && dir === dirs.input) continue;
					walk(file, [...above, entry.real]);
					continue;
				}
				if (!entry.isFile) continue;
				this.seen.add(file);
				if (isDataFile(name)) continue;
				// The config and the modules it (or a data file) imported are code, not pages, even
				// when `templateFormats` has "js" for a site's `.js` templates.
				if (file === config.file || loadedFiles.has(file)) continue;
				const ext = path.extname(name).slice(1).toLowerCase();
				if (!formats.has(ext) && !engines.has(ext) && !(trace && this.traceKnownFormat(ext))) continue;
				const rel = relative(dirs.input, file);
				if (ignore(rel)) {
					if (trace) this.recordDiscovery(file, entry.real, "ignore", rel, config.ignore);
					continue;
				}
				if (passthroughGlobs(relative(dirs.root, file))) {
					if (trace) this.recordDiscovery(file, entry.real, "passthrough", relative(dirs.root, file), copyGlobs);
					continue;
				}
				if (!formats.has(ext)) {
					if (trace) this.recordDiscovery(file, entry.real, "template-formats", ext);
					if (!engines.has(ext)) continue;
					if (!unrendered.has(ext)) unrendered.set(ext, []);
					unrendered.get(ext)!.push(relative(dirs.root, file));
					continue;
				}
				const builtInto = earlier.get(entry.real);
				if (builtInto !== undefined) {
					leftOut.set(builtInto, (leftOut.get(builtInto) ?? 0) + 1);
					continue;
				}
				files.push(file);
			}
		};
		// The input folder itself is skipped too when it's one of those, as 0.7 skipped it: with
		// `--output .` the input folder is the output, and its pages would be written over
		// themselves.
		const realInput = realPath(dirs.input);
		if (!skipDirs.has(realInput)) walk(dirs.input, [realInput]);
		else traceLiteralCopy?.(dirs.input, realInput, true);
		this.warnUnrendered(unrendered);
		if (!config.quiet && !trace) for (const [folder, count] of leftOut) note("earlier-output", `${slashes(folder)}: left out ${count} ${count === 1 ? "file" : "files"} an earlier build wrote there. Delete the folder when you're done with it, or list it in \`ignore\``);
		return files.sort(comparePaths);
	}

	/** These formats are known even when their absence doesn't trigger an unrendered warning. */
	private traceKnownFormat(ext: string): boolean {
		return ext === "md" || ext === "markdown" || ext === "html" || ext === "txt";
	}

	private recordDiscovery(file: string, real: string, reason: "ignore" | "passthrough" | "template-formats", subject: string, patterns?: string[]): void {
		const trace = this.traceSelection!;
		const rank = trace.rank(file, real);
		if (rank < 0) return;
		const inputPath = relative(this.dirs.root, file);
		if (reason === "template-formats") trace.record(file, rank, { inputPath, reason, format: subject });
		else trace.record(file, rank, { inputPath, reason, pattern: patterns?.find((pattern) => globToRegExp(pattern).test(subject)) });
	}

	/**
	 * Warns about templates the site doesn't render: usually a missing `templateFormats` entry.
	 * Under `strict` it's an error: a page left out of a build that passes ships without it (an
	 * about page in Liquid, the Mac control run of 2026-12-02), and `strict`, which the starters
	 * turn on, is a site asking for what's wrong to stop the build.
	 */
	private warnUnrendered(unrendered: Map<string, string[]>): void {
		const found: Diagnostic[] = [];
		for (const ext of [...unrendered.keys()].sort()) {
			const paths = unrendered.get(ext)!.sort();
			const n = paths.length;
			const which = n === 1 ? `${paths[0]} isn't rendered` : `${n} .${ext} files aren't rendered (${paths.slice(0, 3).join(", ")}${n > 3 ? ", ..." : ""})`;
			const them = n === 1 ? "it" : "them";
			const message = `${which}: templateFormats is ${this.config.templateFormats.join(", ")}. Add "${ext}" to render ${them}, or list ${them} in \`ignore\`.`;
			if (this.config.strict) found.push(errorOf("template-formats", `${message} strict is on, so a page left out stops the build.`, { file: paths[0] }));
			else warn(warning("template-formats", message, { file: paths[0] }));
		}
		if (found.length === 1) throw new Diagnostics(found[0].message, found);
		if (found.length) throw new Diagnostics(`${found.length} kinds of template aren't rendered:\n  - ${found.map((d) => d.message).join("\n  - ")}`, found);
	}

	/**
	 * What themes add to the site: pages to render, and files to copy to the output. A path the
	 * site's input folder has is the site's, and a theme on top hides the same path in a theme
	 * below it.
	 */
	private themeFiles(): [string[], CopyJob[]] {
		const { config, dirs } = this;
		const formats = this.formats();
		const languages = this.templateLanguages(), engines = this.engineLanguages();
		const unrendered = new Map<string, string[]>();
		const ignore = globSet("ignore", config.ignore);
		const pages: string[] = [], copies: CopyJob[] = [];
		const taken = new Set<string>();
		for (const theme of config.themes) {
			// mkdocsTemplates' own 404 page renders the theme's 404.html: none, no page.
			if (theme === bundledPath("mkdocs") && ![dirs.includes, ...this.themeIncludes].some((dir) => fs.existsSync(path.join(dir, "404.html")))) continue;
			const lost = (problem: { path: string; loop?: string }): never => bail(problem.loop !== undefined ? `File system loop found: ${problem.path} points to an ancestor ${problem.loop}` : `IO error for operation on ${problem.path}: No such file or directory (os error 2)`);
			const walk = (dir: string, depth: number, above: string[]) => {
				for (const entry of readFollowing(dir, above, lost).sort((a, b) => comparePaths(a.name, b.name))) {
					const { name, path: file } = entry;
					if (name.startsWith(".") || name === "node_modules" || (depth === 1 && (name === "_includes" || name === "_data" || name === "_blueprints" || isThemeMeta(name)))) continue;
					if (entry.isDirectory) { walk(file, depth + 1, [...above, entry.real]); continue; }
					if (!entry.isFile) continue;
					this.seen.add(file);
					const rel = relative(theme, file);
					const ext = path.extname(name).slice(1).toLowerCase();
					const trace = this.traceSelection;
					if (ignore(rel)) {
						if (trace && !isDataFile(name) && (languages.has(ext) || this.traceKnownFormat(ext))) this.recordDiscovery(file, entry.real, "ignore", rel, config.ignore);
						continue;
					}
					if (fs.existsSync(path.join(dirs.input, rel)) || taken.has(rel)) continue;
					taken.add(rel);
					if (formats.has(ext) && !isDataFile(name)) { pages.push(file); continue; }
					if (trace && !isDataFile(name) && (languages.has(ext) || this.traceKnownFormat(ext))) this.recordDiscovery(file, entry.real, "template-formats", ext);
					// A template that isn't rendered isn't copied as it is either: it may be a draft.
					if (languages.has(ext) && !isDataFile(name)) {
						if (engines.has(ext)) {
							if (!unrendered.has(ext)) unrendered.set(ext, []);
							unrendered.get(ext)!.push(relative(dirs.root, file));
						}
						continue;
					}
					// Data for a page or a folder (`posts/posts.json`, `about.json` next to `about.md`) isn't copied.
					const stem = name.slice(0, name.length - path.extname(name).length);
					const isDataExt = STATIC_DATA_EXTENSIONS.includes(ext);
					const besidePage = [...formats].some((f) => isFile(path.join(dir, `${stem}.${f}`)));
					if (isDataFile(name) || (isDataExt && (stem === path.basename(dir) || besidePage))) continue;
					copies.push([file, path.join(dirs.output, rel)]);
				}
			};
			walk(theme, 1, [realPath(theme)]);
		}
		this.warnUnrendered(unrendered);
		return [pages, copies];
	}

	/**
	 * When each page's file last changed in a commit, from one `git log` per repository the pages
	 * come from: the project's, and any other a page reaches (a content folder beside the project,
	 * `../docs`, or a linked one). Files with uncommitted changes are left out (they use their
	 * modification time). No git: nothing, with a warning. Not a repository: nothing, with the
	 * build's note (`gitDatesNote` in build.ts), since a site made with `ssqch init` builds before
	 * anyone runs `git init`; its pages use their files' times until the first commit.
	 */
	private gitDates(setting: string): Map<string, Date> {
		const { config, dirs } = this;
		this.gitNote = undefined;
		this.gitLost.clear();
		this.gitChanged.clear();
		this.gitRevised.clear();
		this.realDirs.clear();
		const git = (cwd: string, ...args: string[]) => spawnSync("git", ["-C", cwd, "-c", "core.quotepath=off", ...args], { encoding: "utf8", maxBuffer: 1 << 30 });
		const dates = new Map<string, Date>();
		const revised = new Set<string>();
		const lost = (message: string) => { if (!config.quiet) warn(warning("last-modified", `${setting}: ${message}`)); };
		// Where the pages are, as real paths: the project, and the folders of pages outside it (the
		// redux.js.org move's docs were `../docs`, read through links, and got no dates at all).
		const root = realPath(dirs.root);
		const outside = [...new Set(this.files.map((file) => path.dirname(this.realFile(file))).filter((dir) => !isInside(root, dir)))].sort(compareText);
		const areas = [root];
		for (const dir of outside) if (!areas.some((area) => isInside(area, dir))) areas.push(dir);
		// Each area's repository: one `rev-parse` for an area no repository found so far holds.
		const repos = new Map<string, string[]>();
		for (const area of areas) {
			const known = [...repos.keys()].find((top) => isInside(top, area));
			if (known !== undefined) { repos.get(known)!.push(area); continue; }
			const top = git(area, "rev-parse", "--show-toplevel");
			if (top.error) { lost(`can't run git (${top.error.message}), so pages use their files' times`); this.gitNote = "git couldn't run"; return dates; }
			if (top.status !== 0) { this.gitLost.set(area, area === root ? "the project isn't in a git repository" : "its folder isn't in a git repository"); continue; }
			const toplevel = realPath(top.stdout.trim());
			repos.set(toplevel, [...(repos.get(toplevel) ?? []), area]);
		}
		for (const [toplevel, inRepo] of repos) {
			const project = inRepo.includes(root);
			if (git(toplevel, "rev-parse", "--is-shallow-repository").stdout?.trim() === "true") {
				lost(`${project ? "this" : `${displayPath(dirs.root, toplevel)}`} is a shallow clone, so dates come from the commits it has (fetch the full history: \`fetch-depth: 0\` in GitHub Actions, or \`git fetch --unshallow &&\` before a host's build command)`);
			}
			// A repository with no commits yet (`git init` and nothing more) has no HEAD, and `git log` fails there.
			const why = git(toplevel, "rev-parse", "--verify", "-q", "HEAD").status !== 0 ? "the repository has no commits yet" : undefined;
			const specs = inRepo.map((area) => relative(toplevel, area) || ".");
			const log = why ? undefined : git(toplevel, "log", "--format=@%ct", "--name-only", "--no-merges", "--", ...specs);
			if (why || !log || log.error || log.status !== 0) {
				for (const area of inRepo) this.gitLost.set(area, why ?? "git log failed");
				continue;
			}
			let current: Date | undefined;
			for (const line of log.stdout.split("\n")) {
				if (line.startsWith("@")) {
					const seconds = Number.parseInt(line.slice(1).trim(), 10);
					current = Number.isFinite(seconds) ? new Date(seconds * 1000) : undefined;
				} else if (line.trim() !== "" && current) {
					const file = path.join(toplevel, line.trim());
					// Newest first: a file seen again had a commit before its last one, so the last was an update.
					if (!dates.has(file)) dates.set(file, current);
					else revised.add(file);
				}
			}
			const status = git(toplevel, "status", "--porcelain", "--", ...specs);
			if (!status.error && status.status === 0) {
				for (const line of status.stdout.split("\n")) {
					if (line.length <= 3) continue;
					const changed = path.join(toplevel, line.slice(3).split(" -> ").pop()!);
					if (dates.delete(changed)) this.gitChanged.add(realPath(changed));
				}
			}
		}
		// The project's own reason, when every area had it: what the build's note says.
		const reasons = new Set(this.gitLost.values());
		if (this.gitLost.size === areas.length && reasons.size === 1) this.gitNote = [...reasons][0] === "its folder isn't in a git repository" ? "the project isn't in a git repository" : [...reasons][0];
		// Pages are looked up by their real paths (`commitDate`), so a linked folder's pages find theirs.
		for (const file of revised) if (dates.has(file)) this.gitRevised.add(realPath(file));
		return new Map([...dates].map(([file, date]) => [realPath(file), date]));
	}

	/** Why git gave no file a date, when it was the whole project's reason (not a repository, no commits), for the build's note. */
	get gitProjectNote(): string | undefined {
		return this.gitNote === "the project isn't in a git repository" || this.gitNote === "the repository has no commits yet" ? this.gitNote : undefined;
	}

	/** Why git gave a page's file no date, for `ssqch trace`: the whole project's reason, its folder's, or the file's own. */
	gitWhy(file: string): string {
		if (this.gitNote !== undefined) return this.gitNote;
		const real = realPath(file);
		for (const [area, why] of this.gitLost) if (isInside(area, real)) return why;
		return this.gitChanged.has(real) ? "it has changes that aren't committed" : "it isn't in a commit yet";
	}

	// ---- the cascade ---------------------------------------------------------------------------

	/** Publication uses the cascade before computed data and schemas. Check each declaration at its source. */
	private checkDraftData(data: Data, file: string | undefined, code: "front-matter" | "data", where?: string): void {
		const invalid = Object.hasOwn(data, "draft") && typeof data.draft !== "boolean";
		const computed = isPlainObject(data.computed) && Object.hasOwn(data.computed, "draft") ? "computed"
			: isPlainObject(data.eleventyComputed) && Object.hasOwn(data.eleventyComputed, "draft") ? "eleventyComputed" : undefined;
		if (!invalid && !computed) return;
		const field = invalid ? "draft" : "computed.draft";
		const at = invalid ? field : `${computed}.draft`;
		const name = file === undefined ? undefined : shown(this.dirs.root, file);
		const problem = invalid ? `\`draft\` must be a boolean, got ${show(data.draft)}` : `\`${at}\` is invalid because computed data runs after draft selection`;
		const message = `${where ?? name ?? "global data"}: ${problem}. Set \`draft: true\` or \`draft: false\` directly`;
		// A conventional key can be located even in an inline object or a data file with no front matter.
		let source: string | undefined;
		if (file !== undefined && isFile(file)) {
			try {
				const text = readText(file);
				source = code === "front-matter" ? text.slice(0, text.length - parseFrontMatter(text).body.length) : text;
			} catch { /* the data loader can provide a value without readable text */ }
		}
		const lines = source?.split("\n");
		const matches = lines?.flatMap((text, i) => /(?:^|[{,])\s*(?:draft|"draft"|'draft')\s*[:=]/.test(text) ? [i + 1] : []);
		const line = matches?.length === 1 ? matches[0] : undefined;
		throw new BuildError(message, [errorOf(code, message, { file: name, line, field, at })]);
	}

	/**
	 * A page's `publishDate` or `expiryDate`: its own (front matter, its data file or its folder's), and
	 * not the site's data, where a key of that name is something else. One that can't be read stops the
	 * build, since guessing would publish a page that's meant to wait. Empty is none.
	 */
	private publishingDate(own: Data, field: "publishDate" | "expiryDate", file: string, src: string, front: Data): Date | undefined {
		const computed = isPlainObject(own.computed) && Object.hasOwn(own.computed, field);
		const value = own[field];
		if (!computed && (value === undefined || value === null || value === "")) return undefined;
		const date = typeof value === "string" || value instanceof Date ? toDate(value) : undefined;
		if (!computed && date) return date;
		const name = shown(this.dirs.root, file);
		const message = computed
			? `${name}: \`${field}\` in computed isn't applied, because pages are chosen before computed data runs. Set it in front matter or a data file`
			: `${name}: \`${field}\` isn't a date: ${show(value)}${dateAdvice(value) || ". Write it like 2027-01-05 or 2027-01-05T09:00:00Z"}`;
		const at = Object.hasOwn(front, field) ? keyLine(src, field) : undefined;
		throw new BuildError(message, [errorOf("front-matter", message, { file: name, line: at, field: computed ? `computed.${field}` : field })]);
	}

	/** Directory data files: `posts/posts.json` (or `posts/posts.data.json`) applies to everything inside `posts/`. */
	private async loadDirectoryData(): Promise<Map<string, Data>> {
		const dirs = new Set<string>();
		for (const file of this.files) {
			const root = this.rootOf(file);
			for (let dir = path.dirname(file); isInside(root, dir); dir = path.dirname(dir)) {
				if (dirs.has(dir)) break;
				dirs.add(dir);
			}
		}
		const out = new Map<string, Data>();
		for (const dir of dirs) {
			const name = path.basename(dir);
			const candidates: string[] = [];
			for (const ext of STATIC_DATA_EXTENSIONS) candidates.push(`${name}.${ext}`, `${name}.data.${ext}`);
			// Added formats (JavaScript) only with the `.data.` suffix, so a `posts/posts.js` script
			// isn't mistaken for data.
			for (const ext of this.config.dataExtensions.keys()) candidates.push(`${name}.data.${ext}`);
			let data: Data = {};
			for (const candidate of candidates) {
				const file = path.join(dir, candidate);
				if (!(this.seen.has(file) || isFile(file)) || this.ignoredData(file)) continue;
				const value = await this.loadNamedData(file, `the directory data for ${shown(this.dirs.root, dir)}/`);
				if (!isPlainObject(value)) continue;
				const layer = { ...value };
				this.checkDraftData(layer, file, "data");
				if (this.draftDirectories && Object.hasOwn(layer, "draft")) this.draftDirectories.set(dir, file);
				try { aliasDataKeys(layer); } catch (e) { throw context(e, `in ${shown(this.dirs.root, file)}`); }
				data = merge(data, layer, true);
			}
			if (Object.keys(data).length) {
				normalizeTags(data);
				out.set(dir, data);
			}
		}
		return out;
	}

	/** ` (did you mean \`posts.edge\`?)` for a layout name that's nearly the name of a file in the layouts folder, or nothing. */
	private closestLayout(name: string): string {
		const files = walkFiles(this.dirs.layouts).map((file) => relative(this.dirs.layouts, file));
		// A layout can be named without its extension.
		const stems = files.filter((f) => f.includes(".")).map((f) => f.slice(0, f.lastIndexOf(".")));
		const found = closest(name, [...files, ...stems].filter((c) => c !== name));
		return found ? ` (did you mean \`${found}\`?)` : "";
	}

	private loadLayout(name: string, aliases: string[] = []): Layout {
		const cached = this.layouts.get(name);
		if (cached) return cached;
		const { config, dirs } = this;
		// Another name for a layout (`layoutAliases: { post: "layouts/post.njk" }`): its file, kept under
		// the name the page gave, so `layout: post` finds the layout, not `_includes/post.njk`.
		const alias = config.layoutAliases.get(name);
		if (alias !== undefined) {
			if (aliases.includes(name)) bail(`${voice.PASSED_THIS_TREE}. Layout alias loop: ${[...aliases, name].join(" -> ")} (layoutAliases)`);
			const layout = this.loadLayout(alias, [...aliases, name]);
			this.layouts.set(name, layout);
			return layout;
		}
		// The site's layouts folder, then each theme's includes.
		let file: string | undefined;
		for (const dir of [dirs.layouts, ...this.themeIncludes]) {
			file = [path.join(dir, name), ...config.templateFormats.map((ext) => path.join(dir, `${name}.${ext}`))].find(isFile);
			if (file) break;
		}
		if (!file) bail(`layout \`${name}\` not found: no sightings in ${shown(dirs.root, dirs.layouts)}${config.themes.length ? " or the theme" : ""}${this.closestLayout(name)}`);
		let parsed: { data: Data; body: string };
		try {
			parsed = parseFrontMatter(readText(file));
			this.checkDraftData(parsed.data, file, "front-matter");
			aliasDataKeys(parsed.data);
		} catch (e) {
			throw context(e, `in layout ${file}`);
		}
		const layout: Layout = { name: `${slashes(config.layouts ?? config.includes)}/${name}`, path: file, engines: enginesFor(config, templateExtension(file)), body: parsed.body, data: parsed.data };
		this.layouts.set(name, layout);
		return layout;
	}

	private async loadTemplate(file: string, source: Buffer, dirData: Map<string, Data>, commitDates: Map<string, Date>): Promise<Tpl> {
		const commit = commitDates.size > 0 ? commitDates.get(this.realFile(file))?.getTime() : undefined;
		// A new data file can change a page whose template hasn't been touched. Look for
		// it in this build's directory listing before taking the template as it was.
		const stem = file.slice(0, file.length - path.extname(file).length);
		const ownData: string[] = [];
		for (const suffix of ["json", "data.json", ...[...this.config.dataExtensions.keys()].map((ext) => `data.${ext}`)]) {
			const candidate = `${stem}.${suffix}`;
			if (this.sawFile(candidate) && !this.ignoredData(candidate)) ownData.push(candidate);
		}
		const kept = this.shared !== undefined && !ownData.length ? keptTemplates.get(file) : undefined;
		// The same bytes, as `keptSources` kept them or read again with nothing different (a file in
		// a folder Windows named): nothing in it changed, unless its date is its file's time and that moved.
		if (kept && (kept.bytes === source || (kept.bytes.equals(source) && (kept.time === undefined || new Date(fs.statSync(file).mtimeMs).getTime() === kept.tpl.mtime.getTime()))) && kept.shared === this.shared && kept.commit === commit && kept.layouts.every(([layout, mark]) => this.layoutMark(layout) === mark)) {
			this.unchanged.add(file);
			return kept.tpl;
		}
		const warned = warnedCount;
		const tpl = await this.makeTemplate(file, source, dirData, commitDates, ownData);
		const text = decodeText(source);
		const front = text.slice(0, text.length - tpl.body.length);
		const layouts = tpl.layouts.map((layout): [string, string] => [layout.path, this.layoutMark(layout.path)]);
		// Kept when nothing in it can differ next time with the same bytes and the same shared
		// inputs: no data file of its own (read just now), no warning said (it would be lost).
		if (this.shared !== undefined && warnedCount === warned && !ownData.length) {
			// Its data is what it was when everything it comes from is: only the body changed.
			// A page whose date or lastModified is its file's time has new data with every save.
			const time = this.usesFileTime(tpl) ? tpl.mtime.getTime() : undefined;
			if (kept && kept.shared === this.shared && kept.commit === commit) {
				if (kept.front !== front || kept.time !== time) this.ownData.add(file);
				// Only its file's time, which is its date: the server says so once (`build.ts`).
				if (kept.front === front && kept.time !== time) this.timeOnly.add(file);
				else if (JSON.stringify(kept.layouts) === JSON.stringify(layouts)) this.bodyOnly.add(file);
			}
			keptTemplates.set(file, { bytes: source, shared: this.shared, commit, time, layouts, front, tpl });
			remadeTemplates.delete(file);
		} else {
			keptTemplates.delete(file);
			// One that can't be kept (a data file of its own, a warning) is made every build: when it
			// comes out with the same bytes and the same data as last time, it changed nothing.
			if (this.shared !== undefined) {
				let data: string | undefined;
				try { data = crypto.createHash("sha1").update(serializedData(tpl.data)).digest("base64"); } catch { /* data that can't be compared */ }
				const was = remadeTemplates.get(file);
				const mark = JSON.stringify([this.shared, commit, layouts, tpl.mtime.getTime()]);
				if (data !== undefined && was && was.data === data && was.mark === mark && was.bytes.equals(source)) this.unchanged.add(file);
				if (data !== undefined) remadeTemplates.set(file, { bytes: source, data, mark });
				else remadeTemplates.delete(file);
			}
		}
		// Any other template made again, from the shared inputs the last build had, changed only its
		// own data as far as the other pages can tell: they see it through the collections, which
		// every build makes again. One the last build didn't keep (a warning, a file Windows sent
		// half-written) or didn't have (a page added) is one of these too.
		if (!this.bodyOnly.has(file) && !this.unchanged.has(file) && this.shared !== undefined && lastPages?.shared === this.shared) this.ownData.add(file);
		return tpl;
	}

	/**
	 * Whether a template's data can come from its file's time: `lastModified` from the file (or
	 * from git, for a file no commit has), or a date from nowhere else (`pageData`'s fallbacks). A
	 * `date` the directory data gives isn't in the template's own data, so it counts as the file's
	 * time here: only a rebuild that renders more.
	 */
	private usesFileTime(tpl: Tpl): boolean {
		const { config } = this;
		if (config.lastModified === "file" || (config.lastModified === "git" && !tpl.committed)) return sourceDateEpoch() === undefined;
		const given = tpl.data.date;
		return (given === undefined || given === null) && !tpl.fileDate && !tpl.publishDate && !tpl.commitDate && sourceDateEpoch() === undefined;
	}

	/**
	 * While serving (`incremental`): the inputs every template's data has besides its
	 * own file, as one string, or `undefined` when they can't be known: each data file read so far
	 * (global, the themes', directory data) by its size and time, and a hash of the values.
	 */
	private sharedInputs(dirData: Map<string, Data>): string | undefined {
		const { config } = this;
		if (!incremental(config)) return this.notKeeping(config.serving ? "SSQCH_INCREMENTAL=0" : "not serving");
		if (this.keepLayers || config.profile) return this.notKeeping("trace or --profile");
		const files = [...this.dataFilesRead].sort(compareText);
		// The values themselves too, for what code made (a data function in the config, a
		// JavaScript data file, which can answer differently each build): the global and directory
		// data, serialized as Node does (Maps, Sets and Dates kept, where JSON drops them) and hashed.
		// Something it can't serialize (a function in the data) means no reuse. The blog's global
		// data serialized and hashed in about a millisecond.
		let values: string;
		try { values = crypto.createHash("sha1").update(serializedData([this.global, [...dirData]])).digest("base64"); } catch (e) { return this.notKeeping(`the data has something that can't be compared (${messageOf(e)})`); }
		return JSON.stringify([values, files.map((file) => [file, fileMark(file)])]);
	}

	private async makeTemplate(file: string, source: Buffer, dirData: Map<string, Data>, commitDates: Map<string, Date>, ownData: string[]): Promise<Tpl> {
		const { config, dirs } = this;
		const root = this.rootOf(file);
		const rel = relative(root, file);
		const draftRank = this.draftDirectories ? this.traceSelection!.rank(file) : -1;
		try {
			const src = decodeText(source);
			const { data: front, body, duplicate, indented } = parseFrontMatter(src);
			if (indented) warn(warning("front-matter", indentedLines(`${this.display(file)}'s front matter`, indented), { file: this.display(file), line: indented[0] }));
			if (duplicate) warn(warning("front-matter", `${this.display(file)}: front matter has \`${duplicate.key}\` twice (line ${duplicate.line + 1}); the last one is used, as Jekyll uses it. Take one out`, { file: this.display(file), line: duplicate.line + 1, field: duplicate.key }));
			const frontKeys = Object.keys(front);
			this.checkDraftData(front, file, "front-matter");
			aliasDataKeys(front);
			const hasFrontMatter = body.length !== src.length;

			// Template-level data: directory data (outermost first), then the template's own data
			// file, then front matter.
			let own: Data = {};
			let draftSource: DraftSource | undefined;
			const layers: Array<[string, Data]> = [];
			const above: string[] = [];
			for (let dir = path.dirname(file); isInside(root, dir); dir = path.dirname(dir)) above.unshift(dir);
			for (const dir of above) {
				const data = dirData.get(dir);
				if (!data) continue;
				own = merge(own, data, config.deepMerge);
				if (draftRank >= 0) {
					const source = this.draftDirectories?.get(dir);
					if (source !== undefined) draftSource = { file: source, kind: "data" };
				}
				if (this.keepLayers) {
					// Named by its file, when there's just the one.
					const name = path.basename(dir);
					const files = fs.readdirSync(dir).filter((f) => { const stem = f.slice(0, f.length - path.extname(f).length); return (stem === name || stem === `${name}.data`) && isFile(path.join(dir, f)); });
					layers.push([files.length === 1 ? shown(dirs.root, path.join(dir, files[0])) : `directory data in ${shown(dirs.root, dir)}/`, data]);
				}
			}
			const name = path.basename(file);
			const stem = name.slice(0, name.length - path.extname(name).length);
			for (const candidate of ownData) {
				const value = await this.loadNamedData(candidate, `the data for ${shown(dirs.root, file)}`);
				if (!isPlainObject(value)) continue;
				const layer = { ...value };
				this.checkDraftData(layer, candidate, "data");
				if (draftRank >= 0 && Object.hasOwn(layer, "draft")) draftSource = { file: candidate, kind: "data" };
				try { aliasDataKeys(layer); } catch (e) { throw context(e, `in ${shown(dirs.root, candidate)}`); }
				own = merge(own, layer, config.deepMerge);
				if (this.keepLayers) layers.push([shown(dirs.root, candidate), layer]);
			}
			normalizeTags(front);
			own = merge(own, front, config.deepMerge);
			if (draftRank >= 0 && Object.hasOwn(front, "draft")) draftSource = { file, kind: "front-matter" };
			if (this.keepLayers && frontKeys.length) layers.push(["front matter", front]);

			// The template's layout chain is chosen here, before `computed` runs: a computed layout
			// that's plain text is used as written. One that depends on the page's data (a function,
			// or a string with template tags) chooses each page's chain after its computed values
			// (expandPages), and this one is what the page has until then.
			const computedLayout = own.computed?.layout;
			if (typeof computedLayout === "string" && !dependsOnPage(computedLayout)) own.layout = computedLayout;
			// `page` is ssqch's (url, inputPath, date, headings), set after computed: a computed `page`
			// would be thrown away, so it's refused (opensource.guide set one to give templates
			// Jekyll's `page.title`, and nothing said it didn't take).
			// `render` chooses the engines here too, before `computed` runs: a computed one that's plain
			// text is used as written, as `layout` is, and one that depends on the page is refused
			// (redux.js.org's move gave one to its MDX pages, and they rendered with the default engines
			// without a word).
			const computedRender = own.computed?.render;
			if (isPlainObject(own.computed) && Object.hasOwn(own.computed, "render")) {
				if (typeof computedRender === "string" && !dependsOnPage(computedRender)) own.render = computedRender;
				else bail(`\`render\` in computed can't depend on the page: the engines are chosen before computed runs. Set it in front matter or a folder's data file (\`"render": "md"\`), or as plain text in computed (\`computed: { render: "md" }\`)`);
			}
			if (isPlainObject(own.computed) && Object.hasOwn(own.computed, "page")) bail("`page` in computed isn't applied, because `page` is ssqch's: its url, inputPath, date and headings. Give the value another name (`computed: { meta: ... }`); front matter is at the top level already (`title`, not `page.title`)");
			// Layout chain; layout front matter sits below template data. `layout: ""`, like `false`
			// and `null`, means no layout.
			// A `layout` in global data (the config's `data`, `_data/layout.*`) is every page's, below
			// directory data and front matter, as any other global value is.
			// With `mkdocsTemplates`, a Markdown page's layout is the theme's `main.html`, or the one its
			// front matter's `template` names, as MkDocs renders it.
			const mkdocsLayout = config.mkdocsTemplates !== null && /\.(?:md|markdown)$/i.test(file) ? (typeof own.template === "string" ? own.template : "main.html") : undefined;
			const chain = this.layoutChain(Object.hasOwn(own, "layout") ? own.layout : this.global.layout ?? mkdocsLayout);
			let data = this.global;
			let layoutLayers = 0;
			for (const layout of [...chain].reverse()) {
				data = merge(data, layout.data, config.deepMerge);
				// Layouts sit below everything the page has of its own, outermost first.
				if (this.keepLayers && Object.keys(layout.data).length) layers.splice(layoutLayers++, 0, [`layout ${layout.name}`, layout.data]);
			}
			if (config.deepMerge) this.countLookups(own);
			data = merge(data, own, config.deepMerge);
			// A layout's own `layout` says what wraps it, and isn't the page's: a page whose layout
			// comes from global data keeps that name, where the inner layout's `layout` took its place.
			// hexo.io's move returned `d.layout` from a computed `layout` and lost its page layout,
			// and `trace` named the config's data for the outer layout's name.
			if (!Object.hasOwn(own, "layout") && Object.hasOwn(this.global, "layout") && chain.length > 1) data.layout = this.global.layout;
			normalizeTags(data);
			if (isPlainObject(data.pagination)) this.checkPaginationAlias(data.pagination, file);

			let ext = templateExtension(file);
			if (ext === "markdown") ext = "md";
			const engines = data.render !== undefined && data.render !== null ? renderEngines(data.render) : enginesFor(config, ext);

			const parent = path.posix.dirname(rel) === "." ? "" : path.posix.dirname(rel);
			let fileSlug = stem === "index" ? path.posix.basename(parent) : stem;
			fileSlug = fileSlug.replace(/^\d{4}-\d{2}-\d{2}-/, "");
			const fileDate = /^\d{4}-\d{2}-\d{2}/.test(stem) ? toDate(stem.slice(0, 10)) : undefined;
			const stat = fs.statSync(file, { bigint: true });
			const mtime = new Date(Number(stat.mtimeMs));
			// Git's dates are by real path: a page in a linked folder is its target's file.
			const real = commitDates.size > 0 || this.gitChanged.size > 0 ? this.realFile(file) : file;
			if (draftRank >= 0 && data.draft === true) {
				const layout = chain.find((layout) => Object.hasOwn(layout.data, "draft"));
				const origin = draftSource ?? (layout ? { file: layout.path, kind: "front-matter" } : this.globalDraft);
				const skipped: SkippedPage = { inputPath: relative(dirs.root, file), reason: "draft" };
				if (origin) {
					skipped.file = relative(dirs.root, origin.file);
					const line = draftLine(origin, origin.file === file ? src : undefined);
					if (line !== undefined) skipped.line = line;
				}
				this.traceSelection!.record(file, draftRank, skipped);
			}
			const publishDate = this.publishingDate(own, "publishDate", file, src, front);
			const expiryDate = this.publishingDate(own, "expiryDate", file, src, front);
			const held = draftRank >= 0 && data.draft !== true ? heldBack({ publishDate, expiryDate, fileDate, data }, config, buildTime().getTime()) : undefined;
			if (held) {
				const skipped: SkippedPage = { inputPath: relative(dirs.root, file), reason: held.reason, field: held.field, at: shownAsUtc(held.at).toISOString().replace(/\.\d{3}Z$/, "Z") };
				if (Object.hasOwn(front, held.field)) {
					skipped.file = skipped.inputPath;
					const line = keyLine(src, held.field);
					if (line !== undefined) skipped.line = line;
				}
				this.traceSelection!.record(file, draftRank, skipped);
			}
			return {
				layers,
				frontKeys,
				plainCopy: !hasFrontMatter && engines.every((e) => e === "txt"),
				input: file,
				rel,
				body,
				bodyLine: src.length - body.length > 0 ? src.slice(0, src.length - body.length).split("\n").length : 1,
				data,
				engines,
				layouts: chain,
				fileSlug,
				filePathStem: parent === "" ? `/${stem}` : `/${parent}/${stem}`,
				mtime,
				fileDate,
				publishDate,
				expiryDate,
				// A file's time is when this checkout (or an editor) wrote it, so `SOURCE_DATE_EPOCH`
				// pins it, as it does an undated page's date: the same build gives the same pages.
				lastModified: config.lastModified === "git" ? commitDates.get(real) ?? fileTime(mtime) : config.lastModified === "file" ? fileTime(mtime) : undefined,
				// A file's first commit adds it, so it's no update: the first commit after `ssqch init`
				// dates every post that day. Its changes that aren't committed are an edit, as you make it.
				updated: config.lastModified !== "git" ? undefined : this.gitChanged.has(real) ? fileTime(mtime) : this.gitRevised.has(real) ? commitDates.get(real) : undefined,
				commitDate: config.dateFallback === "git" ? commitDates.get(real) : undefined,
				committed: commitDates.has(real),
			};
		} catch (e) {
			throw context(e, `in ${rel}`);
		}
	}

	/** The layouts `layout` names, innermost first: that layout, the one its front matter names, and so on. `""`, `false` and `null` are none. */
	private layoutChain(layout: unknown): Layout[] {
		const chain: Layout[] = [];
		const names: string[] = [];
		let next: unknown = typeof layout === "string" && layout !== "" ? layout : undefined;
		while (typeof next === "string") {
			// A layout that leads back to one already in the chain never ends.
			const start = names.indexOf(next);
			if (start !== -1) bail(`${voice.PASSED_THIS_TREE}. Layout loop: ${names.slice(start).join(" -> ")} -> ${next}`);
			const found = this.loadLayout(next);
			names.push(next);
			chain.push(found);
			next = found.data.layout;
		}
		return chain;
	}

	// ---- pagination, computed data and permalinks ----------------------------------------------

	private checkPaginationAlias(pagination: Data, file: string): void {
		if (pagination.alias !== "draft") return;
		const name = shown(this.dirs.root, file);
		const message = `${name}: \`pagination.alias\` can't be \`"draft"\` because pagination runs after draft selection. Give the alias another name`;
		throw new BuildError(message, [errorOf("front-matter", message, { file: name, field: "pagination.alias" })]);
	}

	private async expand(tpl: Tpl, collections: Data | undefined): Promise<Page[]> {
		try {
			return await this.expandPages(tpl, collections);
		} catch (e) {
			throw context(e, `in ${tpl.rel}`);
		}
	}

	private async expandPages(tpl: Tpl, collections: Data | undefined): Promise<Page[]> {
		const { dirs } = this;
		const inputPath = this.display(tpl.input);
		let date: Date;
		let fromFileTime = false;
		const given = givenDate(tpl.data);
		const parsed = given === undefined || given === null ? undefined : toDate(given);
		// A date that isn't one points at its line, and the build goes on to the schemas, so it's
		// said with the page's other mistakes (the new-docs run: `can't parse date "last Tuesday"`,
		// with no field or line, and a missing title unsaid). The page gets the date it would have
		// had without one, which the build never writes: it fails.
		if (given !== undefined && given !== null && parsed === undefined) {
			const file = inputPath.replace(/^(\.\/)+/, "");
			if (!this.badDates.some((d) => d.file === inputPath)) this.badDates.push(errorOf("front-matter", `${file}: \`date\` isn't a date: ${show(tpl.data.date)}${dateAdvice(given)}`, { file: inputPath, field: "date" }));
		}
		if (parsed !== undefined) date = parsed;
		// Then the date in the file name, then the last commit that changed the file
		// (`dateFallback: "git"`, the same in every checkout, where a file's time is when the checkout
		// wrote it), then the pinned build time (`SOURCE_DATE_EPOCH`, as Jekyll's `time:` gives undated
		// pages `site.time`), then when the file last changed. A commit's date and a file's time
		// aren't the page's own: it still sorts after the dated pages, by path.
		else if (tpl.fileDate) date = tpl.fileDate;
		// A post scheduled with only a `publishDate` is that day's post, in lists and the feed.
		else if (tpl.publishDate) date = tpl.publishDate;
		else if (tpl.commitDate) [date, fromFileTime] = [tpl.commitDate, true];
		else if (sourceDateEpoch() !== undefined) date = new Date(sourceDateEpoch()!);
		else [date, fromFileTime] = [tpl.mtime, true];
		const basePage = (url: unknown, outputPath: unknown, when: Date): Data => {
			const page: Data = { url, outputPath, inputPath, fileSlug: tpl.fileSlug, filePathStem: tpl.filePathStem, date: when };
			if (tpl.lastModified) page.lastModified = tpl.lastModified;
			if (tpl.updated) page.updated = tpl.updated;
			// While serving, a read of the dates is noted (`noteDate`): the page's key is its file and URL, as `pageKey` in build.ts makes it.
			// Only a page whose date or lastModified is its file's time can have that as its only change.
			if (incremental(this.config) && this.usesFileTime(tpl)) this.watchDates(page, `${tpl.input}\0${url === false ? null : url}`, ["date", "lastModified", "updated"]);
			return page;
		};
		const pageLang = (data: Data): string | undefined => {
			const slash = tpl.rel.indexOf("/");
			const lang = Object.hasOwn(data, "lang") ? data.lang : slash >= 0 ? tpl.rel.slice(0, slash) : undefined;
			return isLocaleTag(lang) ? this.locales?.get(lang.toLowerCase()) : undefined;
		};

		const pagination = isPlainObject(tpl.data.pagination) ? tpl.data.pagination : undefined;
		let chunks: Array<unknown[] | undefined> = [undefined];
		let size = 1;
		if (pagination) {
			const from = pagination.data;
			if (typeof from !== "string") bail("pagination.data must be a string");
			// `collections.posts` is a collection's pages; `collections` alone is the collections' names (a page per tag).
			let source: unknown;
			if (collections && from.startsWith("collections.")) source = getPath(collections, from.slice(12));
			else if (collections && from === "collections") source = collections;
			else source = getPath(tpl.data, from);
			const items = paginationItems(pagination, from, source);
			size = paginationSize(pagination);
			chunks = [];
			for (let i = 0; i < items.length; i += size) chunks.push(items.slice(i, i + size));
			if (!chunks.length) return [];
		}
		const allChunks = pagination ? chunks.map((c) => (size === 1 ? c![0] : c)) : [];

		const pages: Page[] = [];
		for (let index = 0; index < chunks.length; index++) {
			const chunk = chunks[index];
			const data: Data = { ...tpl.data };
			if (pagination && chunk) {
				data.pagination = { ...pagination, items: chunk, pageNumber: index, pages: allChunks };
				if (typeof pagination.alias === "string") data[pagination.alias] = size === 1 ? chunk[0] : chunk;
			}
			if (collections) data.collections = collections;
			data.page = basePage(undefined, undefined, date);
			if (this.locales) data.page.lang = pageLang(data);

			// computed
			const computed = tpl.data.computed;
			if (isPlainObject(computed)) {
				for (const [key, value] of Object.entries(computed)) {
					try { data[key] = await this.renderComputed(value, data, tpl); } catch (e) { throw context(e, `computed.${key}${paginated(data)}`); }
				}
			}
			// A computed `layout` that depends on the page chooses this page's chain (one that's plain
			// text was chosen for the template already). Its layouts' front matter sits below the
			// page's data, as a template's layouts' does: a key the page has stays the page's.
			let layouts: Layout[] | undefined;
			if (isPlainObject(computed) && Object.hasOwn(computed, "layout") && !(typeof computed.layout === "string" && !dependsOnPage(computed.layout))) {
				const value = data.layout;
				if (value !== undefined && value !== null && value !== false && typeof value !== "string") bail(`computed.layout must be a layout's name, \`""\` or \`false\`, not ${show(value)}`);
				layouts = this.layoutChain(value);
				for (const layout of layouts) {
					if (data.draft === undefined && layout.data.draft !== undefined) {
						const file = shown(dirs.root, layout.path);
						const message = `${file}: \`draft\` from this layout would apply to ${inputPath} after draft selection. Set \`draft: true\` or \`draft: false\` directly on the page, or choose the layout before computed data runs`;
						throw new BuildError(message, [errorOf("front-matter", message, { file, field: "draft" })]);
					}
					for (const [key, v] of Object.entries(layout.data)) if (key !== "layout" && data[key] === undefined) data[key] = v;
				}
			}
			// A computed `date` (from the URL, say) is the page's date.
			let pageDate = date;
			let fromFile = fromFileTime;
			if (isPlainObject(computed) && computed.date !== undefined && computed.date !== null && data.date !== undefined && data.date !== null) {
				pageDate = toDate(data.date) ?? bail(`computed.date: can't parse date ${show(data.date)}`);
				fromFile = false;
			}

			// permalink
			const lang = this.locales && pageLang(data);
			if (this.locales) data.page.lang = lang;
			let url: string | null;
			const permalink = data.permalink;
			if (permalink === false) url = null;
			else if (typeof permalink === "string") {
				const dynamic = data.dynamicPermalink !== false;
				url = (dynamic && hasTags(tpl, this.config, permalink) ? await this.renderDataString(tpl, "permalink", permalink, data) : permalink).trim();
				// A permalink that still has tags, or came out as a paragraph, went through something
				// that isn't its template language: say so, rather than write a page at that URL.
				if (dynamic && (/\{\{|\{%|<%/.test(url) || /^<p>/i.test(url))) bail(`permalink ${show(url)} isn't a URL: it was rendered with \`${dataStringEngine(tpl, this.config)}\`, which left it like that. Write it in that template language, or set \`dynamicPermalink: false\` to use it as written`);
			} else if (permalink !== undefined && permalink !== null) bail("permalink must be a string or false");
			// Non-HTML plain files (llms.txt) keep their own name.
			else if (tpl.engines.length && tpl.engines.every((e) => e === "txt")) url = `/${tpl.rel}`;
			else {
				const stem = tpl.filePathStem;
				if (this.config.urls === "html") {
					// `/guide/intro.html`, as VitePress (without `cleanUrls`), Hugo's `uglyURLs` and
					// Docusaurus's `trailingSlash: false` write it; an index page is still its folder.
					const folder = stem === "/index" ? "/" : stem.endsWith("/index") ? stem.slice(0, -5) : undefined;
					url = index > 0 ? `${folder ?? `${stem}/`}${index}.html` : folder ?? `${stem}.html`;
				} else {
					url = stem === "/index" ? "/" : stem.endsWith("/index") ? stem.slice(0, -5) : `${stem}/`;
					if (index > 0) url = `${url}${index}/`;
				}
			}
			if (url !== null && !url.startsWith("/")) url = `/${url}`;
			let output: string | null = null;
			if (url !== null) {
				const rel = url.replace(/^\/+/, "");
				output = url.endsWith("/") ? path.join(dirs.output, rel, "index.html") : path.join(dirs.output, rel);
				// `permalink: /about/index.html` writes that file; its URL is `/about/`.
				if (url.endsWith("/index.html")) url = url.slice(0, -10);
				if (!isInside(dirs.output, output) || rel.split("/").includes("..")) bail(`permalink ${show(url)} points outside the output directory`);
			}
			// `page.outputPath` is named as `page.inputPath` is, from the project root (`./dist/about/index.html`):
			// the machine's whole path made a page that prints it another page on every machine.
			data.page = basePage(url ?? false, output === null ? false : this.display(output), pageDate);
			if (this.locales) Object.assign(data.page, { lang, translations: NO_TRANSLATIONS });
			// Like js-yaml, front matter dates become real dates.
			if (data.date !== undefined && data.date !== null) data.date = pageDate;
			delete data.collections;

			const excluded = Boolean(data.excludeFromCollections);
			const inCollections = !excluded && !tpl.plainCopy && (index === 0 || Boolean(pagination?.addAllPagesToCollections));
			pages.push({ index: -1, tpl, data, url, output, date: pageDate, when: fromFile ? UNDATED : BigInt(pageDate.getTime()) * 1_000_000n, inCollections, ...(layouts ? { layouts } : {}) });
		}

		// Fill in pagination hrefs now that every page has a URL.
		if (pagination && pages.length) {
			const hrefs = pages.map((p) => p.url ?? undefined);
			const n = pages.length;
			pages.forEach((page, i) => {
				const previous = i > 0 ? hrefs[i - 1] : undefined, next = i + 1 < n ? hrefs[i + 1] : undefined;
				Object.assign(page.data.pagination, {
					hrefs,
					href: { previous, next, first: hrefs[0], last: hrefs[n - 1] },
					previousPageHref: previous,
					nextPageHref: next,
					firstPageHref: hrefs[0],
					lastPageHref: hrefs[n - 1],
				});
			});
		}
		return pages;
	}

	/**
	 * Gives a page paginated over a collection the items from the finished collections. The
	 * first pass had the collections as they were before these pages joined them, enough to
	 * count the pages and work out URLs.
	 */
	refreshPagination(page: Page): void {
		const p = page.data.pagination;
		if (!isPlainObject(p) || typeof p.data !== "string" || !p.data.startsWith("collections.")) return;
		this.checkPaginationAlias(p, page.tpl.input);
		const items = paginationItems(p, p.data, getPath(this.collections, p.data.slice(12)));
		const size = paginationSize(p);
		const chunks: unknown[][] = [];
		for (let i = 0; i < items.length; i += size) chunks.push(items.slice(i, i + size));
		const chunk = chunks[typeof p.pageNumber === "number" ? p.pageNumber : 0] ?? [];
		p.items = chunk;
		p.pages = chunks.map((c) => (size === 1 ? c[0] : c));
		if (typeof p.alias === "string" && chunk.length) page.data[p.alias] = size === 1 ? chunk[0] : chunk;
	}

	/** Renders a `permalink` or `computed` string with the page's own template language. */
	private async renderDataString(tpl: Tpl, what: "permalink" | "computed", text: string, data: Data): Promise<string> {
		const ctx: RenderContext = { name: `${tpl.rel} (${what})`, inputPath: tpl.input, kind: what };
		return this.engines.get(dataStringEngine(tpl, this.config)).render(text, data, ctx);
	}

	private async renderComputed(value: unknown, data: Data, tpl: Tpl): Promise<unknown> {
		if (typeof value === "string") return hasTags(tpl, this.config, value) ? this.renderDataString(tpl, "computed", value, data) : value;
		if (isPlainObject(value)) {
			const out: Data = {};
			for (const [k, v] of Object.entries(value)) out[k] = await this.renderComputed(v, data, tpl);
			return out;
		}
		// A function (from a JavaScript data file) gets the page's data.
		if (typeof value === "function") {
			try { return await settle(value(data), "a computed value"); } catch (e) { throw new BuildError(describeThrown(e, this.dirs.root)); }
		}
		return value;
	}

	private checkConflicts(): void {
		const seen = new Map<string, string>();
		// By the two templates, in the order found: a paginated template whose pages share a
		// permalink conflicts at every path (v8 #6: 58 lines of `blog/tag.njk and blog/tag.njk both
		// write to ...`), which is one mistake, said once with how many paths.
		const groups = new Map<string, { first: string; second: string; input: string; outputs: string[] }>();
		for (const p of this.pages) {
			if (p.output === null) continue;
			const other = seen.get(p.output);
			if (other !== undefined) {
				const key = `${other}\0${p.tpl.rel}`;
				const group = groups.get(key) ?? { first: other, second: p.tpl.rel, input: p.tpl.input, outputs: [] };
				group.outputs.push(p.output);
				groups.set(key, group);
			}
			seen.set(p.output, p.tpl.rel);
		}
		if (!groups.size) return;
		const errors = [...groups.values()].map(({ first, second, input, outputs }) => {
			const paths = [...new Set(outputs)].map((o) => this.display(o));
			// Each path's first page, and the ones after it that conflict.
			const pages = paths.length + outputs.length;
			const who = first === second ? `${first} makes ${pages} pages that write to` : `${first} and ${second} both write to`;
			const where = paths.length === 1 ? paths[0] : `${paths.length} paths: ${paths.slice(0, 3).join(", ")}${paths.length > 3 ? `, and ${paths.length - 3} more` : ""}`;
			const why = first === second ? " (its pages share a permalink: give each page a part of its own, like `{{ pagination.pageNumber }}`)" : "";
			return [`${who} ${where}${why}`, input] as const;
		});
		const message = `output conflicts (two sets of tracks lead to the same place):\n  - ${errors.map(([m]) => m).join("\n  - ")}`;
		throw new Diagnostics(message, errors.map(([m, input]) => errorOf("conflict", m, { file: this.display(input) })));
	}

	// ---- collections ---------------------------------------------------------------------------

	/** What collections hold for a page. Its content is rendered when it's first read. */
	private itemOf(page: Page): Data {
		if (page.item) return page.item;
		const site = this;
		let withBody: Data | undefined;
		const item: Data = {
			url: page.url ?? false,
			date: page.date,
			inputPath: page.data.page.inputPath,
			fileSlug: page.tpl.fileSlug,
			filePathStem: page.tpl.filePathStem,
			outputPath: page.output === null ? false : this.display(page.output),
			// `page` with `headings` and `excerpt` from the rendered body.
			get page() { return withBody ??= site.pageWithBody(page); },
			data: page.data,
			get templateContent() { return site.contentOf(page); },
			get content() { return site.contentOf(page); },
		};
		if (incremental(this.config) && this.usesFileTime(page.tpl)) this.watchDates(item, `${page.tpl.input}\0${page.url}`, ["date"]);
		return page.item = item;
	}

	private mkdocsPages: NavPage[] | undefined;
	/**
	 * With `mkdocsTemplates`: MkDocs' `nav` for `page` (null for the 404 page), its MkDocs page,
	 * and its `base_url`. The site's Markdown pages in the input folder are the nav's pages.
	 */
	mkdocsContext(page: Page | null): { nav: Data; page: Data | null; base_url: string } {
		const mk = this.mkdocs!;
		const { dirs } = this;
		const isDoc = (p: Page) => p.url !== null && /\.(?:md|markdown)$/i.test(p.tpl.input) && isInside(dirs.input, p.tpl.input);
		this.mkdocsPages ??= this.pages.filter(isDoc).map((p): NavPage => {
			let heading: string | null | undefined;
			return {
				src: relative(dirs.input, p.tpl.input),
				url: p.url!,
				title: typeof p.data.title === "string" ? p.data.title : null,
				meta: Object.fromEntries(p.tpl.frontKeys.map((k) => [k, p.data[k]])),
				firstHeading: () => (heading !== undefined ? heading : (heading = /^#[ \t]+(.+?)[ \t#]*$/m.exec(p.tpl.body)?.[1] ?? null)),
			};
		});
		const { nav, page: own } = buildNav(mk, this.mkdocsPages, page && isDoc(page) ? relative(dirs.input, page.tpl.input) : null);
		return { nav, page: own, base_url: own ? relativeUrl(".", String(own.url)) : sitePath(mk) };
	}

	/** `page` as layouts and collections see it: with `headings` and `excerpt` from the rendered body, read when they're asked for. */
	pageWithBody(page: Page): Data {
		const site = this;
		let found: ReturnType<typeof headings> | undefined;
		// The page's own properties as they're defined, so a date watched while serving
		// (`watchDates`) is read when something reads it, not by the copy.
		const properties = Object.getOwnPropertyDescriptors(page.data.page);
		// A preliminary collection can keep this object before translation groups are complete.
		if (this.locales) properties.translations = { enumerable: true, get: () => page.data.page.translations };
		return Object.defineProperties(Object.defineProperties({}, properties), {
			// Not remembered until the page has rendered: a read before that (from `computed`, which
			// runs before any page renders) gets an empty list, and a later one the real headings.
			headings: {
				enumerable: true,
				get() {
					if (found) return found;
					const html = site.contentOf(page);
					return html === undefined ? [] : (found = headings(html));
				},
			},
			excerpt: { enumerable: true, get() { return excerpt(site.contentOf(page) ?? ""); } },
		});
	}

	async buildCollections(): Promise<void> {
		const members = this.pages.filter((p) => p.inCollections);
		members.sort((a, b) => (a.when < b.when ? -1 : a.when > b.when ? 1 : comparePaths(a.tpl.input, b.tpl.input) || a.index - b.index));
		const all = members.map((p) => this.itemOf(p));
		const collections: Data = { all };
		const byTag = new Map<string, Data[]>();
		members.forEach((p, i) => {
			if (!Array.isArray(p.data.tags)) return;
			for (const tag of p.data.tags) {
				const name = String(tag);
				if (!byTag.has(name)) byTag.set(name, []);
				byTag.get(name)!.push(all[i]);
			}
		});
		for (const [tag, items] of byTag) collections[tag] = items;
		const pages = collectionApi(all);
		for (const [name, fn] of this.config.collections) {
			const from = this.config.definedIn.get(`collections.${name}`);
			try { collections[name] = await settle(this.profile.time("collections", name, true, () => fn(pages as any), from), `collection \`${name}\``); } catch (e) { throw new BuildError(`collection \`${name}\` failed: ${describeThrown(e, this.dirs.root)}`); }
		}
		this.collections = collections;
	}
}

/** The collection API: every page in collections (oldest first). Each answer is a new list, so sorting one doesn't reorder `collections.posts`. */
function collectionApi(items: Data[]) {
	const tagsOf = (item: Data): unknown[] => (Array.isArray(item.data.tags) ? item.data.tags : []);
	return {
		all: () => [...items],
		byTag: (tag: unknown) => items.filter((item) => tagsOf(item).includes(String(tag))),
		byTags: (...tags: unknown[]) => items.filter((item) => tags.every((tag) => tagsOf(item).includes(String(tag)))),
		byGlob(globs: string | string[]) {
			const patterns = ([] as string[]).concat(globs).map((g) => globToRegExp(String(g), { loose: true }));
			return items.filter((item) => patterns.some((re) => re.test(String(item.inputPath).replace(/^\.\//, ""))));
		},
	};
}

// ---- helpers ---------------------------------------------------------------------------------

/**
 * Where an undated page sorts: after every dated one (its date is its file's time, which is nearly
 * always the newest, so a list in date order still reads in date order), and among the undated by
 * path, as Jekyll sorts them. A fresh checkout or one edit gives files new times, and collections
 * ordered by them changed with every clone (osg #13, v8 C9).
 */
const UNDATED = 1n << 80n;

/**
 * A folder Bundler installed gems into (`bundle install --path vendor/bundle`): `ruby/<version>/gems/`
 * inside it. Its files are Ruby gems' (Jekyll's own templates among them), not the site's, so the
 * walk skips it, as it skips `node_modules`. opensource.guide's `vendor/gems` was built as pages.
 */
function isBundlerInstall(dir: string): boolean {
	const ruby = path.join(dir, "ruby");
	if (!fs.existsSync(ruby)) return false;
	try {
		return fs.readdirSync(ruby).some((version) => fs.existsSync(path.join(ruby, version, "gems")));
	} catch {
		return false;
	}
}

/** A value as an error shows it. */
const show = (v: unknown) => { try { return JSON.stringify(v) ?? String(v); } catch { return String(v); } };

type GlobalDataFiles = Map<string, { file: string; value: unknown }>;

/** A global data path starts with its file's name and any enclosing data folders. */
function fileDataOrigin(files: GlobalDataFiles): DataOrigin {
	return (parts) => {
		for (let end = 1; end <= parts.length; end++) {
			const source = files.get(JSON.stringify(parts.slice(0, end)));
			if (source !== undefined) return { ...source, path: parts.slice(end) };
		}
		return { path: parts };
	};
}

/** Follow the same key precedence as a data merge, translating indices in joined lists. */
function mergeDataOrigin(base: Data, over: Data, deep: boolean, fromBase: DataOrigin, fromOver: DataOrigin): DataOrigin {
	return (parts: DataPath) => {
		let lower = base, upper = over;
		for (const [i, key] of parts.entries()) {
			if (!Object.hasOwn(upper, key)) return Object.hasOwn(lower, key) || i === 0 ? fromBase(parts) : fromOver(parts);
			if (!deep || !Object.hasOwn(lower, key)) return fromOver(parts);
			const before = lower[key], after = upper[key];
			const index = parts[i + 1];
			// Like merge(), top-level render lists replace earlier lists.
			if (typeof index === "number" && Array.isArray(before) && Array.isArray(after) && !(i === 0 && key === "render")) {
				return index < before.length ? fromBase(parts) : fromOver([...parts.slice(0, i + 1), index - before.length, ...parts.slice(i + 2)]);
			}
			if (!isPlainObject(before) || !isPlainObject(after)) return fromOver(parts);
			lower = before;
			upper = after;
		}
		return fromOver(parts);
	};
}

/** Files at the top of a theme's folder that are about the theme, not part of it. */
function isThemeMeta(name: string): boolean {
	const stem = name.split(".")[0].toUpperCase();
	return ["README", "LICENSE", "LICENCE", "CHANGELOG", "CONTRIBUTING", "PACKAGE", "PACKAGE-LOCK", "PNPM-LOCK", "SSQCH"].includes(stem) || name === "jsconfig.json";
}

/**
 * Other generators' front-matter keys that are aliases here, as ssqch's: `eleventyComputed` is
 * `computed`, `redirect_from` is `aliases`, and so on. One layer of the cascade at a time (a
 * data file, front matter), before it's merged, so a page's `computed` is still above its
 * folder's `eleventyComputed`. Both names in one layer is an error. Changes `data`.
 */
export function aliasDataKeys(data: Data): void {
	for (const row of FRONT_MATTER_ALIASES) {
		if (!(row.word in data)) continue;
		const value = data[row.word];
		delete data[row.word];
		if (row.ssqch in data) bail(`\`${row.word}\` and \`${row.ssqch}\` are two names for one key; set one of them`);
		data[row.ssqch] = value;
		aliasUsed(row);
	}
}
const FRONT_MATTER_ALIASES = equivalents.TABLE.filter((e) => e.kind === "frontMatter" && e.alias);

/** The items a pagination goes over: `source` as a list (an object's keys), with `filter` and `reverse` applied. */
function paginationItems(p: Data, from: string, source: unknown): unknown[] {
	let items: unknown[];
	if (Array.isArray(source)) items = [...source];
	else if (isPlainObject(source)) items = Object.keys(source);
	else if (source === undefined || source === null) bail(`pagination data \`${from}\` is undefined`);
	else bail(`pagination data \`${from}\` is a ${typeof source}, not a list`);
	if (Array.isArray(p.filter)) items = items.filter((item) => !p.filter.some((out: unknown) => sameValue(out, item)));
	if (p.reverse) items.reverse();
	return items;
}

const paginationSize = (p: Data) => (typeof p.size === "number" && p.size >= 1 ? Math.trunc(p.size) : 1);

/**
 * The engines named by a template's `render` data: one name (`md`), a comma-separated chain
 * (`"liquid, md"`), a list (`[liquid, md]`), or `false` to write the body as it is.
 */
function renderEngines(v: unknown): string[] {
	if (v === false) return [];
	let names: string[];
	if (typeof v === "string") names = v.split(",").map((s) => s.trim()).filter(Boolean);
	else if (Array.isArray(v)) names = v.map((item) => (typeof item === "string" ? item.trim() : bail(`\`render\` list items must be engine names, not ${typeof item}`)));
	else bail(`\`render\` must be an engine name (\`md\`), a list of names, or false, not ${typeof v}`);
	if (!names.length) bail("`render` is empty: name an engine (`md`), or use `render: false` to skip processing");
	return names;
}

/** Whether a computed value is worked out from the page's data: a string with template tags. */
const dependsOnPage = (value: string) => value.includes("{{") || value.includes("{%") || value.includes("<%");

/**
 * Whether a page's `computed` reads `collections`: a string that mentions it, or a function whose
 * source does (`(data) => data.collections.articles`), at any depth.
 */
export function readsCollections(computed: unknown): boolean {
	if (typeof computed === "string") return computed.includes("collections");
	if (typeof computed === "function") return Function.prototype.toString.call(computed).includes("collections");
	if (Array.isArray(computed)) return computed.some(readsCollections);
	if (isPlainObject(computed)) return Object.values(computed).some(readsCollections);
	return false;
}

/** The template language a page's data strings (`permalink`, `computed`) are written in: the first engine in its chain that isn't Markdown or plain text, or Edge for those. */
// A site's own engine (`engines: { mdit }`) isn't one either: it's usually a Markdown renderer, and
// a permalink through markdown-it came out as `<p>/blog/tags/{{ tag | slug }}/</p>` (found in a
// migration). So it's the first of ssqch's template languages in the chain, then the
// `markdownEngine` (what the site's Markdown pages read their tags with), then Edge.
const TEMPLATE_LANGUAGES = new Set(["edge", "njk", "jinja", "j2", "liquid", "hbs", "handlebars", "mustache", "ejs"]);
function dataStringEngine(tpl: Tpl, config: Config): string {
	const own = (e: string) => TEMPLATE_LANGUAGES.has(e) && !config.engines.has(e);
	const markdown = config.markdownEngine;
	return tpl.engines.find(own) ?? (markdown !== null && own(markdown) ? markdown : "edge");
}

/** Whether a data string has tags in that language, so it needs rendering. */
function hasTags(tpl: Tpl, config: Config, s: string): boolean {
	return dataStringEngine(tpl, config) === "ejs" ? s.includes("<%") : s.includes("{{") || s.includes("{%");
}

/**
 * While serving: each template's bytes as the last build read them, with the size and time the
 * file had just before, so a rebuild reads again only what changed. Reading 10,000 pages took 175
 * ms of a rebuild's 321 ms "read" (stat-ing them, 23). The builder's process keeps it until the
 * configuration is read again, which starts a new one.
 */
const keptSources = new Map<string, { size: number; mtimeMs: number; bytes: Buffer }>();

/**
 * While serving (`incremental`; the dev server's design, stage 1): each template as the last build made it, reused
 * when its bytes are the very ones `keptSources` kept (unchanged), the shared inputs are the same
 * (`Site.sharedInputs`), its layouts' files are as they were, and its commit date (git dates) too.
 * Making them was 200 to 290 ms of a 10,000-page rebuild.
 */
/**
 * Whether rebuilds while serving keep templates and render only the pages an edit can reach (the
 * dev server's design, stage 3). On while serving; `SSQCH_INCREMENTAL=0` turns it off, for a page
 * that looks out of date: if it's right with it off, that's a bug in ssqch.
 */
export function incremental(config: Config): boolean {
	return config.serving && process.env.SSQCH_INCREMENTAL !== "0";
}

/** While serving: each template that can't be kept as it was last made, its bytes, a hash of its data, and what else it came from (`loadTemplate`). */
const remadeTemplates = new Map<string, { bytes: Buffer; data: string; mark: string }>();

/** While serving with templates kept: the last build's template files and the shared inputs they were made from, for `Site.added` and `Site.gone`. */
let lastPages: { shared: string; files: Set<string> } | undefined;

const keptTemplates = new Map<string, { bytes: Buffer; shared: string; commit: number | undefined; time: number | undefined; layouts: Array<[string, string]>; front: string; tpl: Tpl }>();

/**
 * Data as bytes to hash (`sharedInputs`), as `v8.serialize` writes it, with each function as a
 * number of its own: the same function object is the same number from one build to the next.
 * A function comes from a module the builder loaded (a JavaScript data file's `computed`), and a
 * change to one starts a new builder, so the same object means the same code. Without functions,
 * serializing is all it does.
 */
function serializedData(value: unknown): Buffer {
	try { return v8.serialize(value); } catch { /* a function, most likely: numbered below */ }
	const copies = new Map<object, unknown>();
	const copy = (item: unknown): unknown => {
		if (typeof item === "function") {
			let id = functionIds.get(item);
			if (id === undefined) functionIds.set(item, id = ++functionsSeen);
			return `\0function ${id}`;
		}
		if (item === null || typeof item !== "object" || item instanceof Date || item instanceof RegExp || ArrayBuffer.isView(item)) return item;
		const done = copies.get(item);
		if (done !== undefined) return done;
		if (Array.isArray(item)) {
			const out: unknown[] = [];
			copies.set(item, out);
			for (const entry of item) out.push(copy(entry));
			return out;
		}
		if (item instanceof Map) {
			const out = new Map();
			copies.set(item, out);
			for (const [key, entry] of item) out.set(copy(key), copy(entry));
			return out;
		}
		if (item instanceof Set) {
			const out = new Set();
			copies.set(item, out);
			for (const entry of item) out.add(copy(entry));
			return out;
		}
		const out: Record<string, unknown> = {};
		copies.set(item, out);
		for (const key of Object.keys(item)) out[key] = copy((item as Record<string, unknown>)[key]);
		return out;
	};
	return v8.serialize(copy(value));
}
/** Weakly, so a data function that makes new functions each build doesn't keep the old ones for the server's life. */
const functionIds = new WeakMap<Function, number>();
let functionsSeen = 0;

/** A file's size and time, as one string: what tells it's as it was. */
function fileMark(file: string): string {
	const stat = fs.statSync(file, { throwIfNoEntry: false });
	return stat ? `${stat.size}:${stat.mtimeMs}` : "gone";
}

/**
 * Reads files through Node's thread pool, 64 at a time. A file's bytes are decoded when its
 * template is read, where an error can name it. With `changed` (serving), a file whose size and
 * time are what they were when it was last read is taken as it was, unless it's one of the files
 * (or in a folder: Windows names the folder) whose change started this build. A file is stat-ed
 * before it's read, so one written in between is read again next time, never kept stale.
 */
async function readAll(files: string[], changed?: ReadonlySet<string>): Promise<Buffer[]> {
	const out = new Array<Buffer>(files.length);
	let next = 0;
	const named = (file: string) => changed!.has(file) || changed!.has(path.dirname(file));
	await Promise.all(Array.from({ length: Math.min(64, files.length) }, async () => {
		while (next < files.length) {
			const i = next++;
			const file = files[i];
			if (!changed) {
				out[i] = await fs.promises.readFile(file);
				continue;
			}
			const stat = fs.statSync(file, { throwIfNoEntry: false });
			const was = keptSources.get(file);
			if (stat && was && was.size === stat.size && was.mtimeMs === stat.mtimeMs && !named(file)) {
				out[i] = was.bytes;
				continue;
			}
			const bytes = await fs.promises.readFile(file);
			if (stat) keptSources.set(file, { size: stat.size, mtimeMs: stat.mtimeMs, bytes });
			out[i] = bytes;
		}
	}));
	return out;
}

/** Runs every job, then reports all failures together rather than just the first. */
export async function collectErrors<T>(jobs: Array<() => T | Promise<T>>): Promise<T[]> {
	const ok: T[] = [];
	const failed: unknown[] = [];
	for (const job of jobs) {
		try { ok.push(await job()); } catch (e) { failed.push(e); }
	}
	if (failed.length) throw errorsTogether(failed);
	return ok;
}

/** Several failures as one error: the first ten listed, and each one apart for `ssqch build --format json`. */
export function errorsTogether(failed: unknown[]): Diagnostics {
	const messages = failed.map(messageOf);
	const items: Diagnostic[] = failed.flatMap((e, i) => ((e instanceof Diagnostics || e instanceof BuildError) && e.items ? e.items : [errorOf("", messages[i])]));
	const listed = sameErrorsTogether(messages);
	return new Diagnostics(`${failed.length} error(s):\n  - ${listed.slice(0, 10).join("\n  - ")}${listed.length > 10 ? "\n  ..." : ""}`, items);
}

/**
 * One line for the same error on several pages: a layout's mistake fails every page that uses it
 * (vuejs.org's move: one unknown Jinja test, 86 times). The first page's line, and how many more.
 */
export function sameErrorsTogether(messages: string[]): string[] {
	// Where a message names its page: `in <page>: `, `rendering layout <layout> for <page>: `,
	// `rendering <page> with `. The rest, with the page left out, is the error.
	const PAGE = /^(?:in |rendering layout [^\s]+ for |rendering )([^\s:]+?\.[A-Za-z0-9]+)(?:: | with )/;
	// A paginated page's item (` (item 2 of snacks, "Moss Mix")`) is where, not what: the same
	// error on two items is one line, and the "more" names each item.
	const ITEM = / \((?:item|page) \d+ of [^)]*\)(?=: )/;
	const keyOf = (m: string): [string, string] | undefined => {
		const found = PAGE.exec(m);
		if (!found) return undefined;
		const at = found[0].indexOf(found[1]);
		const rest = m.slice(at + found[1].length);
		const item = ITEM.exec(rest);
		const key = m.slice(0, at) + "\0" + (item ? rest.slice(0, item.index) + rest.slice(item.index + item[0].length) : rest);
		return [key, item ? `${found[1]}${item[0]}` : found[1]];
	};
	const pages = new Map<string, string[]>();
	for (const m of messages) {
		const key = keyOf(m);
		if (key) pages.set(key[0], [...(pages.get(key[0]) ?? []), key[1]]);
	}
	const out: string[] = [];
	const said = new Set<string>();
	for (const m of messages) {
		const key = keyOf(m);
		const all = key ? pages.get(key[0])! : [];
		if (!key || all.length === 1) { out.push(m); continue; }
		if (said.has(key[0])) continue;
		said.add(key[0]);
		const more = all.slice(1);
		out.push(`${m} (and ${more.length} more ${more.length === 1 ? "page" : "pages"} with the same error: ${more.slice(0, 3).join(", ")}${more.length > 3 ? ", ..." : ""})`);
	}
	return out;
}
