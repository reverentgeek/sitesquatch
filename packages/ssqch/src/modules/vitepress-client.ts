// What a VitePress site's theme and components get when they import "vitepress", for `vuePlugin()`
// with `fromVitepress()`: the parts of its client that a page rendered on its own needs. The default
// theme (`vitepress/theme`) is the site's own copy, and runs on these. In VitePress the browser loads
// each page into one app; here every page is its own document, so the router only goes to a URL.
import { escapeHtml, escapeText } from "../content.ts";
import { isPlainObject } from "../data.ts";
import type { Data } from "../data.ts";

/** VitePress's site data, from the site's config as it's written, with the defaults VitePress gives it. */
export function siteData(config: Data, base: string): Data {
	const { lang, dir, title, titleTemplate, description, appearance, themeConfig, locales, scrollOffset, cleanUrls, contentProps } = config;
	const search = isPlainObject(themeConfig?.search) && themeConfig.search.provider === "local"
		// The detailed list loads each page's script from VitePress's build, which there isn't.
		? { search: { ...themeConfig.search, options: { ...(themeConfig.search.options ?? {}), disableDetailedView: true } } } : {};
	return {
		lang: lang || "en-US", dir: dir || "ltr", title: title || "VitePress", titleTemplate, description: description || "A VitePress site", base,
		head: [], router: { prefetchLinks: false }, appearance: appearance ?? true, themeConfig: { ...(themeConfig ?? {}), ...search },
		locales: locales ?? {}, scrollOffset: scrollOffset ?? 134, cleanUrls: Boolean(cleanUrls), contentProps,
	};
}

/** A value as JavaScript source. A config's functions (`editLink.pattern`) are written out as VitePress does it, and one that can't stand on its own is left out. */
export function literal(value: unknown, key = ""): string {
	if (typeof value === "function") {
		// A method (`pattern(page) {}`) is written as a function.
		const text = value.toString();
		const methods = [text, text.replace(new RegExp(`^(async\\s+)?${key.replace(/\W/g, "\\$&")}\\s*\\(`), "$1function (")];
		for (const source of methods) try { new Function(`return (${source});`); return `(${source})`; } catch { /* the next way, or nothing */ }
		return "undefined";
	}
	if (value instanceof RegExp) return value.toString();
	if (Array.isArray(value)) return `[${value.map((v) => literal(v)).join(", ")}]`;
	if (isPlainObject(value)) return `{${Object.entries(value).filter(([, v]) => v !== undefined).map(([k, v]) => `${k === "__proto__" ? "[\"__proto__\"]" : JSON.stringify(k)}: ${literal(v, k)}`).join(", ")}}`;
	return JSON.stringify(value) ?? "undefined";
}

/** The locale a page is in, by its path from the input folder, as VitePress finds it. The stand-in has the same in its text. */
export function localeOf(locales: Data, relativePath: string): string {
	return Object.keys(locales).find((key) => key !== "root" && !/^(?:[a-z]+:|\/\/)/i.test(key) && new RegExp(`/${key}/`).test(`/${relativePath}`)) ?? "root";
}

/** A tag for the `<head>`, as VitePress's config writes one: its name, its attributes, and what's inside. */
export type HeadTag = [tag: string, attrs?: Record<string, unknown>, inside?: string];

/** What `<VitePressHead>` is made from: the site as a page's locale has it, and the page's own title, description and tags. */
export interface PageHead { title: string; description: string; lang: string; dir: string; tags: HeadTag[] }

/** Head tags with later ones over earlier: a `<meta>` replaces one whose first attribute is the same, as VitePress merges them. */
export function mergeHead(before: HeadTag[], after: HeadTag[]): HeadTag[] {
	const replaced = ([tag, attrs]: HeadTag) => {
		const first = Object.entries(attrs ?? {})[0];
		return tag === "meta" && first !== undefined && after.some(([t, a]) => t === tag && a?.[first[0]] === first[1]);
	};
	return [...before.filter((tag) => !replaced(tag)), ...after];
}

const isMeta = (name: string) => ([tag, attrs]: HeadTag) => tag === "meta" && attrs?.name === name;
const tagsOf = (value: unknown): HeadTag[] => (Array.isArray(value) ? value.filter((tag) => Array.isArray(tag) && typeof tag[0] === "string") : []);

/** A page's `<head>` as VitePress resolves it: the site's settings, its locale's over them, and the page's own (`page` is `useData()`'s). `head` is the config's, which the stand-in's site data leaves out. */
export function pageHead(site: Data, head: unknown, page: Data): PageHead {
	const locale: Data = site.locales[localeOf(site.locales, page.relativePath)] ?? {};
	const own = (key: string) => locale[key] ?? site[key];
	const title = page.title || own("title");
	const template = page.titleTemplate ?? own("titleTemplate");
	const after = template === false || template === own("title") ? "" : ` | ${template === true || template === undefined ? own("title") : template}`;
	const whole = typeof template === "string" && template.includes(":title") ? template.replace(/:title/g, () => title) : title === after.slice(3) ? title : title + after;
	const front: Data = isPlainObject(page.frontmatter) ? page.frontmatter : {};
	return {
		title: whole, description: page.description || own("description"), lang: own("lang"), dir: front.dir || own("dir"),
		// A page's description is its `description`, so its `head` doesn't say it again.
		tags: mergeHead(mergeHead(tagsOf(head), tagsOf(locale.head)), tagsOf(front.head).filter((tag) => !isMeta("description")(tag))),
	};
}

/** The `<head>`'s HTML. The script that sets dark mode is first, before the page shows, so a dark page doesn't flash white: it reads the choice VitePress saved. */
export function headHtml({ title, description, tags }: PageHead, appearance: unknown): string {
	const saved = isPlainObject(appearance) ? appearance.initialValue ?? "auto" : typeof appearance === "string" ? appearance : "auto";
	const dark = "document.documentElement.classList.add(\"dark\");";
	const system = "matchMedia(\"(prefers-color-scheme: dark)\").matches";
	const script = !appearance ? undefined
		: saved === "force-dark" ? dark
		: saved === "force-auto" ? `if (${system}) ${dark}`
		: `(() => { const saved = localStorage.getItem("vitepress-theme-appearance") || ${JSON.stringify(saved)}; if (saved === "dark" || (saved === "auto" && ${system})) ${dark} })();`;
	const attributes = (attrs: Record<string, unknown> = {}) => Object.entries(attrs).filter(([, v]) => v !== undefined && v !== null && v !== false).map(([k, v]) => (v === true ? ` ${k}` : ` ${k}="${escapeHtml(String(v))}"`)).join("");
	return [
		...(tags.some(isMeta("viewport")) ? [] : ["<meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">"]),
		`<title>${escapeText(title)}</title>`,
		...(tags.some(isMeta("description")) ? [] : [`<meta name="description" content="${escapeHtml(description)}">`]),
		...(script === undefined ? [] : [`<script>${script}</script>`]),
		...tags.map(([tag, attrs, inside]) => `<${tag}${attributes(attrs)}>${/^(?:meta|link|base)$/i.test(tag) ? "" : `${inside ?? ""}</${tag}>`}`),
	].join("\n\t");
}

/** The stand-in for "vitepress". `base` has no slash at its end (on the server it's left off: the build adds it to the URLs in its HTML), and `extension` is how a page's URL ends (`/` or `.html`). */
export function standIn(site: Data, base: string, extension: string): string {
	return `import { computed, h, onMounted, ref, shallowRef, watch } from "vue";
export const inBrowser = typeof document !== "undefined";
export const dataSymbol = Symbol("data");
export const siteDataRef = shallowRef(${literal(site)});
export const current = { page: ref({ relativePath: "", filePath: "", frontmatter: {}, params: {}, title: "", description: "", headers: [] }), frontmatter: ref({}), params: ref({}) };
const isExternal = (to) => /^(?:[a-z]+:|\\/\\/)/i.test(to);
const localeOf = (locales, relativePath) => Object.keys(locales).find((key) => key !== "root" && !isExternal(key) && new RegExp("/" + key + "/").test("/" + relativePath)) ?? "root";
const localeIndex = computed(() => localeOf(siteDataRef.value.locales, current.page.value.relativePath));
const site = computed(() => {
  const all = siteDataRef.value;
  const locale = all.locales[localeIndex.value] ?? {};
  const own = Object.fromEntries(["lang", "dir", "title", "titleTemplate", "description"].map((key) => [key, locale[key] ?? all[key]]));
  return { ...all, ...own, localeIndex: localeIndex.value, themeConfig: { ...all.themeConfig, ...locale.themeConfig } };
});
const title = computed(() => {
  const own = current.page.value.title || site.value.title;
  const template = current.page.value.titleTemplate ?? site.value.titleTemplate;
  if (typeof template === "string" && template.includes(":title")) return template.replace(/:title/g, own);
  const after = template === false ? "" : template === true || template === undefined || template === site.value.title ? " | " + site.value.title : " | " + template;
  return own === after.slice(3) ? own : own + after;
});
// Dark mode as VitePress keeps it, so a reader's choice there is still theirs: the page's script
// sets the class before anything shows, and this reads it.
const KEY = "vitepress-theme-appearance";
const isDark = ref(inBrowser ? document.documentElement.classList.contains("dark") : siteDataRef.value.appearance === "dark" || siteDataRef.value.appearance === "force-dark");
if (inBrowser) watch(isDark, (dark) => {
  document.documentElement.classList.toggle("dark", dark);
  const system = matchMedia("(prefers-color-scheme: dark)").matches;
  try { localStorage.setItem(KEY, dark === system ? "auto" : dark ? "dark" : "light"); } catch { /* storage is off: this page only */ }
});
const hash = ref(inBrowser ? location.hash : "");
if (inBrowser) addEventListener("hashchange", () => { hash.value = location.hash; });
export const useData = () => ({
  site, theme: computed(() => site.value.themeConfig), page: current.page, frontmatter: current.frontmatter, params: current.params,
  title, description: computed(() => current.frontmatter.value.description || current.page.value.description || site.value.description),
  lang: computed(() => site.value.lang), dir: computed(() => current.frontmatter.value.dir || site.value.dir), localeIndex, isDark, hash,
});
export const useRoute = () => ({ path: "/" + current.page.value.relativePath.replace(/(^|\\/)index\\.md$/, "$1").replace(/\\.md$/, ${JSON.stringify(extension)}), data: current.page.value, component: null });
export const useRouter = () => ({ route: useRoute(), go: async (to) => { if (inBrowser && to !== undefined) location.href = to; } });
export const withBase = (to) => (isExternal(to) || !to.startsWith("/") ? to : (inBrowser ? ${JSON.stringify(base)} : "") + to);
export const _escapeHtml = (text) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/&amp;(?![\\w#]+;)/g, "&amp;");
export const onContentUpdated = (run) => { onMounted(run); };
export const getScrollOffset = () => {
  let offset = siteDataRef.value.scrollOffset, padding = 24;
  if (offset !== null && typeof offset === "object" && "padding" in offset) { padding = offset.padding; offset = offset.selector; }
  if (typeof offset === "number") return offset;
  for (const selector of [offset].flat()) {
    const bottom = typeof selector === "string" ? document.querySelector(selector)?.getBoundingClientRect().bottom ?? -1 : -1;
    if (bottom >= 0) return bottom + padding;
  }
  return 0;
};
export const defineClientComponent = (load, args, done) => ({
  setup() {
    const loaded = shallowRef();
    onMounted(async () => { const module = await load(); loaded.value = module?.default ?? module; await done?.(); });
    return () => (loaded.value ? h(loaded.value, ...(args ?? [])) : null);
  },
});
export const defineLoader = (loader) => loader;
export const defineConfig = (config) => config;
export const defineConfigWithTheme = (config) => config;
export const ClientOnly = { setup(_, { slots }) { const shown = ref(false); onMounted(() => { shown.value = true; }); return () => (shown.value ? slots.default?.() ?? null : null); } };
// The page ssqch rendered: on the server the theme's slot, and in the browser the HTML that's there.
let content;
export const setContent = (html) => { content = html; };
export const Content = {
  props: { as: { type: [Object, String], default: "div" } },
  setup(props) { return () => h(props.as, { ...(site.value.contentProps ?? { style: { position: "relative" } }), "data-vitepress-content": "", innerHTML: content ?? "" }); },
};
`;
}

/** The component behind `<VitePressTheme>`: the site's theme (`theme`, an import path) around the page, as VitePress's app starts it. `composables` is VitePress's folder of them, for its copy buttons and code groups. */
export function themeComponent(shim: string, theme: string, composables: string[]): string {
	return `import { h, onMounted } from "vue";
import { Content, ClientOnly, current, inBrowser, setContent, siteDataRef, useData, useRouter } from ${JSON.stringify(shim)};
import * as given from ${JSON.stringify(theme)};
${composables.map((file, i) => `import * as composable${i} from ${JSON.stringify(file)};`).join("\n")}
const resolve = (theme) => {
  if (!theme.extends) return theme;
  const base = resolve(theme.extends);
  return { ...base, ...theme, async enhanceApp(context) { await base.enhanceApp?.(context); await theme.enhanceApp?.(context); } };
};
const Theme = resolve(given.default);
const set = (page) => { current.page.value = page; current.frontmatter.value = page.frontmatter; current.params.value = page.params; };
// Before the app is made: \`enhanceApp\` can wait, and a component's \`setup\` can't.
export async function prepare(app, page, content) {
  set(page);
  setContent(content);
  // The default theme's sidebar watches its props, which Vue's development build warns of on the server, for every page.
  if (!inBrowser) app.config.warnHandler = (message, _, trace) => { if (!(message.startsWith("Invalid watch source") && trace.includes("<VPSidebar"))) console.warn("[Vue warn]: " + message + trace); };
  app.component("Content", Content);
  app.component("ClientOnly", ClientOnly);
  Object.defineProperties(app.config.globalProperties, { $frontmatter: { get: () => current.frontmatter.value }, $params: { get: () => current.params.value } });
  await Theme.enhanceApp?.({ app, router: useRouter(), siteData: siteDataRef });
}
export default {
  setup() {
    const { lang, dir } = useData();
    onMounted(() => { document.documentElement.lang = lang.value; document.documentElement.dir = dir.value; });
${composables.map((_, i) => `    for (const [name, use] of Object.entries(composable${i})) if (/^use[A-Z]/.test(name)) use();`).join("\n")}
    Theme.setup?.();
    return () => h(Theme.Layout);
  },
};
`;
}

/** A section of a page, as VitePress's search lists one: under its heading, with the headings above it. */
export interface Section { id: string; title: string; titles: string[]; text: string }

/** A page's HTML in sections by heading, as VitePress splits it for local search. Text keeps its entities: the results are shown as HTML. */
export function sectionsOf(html: string, url: string): Section[] {
	const plain = (part: string) => part.replace(/<[^>]*>/g, "");
	const parts = html.split(/<h([1-6])\b[^>]*?\bid="([^"]*)"[^>]*>([\s\S]*?)<\/h\1>/i);
	const out: Section[] = [];
	let above: string[] = [];
	for (let i = 1; i < parts.length; i += 4) {
		const level = Number(parts[i]) - 1;
		const title = plain(parts[i + 2].replace(/<a\b[^>]*\bheader-anchor\b[\s\S]*?<\/a>/gi, "")).trim();
		if (title === "" || parts[i + 3] === "") continue;
		const titles = above.slice(0, level);
		titles[level] = title;
		const known = titles.filter(Boolean);
		out.push({ id: `${url}#${parts[i + 1]}`, title, titles: known.slice(0, -1), text: plain(parts[i + 3]) });
		if (level === 0) above = [title];
		else above[level] = title;
	}
	return out;
}

/** The styles that draw the icons a theme's social links name, from Simple Icons' data, which VitePress installs. Without them the browser asks another site for each. */
export function iconStyles(names: Iterable<string>, data: { icons: Record<string, { body: string; width?: number; height?: number }>; width?: number; height?: number }): string {
	return [...names].sort().flatMap((name) => {
		const icon = Object.hasOwn(data.icons, name) ? data.icons[name] : undefined;
		if (!icon) return [];
		const [width, height] = [icon.width ?? data.width ?? 16, icon.height ?? data.height ?? 16];
		const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 ${width} ${height}' width='${width}' height='${height}'>${icon.body.replace(/currentColor/g, "black").replace(/"/g, "'")}</svg>`;
		return [`.vpi-social-${name}{--icon:url("data:image/svg+xml,${svg.replace(/%/g, "%25").replace(/#/g, "%23").replace(/</g, "%3C").replace(/>/g, "%3E").replace(/\s+/g, " ")}")}\n`];
	}).join("");
}

/**
 * ssqch's code colors for the default theme, which colors code from Shiki's variables and nothing else:
 * its own rule for a code block's spans outranks `.hl-keyword`. `css` is the highlighter's stylesheet,
 * whose colors are properties, set again for a dark page.
 */
export function codeColors(css: string): string {
	const [light, dark = ""] = css.split(/@media \(prefers-color-scheme: dark\)/);
	const colors = (part: string) => new Map([...part.matchAll(/--hl-([a-z]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
	const [day, night] = [colors(light), colors(dark)];
	return [...css.matchAll(/^(\.[\w.-]+) \{[^}]*?\bcolor: var\(--hl-([a-z]+)\)/gm)].filter(([, , kind]) => day.has(kind)).map(([, selector, kind]) => `.vp-code ${selector}{--shiki-light:${day.get(kind)};--shiki-dark:${night.get(kind) ?? day.get(kind)}}\n`).join("");
}
