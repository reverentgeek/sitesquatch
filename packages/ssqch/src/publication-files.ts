// What the publication files say about one page, read from the built site.
import { escapeHtml } from "./content.ts";
import { markdownEngine } from "./engines/markdown.ts";
import { rewriteHtml } from "./html.ts";
import { defaultMarkdownOptions } from "./markdown-options.ts";
import { copyUrl } from "./modules/llms.ts";
import { unescapeXml } from "./modules/links.ts";
import { compareText } from "./paths.ts";

export interface PublicationFiles {
	sitemaps: string[];
	feeds: string[];
	llmsLists: string[];
	markdownCopy: string | null;
	markdownLinkedFrom: string[];
	llmsFullCopy: boolean;
}

export const publicationXmlFile = (file: string) => /\.(?:xml|atom|rss)$/i.test(file);

interface PublicationXml {
	kind?: "sitemap" | "feed";
	urls: string[];
	self?: string;
}

// Keep a path through the XML so that a feed's own <link>, an entry's <id> and anything in its
// body can't stand in for the entry's permalink. CDATA and comments can hold whole HTML pages.
const XML_TOKEN = /<!--[^]*?(?:-->|$)|<!\[CDATA\[[^]*?(?:\]\]>|$)|<\?[^]*?(?:\?>|$)|<(\/?)((?:[\w.-]+:)?[a-zA-Z][\w.-]*)(?=[\s/>])((?:"[^"]*"|'[^']*'|[^"'<>])*)>/g;
const XML_TEXT = /<!--[^]*?-->|<!\[CDATA\[([^]*?)\]\]>|([^<]+)/g;

function xmlText(text: string): string {
	let result = "";
	let end = 0;
	for (const match of text.matchAll(XML_TEXT)) {
		if (match.index !== end) return "";
		end += match[0].length;
		result += match[1] ?? unescapeXml(match[2] ?? "");
	}
	return end === text.length ? result.trim() : "";
}

export function publicationXml(xml: string): PublicationXml {
	const result: PublicationXml = { urls: [] };
	const stack: Array<{ name: string; end: number }> = [];
	for (const tag of xml.matchAll(XML_TOKEN)) {
		if (tag[2] === undefined) continue;
		const name = tag[2].split(":").at(-1)!;
		if (stack.length === 0) {
			if (name === "urlset") result.kind = "sitemap";
			else if (name === "feed" || name === "rss") result.kind = "feed";
			else break;
		}
		const closing = tag[1] === "/";
		if (!closing) stack.push({ name, end: tag.index + tag[0].length });
		const at = stack.map((part) => part.name).join("/");
		if (closing) {
			const opened = stack.pop();
			if (opened?.name !== name) return { urls: [] };
			if (at === "urlset/url/loc" || at === "rss/channel/item/link") {
				const href = xmlText(xml.slice(opened.end, tag.index));
				if (href) result.urls.push(href);
			}
			if (stack.length === 0) break;
		} else {
			if (at === "feed/entry/link" || at === "feed/link" || at === "rss/channel/link") {
				const attrs = new Map([...tag[3].matchAll(/([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)].map((attr) => [attr[1], unescapeXml(attr[2] ?? attr[3])]));
				const href = attrs.get("href");
				const rel = attrs.get("rel");
				if (href && at === "feed/entry/link" && (rel === undefined || rel === "alternate")) result.urls.push(href);
				if (href && at !== "feed/entry/link" && rel === "self") result.self ??= href;
			}
			if (tag[3].endsWith("/")) stack.pop();
		}
	}
	return stack.length === 0 ? result : { urls: [] };
}

export function publicationFiles(files: string[], read: (file: string) => string, pageFile: string, matches: (href: string, fromFile: string, targetFile: string) => boolean): PublicationFiles {
	const copy = copyUrl(pageFile);
	const unique = new Set(files);
	const result: PublicationFiles = { sitemaps: [], feeds: [], llmsLists: [], markdownCopy: unique.has(copy) ? copy : null, markdownLinkedFrom: [], llmsFullCopy: false };
	// Use the Markdown engine to distinguish links from examples, and to resolve reference links.
	const markdown = markdownEngine({ ...defaultMarkdownOptions(), autolinks: false });
	for (const file of [...unique].sort(compareText)) {
		if (publicationXmlFile(file)) {
			const { kind, urls } = publicationXml(read(file));
			if (urls.some((url) => matches(url, file, pageFile))) {
				(kind === "sitemap" ? result.sitemaps : result.feeds).push(file);
			}
			continue;
		}

		const listing = /(^|\/)llms\.txt$/.test(file);
		const full = file === "llms-full.txt";
		if (!listing && !full && (file === copy || !/\.md$/i.test(file))) continue;
		let source = read(file);
		let header = "data-ssqch-trace-copy";
		if (full) {
			while (source.includes(header)) header += "-";
			// Preserve the generated entry boundaries through Markdown rendering. A header in a
			// code example or comment doesn't become an HTML tag the scanner can see.
			source = source.replace(/^---\r?\nurl: (\S+)\r?\n---$/gm, (_, href: string) => `<hr ${header}="${escapeHtml(href)}">`);
		}
		let inTargetSection = false;
		let linked = false;
		const listItems: boolean[] = [];
		const ignored: string[] = [];
		rewriteHtml(markdown.plain(source, false), {
			tag(tag) {
				if (["pre", "code", "template", "noscript"].includes(tag.name)) ignored.push(tag.name);
				if (ignored.length) return;
				if (listing && tag.name === "li") listItems.push(false);
				const entry = full && tag.name === "hr" ? tag.get(header) : undefined;
				if (entry !== undefined) {
					inTargetSection = matches(unescapeXml(entry), file, pageFile);
					result.llmsFullCopy ||= inTargetSection;
				}
				if (tag.name !== "a" || inTargetSection) return;
				const href = tag.get("href");
				if (!href) return;
				if (listing) {
					if (listItems.at(-1) !== false) return;
					listItems[listItems.length - 1] = true;
				}
				const url = unescapeXml(href);
				linked ||= matches(url, file, pageFile) || ((listing || result.markdownCopy !== null) && matches(url, file, copy));
			},
			endTag(name) {
				if (ignored.at(-1) === name) ignored.pop();
				else if (listing && name === "li" && !ignored.length) listItems.pop();
			},
		});
		if (linked) (listing ? result.llmsLists : result.markdownLinkedFrom).push(file);
	}
	return result;
}
