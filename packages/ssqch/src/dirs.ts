// A site's folders, config file names and environments: what the dev server needs from the configuration,
// without loading what reading one takes (the engines, images, Rust plugins).
import fs from "node:fs";
import path from "node:path";
import type { Config } from "./config.ts";
import { realPath, slashes } from "./paths.ts";

/** Config file names looked for in the project root, in order. */
export const CONFIG_FILES = ["ssqch.config.js", "ssqch.config.mjs", "ssqch.config.cjs", "ssqch.config.ts", "ssqch.config.mts"];

/** The folders of a build, absolute. */
export interface Dirs {
	root: string;
	input: string;
	output: string;
	includes: string;
	/** Layouts: the includes folder unless `dirs.layouts` names another. */
	layouts: string;
	data: string;
}

export function dirsOf(config: Config): Dirs {
	const input = path.resolve(config.root, config.input);
	return {
		root: config.root,
		input,
		output: path.resolve(config.root, config.output),
		includes: path.resolve(input, config.includes),
		layouts: path.resolve(input, config.layouts ?? config.includes),
		data: path.resolve(input, config.data),
	};
}

/**
 * Where the build records the files it wrote and copied, from the output folder, so a later
 * build with `leaveNoTrace` knows which ones are its own.
 */
export const OUTPUT_LIST = ".cache/ssqch/output-files.json";

/**
 * The files earlier builds wrote into folders other than this build's output (`ssqch build
 * --output dist-before`), by their real path, with the folder as it was given. With the project's
 * root as the input folder, they'd be read as pages.
 */
export function builtBefore(config: Config): Map<string, string> {
	const found = new Map<string, string>();
	let list: any;
	try {
		const text = fs.readFileSync(path.join(config.root, OUTPUT_LIST), "utf8");
		// Usually every build went to one folder: seen in the text, without parsing a big site's list.
		if (text.startsWith(`{\n  "output": ${JSON.stringify(shownOutput(config))},`) && !text.includes("\n  \"outputs\": {")) return found;
		list = JSON.parse(text);
	} catch { return found; }
	if (list === null || typeof list !== "object") return found;
	const current = realPath(path.resolve(config.root, config.output));
	const add = (output: unknown, files: unknown) => {
		if (typeof output !== "string" || !Array.isArray(files)) return;
		const folder = realPath(path.resolve(config.root, output));
		if (folder !== current) for (const f of files) if (typeof f === "string") found.set(path.join(folder, f), output);
	};
	add(list.output, list.files);
	if (list.outputs !== null && typeof list.outputs === "object") for (const [output, entry] of Object.entries(list.outputs)) add(output, (entry as { files?: unknown } | null)?.files);
	return found;
}

/** Whether `dir` is where this build writes, or where the config says builds do (`--output` names another for one build). */
export function isOutput(config: Config, dir: string): boolean {
	const at = path.resolve(dir);
	return at === path.resolve(config.root, config.output) || (config.configuredOutput !== undefined && at === path.resolve(config.root, config.configuredOutput));
}

/**
 * A folder of the site as 0.7's messages named it: the root (as it was given, when there's no
 * such folder) and the folder as the config gives it, joined as Rust joins paths, without
 * tidying them: `--root nope` and the input folder `.` are `nope/.`.
 */
export function shownDir(config: Config, configured: string): string {
	if (path.isAbsolute(configured)) return configured;
	const base = fs.existsSync(config.root) ? config.root : config.rootGiven;
	return /[\\/]$/.test(base) ? base + configured : base + path.sep + configured;
}

/**
 * The output folder as 0.7's reports named it: from the root (`dist`, or `../elsewhere` given
 * that way), or its whole path when it was given as one outside the root (`/srv/www`). With `/`,
 * or with the system's separator for the build summary, as 0.7 printed that one.
 */
export function shownOutput(config: Config, native = false): string {
	const output = path.resolve(config.root, config.output);
	const inside = output === config.root || output.startsWith(config.root + path.sep);
	const shown = path.isAbsolute(config.output) && !inside ? output : path.relative(config.root, output);
	return native ? shown : slashes(shown);
}

export type Environment = "production" | "development";

/** `dev` and `development`, `prod` and `production`, in any case. */
export function parseEnvironment(s: string): Environment | undefined {
	const name = s.toLowerCase();
	if (name === "dev" || name === "development") return "development";
	if (name === "prod" || name === "production") return "production";
	return undefined;
}
