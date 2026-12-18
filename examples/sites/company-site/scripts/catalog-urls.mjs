import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export function indexCatalog(entries) {
	const bySku = new Map();
	const byUrl = new Map();
	for (const [sku, url] of entries) {
		if (typeof sku !== "string" || !sku.trim()) throw new Error("Each snack needs a nonempty SKU");
		if (typeof url !== "string" || !url.startsWith("/")) throw new Error(`Snack ${sku} needs a published URL`);
		if (bySku.has(sku)) throw new Error(`Duplicate SKU ${sku}`);
		if (byUrl.has(url)) throw new Error(`Duplicate catalog URL ${url}`);
		bySku.set(sku, url);
		byUrl.set(url, sku);
	}
	return { bySku, byUrl };
}

export function catalogUrlMap() {
	let entries;
	return {
		name: "catalog-url-map",
		collections: {
			catalogUrlMap(pages) {
				entries = pages.byTag("snack").map(page => [page.data.snack?.sku, page.url]);
				return [];
			}
		},
		afterBuild() {
			const { bySku } = indexCatalog(entries);
			const cache = new URL("../.cache/", import.meta.url);
			mkdirSync(fileURLToPath(cache), { recursive: true });
			writeFileSync(new URL("catalog-urls.json", cache), JSON.stringify(Object.fromEntries([...bySku.keys()].sort().map(sku => [sku, bySku.get(sku)])), null, "\t") + "\n");
		}
	};
}
