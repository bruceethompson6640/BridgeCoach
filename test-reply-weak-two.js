const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { chromium } = require("playwright");

async function main() {
  const root = __dirname;
  const source = fs.readFileSync(path.join(root, "bridge-reply-trainer.html"), "utf8");
  const marker = 'document.getElementById("deal-button").addEventListener';
  assert.equal(source.split(marker).length, 2);
  const instrumented = source.replace(marker, `
    window.testWeakTwo = {
      current() {
        return { opening, north: northHand, south: hand, stats: stats(northHand),
          selectedOpening: chooseNorthOpening(stats(northHand)), answer: choose(stats(hand), opening) };
      },
      deal() { newDeal(); return this.current(); },
      evaluate(cards, north) { return { stats: stats(cards), answer: choose(stats(cards), north) }; },
      setHand(cards, north) { hand = cards; opening = north; renderHand(); renderBids(); },
      forceNormalOpening() { chooseNorthOpening = () => "1C"; newDeal(); return opening; }
    };
    ${marker}`);
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    const makeHand = suits => Object.entries(suits).flatMap(([suit, ranks]) =>
      ranks.split(" ").map(rank => ({ suit, rank })));
    const cases = [];
    for (const suit of ["D", "H", "S"]) {
      const suits = [suit, ...["S", "H", "D", "C"].filter(item => item !== suit)];
      const add = (name, holdings, points, bid) => {
        const cards = makeHand(Object.fromEntries(suits.map((item, index) => [item, holdings[index]])));
        assert.equal(cards.length, 13);
        assert.equal(new Set(cards.map(card => `${card.suit}:${card.rank}`)).size, 13);
        cases.push({ name: `2${suit}: ${name}`, cards, opening: `2${suit}`, points, bid });
      };
      add("zero points and four-card support", ["9 8 7 6", "9 8 7", "9 8 7", "9 8 7"], 0, `3${suit}`);
      add("five points and four-card support", ["9 8 7 6", "K 9 8", "Q 9 8", "9 8 7"], 5, `3${suit}`);
      add("five points including distribution and five-card support", ["A 9 8 7 6", "9 8 7", "9 8 7", "9 8"], 5, `3${suit}`);
      add("five points and three-card support", ["9 8 7", "K 9 8 7", "Q 9 8", "9 8 7"], 5, "Pass");
      add("six points and four-card support", ["9 8 7 6", "K J 8", "Q 9 8", "9 8 7"], 6, `4${suit}`);
      add("six points and three-card support", ["9 8 7", "K J 8 7", "Q 9 8", "9 8 7"], 6, `3${suit}`);
      add("thirteen points and three-card support", ["9 8 7", "A K Q 9", "A 9 8", "9 8 7"], 13, `3${suit}`);
      add("forcing 2NT takes priority over support", ["9 8 7 6", "A K Q", "A 9 8", "9 8 7"], 13, "2NT");
    }
    async function checkSupportRaises() {
      for (const testCase of cases) {
        const result = await page.evaluate(({ cards, opening }) => window.testWeakTwo.evaluate(cards, opening), testCase);
        assert.equal(result.stats.points, testCase.points, testCase.name);
        assert.equal(result.answer.bid, testCase.bid, testCase.name);
      }
    }

    await page.goto(pathToFileURL(path.join(root, "index.html")).href);
    await page.getByRole("link", { name: /Weak Two Reply Coach/ }).click();
    assert.equal(await page.locator(".brand-title").textContent(), "Weak Two Reply Coach");
    for (let i = 0; i < 10; i++) {
      assert.match(await page.locator("#opening-value").textContent(), /^2[♦♥♠]$/);
      await page.locator("#deal-button").click();
    }

    await page.setContent(instrumented.replace('<html lang="en">', '<html lang="en" data-practice="weak-two">'));
    await checkSupportRaises();
    const deals = await page.evaluate(() => Array.from({ length: 100 }, () => window.testWeakTwo.deal()));
    for (const deal of deals) {
      assert.ok(["2D", "2H", "2S"].includes(deal.opening), deal.opening);
      assert.equal(deal.selectedOpening, deal.opening);
      assert.equal(deal.north.length, 13);
      assert.equal(deal.south.length, 13);
      assert.equal(new Set([...deal.north, ...deal.south].map(card => `${card.suit}:${card.rank}`)).size, 26);
      const suit = deal.opening.slice(-1);
      assert.ok(deal.stats.hcp >= 6 && deal.stats.hcp <= 11);
      assert.equal(deal.stats.lengths[suit], 6);
      assert.ok(deal.stats.suitHcp[suit] >= 4 && deal.stats.suitHcp[suit] > deal.stats.hcp / 2);
      for (const major of ["H", "S"].filter(major => major !== suit)) {
        assert.ok(deal.stats.lengths[major] < 4, `${deal.opening}: ${major} side suit`);
      }
    }
    const answer = await page.evaluate(() => window.testWeakTwo.current().answer);
    await page.locator(`[data-bid="${answer.bid}"]`).click();
    assert.equal(await page.locator("#feedback-copy").textContent(), answer.reason);
    assert.equal(await page.locator("#score-value").textContent(), "1 / 1");
    await page.locator("#deal-button").click();
    assert.match(await page.locator("#opening-value").textContent(), /^2[♦♥♠]$/);
    const weakRaise = cases.find(testCase => testCase.name === "2H: five points including distribution and five-card support");
    await page.evaluate(({ cards, opening }) => window.testWeakTwo.setHand(cards, opening), weakRaise);
    await page.locator('[data-bid="3H"]').click();
    assert.equal(await page.locator("#feedback-copy").textContent(), "0-5 points and 4+ hearts support.");
    await page.evaluate(({ cards, opening }) => window.testWeakTwo.setHand(cards, opening), weakRaise);
    await page.locator('[data-bid="Pass"]').click();
    assert.equal(await page.locator("#feedback-copy").textContent(), "Rule for 3♥: 0-5 points and 4+ hearts support.");

    const weakUrl = pathToFileURL(path.join(root, "bridge-reply-trainer.html")).href + "?practice=weak-two";
    await page.goto(weakUrl);
    await page.setViewportSize({ width: 320, height: 568 });
    for (const selector of ["#hand", "#bid-grid"]) {
      const box = await page.locator(selector).boundingBox();
      assert.ok(box && box.x >= 0 && box.y >= 0 && box.x + box.width <= 320 && box.y + box.height <= 568, selector);
    }

    await page.goto(pathToFileURL(path.join(root, "bridge-reply-trainer.html")).href);
    await page.setContent(instrumented);
    assert.equal(await page.locator(".brand-title").textContent(), "Reply Bid Coach");
    await checkSupportRaises();
    assert.equal(await page.evaluate(() => window.testWeakTwo.forceNormalOpening()), "1C");
    assert.deepEqual(errors, []);
    console.log(`PASS: ${cases.length} support boundaries in both reply modes, feedback, 100 valid disjoint deals, scoring, and mobile layout`);
  } finally {
    await browser.close();
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
