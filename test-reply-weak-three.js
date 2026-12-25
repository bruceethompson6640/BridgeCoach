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
    window.testWeakThree = {
      current() {
        return { opening, north: northHand, south: hand, stats: stats(northHand),
          selectedOpening: chooseNorthOpening(stats(northHand)), answer: choose(stats(hand), opening) };
      },
      deal() { newDeal(); return this.current(); },
      forceSequence(sequence) {
        const original = chooseNorthOpening;
        let calls = 0;
        try {
          chooseNorthOpening = () => {
            if (calls >= sequence.length) throw new Error("Opening sequence exhausted");
            return sequence[calls++];
          };
          newDeal();
          return { opening, calls };
        } finally { chooseNorthOpening = original; }
      },
      dealFixedNorth(suit, length, ranks = ["A", "Q", "9", "8", "7", "6", "5"].slice(0, length)) {
        const original = dealReplyPair;
        const deck = makeDeck();
        const north = deck.filter(card => card.suit === suit && ranks.includes(card.rank));
        for (const other of ["S", "H", "D", "C"].filter(item => item !== suit)) {
          const otherRanks = other === "S" && length === 6 ? ["9", "8", "7"] : ["9", "8"];
          north.push(...deck.filter(card => card.suit === other && otherRanks.includes(card.rank)));
        }
        const northKeys = new Set(north.map(card => card.suit + card.rank));
        const south = deck.filter(card => !northKeys.has(card.suit + card.rank)).slice(0, 13);
        let calls = 0;
        try {
          dealReplyPair = () => {
            if (++calls > 1) throw new Error("Qualifying opening was rejected");
            return { north, south };
          };
          newDeal();
          return { opening, selectedOpening: chooseNorthOpening(stats(northHand)), calls };
        } finally { dealReplyPair = original; }
      },
      dealLowSouth() {
        const originalDeal = dealReplyPair, originalOpening = chooseNorthOpening;
        const deck = makeDeck();
        const south = deck.filter(card => !["A", "K", "Q", "J"].includes(card.rank)).slice(0, 13);
        const southKeys = new Set(south.map(card => card.suit + card.rank));
        const north = deck.filter(card => !southKeys.has(card.suit + card.rank)).slice(0, 13);
        let calls = 0;
        try {
          dealReplyPair = () => { calls++; return { north, south }; };
          chooseNorthOpening = () => "3C";
          newDeal();
          return { calls, hcp: stats(hand).hcp };
        } finally { dealReplyPair = originalDeal; chooseNorthOpening = originalOpening; }
      }
    };
    ${marker}`);
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));

    await page.goto(pathToFileURL(path.join(root, "index.html")).href);
    await page.getByRole("link", { name: /Weak Three Reply Coach/ }).click();
    assert.equal(await page.locator(".brand-title").textContent(), "Weak Three Reply Coach");
    for (let i = 0; i < 5; i++) {
      assert.match(await page.locator("#opening-value").textContent(), /^3[♣♦♥♠]$/);
      await page.locator("#deal-button").click();
    }

    await page.setContent(instrumented.replace('<html lang="en">', '<html lang="en" data-practice="weak-three">'));
    const deals = await page.evaluate(() => Array.from({ length: 100 }, () => window.testWeakThree.deal()));
    for (const deal of deals) {
      assert.ok(["3C", "3D", "3H", "3S"].includes(deal.opening), deal.opening);
      assert.equal(deal.selectedOpening, deal.opening);
      assert.equal(deal.north.length, 13);
      assert.equal(deal.south.length, 13);
      assert.equal(new Set([...deal.north, ...deal.south].map(card => `${card.suit}:${card.rank}`)).size, 26);
      const suit = deal.opening.slice(-1);
      assert.ok(suit === "C" ? deal.stats.hcp >= 6 && deal.stats.hcp <= 10 : deal.stats.hcp >= 5 && deal.stats.hcp <= 10);
      assert.ok(suit === "C" ? [6, 7].includes(deal.stats.lengths[suit]) : deal.stats.lengths[suit] === 7);
      assert.ok(deal.stats.suitHcp[suit] >= 4 && deal.stats.suitHcp[suit] > deal.stats.hcp / 2);
      if (suit === "C") {
        assert.ok(deal.stats.lengths.H < 4 && deal.stats.lengths.S < 4, "3C side majors");
      }
    }

    const answer = await page.evaluate(() => window.testWeakThree.current().answer);
    await page.locator('[data-bid="1D"]').click();
    assert.equal(await page.locator("#feedback-title").textContent(), "Insufficient Bid");
    assert.equal(await page.locator("#score-value").textContent(), "0 / 0");
    await page.locator(`[data-bid="${answer.bid}"]`).click();
    assert.equal(await page.locator("#feedback-copy").textContent(), answer.reason);
    assert.equal(await page.locator("#score-value").textContent(), "1 / 1");

    for (const bid of ["3C", "3D", "3H", "3S"]) {
      assert.deepEqual(await page.evaluate(bid => window.testWeakThree.forceSequence([bid]), bid), { opening: bid, calls: 1 });
      assert.deepEqual(await page.evaluate(suit => window.testWeakThree.dealFixedNorth(suit, 7), bid.slice(-1)),
        { opening: bid, selectedOpening: bid, calls: 1 });
    }
    for (const bid of ["3D", "3H", "3S"]) {
      assert.deepEqual(await page.evaluate(suit => window.testWeakThree.dealFixedNorth(suit, 7, ["A", "K", "Q", "J", "9", "8", "7"]), bid.slice(-1)),
        { opening: bid, selectedOpening: bid, calls: 1 });
    }
    assert.deepEqual(await page.evaluate(() => window.testWeakThree.dealFixedNorth("C", 6)),
      { opening: "3C", selectedOpening: "3C", calls: 1 });
    assert.deepEqual(await page.evaluate(() => window.testWeakThree.forceSequence(["1C", "1NT", "2H", "3NT", "4C", "3D"])), { opening: "3D", calls: 6 });
    assert.deepEqual(await page.evaluate(() => window.testWeakThree.dealLowSouth()), { calls: 1, hcp: 0 });

    await page.goto(pathToFileURL(path.join(root, "bridge-reply-trainer.html")).href + "?practice=weak-three");
    await page.setViewportSize({ width: 320, height: 568 });
    assert.equal(await page.locator(".brand-title").textContent(), "Weak Three Reply Coach");
    for (const selector of ["#hand", "#bid-grid", '[data-bid="5C"]', '[data-bid="5D"]']) {
      const box = await page.locator(selector).boundingBox();
      assert.ok(box && box.x >= 0 && box.y >= 0 && box.x + box.width <= 320 && box.y + box.height <= 568, selector);
    }
    assert.deepEqual(errors, []);
    console.log("PASS: weak-three menu and direct mode, 100 valid deals, filtering, scoring, and mobile layout");
  } finally {
    await browser.close();
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
