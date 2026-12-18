import fs from "node:fs";
import path from "node:path";
import { bail } from "./diagnostics.ts";
import { urlOf } from "./footprint.ts";
import { hasId, inSite, landsAt, redirectLines, ruleFor, scanHtml } from "./modules/links.ts";
import type { RedirectRule } from "./modules/links.ts";
import { compareText, isInside } from "./paths.ts";

export interface RedirectCheck {
	from: string;
	to: string;
	chain: string[];
	status: "ok" | "missing" | "loop" | "not-found" | "missing-anchor" | "unverified";
	reason?: string;
	missingIds?: string[];
}

const ORIGIN = "https://build.invalid";
const MAX_HOPS = 32;
const MAX_URL_LENGTH = 16 * 1024;
const MAX_READ = 32 * 1024 * 1024;
const isHtml = (file: string) => /\.html?$/i.test(file);
const matchPath = (pathname: string) => pathname.replace(/%[a-f0-9]{2}/gi, (encoded) => encoded.toUpperCase());

function safePath(file: string): boolean {
	return !/[\\\0]/.test(file) && !file.split("/").some((part) => part === "" || part === "." || part === "..")
		&& (path.sep !== "\\" || !file.includes(":"));
}

function outputFile(root: string, file: string): string | undefined {
	if (!safePath(file)) return undefined;
	try {
		const dir = fs.realpathSync.native(root);
		const real = fs.realpathSync.native(path.join(dir, file));
		return isInside(dir, real) && fs.statSync(real).isFile() ? real : undefined;
	} catch {
		return undefined;
	}
}

/** Read only regular files, and only the bytes present when opened. */
function readFile(file: string): string | undefined {
	try {
		const fd = fs.openSync(file, fs.constants.O_RDONLY | (fs.constants.O_NONBLOCK ?? 0) | (fs.constants.O_NOFOLLOW ?? 0));
		try {
			const stat = fs.fstatSync(fd);
			if (!stat.isFile() || stat.size > MAX_READ) return undefined;
			const bytes = Buffer.allocUnsafe(stat.size);
			let offset = 0;
			while (offset < bytes.length) {
				const n = fs.readSync(fd, bytes, offset, bytes.length - offset, offset);
				if (n === 0) return undefined;
				offset += n;
			}
			return bytes.toString("utf8");
		} finally {
			fs.closeSync(fd);
		}
	} catch {
		return undefined;
	}
}

/** The rule text, when the output inventory and the file itself agree it can be read. */
export function readOutputRedirects(after: string, afterFiles: string[]): string | undefined {
	const entry = path.join(after, "_redirects");
	const listed = afterFiles.includes("_redirects");
	if (!listed) {
		try {
			if (fs.lstatSync(entry, { throwIfNoEntry: false }) === undefined) return undefined;
		} catch {
			// If the entry cannot be inspected, report it as unreadable.
		}
	}
	const file = listed ? outputFile(after, "_redirects") : undefined;
	const text = file === undefined ? undefined : readFile(file);
	if (text === undefined) bail(`${entry}: cannot read redirect rules as a regular file within the output (up to ${MAX_READ / 1024 / 1024} MiB)`);
	return text;
}

interface Rule extends RedirectRule {
	code: string;
	conditional: boolean;
}

function readRules(text: string): Rule[] {
	const rules: Rule[] = [];
	for (const [source, ...columns] of redirectLines(text)) {
		const from = source.split("?", 1)[0];
		// Netlify's query matches can also be columns before the destination.
		let i = 0;
		while (/^[\w.-]+=/.test(columns[i] ?? "")) i++;
		const [to = "", status = "301", ...extra] = columns.slice(i);
		const code = status.replace(/!$/, "");
		rules.push({
			from: matchPath(new URL(ORIGIN + from).pathname),
			to,
			code,
			notFound: /^4\d\d$/.test(code),
			forced: status.endsWith("!"),
			conditional: i > 0 || source !== from || extra.length > 0,
		});
	}
	return rules;
}

function inferredBase(rules: Rule[], before: string, after: string, inventory: Set<string>): string {
	const firsts = new Set(rules.map((rule) => /^\/([^/*]+)\//.exec(rule.from)?.[1]));
	const first = firsts.size === 1 ? [...firsts][0] : undefined;
	if (first === undefined || first.startsWith(":")) return "";
	const folder = localPath(`/${first}`)?.slice(1);
	if (folder === undefined || !safePath(folder)) return "";
	if ([...inventory].some((file) => file === folder || file.startsWith(`${folder}/`))) return "";
	// Even an empty or filtered-out folder in either build can be the rule's literal prefix.
	try {
		const absent = [before, after].every((root) => fs.lstatSync(path.join(root, folder), { throwIfNoEntry: false }) === undefined);
		return absent ? `/${first}` : "";
	} catch {
		return "";
	}
}

/** Decode each URL segment separately. Escaped path separators have host-specific behavior. */
function localPath(pathname: string): string | undefined {
	try {
		const parts = pathname.split("/").map(decodeURIComponent);
		return parts.some((part) => /[/\\\0]/.test(part) || part === "." || part === "..") ? undefined : parts.join("/");
	} catch {
		return undefined;
	}
}

function servedFile(local: string, inventory: Set<string>): string | undefined {
	const rel = local.slice(1);
	return (local.endsWith("/") ? [`${rel}index.html`] : [rel, `${rel}.html`, `${rel}/index.html`])
		.find((file) => inventory.has(file));
}

function pathOf(file: string): string {
	return urlOf(file).split("/").map(encodeURIComponent).join("/");
}

const shown = (url: URL) => url.href.slice(ORIGIN.length);
const explicitScheme = /^[A-Za-z][A-Za-z0-9+.-]*:/;

function nextUrl(to: string, current: URL): URL | undefined {
	to = to.trim();
	if (to === "" || to.startsWith("//") || explicitScheme.test(to) || /[\\\x00-\x1f]/.test(to)) return undefined;
	const url = URL.parse(to, current.href);
	if (url === null || url.origin !== ORIGIN) return undefined;
	// HTTP Location inherits the incoming fragment unless a new fragment is supplied.
	if (!to.includes("#") && current.hash) url.hash = current.hash;
	return url;
}

/** Verifies the rule that would answer each removed URL, with the final page's anchors. */
export function checkRedirects(before: string, after: string, removed: { url: string; file: string }[], afterFiles: string[], text = readOutputRedirects(after, afterFiles) ?? ""): RedirectCheck[] {
	const rules = readRules(text);
	if (rules.length === 0) return [];
	const inventory = new Set(afterFiles);
	const base = inferredBase(rules, before, after, inventory);
	const scans = new Map<string, { ids: Set<string>; refresh?: string } | undefined>();
	const safeTargets = new Map<string, string | undefined>();

	const targetOf = (url: URL, mount: string) => {
		const away = inSite(url.pathname, mount);
		const local = away === undefined ? undefined : localPath(away);
		return local === undefined ? undefined : servedFile(local, inventory);
	};
	const safeTarget = (file: string) => {
		if (!safeTargets.has(file)) safeTargets.set(file, outputFile(after, file));
		return safeTargets.get(file);
	};
	const scanTarget = (file: string) => {
		if (!scans.has(file)) {
			const html = readFile(file);
			const page = html === undefined ? undefined : scanHtml(html);
			scans.set(file, page === undefined ? undefined : { ids: page.ids, refresh: page.refresh });
		}
		return scans.get(file);
	};
	const results: RedirectCheck[] = [];
	for (const { url: from, file: oldFile } of removed) {
		const source = pathOf(oldFile);
		let current = new URL(ORIGIN + source);
		let mount = "";
		let target = targetOf(current, mount);
		let rule = ruleFor(rules, matchPath(current.pathname), target !== undefined);
		if (rule === undefined && base !== "") {
			mount = base;
			current = new URL(ORIGIN + base + source);
			target = targetOf(current, mount);
			rule = ruleFor(rules, matchPath(current.pathname), target !== undefined);
		}
		if (rule === undefined) continue;
		const chain = [shown(current)];
		const finish = (status: RedirectCheck["status"], reason?: string, missingIds?: string[]) => {
			results.push({ from, to: chain.at(-1)!, chain, status, ...(reason === undefined ? {} : { reason }), ...(missingIds === undefined ? {} : { missingIds }) });
		};
		const visited = new Set([shown(current)]);
		for (let hop = 0;; hop++) {
			let destination: string | undefined;
			let relativeTo = current;
			if (rule !== undefined) {
				destination = landsAt(rule.from, rule.to, matchPath(current.pathname), MAX_URL_LENGTH);
				if (destination === undefined) {
					finish("unverified", "the expanded redirect destination is too long");
					break;
				}
				if (rule.conditional || rule.notFound || !/^(301|302|303|307|308)$/.test(rule.code)) {
					const next = nextUrl(destination, current);
					if (destination) chain.push(next === undefined ? destination : shown(next));
					if (rule.conditional) finish("unverified", "the matching _redirects rule has request conditions");
					else if (rule.notFound) finish("not-found", `the matching _redirects rule returns HTTP ${rule.code}`);
					else finish("unverified", `the matching _redirects rule uses unsupported status ${rule.code}`);
					break;
				}
			} else {
				if (target === undefined) {
					if (inSite(current.pathname, mount) === undefined || localPath(current.pathname) === undefined) finish("unverified", "the destination has an unsupported path or is outside the output base");
					else finish("missing", "no file at the destination in the new output");
					break;
				}
				const file = safeTarget(target);
				const page = file !== undefined && isHtml(target) ? scanTarget(file) : undefined;
				if (file === undefined || (isHtml(target) && page === undefined)) {
					finish("unverified", "the destination file could not be read within the output");
					break;
				}
				destination = page?.refresh;
				if (destination === undefined) {
					let ids: string[];
					if (current.hash) {
						if (page === undefined) {
							finish("unverified", "cannot verify a fragment on a non-HTML destination");
							break;
						}
						const fragment = current.hash.slice(1);
						ids = hasId(page.ids, fragment) ? [] : [fragment];
					} else {
						const old = isHtml(oldFile) ? outputFile(before, oldFile) : undefined;
						const html = old === undefined ? undefined : readFile(old);
						if (isHtml(oldFile) && html === undefined) {
							finish("unverified", "the old page could not be read within the output to verify its anchors");
							break;
						}
						ids = html === undefined ? [] : [...scanHtml(html).ids].filter((id) => !page?.ids.has(id)).sort(compareText);
					}
					if (ids.length) finish("missing-anchor", "anchors are missing at the destination", ids);
					else finish("ok");
					break;
				}
				// A directory index is served at the slash URL, including its relative refreshes.
				if (target.endsWith("/index.html") && !current.pathname.endsWith("/") && !current.pathname.endsWith("/index.html")) {
					relativeTo = new URL(current);
					relativeTo.pathname += "/";
				}
			}
			if (hop >= MAX_HOPS) {
				finish("unverified", `the redirect chain exceeds ${MAX_HOPS} hops`);
				break;
			}
			if (destination.length > MAX_URL_LENGTH) {
				finish("unverified", "the redirect destination is too long");
				break;
			}
			const next = nextUrl(destination, relativeTo);
			if (next === undefined || (rule !== undefined && /(?:^|[/=?&]):[A-Za-z_][A-Za-z0-9_]*/.test(destination))) {
				if (destination) chain.push(destination);
				finish("unverified", "the redirect destination is external or unsupported");
				break;
			}
			current = next;
			const url = shown(current);
			if (url.length > MAX_URL_LENGTH) {
				finish("unverified", "the resolved redirect destination is too long");
				break;
			}
			chain.push(url);
			if (visited.has(url)) {
				finish("loop", "the redirect chain returns to a URL already visited");
				break;
			}
			visited.add(url);
			if (inSite(current.pathname, mount) === undefined) {
				finish("unverified", "the destination is outside the inferred output base");
				break;
			}
			target = targetOf(current, mount);
			rule = ruleFor(rules, matchPath(current.pathname), target !== undefined);
		}
	}
	return results;
}
