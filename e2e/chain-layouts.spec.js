// The four chain layouts place our cards without any two overlapping. The
// three canvas layouts (tree top, tree left, radial) measure each card to
// space their grid and rings; measured outside the chain panel the card came
// out as upstream's 5em pill and the real cards piled onto each other.
const { test } = require("@playwright/test");
const { login, expect } = require("./helpers");

const LAYOUTS = ["orgChartTop", "orgChartSide", "radial", "orgChart"];

// Visible cards on the chain map and how many pairs of them overlap.
async function cardsAndOverlaps(page) {
	return page.evaluate(() => {
		const cards = [...document.querySelectorAll("#chainMap div.node")].map(n => n.getBoundingClientRect())
			.filter(r => r.width && r.height);
		let overlaps = 0;
		for (let i = 0; i < cards.length; i++) for (let j = i + 1; j < cards.length; j++) {
			const a = cards[i], b = cards[j];
			if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) overlaps++;
		}
		return { cards: cards.length, overlaps, widths: cards.map(r => Math.round(r.width)) };
	});
}

test("every chain layout places the cards clear of each other", async ({ page }) => {
	await login(page, "Perimeter");
	const original = await page.evaluate(() => options.chain.renderer);
	try {
		const seen = {};
		for (const layout of LAYOUTS) {
			await page.evaluate((r) => { options.chain.renderer = r; chain.useRenderer(r); chain.redraw(); }, layout);
			await page.waitForTimeout(1500);
			seen[layout] = await cardsAndOverlaps(page);
			expect(seen[layout].overlaps, layout + " overlaps").toBe(0);
		}
		// Same cards in every layout: nothing measured in secret is left on the map
		const counts = new Set(LAYOUTS.map(l => seen[l].cards));
		expect([...counts], "card count per layout").toHaveLength(1);
		// A card on the canvas layouts is sized as it is on the classic tree, not shrunk to its minimum
		for (const layout of LAYOUTS.slice(0, 3)) {
			expect(Math.max(...seen[layout].widths), layout + " widest card").toBeGreaterThanOrEqual(Math.max(...seen.orgChart.widths) - 2);
		}
		test.info().annotations.push({ type: "cards on the map", description: String(seen.orgChart.cards) });
	} finally {
		await page.evaluate((r) => { options.chain.renderer = r; chain.useRenderer(r); chain.redraw(); }, original);
	}
});

// The Classic tree is Google's org chart: its line cells carry the hole's life
// and mass classes, and Google's own stylesheet, loaded after ours, draws every
// line cell solid blue. Our life and mass rules must still win there, as they
// do on the canvas layouts. Probed with a line cell of our own, so it holds
// whatever holes the map has.
test("the Classic tree draws life and mass on its lines", async ({ page }) => {
	await login(page, "Perimeter");
	await page.waitForFunction(() => chain.data.rawMap, null, { timeout: 15000 });
	const original = await page.evaluate(() => options.chain.renderer);
	try {
		await page.evaluate(() => { options.chain.renderer = "orgChart"; chain.useRenderer("orgChart"); chain.redraw(); });
		await page.waitForSelector("#chainMap table.google-visualization-orgchart-table", { timeout: 15000 });
		const seen = await page.evaluate(() => {
			const table = document.querySelector("#chainMap table.google-visualization-orgchart-table");
			const row = table.insertRow(-1);
			const probe = (classes) => {
				const td = row.insertCell(-1);
				td.className = "google-visualization-orgchart-lineleft " + classes;
				const s = getComputedStyle(td);
				return { style: s.borderLeftStyle, color: s.borderLeftColor };
			};
			const plain = probe("connection"), want = (cls) => { const d = document.createElement("div"); d.className = "connection " + cls + " temp"; document.body.appendChild(d); const s = getComputedStyle(d); const out = { style: s.borderTopStyle, color: s.borderTopColor }; d.remove(); return out; };
			const out = {
				plain,
				eol: probe("connection eol"), eolWant: want("eol"),
				destab: probe("connection destab"), destabWant: want("destab"),
				critical: probe("connection critical"), criticalWant: want("critical"),
			};
			row.remove();
			return out;
		});
		expect(seen.eol.style, "end of life is dashed").toBe("dashed");
		expect(seen.destab.color, "destabilised takes the mass colour").toBe(seen.destabWant.color);
		expect(seen.critical.color, "critical takes the mass colour").toBe(seen.criticalWant.color);
		expect(seen.destab.color, "and not the plain line's").not.toBe(seen.plain.color);
	} finally {
		await page.evaluate((r) => { options.chain.renderer = r; chain.useRenderer(r); chain.redraw(); }, original);
	}
});
