// Trace resolves the current source. The files below are evidence from the existing build.
import fs from "node:fs";
import path from "node:path";
import type { Config } from "./config.ts";
import { decodeEntities } from "./content.ts";
import { bail } from "./diagnostics.ts";
import { rewriteHtml } from "./html.ts";
import { inSite, resolve } from "./modules/links.ts";
import { compareText, relative, walkFiles } from "./paths.ts";
import { publicationFiles, publicationXml, publicationXmlFile } from "./publication-files.ts";
import { quoted } from "./quote.ts";
import { field } from "./trace.ts";
import type { Trace } from "./trace.ts";

interface PageLinks {
	anchors: Array<{ href: string; navigation: boolean }>;
	base?: string;
	canonical?: string;
}

function scanPage(html: string): PageLinks {
	const found: PageLinks = { anchors: [] };
	let nav = 0;
	let template = 0;
	rewriteHtml(html, {
		tag(tag) {
			if (tag.namespace !== "html") return;
			if (tag.name === "template") template++;
			if (template !== 0) return;
			if (tag.name === "nav") nav++;
			const href = tag.get("href");
			if (href === undefined) return;
			if (tag.name === "a") found.anchors.push({ href: decodeEntities(href), navigation: nav > 0 });
			if (tag.name === "base") found.base ??= decodeEntities(href);
			if (tag.name === "link" && tag.get("rel")?.toLowerCase().split(/\s+/).includes("canonical")) found.canonical ??= decodeEntities(href);
		},
		endTag(name) {
			if (name === "template" && template > 0) template--;
			else if (name === "nav" && template === 0 && nav > 0) nav--;
		},
	});
	return found;
}

function webUrl(value: unknown): URL | undefined {
	const url = typeof value === "string" ? URL.parse(value) : null;
	return url && (url.protocol === "http:" || url.protocol === "https:") ? url : undefined;
}

// Resolve URLs as written in a browser first, and turn their paths into files as the link checker
// does. An existing exact file wins over a clean URL for a file beside it.
function fileFor(pathname: string, base: string, files: Set<string>, expected: string): string | undefined {
	const resolved = resolve("/", pathname)?.[0];
	const local = resolved === undefined ? undefined : inSite(resolved, base);
	if (local === undefined) return undefined;
	const rel = local.slice(1);
	const exists = (file: string) => files.has(file) || file === expected;
	if (local.endsWith("/")) return exists(rel + "index.html") ? rel + "index.html" : undefined;
	return [rel, rel + ".html", rel + "/index.html"].find(exists);
}

function siteOrigin(traced: Trace, files: string[], has: Set<string>, read: (file: string) => string, base: string, page: string, llmsAddress?: string): string | undefined {
	const fromData = webUrl(field(traced, "site.url")?.value);
	if (fromData) return fromData.origin;

	if (has.has("robots.txt")) {
		for (const line of read("robots.txt").matchAll(/^\s*sitemap:[ \t]*(\S+)/gim)) {
			const url = webUrl(line[1]);
			if (url && fileFor(url.pathname, base, has, "")?.endsWith(".xml")) return url.origin;
		}
	}
	const xml = files.filter(publicationXmlFile);
	let feedOrigin: string | undefined;
	for (const file of xml) {
		const publication = publicationXml(read(file));
		if (publication.kind === "sitemap") {
			for (const href of publication.urls) {
				const url = webUrl(href);
				if (url && fileFor(url.pathname, base, has, page) !== undefined) return url.origin;
			}
		}
		const self = webUrl(publication.self);
		if (self && fileFor(self.pathname, base, has, "") === file) feedOrigin ??= self.origin;
	}
	if (feedOrigin) return feedOrigin;
	const fromLlms = webUrl(llmsAddress);
	if (fromLlms) return fromLlms.origin;
	for (const file of new Set(["index.html", page])) {
		if (!has.has(file) || !/\.html?$/i.test(file)) continue;
		const canonical = webUrl(scanPage(read(file)).canonical);
		if (canonical && fileFor(canonical.pathname, base, has, "") === file) return canonical.origin;
	}
	return undefined;
}

/** Where a page was written, listed, linked and copied in this build. */
export function traceOutput(config: Pick<Config, "root" | "output" | "base" | "llmsAddress">, traced: Trace) {
	const { inputPath, url, outputPath } = traced;
	if (url === null || outputPath === null) bail(`${quoted(inputPath)} has no URL or output file with \`permalink: false\`. Set a permalink and run \`ssqch build\` to publish it.`);
	const folder = path.resolve(config.root, config.output);
	const output = relative(config.root, folder) || ".";
	if (!fs.lstatSync(folder, { throwIfNoEntry: false })?.isDirectory()) bail(`${quoted(output)} is not a build directory. Run \`ssqch build\` first, or use --output to name the build folder.`);
	const files = walkFiles(folder).map((file) => relative(folder, file)).sort(compareText);
	const has = new Set(files);
	const read = (file: string) => fs.readFileSync(path.join(folder, file), "utf8");
	const page = relative(folder, path.resolve(config.root, outputPath));
	const base = config.base === "" ? "" : resolve("/", config.base)?.[0] ?? config.base;
	const knownOrigin = siteOrigin(traced, files, has, read, base, page, config.llmsAddress);
	const origin = knownOrigin ?? "https://ssqch.invalid";
	const hasAuthority = (href: string) => /^(?:[a-z][a-z\d+.-]*:|[/\\]{2})/i.test(href.replace(/[\t\n\r]/g, "").replace(/^[\x00-\x20]+/, ""));
	const documentUrl = (file: string) => {
		// Relative links on an index page use its directory, including when written as index.html.
		const name = file.replace(/(^|\/)index\.html$/, "$1").split("/").map(encodeURIComponent).join("/");
		return origin + config.base + "/" + name;
	};
	const matchesUrl = (href: string, from: string, target: string) => {
		if (knownOrigin === undefined && hasAuthority(href)) return false;
		const dest = URL.parse(href, from);
		return dest?.origin === origin && fileFor(dest.pathname, base, has, target) === target;
	};

	const linkedFrom: string[] = [];
	const navigationFrom: string[] = [];
	for (const file of files) {
		if (file === page || !/\.html?$/i.test(file)) continue;
		const { anchors, base: baseHref } = scanPage(read(file));
		if (knownOrigin === undefined && baseHref !== undefined && hasAuthority(baseHref)) continue;
		const document = documentUrl(file);
		const from = baseHref === undefined ? document : URL.parse(baseHref, document)?.href ?? document;
		let linked = false;
		for (const anchor of anchors) {
			if (!matchesUrl(anchor.href, from, page)) continue;
			linked = true;
			if (anchor.navigation) {
				navigationFrom.push(file);
				break;
			}
		}
		if (linked) linkedFrom.push(file);
	}
	return {
		schemaVersion: 1,
		inputPath, url, outputPath, output, pagePresent: has.has(page), linkedFrom, navigationFrom,
		...publicationFiles(files, read, page, (href, fromFile, targetFile) => matchesUrl(href, documentUrl(fromFile), targetFile)),
		unknown: ["custom search indexes", "scripts"],
	};
}

export function traceOutputText(report: ReturnType<typeof traceOutput>): string {
	let truncated = false;
	const listed = (label: string, files: string[]) => {
		const shown = files.slice(0, 5).map(quoted).join(", ");
		truncated ||= files.length > 5;
		return `${label} (${files.length})${shown ? `  ${shown}` : ""}${files.length > 5 ? " …" : ""}`;
	};
	return [
		`${report.url} in ${quoted(report.output)}`,
		`Source  ${quoted(report.inputPath)} (current source, with beforeBuild hooks). The output may be stale. Run \`ssqch build\` with the same options to refresh it.`,
		`Page file  ${quoted(report.outputPath)} (${report.pagePresent ? "present" : "missing"})`,
		listed("HTML pages linking here", report.linkedFrom),
		listed("HTML pages linking here in navigation", report.navigationFrom),
		listed("Sitemaps", report.sitemaps),
		listed("Feeds", report.feeds),
		listed("llms.txt listings", report.llmsLists),
		`Markdown copy  ${report.markdownCopy === null ? "none" : quoted(report.markdownCopy)}`,
		listed("Markdown files linking here", report.markdownLinkedFrom),
		`Copied in llms-full.txt  ${report.llmsFullCopy ? "yes" : "no"}`,
		`Outside this check  ${report.unknown.join(", ")}`,
		...(truncated ? ["Use --format json for the complete file lists."] : []),
		"",
	].join("\n");
}
