const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");

function extractFunction(source, signature) {
  const start = source.indexOf(`function ${signature}`);
  assert.ok(start >= 0, signature);
  let depth = 0;
  let end = -1;
  for (let i = start; i < source.length; i++) {
    if (source[i] === "{") depth++;
    if (source[i] === "}") {
      depth--;
      if (depth === 0) {
        end = i + 1;
        break;
      }
    }
  }
  assert.ok(end >= 0, signature);
  return source.slice(start, end);
}

async function main() {
  const root = __dirname;
  const html = fs.readFileSync(path.join(root, "bridge-reply-trainer.html"), "utf8");
  const instrumented = html.replace(
    'document.getElementById("deal-button").addEventListener',
    'window.testReply = { choose, stats, setHand(cards, openingBid = "2C") { hand = cards; opening = openingBid; renderHand(); renderBids(); } };' + "\n" +
    'document.getElementById("deal-button").addEventListener'
  );
  const chooseSource = extractFunction(html, "choose(s,o)");
  const choose = new Function(`${chooseSource}; return choose;`)();
  const makeHand = suits => Object.entries(suits).flatMap(([suit, ranks]) =>
    ranks.split(" ").filter(Boolean).map(rank => ({ suit, rank })));

  const cases = [
    { name: "3H at six hearts", suits: { S: "9 8 7", H: "A K Q 9 8 7", D: "9 8", C: "9 8" }, expected: "3H" },
    { name: "3S at six spades", suits: { S: "A K Q 9 8 7", H: "9 8 7", D: "9 8", C: "9 8" }, expected: "3S" },
    { name: "equal six-card majors choose 3S", suits: { S: "A K Q 9 8 7", H: "A K Q 9 8 7", D: "9" }, expected: "3S" },
    { name: "longer six-card major wins", suits: { S: "A K 9 8", H: "A K Q J 9 8 7", D: "9", C: "9" }, expected: "3H" },
    { name: "2H at exactly five hearts", suits: { S: "9 8 7", H: "A K Q 9 8", D: "9 8", C: "9 8 7" }, expected: "2H" },
    { name: "2S at exactly five spades", suits: { S: "A K Q 9 8", H: "9 8 7", D: "9 8", C: "9 8 7" }, expected: "2S" },
    { name: "equal five-card majors choose 2S", suits: { S: "A K Q 9 8", H: "A K Q 9 8", D: "9", C: "9 8" }, expected: "2S" },
    { name: "2NT balanced and no five-card suit", suits: { S: "A K 9", H: "Q J 9", D: "A 9 8", C: "K 9 8 7" }, expected: "2NT" },
    { name: "3C at five clubs", suits: { S: "9 8 7", H: "9 8 7", D: "9 8", C: "A K Q 9 8" }, expected: "3C" },
    { name: "3D at five diamonds", suits: { S: "9 8 7", H: "9 8 7", D: "A K Q 9 8", C: "9 8" }, expected: "3D" },
    { name: "equal minor lengths choose 3C", suits: { S: "9 8", H: "9", D: "A K Q 9 8", C: "A K Q 9 8" }, expected: "3C" },
    { name: "3H precedes 2S", suits: { S: "A K Q 9 8", H: "A K Q 9 8 7", D: "9 8" }, expected: "3H" },
    { name: "waiting bid 2D", suits: { S: "A K", H: "9 8", D: "9", C: "9 8 7 6 5 4 3 2" }, expected: "2D" }
  ];

  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.setContent(instrumented);
    assert.match(await page.locator('section[data-rule-openings="2C"] tr').first().textContent(), /Waiting bid when no other reply to 2♣ qualifies/);
    for (const testCase of cases) {
      const cards = makeHand(testCase.suits);
      assert.equal(cards.length, 13, testCase.name);
      const answer = await page.evaluate(({ cards }) => window.testReply.choose(window.testReply.stats(cards), "2C"), { cards });
      assert.equal(answer.bid, testCase.expected, testCase.name);
      if (testCase.expected === "2D") assert.match(answer.reason, /waiting bid after 2♣/);
    }
    console.log(`PASS: ${cases.length} 2C response cases`);
  } finally {
    await browser.close();
  }
}

main().catch(error => {
  console.error(error);
  process.exit(1);
});
