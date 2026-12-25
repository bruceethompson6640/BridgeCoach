const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");

async function main() {
  const marker = 'document.getElementById("deal-button").addEventListener';
  const opening = fs.readFileSync(path.join(__dirname, "bridge-bid-trainer.html"), "utf8");
  const reply = fs.readFileSync(path.join(__dirname, "bridge-reply-trainer.html"), "utf8");
  const bundle = fs.readFileSync(path.join(__dirname, "BBPS.html"), "utf8");
  for (const [name, source] of [["opening", opening], ["reply", reply]]) {
    const match = bundle.match(new RegExp(`const ${name}Html=decode64\\('([^']+)'\\)`));
    assert.ok(match, `${name} bundle`);
    assert.equal(Buffer.from(match[1], "base64").toString("utf8"), source);
    assert.equal(source.split(marker).length, 2);
  }
  const makeHand = suits => Object.entries(suits).flatMap(([suit, ranks]) =>
    ranks.split(" ").filter(Boolean).map(rank => ({ suit, rank })));
  const cases = [
    { name: "proposal example", suits: { S: "A K 9 8 7 6", H: "A K 9 8 7 6", D: "2", C: "" }, points: 18, losers: 3, quick: 4, bid: "2C" },
    { name: "four losers and four quick tricks", suits: { S: "A K 9 8 7 6", H: "A K 9 8 7", D: "2", C: "2" }, points: 17, losers: 4, quick: 4, bid: "2C" },
    { name: "five losers disqualify", suits: { S: "A K 9 8 7 6", H: "A K 9 8", D: "2", C: "9 8" }, points: 16, losers: 5, quick: 4, bid: "1S" },
    { name: "three and a half quick tricks disqualify", suits: { S: "A K 9 8 7 6", H: "A Q 9 8 7", D: "2", C: "2" }, points: 16, losers: 4, quick: 3.5, bid: "1S" },
    { name: "five-card suit disqualifies", suits: { S: "A K 9 8 7", H: "A K 9 8", D: "A Q 9 8", C: "" }, points: 21, losers: 3, quick: 5.5, bid: "1S" },
    { name: "balanced 21 points stays 2NT", suits: { S: "A K 9 8 7", H: "A K Q", D: "A 9 8", C: "9 8" }, points: 21, losers: 5, quick: 5, bid: "2NT" },
    { name: "balanced 21 HCP and 22 total points", suits: { S: "A K Q 9 8", H: "K Q 2", D: "K J 2", C: "K 2" }, hcp: 21, points: 22, losers: 4, quick: 4, bid: "2NT" },
    { name: "22 HCP opens 2C", suits: { S: "A K Q 9", H: "A K 9", D: "A J 9", C: "J 9 8" }, hcp: 22, points: 22, losers: 6, quick: 5, bid: "2C" },
    { name: "21 HCP with 23 points and insufficient quick tricks opens major", suits: { S: "A K Q 9 8 7", H: "K J 9 8", D: "K Q", C: "K" }, hcp: 21, points: 23, losers: 4, quick: 3.5, bid: "1S" },
    { name: "20 HCP with 22 points and insufficient quick tricks opens minor", suits: { S: "A K Q 9", H: "K J", D: "A 9 8 7 6 5", C: "K" }, hcp: 20, points: 22, losers: 4, quick: 3.5, bid: "1D" },
    { name: "20 HCP with 22 points and insufficient quick tricks opens clubs", suits: { S: "A K Q 9", H: "K J", D: "K", C: "A 9 8 7 6 5" }, hcp: 20, points: 22, losers: 4, quick: 3.5, bid: "1C" },
    { name: "old estimate overcounts unguarded honors", suits: { S: "K Q J 9", H: "K Q J 9", D: "K Q J 9 8", C: "" }, points: 19, losers: 3, quick: 3, bid: "1D" }
  ];
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    const replyPage = await browser.newPage();
    const errors = [];
    for (const target of [page, replyPage]) target.on("pageerror", error => errors.push(error.message));
    await page.setContent(opening.replace(marker, `window.testOpening = {
      stats: handStats, counts: openingTrickCounts,
      choose(cards) { return chooseOpening(handStats(cards)); },
      setHand(cards) { hand = cards; renderHand(); renderBids(); }
    }; ${marker}`));
    await replyPage.setContent(reply.replace(marker, `window.testOpening = {
      stats, counts: openingTrickCounts,
      choose(cards) { return chooseNorthOpening(stats(cards)); }
    }; ${marker}`));
    const holdings = [
      ["", 0, 0], ["A", 0, 1], ["K", 1, 0], ["Q 9", 2, 0],
      ["A K", 0, 2], ["A Q", 1, 1.5], ["K Q", 1, 1],
      ["K 9", 1, 0.5], ["A 9", 1, 1], ["A K Q", 0, 2],
      ["Q J 9", 2, 0], ["9 8 7 6 5", 3, 0]
    ];
    for (const target of [page, replyPage]) {
      for (const [ranks, losers, quickTricks] of holdings) {
        const cards = makeHand({ S: ranks });
        assert.deepEqual(await target.evaluate(cards => window.testOpening.counts(cards), cards), { losers, quickTricks }, ranks || "void");
      }
      for (const testCase of cases) {
        const cards = makeHand(testCase.suits);
        assert.equal(cards.length, 13, testCase.name);
        assert.equal(new Set(cards.map(card => `${card.suit}:${card.rank}`)).size, 13, testCase.name);
        const stats = await target.evaluate(cards => window.testOpening.stats(cards), cards);
        if (testCase.hcp !== undefined) assert.equal(stats.hcp, testCase.hcp, testCase.name);
        assert.equal(stats.points, testCase.points, testCase.name);
        assert.equal(stats.losers, testCase.losers, testCase.name);
        assert.equal(stats.quickTricks, testCase.quick, testCase.name);
        const answer = await target.evaluate(cards => window.testOpening.choose(cards), cards);
        assert.equal(typeof answer === "string" ? answer : answer.bid, testCase.bid, testCase.name);
      }
    }
    const cards = makeHand(cases[1].suits);
    await page.evaluate(cards => window.testOpening.setHand(cards), cards);
    await page.locator('[data-bid="Pass"]').click();
    assert.equal(await page.locator("#feedback-copy").textContent(), "Rule for 2♣: Unbalanced, a 6+ card suit, at most 4 losers, and at least 4 quick tricks.");
    await page.evaluate(cards => window.testOpening.setHand(cards), cards);
    await page.locator('[data-bid="2C"]').click();
    assert.equal(await page.locator("#feedback-copy").textContent(), "Unbalanced, a 6+ card suit, at most 4 losers, and at least 4 quick tricks.");
    const strongCards = makeHand(cases.find(testCase => testCase.name === "22 HCP opens 2C").suits);
    await page.evaluate(cards => window.testOpening.setHand(cards), strongCards);
    await page.locator('[data-bid="2C"]').click();
    assert.equal(await page.locator("#feedback-copy").textContent(), "22+ HCP.");
    await page.evaluate(cards => window.testOpening.setHand(cards), strongCards);
    await page.locator('[data-bid="Pass"]').click();
    assert.equal(await page.locator("#feedback-copy").textContent(), "Rule for 2♣: 22+ HCP.");
    assert.deepEqual(errors, []);
    console.log(`PASS: ${cases.length} boundary hands, ${holdings.length} suit holdings, both coaches, standalone, and feedback`);
  } finally {
    await browser.close();
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
