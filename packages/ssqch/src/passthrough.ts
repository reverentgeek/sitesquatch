import fs from "node:fs";
import path from "node:path";
import type { Config, Dirs } from "./config.ts";
import type { CopyJob } from "./site.ts";
import { bail, warn, warning } from "./diagnostics.ts";
import { globBase, globSet, isGlob } from "./glob.ts";
import { compareText, isDir, isInside, readFollowing, realPath, relative, shown, slashes } from "./paths.ts";

/**
 * Every file under `dir`, following links: a linked file or folder is copied under the link's
 * name. A link to nothing (or one that leads back up to a folder it's inside) goes to `onLost`,
 * which throws, or the link is skipped.
 */
function walkFollowing(dir: string, onLost: (link: string) => void): string[] {
	const out: string[] = [];
	const walk = (folder: string, above: string[]) => {
		for (const entry of readFollowing(folder, above, (problem) => onLost(problem.path)).sort((a, b) => compareText(a.name, b.name))) {
			if (entry.isDirectory) walk(entry.path, [...above, entry.real]);
			else if (entry.isFile && entry.name !== ".DS_Store") out.push(entry.path);
		}
	};
	walk(dir, [realPath(dir)]);
	return out;
}

/**
 * The files a passthrough glob matches (from the project root), and where each goes: under `to`
 * by its path below the glob's fixed prefix, or by its own path, like a plain passthrough path.
 */
function globJobs(warnEmpty: boolean, dirs: Dirs, glob: string, to: string | undefined): CopyJob[] {
	const pattern = slashes(glob).replace(/^(\.\/)+/, "");
	const matches = globSet("passthrough", [pattern]);
	const base = path.join(dirs.root, globBase(pattern));
	const jobs: CopyJob[] = [];
	// What can't be walked (a link to nothing) is skipped, as a glob that doesn't match it would.
	for (const file of isDir(base) ? walkFollowing(base, () => {}) : []) {
		const rel = relative(dirs.root, file);
		if (!matches(rel)) continue;
		jobs.push([file, to !== undefined ? path.join(dirs.output, to, path.relative(base, file)) : path.join(dirs.output, isInside(dirs.input, file) ? path.relative(dirs.input, file) : rel)]);
	}
	if (!jobs.length && warnEmpty) warn(warning("passthrough", `passthrough glob ${JSON.stringify(pattern)} matches no files`));
	return jobs;
}

/**
 * Copies in config order. The assets plugin needs the same destinations before the pages
 * render. A later hook may still make a source, so only the copy step reports missing ones.
 */
export function passthroughJobs(config: Config, dirs: Dirs, preview = false): CopyJob[] {
	const jobs: CopyJob[] = [];
	for (const { from, to } of config.passthrough) {
		if (isGlob(from)) {
			jobs.push(...globJobs(!preview && !config.serving, dirs, from, to));
			continue;
		}
		const given = path.resolve(dirs.root, from);
		if (!fs.existsSync(given)) {
			if (preview) continue;
			bail(`passthrough source ${given} does not exist`);
		}
		const src = realPath(given);
		const dest = to !== undefined ? path.join(dirs.output, to) : path.join(dirs.output, isInside(dirs.input, src) ? path.relative(dirs.input, src) : isInside(dirs.root, src) ? path.relative(dirs.root, src) : src);
		if (isDir(src)) {
			// Links are followed, as in a glob.
			const broken = (link: string): never => bail(`passthrough ${from}: ${shown(dirs.root, link)} is a link to ${fs.readlinkSync(link)}, which doesn't exist`);
			for (const file of walkFollowing(src, preview ? () => {} : broken)) jobs.push([file, path.join(dest, path.relative(src, file))]);
		} else {
			// A file given a folder (`"."`, `"img/"`, or one that's there) goes into it, by its own name.
			const into = to !== undefined && (to === "." || /[\\/]$/.test(to) || isDir(dest));
			jobs.push([src, into ? path.join(dest, path.basename(src)) : dest]);
		}
	}
	return jobs;
}
