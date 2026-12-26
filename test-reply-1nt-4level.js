const fs = require("fs");

function extractFunction(html, name) {
  const start = html.indexOf(`function ${name}`);
  if (start < 0) throw new Error(`Could not find function ${name}`);

  const openBrace = html.indexOf("{", start);
  let depth = 0;
  let quote = null;
  let escaped = false;

  for (let i = openBrace; i < html.length; i++) {
    const char = html[i];
    if (quote) {
      if (escaped) {
        escaped = false;
      } else if (char === "\\") {
        escaped = true;
      } else if (char === quote) {
        quote = null;
      }
    } else if (char === '"' || char === "'" || char === "`") {
      quote = char;
    } else if (char === "{") {
      depth++;
    } else if (char === "}") {
      depth--;
      if (depth === 0) {
        return html.slice(start, i + 1);
      }
    }
  }

  throw new Error(`Could not complete function ${name}`);
}

const html = fs.readFileSync("bridge-reply-trainer.html", "utf8");
const chooseSource = extractFunction(html, "choose(s,o)");
const choose = new Function(`${chooseSource}; return choose;`)();

const cases = [
  {
    name: "4C Gerber at 18 balanced",
    stats: { lengths: { C: 4, D: 3, H: 3, S: 3 }, hcp: 18, points: 18, balanced: true, suitHcp: { C: 5, D: 4, H: 5, S: 4 }, value: { C: 4, D: 3, H: 3, S: 3 } },
    expected: "4C"
  },
  {
    name: "4NT takes precedence at 17 balanced",
    stats: { lengths: { C: 4, D: 3, H: 3, S: 3 }, hcp: 17, points: 17, balanced: true, suitHcp: { C: 5, D: 4, H: 4, S: 4 }, value: { C: 4, D: 3, H: 3, S: 3 } },
    expected: "4NT"
  },
  {
    name: "Texas heart 4D",
    stats: { lengths: { C: 3, D: 3, H: 6, S: 1 }, hcp: 12, points: 16, balanced: false, suitHcp: { C: 3, D: 3, H: 6, S: 0 }, value: { C: 3, D: 3, H: 6, S: 1 } },
    expected: "4D"
  },
  {
    name: "Texas spade 4H",
    stats: { lengths: { C: 3, D: 3, H: 1, S: 6 }, hcp: 12, points: 16, balanced: false, suitHcp: { C: 3, D: 3, H: 0, S: 6 }, value: { C: 3, D: 3, H: 1, S: 6 } },
    expected: "4H"
  },
  {
    name: "Texas club 4S",
    stats: { lengths: { C: 6, D: 3, H: 2, S: 2 }, hcp: 12, points: 15, balanced: false, suitHcp: { C: 6, D: 3, H: 3, S: 0 }, value: { C: 6, D: 3, H: 2, S: 2 } },
    expected: "4S"
  },
  {
    name: "heart transfer with four spades and 0 HCP",
    stats: { lengths: { C: 2, D: 2, H: 5, S: 4 }, hcp: 0, points: 1, balanced: false, suitHcp: { C: 0, D: 0, H: 0, S: 0 }, value: { C: 2, D: 2, H: 5, S: 4 } },
    expected: "2D",
    expectedReason: "2♦ is the heart transfer with 5+ hearts longer than spades."
  },
  {
    name: "heart transfer with four spades and 7 HCP",
    stats: { lengths: { C: 2, D: 2, H: 5, S: 4 }, hcp: 7, points: 8, balanced: false, suitHcp: { C: 0, D: 0, H: 3, S: 4 }, value: { C: 2, D: 2, H: 5, S: 4 } },
    expected: "2D",
    expectedReason: "2♦ is the heart transfer with 5+ hearts longer than spades."
  },
  {
    name: "Stayman at 8 HCP with four spades",
    stats: { lengths: { C: 2, D: 2, H: 5, S: 4 }, hcp: 8, points: 9, balanced: false, suitHcp: { C: 0, D: 0, H: 4, S: 4 }, value: { C: 2, D: 2, H: 5, S: 4 } },
    expected: "2C"
  },
  {
    name: "heart transfer with five hearts and fewer than four spades",
    stats: { lengths: { C: 2, D: 3, H: 5, S: 3 }, hcp: 8, points: 9, balanced: false, suitHcp: { C: 0, D: 0, H: 4, S: 4 }, value: { C: 2, D: 3, H: 5, S: 3 } },
    expected: "2D",
    expectedReason: "2♦ is the heart transfer with 5+ hearts longer than spades."
  },
  {
    name: "minor transfer to clubs at 0 HCP",
    stats: { lengths: { C: 6, D: 2, H: 3, S: 2 }, hcp: 0, points: 2, balanced: false, suitHcp: { C: 0, D: 0, H: 0, S: 0 }, value: { C: 6, D: 2, H: 3, S: 2 } },
    expected: "2S",
    expectedReason: "Minor-suit transfer: 0+ HCP, 6+ clubs or diamonds, and fewer than 5 cards in each major."
  },
  {
    name: "minor transfer to diamonds at 7 HCP",
    stats: { lengths: { C: 2, D: 6, H: 3, S: 2 }, hcp: 7, points: 9, balanced: false, suitHcp: { C: 0, D: 3, H: 0, S: 4 }, value: { C: 2, D: 6, H: 3, S: 2 } },
    expected: "2S",
    expectedReason: "Minor-suit transfer: 0+ HCP, 6+ clubs or diamonds, and fewer than 5 cards in each major."
  },
  {
    name: "eight HCP qualifies for minor transfer",
    stats: { lengths: { C: 6, D: 2, H: 3, S: 2 }, hcp: 8, points: 10, balanced: false, suitHcp: { C: 2, D: 2, H: 2, S: 2 }, value: { C: 6, D: 2, H: 3, S: 2 } },
    expected: "2S"
  },
  {
    name: "five-card minor no longer qualifies",
    stats: { lengths: { C: 5, D: 2, H: 3, S: 3 }, hcp: 0, points: 1, balanced: false, suitHcp: { C: 0, D: 0, H: 0, S: 0 }, value: { C: 5, D: 2, H: 3, S: 3 } },
    expected: "Pass"
  }
];

let failures = 0;
for (const testCase of cases) {
  const result = choose(testCase.stats, "1NT");
  const passed = result.bid === testCase.expected &&
    (testCase.expectedReason === undefined || result.reason === testCase.expectedReason);
  failures += passed ? 0 : 1;
  console.log(`${passed ? "PASS" : "FAIL"}: ${testCase.name} -> ${result.bid} (expected ${testCase.expected})`);
}

if (failures) process.exit(1);

async function testRealHands() {
  const assert = require("node:assert/strict");
  const { chromium } = require("playwright");
  const marker = 'document.getElementById("deal-button").addEventListener';
  assert.equal(html.split(marker).length, 2);
  const instrumented = html.replace(marker, `window.testTransfers = {
    evaluate(cards) { return { stats: stats(cards), answer: choose(stats(cards), "1NT") }; },
    setHand(cards) { hand = cards; opening = "1NT"; renderHand(); renderBids(); }
  }; ${marker}`);
  const makeHand = suits => Object.entries(suits).flatMap(([suit, ranks]) =>
    ranks.split(" ").filter(Boolean).map(rank => ({ suit, rank })));
  const hands = [
    { name: "15 HCP and 16 points do not invite slam", suits: { S: "K 9 8", H: "Q 9 8", D: "9 8", C: "A K Q J 9" }, hcp: 15, points: 16, balanced: true, bid: "3NT" },
    { name: "nine HCP and ten total points invite with 2NT", suits: { S: "A 8 7", H: "K 8 7", D: "Q 8", C: "9 8 7 6 5" }, hcp: 9, points: 10, balanced: true, bid: "2NT" },
    { name: "16 HCP with five-card suit invites slam", suits: { S: "A K Q 9 8", H: "K Q 2", D: "J 3 2", C: "J 2" }, hcp: 16, points: 17, balanced: true, bid: "4NT" },
    { name: "17 HCP and 18 points invite slam instead of Gerber", suits: { S: "A K Q 9 8", H: "K Q 2", D: "Q 3 2", C: "J 2" }, hcp: 17, points: 18, balanced: true, bid: "4NT" },
    { name: "18 HCP balanced with no other bid uses Gerber", suits: { S: "A K 9", H: "A Q 9", D: "K 9 8", C: "Q 9 8 7" }, hcp: 18, points: 18, balanced: true, bid: "4C" },
    { name: "18 HCP unbalanced transfers spades before Gerber", suits: { S: "A K Q 9 8", H: "A J 9", D: "K J 8 7", C: "9" }, hcp: 18, points: 19, balanced: false, bid: "2H" },
    { name: "15 HCP five spades and three hearts use transfer", suits: { S: "A K Q 9 8", H: "A Q 9", D: "9 8 7 6", C: "9" }, hcp: 15, balanced: false, bid: "2H" },
    { name: "17 HCP unbalanced transfers spades before Gerber", suits: { S: "A K Q 9 8", H: "A Q 9", D: "Q 9 8 7", C: "9" }, hcp: 17, balanced: false, bid: "2H" },
    { name: "22 HCP unbalanced transfers spades before Gerber", suits: { S: "A K Q 9 8", H: "A K Q", D: "A 9 8 7", C: "9" }, hcp: 22, balanced: false, bid: "2H" },
    { name: "zero HCP, five spades and four hearts", suits: { S: "9 8 7 6 5", H: "9 8 7 6", D: "9 8", C: "9 8" }, hcp: 0, bid: "2H" },
    { name: "seven HCP, five spades and four hearts", suits: { S: "A 9 8 7 6", H: "K 9 8 7", D: "9 8", C: "9 8" }, hcp: 7, bid: "2H" },
    { name: "eight HCP, five spades and four hearts", suits: { S: "A 9 8 7 6", H: "A 9 8 7", D: "9 8", C: "9 8" }, hcp: 8, bid: "2C" },
    { name: "seven HCP, five hearts and four spades", suits: { S: "K 9 8 7", H: "A 9 8 7 6", D: "9 8", C: "9 8" }, hcp: 7, bid: "2D" },
    { name: "eight HCP, five hearts and four spades", suits: { S: "A 9 8 7", H: "A 9 8 7 6", D: "9 8", C: "9 8" }, hcp: 8, bid: "2C" },
    { name: "16 HCP unbalanced transfers before Gerber", suits: { S: "A K Q 9 8", H: "A Q 9", D: "J 9 8 7", C: "9" }, hcp: 16, balanced: false, bid: "2H" },
    { name: "zero HCP and five-five majors transfer to spades", suits: { S: "9 8 7 6 5", H: "9 8 7 6 5", D: "9 8", C: "9" }, hcp: 0, bid: "2H" },
    { name: "eight HCP and five-five majors transfer to spades", suits: { S: "A 9 8 7 6", H: "A 9 8 7 6", D: "9 8", C: "9" }, hcp: 8, bid: "2H" },
    { name: "zero HCP and six-five hearts transfer to hearts", suits: { S: "9 8 7 6 5", H: "9 8 7 6 5 4", D: "9", C: "9" }, hcp: 0, bid: "2D" },
    { name: "eight HCP and six-five hearts use transfer", suits: { S: "A 9 8 7 6", H: "A 9 8 7 6 5", D: "9", C: "9" }, hcp: 8, bid: "2D" },
    { name: "eight HCP and six-five spades use transfer", suits: { S: "A 9 8 7 6 5", H: "A 9 8 7 6", D: "9", C: "9" }, hcp: 8, bid: "2H" },
    { name: "eight HCP and six-six majors use spade transfer", suits: { S: "A 9 8 7 6 5", H: "A 9 8 7 6 5", D: "9", C: "" }, hcp: 8, bid: "2H" },
    { name: "eight HCP and four-four majors use Stayman", suits: { S: "A 9 8 7", H: "A 9 8 7", D: "9 8 7", C: "9 8" }, hcp: 8, bid: "2C" },
    { name: "4NT takes precedence over qualifying Stayman", suits: { S: "A K 9 8", H: "A Q 9 8", D: "K 9 8", C: "9 8" }, hcp: 16, bid: "4NT" },
    { name: "Stayman takes precedence over qualifying Gerber", suits: { S: "A K 9 8", H: "A Q 9 8", D: "K 9 8 7", C: "9" }, hcp: 16, bid: "2C" },
    { name: "Texas spades over Stayman", suits: { S: "A K 9 8 7 6", H: "K 9 8 7", D: "9 8", C: "9" }, hcp: 10, bid: "4H" },
    { name: "Texas hearts over major transfer", suits: { S: "A 9 8 7 6", H: "A Q 9 8 7 6", D: "9", C: "9" }, hcp: 10, bid: "4D" },
    { name: "Texas spades over Texas hearts", suits: { S: "A K 9 8 7 6", H: "K Q 9 8 7 6", D: "9", C: "" }, hcp: 12, bid: "4H" },
    { name: "Texas spades over Texas clubs", suits: { S: "A K 9 8 7 6", H: "9", D: "", C: "K Q 9 8 7 6" }, hcp: 12, bid: "4H" },
    { name: "nine HCP and six clubs use minor transfer", suits: { C: "A K Q 9 8 7", S: "9 8 7", H: "9 8", D: "9 8" }, hcp: 9, bid: "2S" },
    { name: "nine HCP and six diamonds use minor transfer", suits: { S: "9 8", H: "9 8", D: "A K Q 9 8 7", C: "9 8 7" }, hcp: 9, bid: "2S" },
    { name: "10 HCP and six clubs use 3NT before minor transfer", suits: { C: "A K Q J 9 8", S: "9 8 7", H: "9 8", D: "9 8" }, hcp: 10, bid: "3NT" },
    { name: "11 HCP and six clubs use 3NT before minor transfer", suits: { C: "A K Q J 9 8", S: "J 8 7", H: "9 8", D: "9 8" }, hcp: 11, bid: "3NT" },
    { name: "11 HCP and six diamonds use 3NT before minor transfer", suits: { S: "Q 9", H: "K 9", D: "A Q 9 8 7 6", C: "9 8 7" }, hcp: 11, bid: "3NT" },
    { name: "12 HCP and six diamonds use 3NT before minor transfer", suits: { S: "J 9", H: "K 9", D: "A K J 9 8 7", C: "9 8 7" }, hcp: 12, bid: "3NT" },
    { name: "previous eight HCP nine-club Pass now uses minor transfer", suits: { S: "J 3", H: "2", D: "3", C: "A Q J 9 8 7 6 5 4" }, hcp: 8, points: 13, bid: "2S" },
    { name: "five diamonds no longer produces 3D at eight HCP", suits: { S: "K 9", H: "Q 9", D: "Q 9 8 7 6", C: "J 9 8 7" }, hcp: 8, bid: "Pass" },
    { name: "five diamonds use 3NT at ten HCP", suits: { S: "K 9", H: "Q 9", D: "Q 9 8 7 6", C: "K 9 8 7" }, hcp: 10, bid: "3NT" },
    { name: "five hearts and six clubs use major transfer at zero HCP", suits: { S: "9", H: "9 8 7 6 5", D: "9", C: "9 8 7 6 5 4" }, hcp: 0, bid: "2D" },
    { name: "five hearts and six clubs use heart transfer at eight HCP", suits: { S: "J", H: "K 9 8 7 6", D: "9", C: "A 9 8 7 6 5" }, hcp: 8, bid: "2D" },
    { name: "five spades and six diamonds use spade transfer", suits: { S: "A 9 8 7 6", H: "9", D: "A 9 8 7 6 5", C: "9" }, hcp: 8, bid: "2H" },
    { name: "12 HCP and six clubs use 4S", suits: { C: "A K Q J 9 8", S: "Q 8 7", H: "9 8", D: "9 8" }, hcp: 12, bid: "4S" },
    { name: "15 HCP and six clubs use 4S", suits: { C: "A K Q J 9 8", S: "A J 8", H: "9 8", D: "9 8" }, hcp: 15, bid: "4S" },
    { name: "16 HCP and six clubs use minor transfer before Gerber", suits: { C: "A K Q J 9 8", S: "A Q 8", H: "9 8", D: "9 8" }, hcp: 16, bid: "2S" },
    { name: "12 HCP and five clubs do not use 4S", suits: { C: "A K Q J 9", S: "Q 8 7", H: "9 8 7", D: "9 8" }, hcp: 12, bid: "3NT" },
    { name: "seven HCP four hearts and six clubs use minor transfer", suits: { C: "A K 9 8 7 6", H: "9 8 7 6", S: "9 8", D: "9" }, hcp: 7, bid: "2S" },
    { name: "11 HCP four hearts and six clubs use Stayman before minor transfer", suits: { C: "A K Q J 9 8", H: "J 9 8 7", S: "9 8", D: "9" }, hcp: 11, bid: "2C" },
    { name: "12 HCP four hearts and six clubs use Texas before Stayman", suits: { C: "A K Q J 9 8", H: "Q 9 8 7", S: "9 8", D: "9" }, hcp: 12, bid: "4S" },
    { name: "10 HCP with six hearts and six clubs uses Texas hearts", suits: { C: "A K Q J 9 8", H: "9 8 7 6 5 4", S: "9", D: "" }, hcp: 10, bid: "4D" },
    { name: "nine HCP and six spades with four hearts uses transfer", suits: { S: "A K Q 9 8 7", H: "9 8 7 6", D: "9 8", C: "9" }, hcp: 9, bid: "2H" },
    { name: "nine HCP and six hearts with four spades uses transfer", suits: { S: "9 8 7 6", H: "A K Q 9 8 7", D: "9 8", C: "9" }, hcp: 9, bid: "2D" }
  ];
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.setContent(instrumented);
    assert.equal(await page.getByText("16+ HCP, using Gerber; selected only if no other bid qualifies, before Pass.", { exact: true }).count(), 1);
    const rules1NT = page.locator("h3", { hasText: "After 1NT" }).locator("xpath=following-sibling::table[1]");
    assert.equal(await rules1NT.getByText("0+ HCP, 6+ clubs or 6+ diamonds, and fewer than 5 cards in each major, using a minor-suit transfer. Selected if no higher-priority bid qualifies.", { exact: true }).count(), 1);
    assert.equal(await rules1NT.locator("tr").filter({ has: page.locator("td:first-child", { hasText: /^3♦$/ }) }).count(), 0);
    for (const testCase of hands) {
      const cards = makeHand(testCase.suits);
      assert.equal(cards.length, 13, testCase.name);
      assert.equal(new Set(cards.map(card => `${card.suit}:${card.rank}`)).size, 13, testCase.name);
      const result = await page.evaluate(cards => window.testTransfers.evaluate(cards), cards);
      assert.equal(result.stats.hcp, testCase.hcp, testCase.name);
      if (testCase.points !== undefined) assert.equal(result.stats.points, testCase.points, testCase.name);
      if (testCase.balanced !== undefined) assert.equal(result.stats.balanced, testCase.balanced, testCase.name);
      assert.equal(result.answer.bid, testCase.bid, testCase.name);
    }
    const cards = makeHand(hands.find(testCase => testCase.name === "seven HCP, five spades and four hearts").suits);
    const twoNtCards = makeHand(hands.find(testCase => testCase.name === "nine HCP and ten total points invite with 2NT").suits);
    await page.evaluate(cards => window.testTransfers.setHand(cards), twoNtCards);
    await page.locator('[data-bid="2NT"]').click();
    assert.equal(await page.locator("#feedback-copy").textContent(), "8-9 HCP and a balanced hand.");
    const reason = "2♥ is the spade transfer with 5+ spades at least as long as hearts.";
    await page.evaluate(cards => window.testTransfers.setHand(cards), cards);
    await page.locator('[data-bid="2H"]').click();
    assert.equal(await page.locator("#feedback-copy").textContent(), reason);
    await page.evaluate(cards => window.testTransfers.setHand(cards), cards);
    await page.locator('[data-bid="Pass"]').click();
    assert.equal(await page.locator("#feedback-copy").textContent(), `Rule for 2♥: ${reason}`);
    const heartCards = makeHand(hands.find(testCase => testCase.name === "eight HCP and six-five hearts use transfer").suits);
    await page.evaluate(cards => window.testTransfers.setHand(cards), heartCards);
    await page.locator('[data-bid="2C"]').click();
    assert.equal(await page.locator("#feedback-copy").textContent(), "Rule for 2♦: 2♦ is the heart transfer with 5+ hearts longer than spades.");
    const staymanCards = makeHand(hands.find(testCase => testCase.name === "eight HCP, five hearts and four spades").suits);
    await page.evaluate(cards => window.testTransfers.setHand(cards), staymanCards);
    await page.locator('[data-bid="2C"]').click();
    assert.equal(await page.locator("#feedback-copy").textContent(), "With 8+ HCP, exactly 4 cards in a major, and at most 5 in the other major, respond 2♣ (Stayman).");
    const gerberCards = makeHand(hands.find(testCase => testCase.name === "18 HCP balanced with no other bid uses Gerber").suits);
    await page.evaluate(cards => window.testTransfers.setHand(cards), gerberCards);
    await page.locator('[data-bid="4C"]').click();
    assert.equal(await page.locator("#feedback-copy").textContent(), "16+ HCP and no higher-priority bid qualify for 4♣ Gerber.");
    const unbalancedGerberCards = makeHand(hands.find(testCase => testCase.name === "16 HCP unbalanced transfers before Gerber").suits);
    await page.evaluate(cards => window.testTransfers.setHand(cards), unbalancedGerberCards);
    await page.locator('[data-bid="4C"]').click();
    assert.equal(await page.locator("#feedback-copy").textContent(), "Rule for 2♥: 2♥ is the spade transfer with 5+ spades at least as long as hearts.");
    const inviteCards = makeHand(hands.find(testCase => testCase.name === "17 HCP and 18 points invite slam instead of Gerber").suits);
    await page.evaluate(cards => window.testTransfers.setHand(cards), inviteCards);
    await page.locator('[data-bid="4C"]').click();
    assert.equal(await page.locator("#feedback-copy").textContent(), "Rule for 4NT: 16-17 HCP and balanced.");
    const clubTransferCards = makeHand(hands.find(testCase => testCase.name === "12 HCP and six clubs use 4S").suits);
    await page.evaluate(cards => window.testTransfers.setHand(cards), clubTransferCards);
    await page.locator('[data-bid="4S"]').click();
    assert.equal(await page.locator("#feedback-copy").textContent(), "12-15 HCP and 6+ clubs use the extended Texas transfer.");
    const belowTransferCards = makeHand(hands.find(testCase => testCase.name === "11 HCP and six clubs use 3NT before minor transfer").suits);
    await page.evaluate(cards => window.testTransfers.setHand(cards), belowTransferCards);
    await page.locator('[data-bid="4S"]').click();
    assert.equal(await page.locator("#feedback-copy").textContent(), "Rule for 3NT: 10-15 points and no major-suit fit.");
    const fallbackCards = makeHand(hands.find(testCase => testCase.name === "nine HCP and six diamonds use minor transfer").suits);
    await page.evaluate(cards => window.testTransfers.setHand(cards), fallbackCards);
    await page.locator('[data-bid="2S"]').click();
    assert.equal(await page.locator("#feedback-copy").textContent(), "Minor-suit transfer: 0+ HCP, 6+ clubs or diamonds, and fewer than 5 cards in each major.");
    assert.deepEqual(errors, []);
    console.log(`PASS: ${hands.length} real-hand transfer boundaries and feedback`);
  } finally {
    await browser.close();
  }
}

testRealHands().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
