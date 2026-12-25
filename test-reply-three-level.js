const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { chromium } = require("playwright");

async function main() {
  const source = fs.readFileSync(path.join(__dirname, "bridge-reply-trainer.html"), "utf8");
  const bundle = fs.readFileSync(path.join(__dirname, "BBPS.html"), "utf8");
  const embedded = bundle.match(/const replyHtml=decode64\('([^']+)'\)/);
  assert.ok(embedded);
  assert.equal(Buffer.from(embedded[1], "base64").toString("utf8"), source);

  const marker = 'document.getElementById("deal-button").addEventListener';
  assert.equal(source.split(marker).length, 2);
  const instrumented = source.replace(marker, `
    window.testReply = {
      choose(cards, opening) { return choose(stats(cards), opening); },
      stats(cards) { return stats(cards); },
      setHand(cards, north) { hand = cards; opening = north; renderHand(); renderBids(); }
    };
    ${marker}`);
  const makeHand = suits => Object.entries(suits).flatMap(([suit, ranks]) =>
    ranks.split(" ").filter(Boolean).map(rank => ({ suit, rank })));
  const swap = (cards, first, second) => cards.map(card => ({
    ...card, suit: card.suit === first ? second : card.suit === second ? first : card.suit
  }));
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 320, height: 568 } });
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.setContent(instrumented);

    const cases = [];
    const add = (name, suits, opening, expected, points, tricks) => {
      const cards = makeHand(suits);
      assert.equal(cards.length, 13, name);
      assert.equal(new Set(cards.map(card => `${card.suit}:${card.rank}`)).size, 13, name);
      cases.push({ name, cards, opening, expected, points, tricks });
    };
    const allStoppers = { S: "K 9 8", H: "Q 9 8", D: "A 9 8", C: "A 9 8 7" };
    add("3NT beats minor game at 13 points", allStoppers, "3C", "3NT", 13);
    add("3NT beats minor support raise", allStoppers, "3D", "3NT", 13);
    add("12 points do not qualify for 3NT", { ...allStoppers, C: "K 9 8 7" }, "3C", "5C", 12);
    add("minor 3NT does not require stopper in opener's suit", { S: "K Q 9 8 7", H: "A 9 8", D: "K 9 7", C: "9 8" }, "3C", "3NT", 13);
    add("diamond 3NT does not require stopper in opener's suit", { S: "K Q 9 8 7", H: "A 9 8", D: "9 8", C: "K 9 7" }, "3D", "3NT", 13);
    add("minor 3NT still requires stoppers in other suits", { S: "A K 9 8 7", H: "J 9 8", D: "A K 9", C: "9 8" }, "3C", "4C", 16);
    const majorNotrump = { S: "Q 9 8", H: "9 8", D: "A K 9 8", C: "K Q 9 8" };
    add("3NT after major ignores opener's suit stopper", majorNotrump, "3H", "3NT", 14);
    add("three-card major support excludes 3NT", majorNotrump, "3S", "4S", 14);
    add("major 3NT requires each side-suit stopper", { S: "K Q 9", H: "9 8", D: "A K Q 9", C: "9 8 7 6" }, "3H", "Pass", 14);
    add("major raise needs ten points", { S: "9 8 7", H: "A 9 8", D: "K 9 8 7", C: "J 9 8" }, "3H", "Pass", 8);
    add("major raise at ten points", { S: "Q 9 8", H: "A 9 8", D: "K 9 8 7", C: "J 9 8" }, "3H", "4H", 10);
    add("minor raise at ten points", { S: "A 9 8 7", H: "K 9 8", D: "Q 9 8 7", C: "J 9" }, "3C", "4C", 10);
    add("minor raise below ten points", { S: "A 9 8 7", H: "K 9 8", D: "Q 9 8 7", C: "9 8" }, "3C", "Pass", 9);
    add("three estimated tricks with four-card support", { S: "Q 9 8", H: "K 9 8", D: "A 9 8", C: "9 8 7 6" }, "3C", "5C", 9, 3);
    add("two estimated tricks with four-card support", { S: "J 9 8", H: "K 9 8", D: "A 9 8", C: "9 8 7 6" }, "3C", "Pass", 8, 2);
    add("new spades win over hearts", { S: "A Q J 9 8", H: "A K 9 8 7", D: "9 8", C: "2" }, "3C", "3S", 16, 7);
    add("3NT beats minor support raise", { S: "A Q J 9 8", H: "K 9 8", D: "A 9 8", C: "9 8" }, "3C", "3NT", 15);
    add("new hearts after minor", { S: "9 8", H: "A K Q 9 8", D: "A Q 9 7 6", C: "9" }, "3C", "3H", 17);
    add("3S after 3H", { S: "A Q J 9 8", H: "9 8", D: "A K 9", C: "J 9 8" }, "3H", "3S", 16, 6);
    add("3S after 3H at fifteen points", { S: "A Q J 9 8", H: "9 8", D: "A K 9", C: "9 8 7" }, "3H", "3S", 15);
    add("three hearts prefer support to new spades", { S: "A Q J 9 8", H: "9 8 7", D: "A K 9", C: "J 9" }, "3H", "4H", 16, 6);
    add("14 points do not qualify for 3S", { S: "A Q 9 8 7", H: "9 8", D: "A K 9", C: "9 8 7" }, "3H", "Pass", 14);
    add("no new suit after 3S", { S: "9 8", H: "A Q J 9 8", D: "A K 9", C: "J 9 8" }, "3S", "Pass", 16);
    add("3NT beats new spades after 3H", { S: "A Q J 9 8", H: "9", D: "A K 9", C: "Q 9 8 7" }, "3H", "3NT", 17);
    const twentyPoints = { S: "A K 9", H: "A J 9", D: "K Q 9", C: "K 9 8 7" };
    const eightTricks = { S: "A K 7 5 2", H: "", D: "K Q 9 7 6 4", C: "A 10" };
    for (const opening of ["3C", "3D", "3H", "3S"]) {
      add(`${opening}: Blackwood at 20 HCP`, twentyPoints, opening, "4NT", 20, 6);
      const suits = opening === "3H" ? { ...eightTricks, H: eightTricks.C, C: "" } : eightTricks;
      add(`${opening}: Blackwood at eight tricks`, suits, opening, "4NT", 19, 8);
    }
    add("Blackwood requires two-card support", { S: "A", H: "A K Q J 9", D: "A K 9 8", C: "Q J 9" }, "3S", "3NT");

    for (const testCase of cases) {
      const stats = await page.evaluate(cards => window.testReply.stats(cards), testCase.cards);
      if (testCase.points !== undefined) assert.equal(stats.points, testCase.points, testCase.name);
      if (testCase.tricks !== undefined) assert.equal(stats.tricks, testCase.tricks, testCase.name);
      const result = await page.evaluate(({ cards, opening }) => window.testReply.choose(cards, opening), testCase);
      assert.equal(result.bid, testCase.expected, testCase.name);
      if (testCase.name.includes("does not require stopper")) {
        assert.match(result.reason, /stoppers in the other suits, excluding opener's/);
      }
    }
    const blackwoodBoundaries = [
      { name: "all thresholds met", suits: eightTricks, points: 19, tricks: 8, quickTricks: 4, losers: 3, qualifies: true },
      { name: "20 total points but only 19 HCP", suits: { S: "A K 9 8 7", H: "A Q 9", D: "K Q 9", C: "J 9" }, hcp: 19, points: 20, tricks: 7, quickTricks: 4.5, losers: 5, qualifies: false },
      { name: "20 HCP remains sufficient", suits: twentyPoints, hcp: 20, points: 20, tricks: 6, quickTricks: 4.5, losers: 6, qualifies: true },
      { name: "four losers disqualify", suits: { S: "A K J 9 8 7", H: "A K 9 8 7", D: "9 8", C: "" }, points: 18, tricks: 8, quickTricks: 4, losers: 4, qualifies: false },
      { name: "too few quick tricks", suits: { S: "A K J 9 8 7", H: "A Q 9 8 7", D: "9 8", C: "" }, points: 17, tricks: 8, quickTricks: 3.5, losers: 4, qualifies: false },
      { name: "too many losers", suits: { S: "A K Q J 9 8", H: "A K 9", D: "9 8", C: "9 8" }, points: 19, tricks: 8, quickTricks: 4, losers: 5, qualifies: false },
      { name: "too few estimated tricks", suits: { S: "A K 9 8 7 6", H: "A K 9 8 7", D: "9 8", C: "" }, points: 17, tricks: 7, quickTricks: 4, losers: 4, qualifies: false }
    ];
    for (const testCase of blackwoodBoundaries) {
      for (const opening of ["2D", "2H", "2S", "3C", "3D", "3H", "3S"]) {
        let cards = makeHand(testCase.suits);
        const openingSuit = opening.slice(-1);
        if (testCase.suits[openingSuit] === "") cards = swap(cards, openingSuit, openingSuit === "C" ? "D" : "C");
        assert.equal(cards.length, 13, testCase.name);
        assert.equal(new Set(cards.map(card => `${card.suit}:${card.rank}`)).size, 13, testCase.name);
        const stats = await page.evaluate(cards => window.testReply.stats(cards), cards);
        for (const key of ["hcp", "points", "tricks", "quickTricks", "losers"].filter(key => testCase[key] !== undefined)) {
          assert.equal(stats[key], testCase[key], `${opening}: ${testCase.name}: ${key}`);
        }
        assert.ok(stats.lengths[opening.slice(-1)] >= 2, `${opening}: ${testCase.name}: support`);
        const result = await page.evaluate(({ cards, opening }) => window.testReply.choose(cards, opening), { cards, opening });
        assert.equal(result.bid === "4NT", testCase.qualifies, `${opening}: ${testCase.name}`);
      }
    }
    const uncontrolled = makeHand({ S: "A K 9", H: "Q 9 8", D: "A K 9", C: "K J 9 8" });
    const controlled = makeHand({ S: "A K 9", H: "K 9 8", D: "A K 9", C: "K J 9 8" });
    const singleton = makeHand({ S: "A K Q 9 8", H: "9", D: "A K J 9 8", C: "A 9" });
    const voidHand = makeHand(eightTricks);
    const trickUncontrolled = makeHand({ S: "A K Q J 9 8 7 6", H: "", D: "9 8", C: "A K 9" });
    for (const opening of ["2D", "2H", "2S", "3C", "3D", "3H", "3S"]) {
      const suit = opening.slice(-1);
      for (const [name, cards, expected] of [
        ["uncontrolled queen", uncontrolled, false],
        ["guarded king", controlled, true],
        ["singleton", singleton, true],
        ["void", voidHand, true],
        ["eight tricks but no control", trickUncontrolled, false]
      ]) {
        const adjusted = suit === "C" ? cards : swap(cards, "C", suit);
        const result = await page.evaluate(({ cards, opening }) => window.testReply.choose(cards, opening), { cards: adjusted, opening });
        assert.equal(result.bid === "4NT", expected, `${opening}: ${name}`);
        if (name === "uncontrolled queen") assert.notEqual(result.bid, "Pass", `${opening}: use the existing fallback`);
        if (opening.startsWith("2") && !expected) assert.equal(result.bid, "2NT", `${opening}: ${name} falls back to 2NT`);
      }
    }
    const strongClubReply = await page.evaluate(cards => window.testReply.choose(cards, "2C"), controlled);
    assert.equal(strongClubReply.bid, "2NT", "2C balanced 8+ HCP reply takes precedence");
    await page.evaluate(cards => window.testReply.setHand(cards, "2D"), swap(controlled, "C", "D"));
    await page.locator('[data-bid="4NT"]').click();
    assert.match(await page.locator("#feedback-copy").textContent(), /control in every side suit/);
    for (const name of ["three estimated tricks with four-card support", "two estimated tricks with four-card support", "minor raise at ten points", "minor raise below ten points", "new spades win over hearts", "new hearts after minor"]) {
      const original = cases.find(testCase => testCase.name === name);
      const cards = swap(original.cards, "C", "D");
      const result = await page.evaluate(cards => window.testReply.choose(cards, "3D"), cards);
      assert.equal(result.bid, original.expected.replace("C", "D"), `3D: ${name}`);
    }

    for (const [opening, suit, bid] of [["3C", "C", "5C"], ["3D", "D", "5D"]]) {
      const base = cases.find(testCase => testCase.name === "three estimated tricks with four-card support").cards;
      const cards = suit === "C" ? base : swap(base, "C", "D");
      await page.evaluate(({ cards, opening }) => window.testReply.setHand(cards, opening), { cards, opening });
      await page.locator('[data-bid="Pass"]').click();
      assert.match(await page.locator("#feedback-copy").textContent(), new RegExp(`Rule for 5${suit === "C" ? "♣" : "♦"}:.*3\\+ estimated tricks`));
      await page.evaluate(({ cards, opening }) => window.testReply.setHand(cards, opening), { cards, opening });
      await page.locator(`[data-bid="${bid}"]`).click();
      assert.equal(await page.locator("#feedback-title").textContent(), "That's the right reply!");
    }
    for (const selector of ["#hand", "#bid-grid", "#feedback", '[data-bid="5C"]', '[data-bid="5D"]']) {
      const box = await page.locator(selector).boundingBox();
      assert.ok(box && box.x >= 0 && box.y >= 0 && box.x + box.width <= 320 && box.y + box.height <= 568, selector);
    }
    const gridBox = await page.locator("#bid-grid").boundingBox();
    const feedbackBox = await page.locator("#feedback").boundingBox();
    assert.ok(gridBox.y + gridBox.height <= feedbackBox.y, "bid grid must not overlap feedback");

    await page.goto(pathToFileURL(path.join(__dirname, "BBPS.html")).href);
    for (const button of ["#open-reply", "#open-weak-two", "#open-weak-three"]) {
      await page.locator(button).click();
      const frame = page.frameLocator("#trainer-frame");
      assert.equal(await frame.locator('[data-bid="5C"]').count(), 1);
      assert.equal(await frame.locator('[data-bid="5D"]').count(), 1);
      await frame.locator("#rules-open").click();
      assert.equal(await frame.getByRole("heading", { name: "After 3-level suit openings" }).count(), button === "#open-weak-two" ? 0 : 1);
      await frame.locator("#rules-close").click();
      await frame.getByRole("link", { name: "Apps" }).click();
    }
    assert.deepEqual(errors, []);
    console.log(`PASS: ${cases.length + 6} three-level cases, bid feedback, mobile layout, and standalone coaches`);
  } finally {
    await browser.close();
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
