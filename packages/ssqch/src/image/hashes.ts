// Each source image's id between builds, so a warm build doesn't read every image to hash it.
// From 0.7's `plugins/image/src/hash_cache.rs`, in the same file and format, so a site keeps it
// across the upgrade.
//
// Ids are hashes of file contents (see `ImageProcessor.hashId`), which keeps them the same in a
// fresh clone. This cache keeps `(size, modification time, settings) -> id` in
// `.cache/ssqch/image-hashes.json`; a file whose size or modification time changed is read and
// hashed again, so a fresh CI checkout (new modification times) hashes everything once and still
// gets the same ids. Named images also check the file's identity and change time, so a source
// replaced with the same size and modification time is read again. It names source paths, which is why it's in `.cache/` and not next to the
// published images.
import fs from "node:fs";
import path from "node:path";

/** Where the cache lives, from the project root. */
export const CACHE_FILE = ".cache/ssqch/image-hashes.json";

interface Entry {
	size: number;
	/** Nanoseconds, as text: too big for a JSON number. */
	mtime: string;
	change?: string;
	settings: string;
	id: string;
	/** The names its copies have, a format's own each (`ImageProcessor.idFor`), so a report can name their source. */
	names?: string[];
}

/** A file's stat data, as text where it doesn't fit a JSON number. */
export function stamp(file: string): { size: number; mtime: string; change: string } {
	const stat = fs.statSync(file, { bigint: true });
	return { size: Number(stat.size), mtime: stat.mtimeNs.toString(), change: `${stat.dev}:${stat.ino}:${stat.ctimeNs}` };
}

export class HashCache {
	private file: string | undefined;
	private entries = new Map<string, Entry>();
	private used = new Set<string>();
	private dirty = false;

	/** The cache at `file`, once per process: later builds reuse what's in memory. A missing or unreadable file is an empty cache. */
	load(file: string): void {
		this.used.clear();
		this.named.clear();
		if (this.file === file) return;
		this.entries = parse(file) ?? new Map();
		this.file = file;
		this.dirty = false;
	}

	get(src: string, size: number, mtime: string, settings: string, change?: string): string | undefined {
		const e = this.entries.get(src);
		if (e && e.size === size && e.mtime === mtime && e.settings === settings && (change === undefined || e.change === change)) {
			this.used.add(src);
			return e.id;
		}
		return undefined;
	}

	put(src: string, size: number, mtime: string, settings: string, id: string, change: string): void {
		const e = this.entries.get(src);
		if (!(e && e.size === size && e.mtime === mtime && e.settings === settings && e.id === id && e.change === change)) {
			this.entries.set(src, { size, mtime, settings, id, change, ...(e && e.id === id && e.names ? { names: e.names } : {}) });
			this.dirty = true;
		}
		this.used.add(src);
	}

	/** The names each source's copies have this build, which replace the entry's when it's saved. */
	private named = new Map<string, Set<string>>();

	/** A name `src`'s copies have this build (one for each format). */
	addName(src: string, name: string): void {
		let names = this.named.get(src);
		if (!names) this.named.set(src, (names = new Set()));
		names.add(name);
	}

	/** Writes the cache if it changed, keeping only the images this build used. Nothing for a build that used no images and has no cache. */
	save(): void {
		const file = this.file;
		if (file === undefined) return;
		const before = this.entries.size;
		for (const key of [...this.entries.keys()]) if (!this.used.has(key)) this.entries.delete(key);
		for (const [src, names] of this.named) {
			const e = this.entries.get(src);
			const sorted = [...names].sort();
			if (e && (e.names ?? []).join(" ") !== sorted.join(" ")) {
				e.names = sorted;
				this.dirty = true;
			}
		}
		this.named.clear();
		if (!this.dirty && this.entries.size === before) return;
		if (this.entries.size === 0 && !fs.existsSync(file)) return;
		fs.mkdirSync(path.dirname(file), { recursive: true });
		const tmp = file.replace(/\.json$/, ".json.tmp");
		fs.writeFileSync(tmp, serialize(this.entries));
		fs.renameSync(tmp, file);
		this.dirty = false;
	}
}

function serialize(entries: Map<string, Entry>): string {
	// Sorted by path, as 0.7 wrote it.
	const keys = [...entries.keys()].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
	const files: Record<string, unknown> = {};
	for (const key of keys) {
		const e = entries.get(key)!;
		files[key] = e;
	}
	return JSON.stringify({ version: 1, files }, null, 2) + "\n";
}

/**
 * The source of each image id in a project's cache (`P_kN5ULxZN` -> `src/img/snacks/brittle.jpg`,
 * from the project), so a report can name an encoded file's picture; empty without a cache.
 */
export function imageSources(root: string): Map<string, string> {
	const out = new Map<string, string>();
	for (const [src, e] of parse(path.join(root, CACHE_FILE)) ?? []) {
		const shown = path.relative(root, src).split(path.sep).join("/");
		for (const name of [e.id, ...(e.names ?? [])]) out.set(name, shown);
	}
	return out;
}

function parse(file: string): Map<string, Entry> | undefined {
	let doc: any;
	try { doc = JSON.parse(fs.readFileSync(file, "utf8")); } catch { return undefined; }
	if (doc?.version !== 1 || typeof doc.files !== "object" || doc.files === null) return undefined;
	const out = new Map<string, Entry>();
	for (const [key, v] of Object.entries<any>(doc.files)) {
		if (Number.isInteger(v?.size) && v.size >= 0 && typeof v.mtime === "string" && /^\d+$/.test(v.mtime) && typeof v.settings === "string" && typeof v.id === "string") {
			const names = Array.isArray(v.names) ? v.names.filter((n: unknown): n is string => typeof n === "string") : undefined;
			const change = typeof v.change === "string" ? v.change : undefined;
			out.set(key, { size: v.size, mtime: v.mtime, settings: v.settings, id: v.id, change, ...(names?.length ? { names } : {}) });
		}
	}
	return out;
}
