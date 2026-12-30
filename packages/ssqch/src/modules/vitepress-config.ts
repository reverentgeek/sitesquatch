// A VitePress site's config, for fromVitepress() and vuePlugin(): where it is, and the Markdown
// settings in it that decide a page's heading ids (`markdown.anchor.slugify`, `markdown.attrs`).
// Only vuePlugin() can read the config, with the site's Vite; without it, or when the config
// doesn't load, the build says which settings it left out: every link to a section would break
// and nothing else would show it (978 of pinia.vuejs.org's 1,187 ids).
import fs from "node:fs";
import path from "node:path";
import type { Config } from "../config.ts";
import { isPlainObject } from "../data.ts";
import { VITEPRESS_IDS, vitepressSlug } from "../engines/vitepress-dialect.ts";

/** The folder with the VitePress config and theme, at the project's root or in `docs/`. */
export const vitepressFolderOf = (root: string) => [".vitepress", "docs/.vitepress"].map((f) => path.join(root, f)).find((f) => fs.existsSync(f));

export const vitepressConfigFile = (folder: string) => ["config", "config/index"].flatMap((f) => ["ts", "mts", "js", "mjs"].map((ext) => path.join(folder, `${f}.${ext}`))).find((f) => fs.existsSync(f));

/** The config's text without its comments: every file in the folder, for one that's a folder. */
function configText(folder: string): string {
	const file = vitepressConfigFile(folder);
	if (!file) return "";
	const dir = path.dirname(file);
	const files = dir === folder ? [file] : fs.readdirSync(dir).filter((f) => /\.[cm]?[jt]s$/.test(f)).map((f) => path.join(dir, f));
	return files.map((f) => fs.readFileSync(f, "utf8").replace(/^\s*\/\*[\s\S]*?\*\/|(?:^|\s)\/\/.*$/gm, "")).join("\n");
}

/** What the pages lose when the config's Markdown settings aren't read, in words, or `undefined` when there's nothing to lose. What the site's own `markdown` sets is its own. */
export function unreadMarkdown(config: Config, folder: string | undefined): string | undefined {
	const text = folder === undefined ? "" : configText(folder);
	const lost: string[] = [];
	if (VITEPRESS_IDS.slugify.test(text) && !config.markdownGiven.has("headingIds")) lost.push("`markdown.anchor.slugify`");
	if (VITEPRESS_IDS.attrs.test(text) && !config.markdownGiven.has("headingAttributes")) lost.push("`markdown.attrs`");
	return lost.length ? `its ${lost.join(" and ")} ${lost.length > 1 ? "aren't" : "isn't"} used, and heading ids differ from VitePress's` : undefined;
}

/** Puts the config's `markdown` to use, on each build: while serving, a setting taken out is out. */
export function useVitepressMarkdown(config: Config, markdown: unknown): void {
	if (!config.vitepress) return;
	const given = isPlainObject(markdown) ? markdown : {};
	if (!config.markdownGiven.has("headingIds")) {
		const slugify = isPlainObject(given.anchor) ? given.anchor.slugify : undefined;
		config.markdown.sluggerFn = typeof slugify === "function" ? (text) => slugify(text) : vitepressSlug;
	}
	if (!config.markdownGiven.has("headingAttributes")) {
		const attrs = isPlainObject(given.attrs) ? given.attrs : {};
		const mark = (value: unknown, usual: string) => (typeof value === "string" && value !== "" ? value : usual);
		const [left, right] = [mark(attrs.leftDelimiter, "{"), mark(attrs.rightDelimiter, "}")];
		config.markdown.headingAttributes = !attrs.disable;
		config.vitepressAttrs = !attrs.disable && (left !== "{" || right !== "}") ? [left, right] : undefined;
	}
}
