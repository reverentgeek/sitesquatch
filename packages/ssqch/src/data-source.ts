// Source locations for global data schemas. Valid records never need a source index.
import fs from "node:fs";
import path from "node:path";
import { constructFromEvents, EVENT_ID, parseEvents, legacyMapTag } from "js-yaml";
import { isPlainObject, stripBom, YAML_SCHEMA } from "./data.ts";
import { BuildError, error } from "./diagnostics.ts";
import { slashes } from "./paths.ts";

type DataPath = readonly (string | number)[];
type Location = { file?: string; line?: number };
type SourceLocation = { file: string; line: number; fields?: Record<string, number> };
type ErrorLocation = { file: string; line: number; field?: string };
type Position = { offset: number; children?: Map<string | number, Position> };

const explicit = new WeakMap<object, { file: string; line: number; fields?: Map<string, number> }>();
const imported = new WeakMap<object, string>();
const dataErrors = new WeakSet<Error>();

const isObject = (value: unknown): value is object => value !== null && typeof value === "object";
const isLine = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value > 0;
const indexedFile = (file: string): boolean => /\.(?:json|ya?ml)$/.test(file);

function checkedLocation(who: string, location: SourceLocation | ErrorLocation, root: string): { file: string; line: number } {
	if (!isPlainObject(location)) throw new TypeError(`${who}: location must be an object with a file and line`);
	if (typeof location.file !== "string" || !location.file.trim() || location.file.includes("\0")) throw new TypeError(`${who}: file must be a nonempty path`);
	if (!isLine(location.line)) throw new TypeError(`${who}: line must be a positive whole number`);
	return { file: path.resolve(root, location.file), line: location.line };
}

/** Associate an exact source with a record without changing its data. */
export function setDataSource<T extends object>(record: T, location: SourceLocation, root: string): T {
	if (!isObject(record)) throw new TypeError("dataSource(): record must be an object");
	const source = checkedLocation("dataSource()", location, root);
	let fields: Map<string, number> | undefined;
	if (location.fields !== undefined) {
		if (!isPlainObject(location.fields)) throw new TypeError("dataSource(): fields must be an object of field names and line numbers");
		fields = new Map();
		for (const [field, line] of Object.entries(location.fields)) {
			if (!isLine(line)) throw new TypeError(`dataSource(): line for ${JSON.stringify(field)} must be a positive whole number`);
			fields.set(field, line);
		}
	}
	explicit.set(record, { ...source, fields });
	return record;
}

/** Keep the source location on a data loader's error when it passes through config and build code. */
export function makeDataError(message: string, location: ErrorLocation, root: string): Error {
	if (typeof message !== "string") throw new TypeError("dataError(): message must be a string");
	const { file, line } = checkedLocation("dataError()", location, root);
	if (location.field !== undefined && typeof location.field !== "string") throw new TypeError("dataError(): field must be a string");
	const relativeFile = slashes(path.relative(root, file));
	const issue = new BuildError(`${relativeFile}:${line}: ${message}`, [error("data", message, { file: relativeFile, line, field: location.field })]);
	dataErrors.add(issue);
	return issue;
}

export const isDataError = (e: unknown): boolean => e instanceof Error && dataErrors.has(e);

/** An unmodified root returned from readData() still has the file it came from. */
export function rememberDataSource(value: unknown, file: string): void {
	if (isObject(value) && indexedFile(file)) imported.set(value, file);
}

/** Schema rules that check the source filename don't need to read that file. */
export function dataFile(record: unknown, file: string | undefined, root?: unknown): string | undefined {
	return (isObject(record) ? explicit.get(record)?.file ?? imported.get(record) : undefined)
		?? (isObject(root) ? imported.get(root) : undefined)
		?? file;
}

/** JSON is already parsed for data. Its own token syntax also supports characters YAML rejects. */
function jsonPositions(text: string): Position {
	const tokens = text.matchAll(/"(?:[^"\\]|\\[\s\S])*"|[{}\[\],:]|[^{}\[\],:" \t\r\n]+/g);
	let token = tokens.next().value;
	const take = (expected?: string): RegExpMatchArray => {
		if (token === undefined || (expected !== undefined && token[0] !== expected)) throw new Error("unexpected JSON token");
		const result = token;
		token = tokens.next().value;
		return result;
	};
	const node = (): Position => {
		const start = take();
		const offset = start.index!;
		const mode = start[0];
		if (mode !== "[" && mode !== "{") return { offset };
		const children = new Map<string | number, Position>();
		const close = mode === "[" ? "]" : "}";
		if (token?.[0] !== close) {
			for (;;) {
				if (mode === "[") children.set(children.size, node());
				else {
					const key = take();
					take(":");
					children.set(JSON.parse(key[0]) as string, { ...node(), offset: key.index! });
				}
				if (token?.[0] !== ",") break;
				take(",");
			}
		}
		take(close);
		return { offset, children };
	};
	return node();
}

/** YAML's parser events preserve offsets, including flow collections and decoded mapping keys. */
function yamlPositions(text: string): Position | undefined {
	const events = parseEvents(text, {});
	const document = events[0];
	if (document?.type !== EVENT_ID.DOCUMENT || events[1]?.type === EVENT_ID.POP) return undefined;
	let at = 1;
	const node = (): Position => {
		const event = events[at++];
		if (event.type === EVENT_ID.SCALAR) return { offset: event.valueStart };
		if (event.type === EVENT_ID.ALIAS) return { offset: event.anchorStart };
		if (event.type !== EVENT_ID.SEQUENCE && event.type !== EVENT_ID.MAPPING) throw new Error("unexpected YAML event");
		const children = new Map<string | number, Position>();
		while (events[at].type !== EVENT_ID.POP) {
			if (event.type === EVENT_ID.SEQUENCE) children.set(children.size, node());
			else {
				const first = at;
				const key = node();
				const last = at;
				const value = node();
				// Compose the key with the same schema and coercion as the loaded data.
				// An alias key can refer outside these events; in that case use the mapping line.
				try {
					const [name] = constructFromEvents([document, ...events.slice(first, last), { type: EVENT_ID.POP }], { source: text, schema: YAML_SCHEMA });
					const entry = {};
					legacyMapTag.addPair(entry, name, null);
					for (const field of Object.keys(entry)) children.set(field, { ...value, offset: key.offset < 0 ? value.offset : key.offset });
				} catch { /* a source position is optional */ }
			}
		}
		at++;
		return { offset: event.start, children };
	};
	return node();
}

function fileIndex(file: string): ((at: DataPath) => number | undefined) | undefined {
	if (!indexedFile(file)) return undefined;
	try {
		const text = stripBom(fs.readFileSync(file, "utf8"));
		const root = file.endsWith(".json") ? jsonPositions(text) : yamlPositions(text);
		if (root === undefined) return undefined;
		const starts = [0];
		for (const match of text.matchAll(/\r\n|\r|\n/g)) starts.push(match.index + match[0].length);
		return (at) => {
			let current = root;
			let offset = current.offset;
			for (const key of at) {
				const child = current.children?.get(key);
				if (!child) break;
				current = child;
				if (current.offset !== -1) offset = current.offset;
			}
			if (offset < 0) return undefined;
			let lo = 0, hi = starts.length;
			while (lo + 1 < hi) {
				const mid = (lo + hi) >>> 1;
				if (starts[mid] <= offset) lo = mid;
				else hi = mid;
			}
			return lo + 1;
		};
	} catch {
		// If the source can't be indexed, the schema report can still name its file.
		return undefined;
	}
}

/** A build-scoped locator, parsing each referenced source file only on the first diagnostic. */
export function dataLocator() {
	const indices = new Map<string, ReturnType<typeof fileIndex>>();
	return function locateData(record: unknown, file: string | undefined, at: DataPath, field?: string, fieldPath?: DataPath, root?: unknown): Location {
		if (isObject(record)) {
			const source = explicit.get(record);
			if (source) return { file: source.file, line: (field === undefined ? undefined : source.fields?.get(field)) ?? source.line };
			const loaded = imported.get(record);
			if (loaded) {
				file = loaded;
				at = fieldPath ?? [];
			}
		}
		file = dataFile(record, file, root);
		if (file === undefined) return {};
		if (!indices.has(file)) indices.set(file, fileIndex(file));
		const line = indices.get(file)?.(at);
		return line === undefined ? { file } : { file, line };
	};
}
