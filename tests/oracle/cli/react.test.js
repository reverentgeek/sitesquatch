// Added in 0.16.2: `reactPlugin()` from "ssqch/react" renders a site's React components with the
// site's own React, react-dom and esbuild. The repository doesn't install them, so the tests that
// render need a folder that has them: SSQCH_REACT_MODULES, a `node_modules` with react, react-dom
// and esbuild (`npm install --prefix <dir> react react-dom esbuild`, then `<dir>/node_modules`).
// Without it they're skipped, and the error for a site without them is checked either way.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { ssqch, read, tempDir, write } from "../lib/ssqch.js";
import { start, sleep, waitFor } from "../lib/serve.js";

const MODULES = process.env.SSQCH_REACT_MODULES ? path.resolve(process.env.SSQCH_REACT_MODULES) : undefined;
const hasReact = MODULES !== undefined && ["react", "react-dom", "esbuild"].every((p) => fs.existsSync(path.join(MODULES, p, "package.json")));
if (MODULES && !hasReact) throw new Error(`SSQCH_REACT_MODULES: ${MODULES} needs react, react-dom and esbuild`);
const needsReact = { skip: !hasReact && "needs SSQCH_REACT_MODULES: a node_modules folder with react, react-dom and esbuild" };

/** A site in a new folder with React installed (linked from SSQCH_REACT_MODULES). */
function reactSite(name, files) {
	const dir = tempDir(name);
	write(dir, files);
	fs.symlinkSync(MODULES, path.join(dir, "node_modules"), "junction");
	return dir;
}

const COUNTER = `import { useState } from "react";
import "./Counter.css";
export default function Counter({ start = 0, label = "Pine cones" }) {
	const [count, setCount] = useState(start);
	return <button className="counter" onClick={() => setCount(count + 1)}>{label}: {count}</button>;
}
`;
const TRAIL = `export function Trail({ name, miles, open, style, className, children }) {
	return <section className={className} style={style}><h2>{name} {open ? "open" : "closed"}</h2><p>{miles * 2} half-miles</p>{children}</section>;
}
export function Boom() {
	throw new Error("the trail is closed for bears");
}
`;
const TABS = `import { Children } from "react";
export function Tabs({ children }) { return <div className="tabs" data-count={Children.count(children)}>{Children.map(children, (tab) => <b>{tab.props.value}</b>)}{children}</div>; }
export function TabItem({ value, children }) { return <div data-value={value}>{children}</div>; }
`;
const LAYOUT = "<!doctype html>\n<html><head><title>{{ title }}</title></head>\n<body>{{ content | safe }}</body></html>\n";

test("react_plugin_without_react_says_what_to_install", () => {
	const dir = tempDir("react-none");
	write(dir, {
		"package.json": "{ \"name\": \"trail\", \"private\": true }\n",
		"ssqch.config.js": "import { reactPlugin } from \"ssqch/react\";\nexport default { plugins: [reactPlugin()] };\n",
		"index.md": "import Counter from \"./Counter.jsx\"\n\n# Trail\n\n<Counter />\n",
		"Counter.jsx": COUNTER,
	});
	const r = ssqch(["build", "--root", dir]);
	assert.ok(!r.ok && r.log.includes("reactPlugin() needs react, react-dom and esbuild in the site's packages: `npm install react react-dom` and `npm install -D esbuild`"), r.log);
	write(dir, { "ssqch.config.js": "import { reactPlugin } from \"ssqch/react\";\nexport default { plugins: [reactPlugin({ hydrate: \"later\" })] };\n" });
	const bad = ssqch(["build", "--root", dir]);
	assert.ok(!bad.ok && bad.log.includes("hydrate must be false, \"load\", \"idle\" or \"visible\", or an object of them by component ({ Counter: \"visible\" }) (got \"later\")"), bad.log);
	write(dir, { "ssqch.config.js": "import { reactPlugin } from \"ssqch/react\";\nexport default { plugins: [reactPlugin({ hydrat: \"load\" })] };\n" });
	const typo = ssqch(["build", "--root", dir]);
	assert.ok(!typo.ok && typo.log.includes("unknown option \"hydrat\" (did you mean \"hydrate\"?)"), typo.log);
});

// DELIBERATE (0.16.3): Astro's `client:visible` left on a tag rendered the component as HTML only
// with no word, and made the directive one of its props.
test("react_plugin_warns_about_astros_client_directives", needsReact, () => {
	const dir = reactSite("react-client", {
		"ssqch.config.js": "import { reactPlugin } from \"ssqch/react\";\nexport default { dirs: { input: \"src\" }, plugins: [reactPlugin({ hydrate: { Counter: \"idle\" } })] };\n",
		"src/components/Counter.jsx": COUNTER.replace("import \"./Counter.css\";\n", ""),
		"src/components/Trail.jsx": TRAIL,
		"src/index.md": "import Counter from \"./components/Counter.jsx\"\nimport { Trail } from \"./components/Trail.jsx\"\n\n<Counter client:load start={3} />\n\n<Trail client:visible name=\"Cedar\" miles={1} />\n\n<Trail client:only=\"react\" name=\"Moss\" miles={2} />\n",
	});
	const r = ssqch(["build", "--root", dir]);
	assert.ok(r.ok, r.log);
	assert.ok(r.log.includes("<Counter> at src/index.md:4: client:load is Astro's, and ssqch ignores it. hydrate already runs it in the browser (\"idle\"): take client:load off the tag"), r.log);
	assert.ok(r.log.includes("<Trail> at src/index.md:6: client:visible is Astro's, and ssqch ignores it. To run it in the browser, take it off the tag and name the component in hydrate: reactPlugin({ hydrate: { Trail: \"visible\" } })"), r.log);
	assert.ok(r.log.includes("client:only is Astro's") && r.log.includes("ssqch renders every component on the server first"), r.log);
	const page = fs.readFileSync(path.join(dir, "_site/index.html"), "utf8");
	assert.ok(!page.includes("client:"), page);
});

test("react_components_render_and_one_runs_in_the_browser", needsReact, () => {
	const dir = reactSite("react-render", {
		"ssqch.config.js": "import { reactPlugin } from \"ssqch/react\";\nexport default { dirs: { input: \"src\" }, markdownEngine: false, plugins: [reactPlugin({ components: { Counter: \"src/components/Counter.jsx\" }, hydrate: { Counter: \"visible\" } })] };\n",
		"src/components/Counter.jsx": COUNTER,
		"src/components/Counter.css": ".counter { color: #233B2B; }\n",
		"src/components/Trail.jsx": TRAIL,
		"src/components/Tabs.jsx": TABS,
		"src/_includes/base.njk": LAYOUT.replace("</body>", "<footer><Counter label=\"Footer\" start={7} /></footer></body>"),
		"src/tabs.md": "import { Tabs, TabItem } from \"./components/Tabs.jsx\"\n\n<Tabs>\n  <TabItem value=\"cedar\">\n\n  Pack *water*.\n\n  </TabItem>\n  <TabItem value=\"old-growth\">Moss.</TabItem>\n</Tabs>\n",
		"src/index.md": "---\ntitle: Cedar\nlayout: base.njk\n---\nimport { Trail } from \"./components/Trail.jsx\"\n\n# Cedar Trail\n\n<Trail name=\"Cedar\" miles={4.5} open={true} style={{ color: \"green\" }} class=\"trail\">\n\nBring **Squatch Snacks**.\n\n</Trail>\n\n<Counter start={3}\n  label=\"Pine cones\" />\n\n```jsx\n<Trail miles={1} />\n```\n",
		"src/plain.md": "---\ntitle: Plain\n---\nimport { Trail } from \"./components/Trail.jsx\"\n\n<Trail name=\"Old Growth\" miles={2} />\n",
	});
	const r = ssqch(["build", "--root", dir]);
	assert.ok(r.ok, r.log);
	const html = read(dir, "_site/index.html");
	// Props as JSX reads them, children as the page's Markdown, and the import line gone.
	assert.ok(html.includes("<section class=\"trail\" style=\"color:green\"><h2>Cedar<!-- --> <!-- -->open</h2><p>9<!-- --> half-miles</p>\n<p>Bring <strong>Squatch Snacks</strong>.</p>\n</section>"), html);
	assert.ok(!html.includes("import") && !/[\uE052\uE053]/.test(html), html);
	// The hydrated one, in its island, from the page and from the layout; the code sample stays text.
	assert.match(html, /<ssqch-react data-component="Counter-[0-9a-f]{8}" data-hydrate="visible" data-props="\{&quot;start&quot;:3,&quot;label&quot;:&quot;Pine cones&quot;\}"><button class="counter">Pine cones<!-- -->: <!-- -->3<\/button><\/ssqch-react>/);
	assert.ok(html.includes("<ssqch-react data-component=\"Counter-") && html.includes("Footer<!-- -->: <!-- -->7"), html);
	assert.ok(html.includes("&lt;Trail miles={1} /&gt;"), html);
	assert.ok(html.includes("<script type=\"module\" src=\"/assets/react/islands.js\"></script></body>"), html);
	// A page with no island has no script; its component is HTML only.
	const plain = read(dir, "_site/plain/index.html");
	assert.ok(plain.includes("<section><h2>Old Growth<!-- --> <!-- -->closed</h2><p>4<!-- --> half-miles</p></section>") && !plain.includes("<script"), plain);
	assert.equal(read(dir, "_site/assets/react.css").includes(".counter"), true);
	assert.ok(fs.existsSync(path.join(dir, "_site/assets/react/islands.js")));
	// Children that are only components are React elements, so a parent reads their props.
	assert.equal(read(dir, "_site/tabs/index.html"), "<div class=\"tabs\" data-count=\"2\"><b>cedar</b><b>old-growth</b><div data-value=\"cedar\">\n<p>Pack <em>water</em>.</p>\n  </div><div data-value=\"old-growth\">Moss.</div></div>\n");
});

test("a_react_component_that_throws_points_at_its_tag", needsReact, () => {
	const dir = reactSite("react-throws", {
		"ssqch.config.js": "import { reactPlugin } from \"ssqch/react\";\nexport default { markdownEngine: false, plugins: [reactPlugin()] };\n",
		"Trail.jsx": TRAIL,
		"index.md": "---\ntitle: Bears\n---\nimport { Boom, Trail } from \"./Trail.jsx\"\n\n# Bears\n\n<Trail name=\"Cedar\" />\n\n<Boom />\n",
	});
	const r = ssqch(["build", "--root", dir, "--format", "json"]);
	assert.ok(!r.ok);
	const report = JSON.parse(r.stdout);
	assert.deepEqual(report.errors, [{ code: "template", message: "reactPlugin(): <Boom> (Trail.jsx) at index.md:10 didn't render: the trail is closed for bears", file: "index.md", line: 10 }]);
	// A misspelled tag says which the page has.
	write(dir, { "index.md": "import { Trail } from \"./Trail.jsx\"\n\n<Trial name=\"Cedar\" />\n" });
	const typo = ssqch(["build", "--root", dir]);
	assert.ok(!typo.ok && typo.log.includes("reactPlugin(): <Trial> at index.md:3 isn't a component this page has (did you mean <Trail>?)") && typo.log.includes("--> index.md:3"), typo.log);
	// An import that isn't there is the page's line, a file or a package.
	write(dir, { "index.md": "---\ntitle: Gone\n---\nimport Gone from \"./Gone.jsx\"\n\n<Gone />\n" });
	const gone = ssqch(["build", "--root", dir]);
	assert.ok(!gone.ok && gone.log.includes("reactPlugin(): index.md:4 imports ./Gone.jsx, which isn't there") && gone.log.includes("--> index.md:4"), gone.log);
	write(dir, { "index.md": "import Tabs from \"@theme/Tabs\"\n\n<Tabs />\n" });
	const theme = ssqch(["build", "--root", dir]);
	assert.ok(!theme.ok && theme.log.includes("reactPlugin(): index.md:1 imports @theme/Tabs, and esbuild can't find it (a package to install, or an alias in reactPlugin()'s esbuild option)"), theme.log);
});

// rdx2 #22: a site with reactPlugin() rendered every page on every rebuild while serving (5.9 s an
// edit on the Redux docs). An edit to a page without an island renders that page alone, and the
// islands' script another page needs is still written: SSQCH_CHECK_REBUILDS compares the rebuild
// with a clean build.
test("serve_renders_only_the_edited_page_with_react_components", needsReact, async () => {
	const renders = path.join(tempDir("react-serve-renders"), "renders.log");
	const dir = reactSite("react-serve", {
		"ssqch.config.js": `import fs from "node:fs";\nimport { reactPlugin } from "ssqch/react";\nexport default { dirs: { input: "src" }, leaveNoTrace: true, markdownEngine: false, filters: { noted: (name) => { fs.appendFileSync(${JSON.stringify(renders)}, process.pid + " " + name + "\\n"); return name; } }, plugins: [reactPlugin({ components: { Counter: "src/components/Counter.jsx" }, hydrate: { Counter: "load" } })] };\n`,
		"src/components/Counter.jsx": COUNTER,
		"src/components/Counter.css": ".counter { color: #233B2B; }\n",
		"src/_includes/base.njk": "<!doctype html>\n<html><head><title>{{ title | noted }}</title></head>\n<body>{{ content | safe }}</body></html>\n",
		"src/index.md": "---\ntitle: island\nlayout: base.njk\n---\nimport Counter from \"./components/Counter.jsx\"\n\n<Counter start={3} />\n",
		"src/plain.md": "---\ntitle: plain\nlayout: base.njk\n---\nNo island here.\n",
	});
	const log = path.join(tempDir("react-serve-log"), "serve.log");
	const server = start(["serve", "--port", "0", "--root", dir], { logFile: log, env: { SSQCH_CHECK_REBUILDS: "1" } });
	const said = () => { try { return fs.readFileSync(log, "utf8"); } catch { return ""; } };
	try {
		await waitFor(path.join(dir, "_site/plain/index.html"), "No island");
		await waitFor(log, "Serving ");
		await sleep(1000);
		const from = said().length;
		fs.writeFileSync(renders, "");
		fs.writeFileSync(path.join(dir, "src/plain.md"), "---\ntitle: plain\nlayout: base.njk\n---\nStill no island.\n");
		await waitFor(log, "check-rebuilds: ", 60_000);
		for (let i = 0; i < 100 && !said().slice(from).includes("check-rebuilds: "); i++) await sleep(100);
		const check = said().slice(from);
		assert.match(check, /check-rebuilds: the rebuild after .+ wrote what a clean build writes/, check);
		const lines = fs.readFileSync(renders, "utf8").split("\n").filter(Boolean).map((line) => line.split(" "));
		const rebuilt = [...new Set(lines.filter(([pid]) => pid === lines[0][0]).map(([, name]) => name))];
		assert.deepEqual(rebuilt, ["plain"], JSON.stringify(lines));
		assert.ok(fs.existsSync(path.join(dir, "_site/assets/react/islands.js")));
		// Then the island's own page: its body, its front matter, and its island taken out and put back.
		for (const [edit, text] of [
			["body", "---\ntitle: island\nlayout: base.njk\n---\nimport Counter from \"./components/Counter.jsx\"\n\n<Counter start={4} />\n"],
			["front matter", "---\ntitle: island\nlayout: base.njk\ntrail: cedar\n---\nimport Counter from \"./components/Counter.jsx\"\n\n<Counter start={4} />\n"],
			["no island", "---\ntitle: island\nlayout: base.njk\n---\nNo counter today.\n"],
			["island back", "---\ntitle: island\nlayout: base.njk\n---\nimport Counter from \"./components/Counter.jsx\"\n\n<Counter start={5} />\n"],
		]) {
			await sleep(1000);
			const at = said().length;
			fs.writeFileSync(path.join(dir, "src/index.md"), text);
			for (let i = 0; i < 600 && !said().slice(at).includes("check-rebuilds: "); i++) await sleep(100);
			assert.match(said().slice(at), /check-rebuilds: the rebuild after .+ wrote what a clean build writes/, `${edit}: ${said().slice(at)}`);
		}
	} finally {
		await server.stop();
	}
});

// Under a `base`, the build adds it to the HTML's URLs, and what the plugin wrote had it already:
// the islands' script and a component's pictures were at /trails/trails/.
test("react_islands_work_under_a_base", needsReact, () => {
	const dir = reactSite("react-base", {
		"ssqch.config.js": "import { reactPlugin } from \"ssqch/react\";\nexport default { base: \"/trails/\", dirs: { input: \"src\" }, markdownEngine: false, plugins: [reactPlugin({ hydrate: \"load\" })] };\n",
		"src/cone.svg": "<svg xmlns=\"http://www.w3.org/2000/svg\"/>\n",
		"src/Pine.css": ".pine { background: url(\"./cone.svg\"); }\n",
		"src/Pine.jsx": "import \"./Pine.css\";\nimport cone from \"./cone.svg\";\nexport default function Pine() { return <img className=\"pine\" src={cone} alt=\"\" />; }\n",
		"src/index.md": "import Pine from \"./Pine.jsx\"\n\n<Pine />\n",
	});
	const r = ssqch(["build", "--root", dir]);
	assert.ok(r.ok, r.log);
	const html = read(dir, "_site/index.html");
	assert.ok(html.includes("src=\"/trails/assets/react/islands.js\""), html);
	assert.match(html, /src="\/trails\/assets\/react\/cone-\w+\.svg"/);
	assert.match(read(dir, "_site/assets/react.css"), /url\("?\/trails\/assets\/react\/cone-\w+\.svg"?\)/);
	assert.ok(!html.includes("/trails/trails/"), html);
});

// rdx2 #23: a component in a folder with its own `node_modules` (a stand-in kept beside the site,
// a linked package) found that folder's React, and the browser's bundle had two copies: a page
// that built cleanly and threw "reading 'useState'". Both bundles take the site's React.
test("react_islands_bundle_one_react_whoever_imports_it", needsReact, () => {
	const dir = reactSite("react-one-copy", {
		"ssqch.config.js": "import { reactPlugin } from \"ssqch/react\";\nexport default { dirs: { input: \"src\" }, markdownEngine: false, plugins: [reactPlugin({ hydrate: { Pine: \"load\" } })] };\n",
		"vendor/pine/Pine.jsx": "import { useState } from \"react\";\nexport default function Pine() { const [n] = useState(2); return <b>{n} pine cones</b>; }\n",
		"vendor/pine/node_modules/react/package.json": "{\"name\":\"react\",\"version\":\"0.0.0\",\"main\":\"index.js\"}\n",
		"vendor/pine/node_modules/react/index.js": "exports.useState = () => { throw new Error(\"SECOND_REACT_COPY\"); };\n",
		"src/index.md": "import Pine from \"../vendor/pine/Pine.jsx\"\n\n<Pine />\n",
	});
	const r = ssqch(["build", "--root", dir]);
	assert.ok(r.ok, r.log);
	assert.ok(read(dir, "_site/index.html").includes("<b>2<!-- --> pine cones</b>"), read(dir, "_site/index.html"));
	const assets = path.join(dir, "_site/assets/react");
	const bundled = fs.readdirSync(assets).filter((f) => f.endsWith(".js")).map((f) => fs.readFileSync(path.join(assets, f), "utf8")).join("\n");
	assert.ok(!bundled.includes("SECOND_REACT_COPY"), "the browser's bundle took the folder's own react");
});
