const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { chromium } = require("playwright");

async function main() {
  const source = fs.readFileSync(path.join(__dirname, "bridge-reply-trainer.html"), "utf8");
  const marker = 'document.getElementById("deal-button").addEventListener';
  assert.equal(source.split(marker).length, 2);
  const instrumented = source.replace(marker, `
    window.testSpecialized = {
      current() {
        return { opening, north: northHand, south: hand,
          selectedOpening: chooseNorthOpening(stats(northHand)),
          answer: choose(stats(hand), opening) };
      },
      deal() { newDeal(); return this.current(); },
      dealWithSelection(value) {
        const random = Math.random;
        Math.random = () => { Math.random = random; return value; };
        try { return this.deal(); } finally { Math.random = random; }
      }
    };
    ${marker}`);
  const modes = [
    { title: "1NT Reply Coach", opening: "1NT", heading: "After 1NT", note: "4♥ Texas transfer" },
    { title: "2NT Reply Coach", opening: "2NT", heading: "After 2NT", note: "Balanced" },
    { title: "Strong 2♣ Reply Coach", opening: "2C", heading: "After 2♣", note: "Top-five honors" }
  ];
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    for (const mode of modes) {
      await page.goto(pathToFileURL(path.join(__dirname, "index.html")).href);
      await page.getByRole("link", { name: new RegExp(mode.title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")) }).click();
      assert.equal(await page.locator(".brand-title").textContent(), mode.title);
      await page.setContent(instrumented);
      await page.locator("#rules-open").click();
      assert.deepEqual(await page.locator("#rules-modal .rule-heading:visible").allTextContents(), [mode.heading]);
      assert.match(await page.locator("#rules-modal").innerText(), new RegExp(mode.note));
      assert.match(await page.locator("#rules-modal").innerText(), /Point counting/);
      assert.equal(await page.locator("#strong-two-deal-note").isVisible(), mode.opening === "2C");
      await page.locator("#rules-close").click();
      const deals = await page.evaluate(() => Array.from({ length: 10 }, () => window.testSpecialized.deal()));
      if (mode.opening === "2C") {
        const expected = ["2H", "2S", "2NT", "3C", "3D", "3H", "3S", "2D", "2D", "2D"];
        for (let i = 0; i < expected.length; i++) {
          const deal = await page.evaluate(value => window.testSpecialized.dealWithSelection(value), (i + 0.5) / 10);
          assert.equal(deal.answer.bid, expected[i]);
          deals.push(deal);
        }
      }
      for (const deal of deals) {
        assert.equal(deal.opening, mode.opening);
        assert.equal(deal.selectedOpening, mode.opening);
        assert.equal(deal.north.length, 13);
        assert.equal(deal.south.length, 13);
        assert.equal(new Set([...deal.north, ...deal.south].map(card => `${card.suit}:${card.rank}`)).size, 26);
      }
      const answer = await page.evaluate(() => window.testSpecialized.current().answer);
      await page.locator(`[data-bid="${answer.bid}"]`).click();
      assert.equal(await page.locator("#feedback-copy").textContent(), answer.reason);
      assert.equal(await page.locator("#score-value").textContent(), "1 / 1");
    }
    for (const [title, heading] of [
      ["Weak Two Reply Coach", "After 2-level suit openings"],
      ["Weak Three Reply Coach", "After 3-level suit openings"]
    ]) {
      await page.goto(pathToFileURL(path.join(__dirname, "index.html")).href);
      await page.getByRole("link", { name: new RegExp(title) }).click();
      await page.locator("#rules-open").click();
      assert.deepEqual(await page.locator("#rules-modal .rule-heading:visible").allTextContents(), [heading]);
      assert.match(await page.locator("#rules-modal").innerText(), /Quick tricks/);
      assert.match(await page.locator("#rules-modal").innerText(), /side-suit control is an ace/);
    }
    await page.goto(pathToFileURL(path.join(__dirname, "bridge-reply-trainer.html")).href);
    await page.locator("#rules-open").click();
    assert.equal(await page.locator("#rules-modal .rule-heading:visible").count(), 10);
    assert.equal(await page.locator("#strong-two-deal-note").isVisible(), false);
    for (const [opening, expected, excluded] of [
      ["2S", "3♦ / 3♥ / 3♠", "2♠ after 2♦ or 2♥"],
      ["3S", "3NT after 3♥ / 3♠", "3NT after 3♣ / 3♦"]
    ]) {
      const futureMode = instrumented
        .replace('<html lang="en">', '<html lang="en" data-practice="future-test">')
        .replace("    const practiceMode=", `    practiceModes["future-test"]={openings:["${opening}"],title:"Future Reply Coach",subtitle:"Test"};\n    const practiceMode=`);
      await page.setContent(futureMode);
      await page.locator("#rules-open").click();
      const rows = await page.locator("#rules-modal .rule-table:visible tr:visible td:first-child").allTextContents();
      assert.ok(rows.includes(expected), opening);
      assert.ok(!rows.includes(excluded), opening);
    }
    assert.deepEqual(errors, []);
    console.log("PASS: three specialized reply modes, valid deals, feedback, and scoring");
  } finally {
    await browser.close();
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
