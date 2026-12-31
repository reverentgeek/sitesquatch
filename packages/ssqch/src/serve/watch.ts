// Watching folders for changes, with `node:fs` alone.
//
// macOS and Windows watch a whole tree with one watcher (FSEvents, ReadDirectoryChangesW). Linux
// has no such thing: inotify watches one folder, so each folder in the tree gets a watcher of its
// own, and a folder made later gets one when it appears. That's written here rather than left to
// Node's `recursive` option, which on Linux walks into `node_modules` and `.git` (a site whose
// input folder is the project root has both, and thousands of watches run a machine out of
// them), and whose behavior has changed between Node releases. Every change is reported as the
// path it happened to; what a change means is the server's to decide.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { realPath } from "../paths.ts";

/**
 * What's sent from one part of the server to another, in order: the watcher's changes, read by
 * the loop that rebuilds. One reader at a time.
 */
export class Channel<T> {
	private items: T[] = [];
	private wake: (() => void) | undefined;

	send(item: T): void {
		this.items.push(item);
		this.wake?.();
	}

	/** The next item if one is waiting. */
	tryRecv(): T | undefined {
		return this.items.shift();
	}

	/** The next item, whenever it comes. */
	async recv(): Promise<T> {
		while (!this.items.length) await new Promise<void>((resolve) => { this.wake = resolve; });
		this.wake = undefined;
		return this.items.shift()!;
	}

	/** The next item, or nothing when none comes within `ms`. */
	async recvTimeout(ms: number): Promise<T | undefined> {
		if (!this.items.length && ms > 0) {
			let timer: NodeJS.Timeout | undefined;
			await new Promise<void>((resolve) => {
				this.wake = resolve;
				timer = setTimeout(resolve, ms);
			});
			clearTimeout(timer);
			this.wake = undefined;
		}
		return this.items.shift();
	}

	/** What's waiting, left where it is. */
	peek(): readonly T[] {
		return this.items;
	}

	/** Forget what's waiting. */
	drain(): void {
		this.items.length = 0;
	}
}

/**
 * `tree`: one watcher for a folder and everything below it, where the system has one. `folders`:
 * a watcher for each folder. `poll`: no watchers, a look at every file's size and time now and
 * then, for a file system that sends no events (a Windows drive under WSL, some Docker mounts,
 * network shares), where the server otherwise built once and never again, without a word.
 */
export type Strategy = "tree" | "folders" | "poll";

export const defaultStrategy = (): Strategy => (process.platform === "darwin" || process.platform === "win32" ? "tree" : "folders");

/** The least time between two looks while polling, in ms; a look that takes longer stretches it (four times what it took). */
export const POLL_MS = 250;

/**
 * How to watch these paths, and why when it isn't the system's own events: `SSQCH_WATCH=poll`
 * or `events` says, and otherwise a site on a Windows drive under WSL (`/mnt/c/...`) polls,
 * since Linux hears nothing of what Windows writes there. `env` and `release` are for tests.
 */
export function chooseStrategy(paths: string[], env: NodeJS.ProcessEnv = process.env, release = os.release(), platform = process.platform): { strategy: Strategy; why?: string; unknown?: string } {
	const asked = env.SSQCH_WATCH?.trim().toLowerCase();
	if (asked === "poll") return { strategy: "poll", why: "SSQCH_WATCH=poll" };
	if (asked === "events") return { strategy: defaultStrategy() };
	const unknown = asked ? env.SSQCH_WATCH : undefined;
	const wsl = platform === "linux" && (env.WSL_DISTRO_NAME !== undefined || /microsoft/i.test(release));
	if (wsl && paths.some((p) => /^\/mnt\/[a-z](\/|$)/i.test(p))) return { strategy: "poll", why: "the site is on a Windows drive, and WSL sends Linux no file events for one", unknown };
	return { strategy: defaultStrategy(), unknown };
}

/** What a poll compares: each file's size and time, and each folder, by its path. */
function snapshot(dir: string, recursive: boolean): Map<string, string> {
	const found = new Map<string, string>();
	const real = new Set<string>();
	const visit = (folder: string, depth: number) => {
		const at = realPath(folder);
		if (real.has(at)) return;
		real.add(at);
		let entries: fs.Dirent[];
		try { entries = fs.readdirSync(folder, { withFileTypes: true }); } catch { return; }
		for (const entry of entries) {
			const file = path.join(folder, entry.name);
			const stat = fs.statSync(file, { throwIfNoEntry: false });
			if (!stat) continue;
			if (stat.isDirectory()) {
				found.set(file, "folder");
				if (recursive && !SKIPPED.has(entry.name) && depth < 32) visit(file, depth + 1);
			} else found.set(file, `${stat.size}:${stat.mtimeMs}`);
		}
	};
	visit(dir, 0);
	return found;
}

/**
 * Folders a watch of each folder doesn't go into: what a build writes for itself, a repository's
 * own files and installed packages. A change in one isn't a change to the site (the server
 * leaves them out too), and they can hold more folders than the system gives watches.
 */
const SKIPPED = new Set([".cache", ".git", "node_modules"]);

/** A folder with a watcher of its own. */
interface Folder {
	watcher: fs.FSWatcher;
	/** Its real path, as it was when the watch began (it can't be asked once the folder's gone). */
	real?: string;
	/** The folders below it that have watchers, so forgetting it costs what's below it and no more. */
	children: Set<string>;
}

interface Watched {
	root: string;
	recursive: boolean;
	/** Each folder with a watcher, by its path. With `tree`, the top. */
	folders: Map<string, Folder>;
	/** The folders' real paths, so a link that leads back up isn't followed around again. */
	real: Set<string>;
	/** A folder below the top couldn't be watched, and that's been said. */
	failed?: boolean;
}

export class Watcher {
	private onChange: (file: string) => void;
	private strategy: Strategy;
	private watched = new Map<string, Watched>();
	/** With `poll`: each watched folder, and what its last look found. */
	private polled = new Map<string, { recursive: boolean; seen: Map<string, string> }>();
	private timer: NodeJS.Timeout | undefined;
	/** With `poll`: the time until the next look, in ms. */
	pollEvery = POLL_MS;
	/** The real folders of linked trees `followLinks` watches, outside the folders asked for: sources too. */
	readonly linked = new Set<string>();
	/** A native watch failed on a folder that's still there. */
	onPoll: (dir: string, e: unknown) => void = () => {};
	/** A folder below a watched one that couldn't be watched itself. */
	onError: (dir: string, e: unknown) => void = () => {};

	constructor(onChange: (file: string) => void, strategy: Strategy = defaultStrategy()) {
		this.onChange = onChange;
		this.strategy = strategy;
	}

	/**
	 * Watch `dir`: the files in it, and with `recursive` everything below it. A folder that's
	 * watched already stays as it is, unless this asks for more of it. Missing folders
	 * throw. A root that can't get events falls back to polling.
	 */
	watch(dir: string, recursive: boolean): void {
		if (this.strategy === "poll" || this.polled.has(dir)) {
			const had = this.polled.get(dir);
			if (had && (had.recursive || !recursive)) return;
			// A folder that isn't there throws, as a watcher's does.
			if (!fs.statSync(dir).isDirectory()) throw new Error(`ENOTDIR: not a folder, watch '${dir}'`);
			this.polled.set(dir, { recursive, seen: snapshot(dir, recursive) });
			this.schedule();
			return;
		}
		const had = this.watched.get(dir);
		if (had && (had.recursive || !recursive)) return;
		if (had) this.unwatch(dir);
		const top: Watched = { root: dir, recursive, folders: new Map(), real: new Set() };
		this.watched.set(dir, top);
		try {
			if (this.strategy === "tree" || !recursive) this.listen(top, dir, recursive && this.strategy === "tree");
			else this.walk(top, dir, true);
			if (this.strategy === "tree" && recursive) this.followLinks(top, dir);
		} catch (e) {
			if (!isDir(dir)) {
				this.unwatch(dir);
				throw e;
			}
			this.fallback(top, e);
		}
	}

	private fallback(top: Watched, error: unknown): void {
		const { root, recursive } = top;
		this.unwatch(root);
		this.polled.set(root, { recursive, seen: snapshot(root, recursive) });
		this.schedule();
		this.onPoll(root, error);
	}

	unwatch(dir: string): void {
		this.polled.delete(dir);
		const top = this.watched.get(dir);
		if (!top) return;
		for (const folder of top.folders.values()) folder.watcher.close();
		this.watched.delete(dir);
	}

	close(): void {
		for (const dir of [...this.watched.keys()]) this.unwatch(dir);
		this.polled.clear();
		clearTimeout(this.timer);
		this.timer = undefined;
	}

	private schedule(): void {
		if (this.timer || !this.polled.size) return;
		this.timer = setTimeout(() => this.look(), this.pollEvery);
		// The server's own listening keeps the process alive; a poll mustn't on its own.
		this.timer.unref();
	}

	/** One look at every polled folder: what changed, appeared or went since the last. */
	private look(): void {
		this.timer = undefined;
		const started = performance.now();
		for (const [dir, top] of this.polled) {
			const now = snapshot(dir, top.recursive);
			for (const [file, mark] of now) if (top.seen.get(file) !== mark) this.onChange(file);
			for (const file of top.seen.keys()) if (!now.has(file)) this.onChange(file);
			top.seen = now;
		}
		// A big site's look takes a while: it isn't made back to back.
		this.pollEvery = Math.max(POLL_MS, Math.round(4 * (performance.now() - started)));
		this.schedule();
	}

	/** How many folders have a watcher (for tests). */
	get size(): number {
		let n = this.polled.size;
		for (const top of this.watched.values()) n += top.folders.size;
		return n;
	}

	private listen(top: Watched, dir: string, tree: boolean, real?: string): void {
		const watcher = fs.watch(dir, { recursive: tree }, (event, name) => this.changed(top, dir, name === null ? undefined : String(name), tree, event === "rename"));
		// Windows can report an error on deletion. On macOS a sandbox can instead
		// reject the watch after fs.watch returned successfully, leaving every save unseen.
		watcher.on("error", (error) => {
			if (this.watched.get(top.root) !== top || top.folders.get(dir)?.watcher !== watcher) return;
			if (isDir(dir)) this.fallback(top, error);
			else this.forget(top, dir);
		});
		top.folders.set(dir, { watcher, real, children: new Set() });
		// Every folder below the top is found from the one it's in (`walk`).
		if (path.dirname(dir) !== dir) top.folders.get(path.dirname(dir))?.children.add(dir);
	}

	/**
	 * With `tree`: a linked folder below `dir` whose target is outside it gets a tree of its own,
	 * since the system's watch of a tree doesn't follow links, and the build does (the redux.js.org
	 * move's docs were linked in from beside the site, and an edit to one rebuilt nothing). Its
	 * changes are reported by their real paths. A link made after the watch began isn't followed.
	 */
	private followLinks(top: Watched, dir: string): void {
		const trees = [realPath(dir)];
		const visit = (folder: string, depth: number) => {
			let entries: fs.Dirent[];
			try { entries = fs.readdirSync(folder, { withFileTypes: true }); } catch { return; }
			for (const entry of entries) {
				if (SKIPPED.has(entry.name) || depth > 32) continue;
				const file = path.join(folder, entry.name);
				if (entry.isDirectory()) { visit(file, depth + 1); continue; }
				if (!entry.isSymbolicLink() || !isDir(file)) continue;
				const real = realPath(file);
				if (trees.some((tree) => real === tree || real.startsWith(tree + path.sep))) continue;
				try { this.listen(top, real, true, real); } catch (e) { this.onError(file, e); continue; }
				trees.push(real);
				this.linked.add(real);
				visit(real, depth + 1);
			}
		};
		visit(dir, 0);
	}

	/** A watcher for `dir` and each folder below it. Linked folders are followed, as the build follows them. */
	private walk(top: Watched, dir: string, first = false): void {
		if (top.folders.has(dir)) return;
		const real = realPath(dir);
		if (top.real.has(real)) return;
		try {
			this.listen(top, dir, false, real);
		} catch (e) {
			if (first) throw e;
			// Said once for a tree: when the system has no watches left, every folder after
			// this one fails the same way.
			if (!top.failed) this.onError(dir, e);
			top.failed = true;
			return;
		}
		top.real.add(real);
		let entries: fs.Dirent[];
		try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
		for (const entry of entries) {
			if (SKIPPED.has(entry.name)) continue;
			const file = path.join(dir, entry.name);
			if (entry.isDirectory() || (entry.isSymbolicLink() && isDir(file))) this.walk(top, file);
		}
	}

	private changed(top: Watched, dir: string, name: string | undefined, tree: boolean, renamed: boolean): void {
		// The system didn't say which file: the folder itself, then.
		if (name === undefined) return this.onChange(dir);
		const file = path.join(dir, name);
		this.onChange(file);
		if (tree || !top.recursive) return;
		if (isDir(file)) {
			if (SKIPPED.has(name)) return;
			// A folder that was watched and is new again (deleted and made again before this heard
			// of either) has a watcher on the one that's gone.
			if (renamed && top.folders.has(file)) this.forget(top, file);
			// A new folder: watch it, and report what was put in it before the watch began.
			if (!top.folders.has(file)) {
				this.walk(top, file);
				for (const inside of filesIn(file)) this.onChange(inside);
			}
		} else if (top.folders.has(file)) {
			this.forget(top, file);
		}
	}

	/**
	 * `dir` is gone: so are its watcher and those of the folders that were in it. It costs only
	 * what was below it, and asks the file system nothing: when a tree of thousands of folders is
	 * deleted (`rm -rf dist`, a production build cleaning the output), this runs for each of them.
	 */
	private forget(top: Watched, dir: string): void {
		const below = [dir];
		for (let folder = below.pop(); folder !== undefined; folder = below.pop()) {
			const gone = top.folders.get(folder);
			if (!gone) continue;
			gone.watcher.close();
			top.folders.delete(folder);
			// Its real path is free again, for a folder made again under the same name.
			if (gone.real !== undefined) top.real.delete(gone.real);
			below.push(...gone.children);
		}
		top.folders.get(path.dirname(dir))?.children.delete(dir);
	}
}

const isDir = (file: string) => fs.statSync(file, { throwIfNoEntry: false })?.isDirectory() ?? false;

/** Every file below `dir`, outside the folders a watch leaves alone. */
function filesIn(dir: string): string[] {
	const out: string[] = [];
	const visit = (folder: string, depth: number) => {
		let entries: fs.Dirent[];
		try { entries = fs.readdirSync(folder, { withFileTypes: true }); } catch { return; }
		for (const entry of entries) {
			const file = path.join(folder, entry.name);
			if (entry.isDirectory()) { if (!SKIPPED.has(entry.name) && depth < 32) visit(file, depth + 1); }
			else out.push(file);
		}
	};
	visit(dir, 0);
	return out;
}
