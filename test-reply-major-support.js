const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");

async function main() {
  const source = fs.readFileSync(path.join(__dirname, "bridge-reply-trainer.html"), "utf8");
  const bundle = fs.readFileSync(path.join(__dirname, "BBPS.html"), "utf8");
  const embedded = bundle.match(/const replyHtml=decode64\('([^']+)'\)/);
  assert.ok(embedded);
  assert.equal(Buffer.from(embedded[1], "base64").toString("utf8"), source);
  const marker = 'document.getElementById("deal-button").addEventListener';
  assert.equal(source.split(marker).length, 2);
  const html = source.replace(marker, `window.testReply = {
    evaluate(cards, opening) {
      const state = stats(cards);
      return { answer: choose(state, opening), hcp: state.hcp, points: state.points,
        support: supportPoints(state, opening.slice(-1)) };
    },
    setHand(cards, north) { hand = cards; opening = north; renderHand(); renderBids(); }
  }; ${marker}`);
  const makeHand = suits => Object.entries(suits).flatMap(([suit, ranks]) =>
    ranks.split(" ").filter(Boolean).map(rank => ({ suit, rank })));
  const cases = [
    { name: "club singleton beats Jacoby", suits: { S: "K 9 8", H: "A Q 9 7", D: "K 8 7 6 5", C: "2" }, hcp: 12, support: 14, bid: "4C" },
    { name: "11 support points club splinter lower bound", suits: { S: "9 8 7", H: "A Q J 9", D: "Q 9 8 7 6", C: "2" }, hcp: 9, support: 11, bid: "4C", bidS: "4C" },
    { name: "diamond singleton", suits: { S: "K 9 8", H: "A Q 9 7", D: "2", C: "K 8 7 6 5" }, hcp: 12, support: 14, bid: "4D" },
    { name: "11 support points diamond splinter lower bound", suits: { S: "9 8 7", H: "A Q J 9", D: "2", C: "Q 9 8 7 6" }, hcp: 9, support: 11, bid: "4D", bidS: "4D" },
    { name: "11 support points spade splinter lower bound", suits: { S: "2", H: "A K 9 8", D: "Q 9 8 7", C: "9 8 7 6" }, hcp: 9, support: 11, bid: "3S", bidS: "4H" },
    { name: "other major singleton", suits: { S: "2", H: "A Q 9 7", D: "K 8 7 6 5", C: "K 9 8" }, hcp: 12, support: 14, bid: "3S", bidS: "4H" },
    { name: "spade singleton at 11 HCP", suits: { S: "2", H: "A Q 9 7", D: "Q 8 7 6 5", C: "K 9 8" }, hcp: 11, support: 13, bid: "3S", bidS: "4H" },
    { name: "spade void at 15 HCP", suits: { S: "", H: "A K Q 9", D: "K 8 7 6 5", C: "K 9 8 7" }, hcp: 15, support: 18, bid: "2NT", bidS: "2NT" },
    { name: "club void and doubleton both count", suits: { S: "K 9", H: "A Q 9 7", D: "K 8 7 6 5 4 3", C: "" }, hcp: 12, support: 16, bid: "2NT", bidS: "2NT" },
    { name: "diamond singleton with sixteen support points exceeds splinter range", suits: { S: "9 8", H: "A K 9 8", D: "2", C: "A Q 9 8 7 6" }, hcp: 13, support: 16, bid: "2NT" },
    { name: "diamond singleton at thirteen support points", suits: { S: "A K 9 8", H: "Q 9 8 7", D: "2", C: "Q 9 8 7" }, hcp: 11, support: 13, bid: "4D" },
    { name: "11 HCP lower shortness boundary", suits: { S: "K 9 8", H: "A Q 9 7", D: "Q 8 7 6 5", C: "2" }, hcp: 11, support: 13, bid: "4C" },
    { name: "17 support points exceeds shortness range", suits: { S: "A 9 8", H: "A Q 9 7", D: "K Q 7 6 5", C: "2" }, hcp: 15, support: 17, bid: "2NT" },
    { name: "16 HCP uses Jacoby not shortness", suits: { S: "A 9 8", H: "A K Q 9", D: "K 8 7 6 5", C: "2" }, hcp: 16, support: 18, bid: "2NT" },
    { name: "doubleton raises to three", suits: { S: "K 9", H: "A 9 8 7", D: "K 9 8 7", C: "9 8 7" }, hcp: 10, support: 11, bid: "3H" },
    { name: "12 support points qualify for shortness splinter", suits: { S: "K 9 8", H: "A Q 9 7", D: "J 8 7 6 5", C: "2" }, hcp: 10, support: 12, bid: "4C", bidS: "4C" },
    { name: "nine support points remain a simple raise", suits: { S: "Q 9", H: "A 9 8 7", D: "Q 9 8 7", C: "9 8 7" }, hcp: 8, support: 9, bid: "2H" },
    { name: "Jacoby at thirteen support points", suits: { S: "A 9", H: "A Q 9 7", D: "Q 9 8 7", C: "9 8 7" }, hcp: 12, support: 13, bid: "2NT" },
    { name: "length points not added to support points", suits: { S: "K 9 8", H: "A 9 8 7", D: "Q 9 8 7 6", C: "2" }, hcp: 9, points: 10, support: 11, bid: "4C", bidS: "4C" },
    { name: "five HCP cannot make a constructive raise", suits: { S: "", H: "J 9 8 7", D: "A 9 8 7 6 5 4 3", C: "2" }, hcp: 5, support: 10, bid: "3D", bidS: "Pass" },
    { name: "13 HCP with fifteen support points makes the splinter", suits: { S: "J", H: "A Q 9 7", D: "A Q 9 8", C: "9 8 7 6" }, hcp: 13, support: 15, bid: "3S", bidS: "4H" },
    { name: "another singleton disqualifies the splinter", suits: { S: "9", H: "A K Q 9 8", D: "9 8 7 6 5 4", C: "9" }, hcp: 9, support: 13, bid: "2NT", bidS: "2NT" },
    { name: "another void disqualifies the splinter", suits: { S: "", H: "A K 9 8", D: "", C: "10 9 8 7 6 5 4 3 2" }, hcp: 7, support: 13, bid: "2NT", bidS: "2NT" },
    { name: "weak freak beats Jacoby with thirteen support points", suits: { S: "", H: "A K 9 8 7 6 5 4", D: "", C: "9 8 7 6 5" }, hcp: 7, support: 13, bid: "4H" },
    { name: "weak freak remains first", suits: { S: "K 2", H: "A 9 8 7 6", D: "9 8 7 6 5 4", C: "" }, hcp: 7, support: 11, bid: "4H" },
    { name: "three-card support remains HCP based", suits: { S: "K 9 8 7", H: "A 9 8", D: "9 8 7 6", C: "9 8" }, hcp: 7, support: 8, bid: "2H" }
  ];
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 320, height: 568 } });
    await page.setContent(html);
    for (const test of cases) {
      for (const opening of ["1H", "1S"]) {
        const cards = makeHand(test.suits).map(card => opening === "1S"
          ? { ...card, suit: card.suit === "H" ? "S" : card.suit === "S" ? "H" : card.suit }
          : card);
        assert.equal(cards.length, 13, test.name);
        assert.equal(new Set(cards.map(card => `${card.suit}:${card.rank}`)).size, 13, test.name);
        const result = await page.evaluate(({ cards, opening }) => window.testReply.evaluate(cards, opening), { cards, opening });
        const bid = opening === "1S" ? test.bidS || test.bid.replace(/[HS]$/, suit => suit === "H" ? "S" : "H") : test.bid;
        assert.equal(result.answer.bid, bid, `${opening}: ${test.name}`);
        assert.equal(result.hcp, test.hcp, `${opening}: ${test.name} HCP`);
        assert.equal(result.support, test.support, `${opening}: ${test.name} support`);
        if (test.points !== undefined) assert.equal(result.points, test.points, test.name);
      }
    }
    const splinterCases = [
      { name: "11 support points qualifies", suits: { S: "2", H: "A K 9 8", D: "Q 9 8 7", C: "9 8 7 6" }, support: 11, bid: "3S", bidS: "4H" },
      { name: "15 support points qualifies", suits: { S: "2", H: "A K Q 9", D: "A 9 8 7", C: "9 8 7 6" }, support: 15, bid: "3S", bidS: "4H" },
      { name: "16 support points exceeds splinter range", suits: { S: "2", H: "A K 9 8", D: "A Q J 9", C: "9 8 7 6" }, support: 16, bid: "2NT" },
      { name: "10 support points stays below splinter range", suits: { S: "2", H: "A K 9 8", D: "J 9 8 7", C: "9 8 7 6" }, support: 10, bid: "3H" },
      { name: "spade void qualifies", suits: { S: "", H: "A K 9 8", D: "Q J 9 8 7", C: "9 8 7 6" }, support: 13, bid: "3S", bidS: "4H" },
      { name: "spade doubleton does not qualify", suits: { S: "9 8", H: "A K Q 9", D: "K Q 9", C: "9 8 7 6" }, support: 15, bid: "2NT" },
      { name: "three hearts do not qualify", suits: { S: "2", H: "A K 9", D: "K Q 9 8", C: "9 8 7 6 5" }, support: 14, bid: "2C" }
    ];
    for (const test of splinterCases) {
      const cards = makeHand(test.suits);
      assert.equal(cards.length, 13, test.name);
      const result = await page.evaluate(cards => window.testReply.evaluate(cards, "1H"), cards);
      assert.equal(result.support, test.support, test.name);
      assert.equal(result.answer.bid, test.bid, test.name);
    }
    const weakSpades = makeHand({ S: "K 9 8 7 6 5 4", H: "9 8 7", D: "9 8", C: "9" });
    for (const [opening, expected] of [["1H", "Pass"], ["1C", "3S"], ["1D", "3S"]]) {
      const result = await page.evaluate(({ cards, opening }) => window.testReply.evaluate(cards, opening), { cards: weakSpades, opening });
      assert.equal(result.answer.bid, expected, `weak spades after ${opening}`);
    }
    const spadeSplinterSuitCases = [];
    for (const shortSuit of ["C", "D", "H"]) {
      const sideSuits = ["H", "D", "C"].filter(suit => suit !== shortSuit);
      for (const [support, spades, firstSide, secondSide, expected] of [
        [11, "A K 9 8", "Q 9 8 7", "9 8 7 6", `4${shortSuit}`],
        [15, "A K Q 9", "A 9 8 7", "9 8 7 6", `4${shortSuit}`],
        [16, "A K 9 8", "A K 9 8", "9 8 7 6", "2NT"]
      ]) {
        const suits = { S: spades, C: "2", D: "2", H: "2" };
        suits[sideSuits[0]] = firstSide;
        suits[sideSuits[1]] = secondSide;
        suits[shortSuit] = "2";
        spadeSplinterSuitCases.push({ name: `1S ${shortSuit} shortness at ${support} support points`, suits, support, bid: expected });
      }
    }
    spadeSplinterSuitCases.push(
      { name: "another singleton disqualifies 1S club splinter", suits: { S: "A K 9 8", H: "2", D: "K Q 9 8 7 6 5", C: "3" }, support: 16, bid: "2NT" },
      { name: "another singleton disqualifies 1S diamond and heart splinters", suits: { S: "A K 9 8", H: "2", D: "2", C: "A 9 8 7 6 5 4" }, support: 15, bid: "2NT" }
    );
    for (const test of spadeSplinterSuitCases) {
      const cards = makeHand(test.suits);
      assert.equal(cards.length, 13, test.name);
      const result = await page.evaluate(cards => window.testReply.evaluate(cards, "1S"), cards);
      assert.equal(result.support, test.support, test.name);
      assert.equal(result.answer.bid, test.bid, test.name);
    }
    const splinterHand = makeHand(splinterCases[0].suits);
    await page.evaluate(cards => window.testReply.setHand(cards, "1H"), splinterHand);
    await page.locator('[data-bid="3S"]').click();
    assert.equal(await page.locator("#feedback-copy").textContent(),
      "Splinter bid: 11 support points, 4+ hearts, a singleton or void in spades, and no other singletons or voids.");
    const cards = makeHand(cases[0].suits);
    await page.evaluate(cards => window.testReply.setHand(cards, "1H"), cards);
    assert.equal(await page.locator("#total-note").textContent(), "Support: 14");
    await page.locator('[data-bid="4C"]').click();
    assert.match(await page.locator("#feedback-copy").textContent(), /14 support points.*club singleton or void.*no other singleton or void/);
    for (const opening of ["1H", "1S"]) {
      const lowHcp = makeHand({ S: "9 8", H: "A K Q 9", D: "K 9 8 7", C: "9 8 7" })
        .map(card => opening === "1S"
          ? { ...card, suit: card.suit === "H" ? "S" : card.suit === "S" ? "H" : card.suit }
          : card);
      await page.evaluate(({ cards, opening }) => window.testReply.setHand(cards, opening), { cards: lowHcp, opening });
      await page.locator('[data-bid="2NT"]').click();
      assert.equal(await page.locator("#feedback-copy").textContent(), `Jacoby 2NT: 13 support points and 4+ ${opening === "1H" ? "heart" : "spade"} support.`);
    }
    console.log("PASS: major support valuation, priorities, boundaries, feedback, and standalone parity");
  } finally {
    await browser.close();
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
