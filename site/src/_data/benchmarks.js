// The summary and the mileage board share the time measured in the Benchmarks guide.
// tests/numbers.test.ts checks the figures and conditions against that guide.
const buildTime = "1.26 s";

export default {
	buildTime: buildTime.replace(" ", ""),
	boards: [
		{
			figure: "0.83 s",
			says: "to rebuild a real blog, 174 pages with a feed and a sitemap, with its 5,193 image files already cached.",
			backedBy: ["**0.83 s**", "174 HTML pages", "5,193 files"],
		},
		{
			figure: buildTime,
			says: "for 10,000 synthetic pages, rendered on one thread.",
			backedBy: ["the 10,000 pages built in " + buildTime, "built on one thread"],
		},
		{
			figure: "2.93 s",
			says: "for 9,001 documentation pages, each with a 9,000-entry sidebar, and 1.4 million links checked.",
			backedBy: ["9,001 Markdown pages", "9,000-entry sidebar", "| Edge | 2.93 s |", "checks 1.4 million links"],
		},
	],
	conditions: "Measured on an Apple M5 Pro with Node 26. The 10,000-page test used ssqch 0.25.0. The blog and documentation builds used 0.23.1. The blog’s first build, including image encoding, took 26.1 s.",
	conditionsBackedBy: ["Apple M5 Pro", "ssqch 0.25.0 on Node 26", "ssqch 0.23.1 on Node 26", "**26.1 s**"],
};
