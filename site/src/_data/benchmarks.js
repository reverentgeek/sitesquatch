// The landing page's mileage boards. Every number is the README's ("Benchmarks"), and
// tests/numbers.test.ts checks that each `backedBy` is in it word for word, so when the README's
// measurements change, a test says so instead of the page falling behind.
export default {
	boards: [
		{
			figure: "0.83 s",
			says: "to rebuild a real blog, 174 pages with a feed and a sitemap, with its 5,193 image files already cached.",
			backedBy: ["**0.83 s**", "174 HTML pages", "5,193 files"],
		},
		{
			figure: "1.23 s",
			says: "for 10,000 synthetic pages, rendered on one thread.",
			backedBy: ["the 10,000 pages build in 1.23 s", "built on one thread"],
		},
		{
			figure: "2.93 s",
			says: "for 9,001 documentation pages, each with a 9,000-entry sidebar, and 1.4 million links checked.",
			backedBy: ["9,001 Markdown pages", "9,000-entry sidebar", "| Edge | 2.93 s |", "checks 1.4 million links"],
		},
	],
	conditions: "Measured on an Apple M5 Pro with ssqch 0.23.1 on Node 26. The same blog's first build, with every image still to encode, takes 26.1 s.",
	conditionsBackedBy: ["Apple M5 Pro", "ssqch 0.23.1 on Node 26", "**26.1 s**"],
};
