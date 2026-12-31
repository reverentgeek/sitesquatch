// The reference page: every name `ssqch docs` lists (the commands, config options, template
// functions and module exports), with its one line and a link to the page that explains it.
// The names and summaries come from `ssqch docs` itself.
import { GRAMMAR } from "../../../packages/ssqch/src/cli.ts";
import { answer, names, sections } from "../../../packages/ssqch/src/commands/docs.ts";
import { headingUrl } from "../../lib/docs.ts";

// The CLI answers a command with --help. On the site link to the guide that shows how to use
// it. Searching for the bare word "docs" used to find a section about a site's docs sidebar.
const commands = {
	build: "Step 4: Build it",
	serve: "Previewing your site",
	new: "Starting a new page",
	trace: "Following the tracks: where a value comes from",
	completions: "Install for all projects",
	diff: "Has the stump moved? Comparing two builds",
	footprint: "A build's footprint",
	patrol: "Patrol: what agents and crawlers find",
	init: "Field guide: build your first site",
	types: "Generate a record type",
	scout: "Scouting a site",
	baseline: "Reference builds",
	capabilities: "Check what your version supports",
	docs: "Look up a command or option",
};

/** The first sentence, outside code spans: the card's line. */
function firstSentence(text) {
	let code = false;
	for (let i = 0; i < text.length; i++) {
		if (text[i] === "`") code = !code;
		if (text[i] === "." && !code && (text[i + 1] === " " || i === text.length - 1)) return text.slice(0, i + 1);
	}
	return text;
}

export default function () {
	const all = sections();
	const known = names(GRAMMAR).filter((n) => n.kind !== "flag");
	const where = ({ name, kind }) => {
		const title = kind === "command" ? commands[name] : all[answer(GRAMMAR, all, known, name)?.section]?.title;
		const url = title && headingUrl(title);
		return url ? { title, url } : undefined;
	};
	const entry = (n) => ({ name: n.name, id: `${n.kind.replace(/ /g, "-")}-${n.module ? `${n.module.replace(/\W+/g, "-")}-` : ""}${n.name}`, summary: firstSentence(n.summary).replace(/([^.!?])$/, "$1."), where: where(n) });
	const groups = [
		{ title: "Commands", prefix: "ssqch ", names: known.filter((n) => n.kind === "command").map(entry) },
		{ title: "Config options", names: known.filter((n) => n.kind === "config option").map(entry) },
		{ title: "Template functions", names: known.filter((n) => n.kind === "template function").map(entry) },
	];
	const modules = [...new Set(known.filter((n) => n.kind === "module export").map((n) => n.module))];
	for (const module of modules) groups.push({ title: `From "${module}"`, names: known.filter((n) => n.kind === "module export" && n.module === module).map(entry) });
	// The page is this Markdown, rendered, and its copy for agents is this Markdown as it is
	// (llmsPlugin), so the two can't say different things.
	const lines = ["Search this page for a name, or try `npx ssqch docs layout` in your project. Replace `layout` with the command, option, or function you want to look up. The terminal gives you the answer for the version you installed."];
	for (const group of groups) {
		lines.push("", `## ${group.title}`, "");
		for (const n of group.names) lines.push(`- \`${group.prefix ?? ""}${n.name}\`: ${n.summary}${n.where ? ` See [${n.where.title}](${n.where.url}).` : ""}`);
	}
	// The search's exact names (src/elements/site-search.js, from /docs/names.json): a name typed
	// as it is comes first, with the page that explains it, as `ssqch docs <name>` answers.
	const exact = groups.flatMap((g) => g.names.filter((n) => n.where).map((n) => ({ name: `${g.prefix ?? ""}${n.name}`, group: g.title, summary: n.summary, page: n.where.title, url: n.where.url })));
	return { groups, count: known.length, markdown: `${lines.join("\n")}\n`, namesJson: JSON.stringify(exact) };
}
