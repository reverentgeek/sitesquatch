// A docs table on a phone is a stack: each row's name, then its cells under it (site.scss, "Tables").
// With two columns the second cell needs no introduction. With three it does, so each cell carries
// its column's heading in `data-label`, which the stylesheet prints. Wider tables scroll sideways.

/** The words of a heading, without its tags. `&` and quotes are already escaped in the page. */
const words = (html: string) => html.replace(/<[^>]+>/g, "").replace(/"/g, "&quot;").trim();

/** `html` with `data-label` on the cells of its three-column tables. */
export function labelCells(html: string): string {
	return html.replace(/<table\b[^>]*>[\s\S]*?<\/table>/g, (table) => {
		const labels = [...table.matchAll(/<th\b[^>]*>([\s\S]*?)<\/th>/g)].map((m) => words(m[1]));
		if (labels.length !== 3) return table;
		return table.replace(/<tr\b[^>]*>[\s\S]*?<\/tr>/g, (row) => {
			let column = 0;
			return row.replace(/<td\b/g, (tag) => {
				const label = labels[column++];
				// The name leads its row, and "What it does" introduces what plainly says what it does.
				return column === 1 || !label || label === "What it does" ? tag : `${tag} data-label="${label}"`;
			});
		});
	});
}
