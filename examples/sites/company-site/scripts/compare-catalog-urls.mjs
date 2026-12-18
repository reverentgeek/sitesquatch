import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { indexCatalog } from "./catalog-urls.mjs";

function readMap(map) {
	if (!map || typeof map !== "object" || Array.isArray(map)) throw new Error("Expected a JSON object mapping SKUs to URLs");
	return indexCatalog(Object.entries(map));
}

export function compareCatalogUrls(before, after) {
	const old = readMap(before);
	const next = readMap(after);
	const report = { reassigned: [], moved: [], removed: [], added: [] };
	for (const url of [...old.byUrl.keys()].sort()) {
		const from = old.byUrl.get(url);
		const to = next.byUrl.get(url);
		if (to !== undefined && from !== to) report.reassigned.push({ url, from, to });
	}
	for (const sku of [...old.bySku.keys()].sort()) {
		const from = old.bySku.get(sku);
		const to = next.bySku.get(sku);
		if (to === undefined) report.removed.push({ sku, url: from });
		else if (from !== to) report.moved.push({ sku, from, to });
	}
	for (const sku of [...next.bySku.keys()].sort()) {
		if (!old.bySku.has(sku)) report.added.push({ sku, url: next.bySku.get(sku) });
	}
	return report;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	try {
		const [before, after] = process.argv.slice(2);
		if (process.argv.length !== 4) throw new Error("Usage: node scripts/compare-catalog-urls.mjs <before.json> <after.json>");
		const report = compareCatalogUrls(JSON.parse(readFileSync(before, "utf8")), JSON.parse(readFileSync(after, "utf8")));
		console.log(JSON.stringify(report, null, "\t"));
		if (report.reassigned.length) process.exitCode = 1;
	} catch (error) {
		console.error(error.message);
		process.exitCode = 2;
	}
}
