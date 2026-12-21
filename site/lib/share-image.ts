// Edit lib/share-image.svg, then run `node lib/share-image.ts` from site/ to refresh the
// default share card. The lettering is outlined so the PNG needs no locally installed fonts.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SITE = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
export const SOURCE = path.join(SITE, "lib", "share-image.svg");
export const IMAGE = path.join(SITE, "src", "assets", "share.png");

export function card(): string {
	return readFileSync(SOURCE, "utf8");
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
	const sharp = createRequire(path.join(SITE, "..", "packages", "ssqch", "package.json"))("sharp");
	await sharp(Buffer.from(card())).png({ palette: true, compressionLevel: 9, dither: 0 }).toFile(IMAGE);
	console.log(`Wrote ${path.relative(SITE, IMAGE)}`);
}
