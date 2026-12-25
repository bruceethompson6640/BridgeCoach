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
    window.testStayman = {
      choose(cards) { return { answer: choose(stats(cards), "2NT"), stats: stats(cards) }; },
      setHand(cards) { hand = cards; opening = "2NT"; renderHand(); renderBids(); }
    };
    ${marker}`);
  const makeHand = suits => Object.entries(suits).flatMap(([suit, ranks]) =>
    ranks.split(" ").filter(Boolean).map(rank => ({ suit, rank })));
  const cases = [
    { name: "five HCP and four hearts", suits: { S: "9 8 7", H: "A J 9 8", D: "9 8 7", C: "9 8 7" }, hcp: 5, bid: "3C" },
    { name: "five HCP and four spades", suits: { S: "A J 9 8", H: "9 8 7", D: "9 8 7", C: "9 8 7" }, hcp: 5, bid: "3C" },
    { name: "four HCP and both majors", suits: { S: "A 9 8 7", H: "9 8 7 6", D: "9 8", C: "9 8 7" }, hcp: 4, bid: "Pass" },
    { name: "four HCP, both majors and five clubs", suits: { S: "A 9 8 7", H: "9 8 7 6", D: "", C: "9 8 7 6 5" }, hcp: 4, bid: "Pass" },
    { name: "both majors and five clubs use Stayman", suits: { S: "A J 9 8", H: "9 8 7 6", D: "", C: "9 8 7 6 5" }, hcp: 5, bid: "3C" },
    { name: "both majors ahead of heart transfer", suits: { S: "A J 9 8", H: "9 8 7 6 5", D: "9 8", C: "9 8" }, hcp: 5, bid: "3C" },
    { name: "both majors ahead of spade transfer", suits: { S: "A K J 9 8", H: "9 8 7 6", D: "9 8", C: "9 8" }, hcp: 8, bid: "3C" },
    { name: "one major, heart transfer first", suits: { S: "A 9", H: "J 9 8 7 6", D: "9 8 7", C: "9 8 7" }, hcp: 5, bid: "3D" },
    { name: "one major, spade transfer first", suits: { S: "A K J 9 8", H: "9 8", D: "9 8 7", C: "9 8 7" }, hcp: 8, bid: "3H" },
    { name: "spade transfer at zero HCP", suits: { S: "10 9 8 7 6", H: "9 8", D: "9 8 7", C: "9 8 7" }, hcp: 0, bid: "3H" },
    { name: "spade transfer at five HCP precedes one-major Stayman", suits: { S: "A J 9 8 7", H: "9 8", D: "9 8 7", C: "9 8 7" }, hcp: 5, bid: "3H" },
    { name: "spade transfer at seven HCP", suits: { S: "A K 9 8 7", H: "9 8", D: "9 8 7", C: "9 8 7" }, hcp: 7, bid: "3H" },
    { name: "spade transfer below five cards", suits: { S: "10 9 8 7", H: "9 8 7", D: "9 8 7", C: "9 8 7" }, hcp: 0, bid: "Pass" },
    { name: "below Stayman threshold spade beats clubs", suits: { S: "10 9 8 7 6", H: "9 8", D: "9", C: "9 8 7 6 5" }, hcp: 0, bid: "3H" },
    { name: "both majors at five HCP retain Stayman priority", suits: { S: "A J 9 8 7", H: "9 8 7 6", D: "9 8", C: "9 8" }, hcp: 5, bid: "3C" },
    { name: "equal five-card majors below Stayman threshold favor spades", suits: { S: "10 9 8 7 6", H: "10 9 8 7 6", D: "9 8", C: "9" }, hcp: 0, bid: "3H" },
    { name: "longer hearts favor heart transfer", suits: { S: "10 9 8 7 6", H: "10 9 8 7 6 5", D: "9", C: "9" }, hcp: 0, bid: "3D" },
    { name: "one major and five clubs use Stayman", suits: { S: "A J 9 8", H: "9 8", D: "9 8", C: "9 8 7 6 5" }, hcp: 5, bid: "3C" },
    { name: "distribution points cannot replace Stayman HCP", suits: { S: "A 9 8 7", H: "9 8 7", D: "9", C: "10 9 8 7 6" }, hcp: 4, bid: "Pass" },
    { name: "3NT at five HCP with 4-3-3-3", suits: { S: "A 9 8", H: "J 9 8", D: "9 8 7 6", C: "9 8 7" }, hcp: 5, bid: "3NT" },
    { name: "3NT with both minors four cards", suits: { S: "A 9 8", H: "J 9", D: "9 8 7 6", C: "9 8 7 6" }, hcp: 5, bid: "3NT" },
    { name: "3NT with five clubs", suits: { S: "A 9 8", H: "J 9 8", D: "9 8", C: "9 8 7 6 5" }, hcp: 5, bid: "3NT" },
    { name: "balanced four HCP does not qualify", suits: { S: "A 9 8", H: "9 8 7", D: "9 8", C: "9 8 7 6 5" }, hcp: 4, bid: "Pass" },
    { name: "unbalanced five HCP without a major does not qualify", suits: { S: "A 9", H: "J 9", D: "9 8 7", C: "10 9 8 7 6 5" }, hcp: 5, bid: "Pass" },
    { name: "3NT at nine HCP precedes Gerber with distribution points", suits: { S: "A 9 8", H: "K 9 8", D: "Q 9", C: "9 8 7 6 5" }, hcp: 9, bid: "3NT" },
    { name: "ten HCP qualifies for 3NT", suits: { S: "A 9 8", H: "K 9 8", D: "Q J 9 8", C: "9 8 7" }, hcp: 10, points: 10, bid: "3NT" },
    { name: "ten HCP and eleven points still prefer 3NT", suits: { S: "A 9 8", H: "K 9 8", D: "Q J", C: "9 8 7 6 5" }, hcp: 10, points: 11, bid: "3NT" },
    { name: "eleven HCP qualifies for 3NT", suits: { S: "A 9 8", H: "K 9 8", D: "K J 9 8", C: "9 8 7" }, hcp: 11, points: 11, bid: "3NT" },
    { name: "ten total points do not qualify for Gerber", suits: { S: "A 9", H: "K 9", D: "J 9 8", C: "10 9 8 7 6 5" }, hcp: 8, points: 10, bid: "Pass" },
    { name: "eleven total points do not qualify for Gerber", suits: { S: "A 9", H: "K 9", D: "Q 9 8", C: "10 9 8 7 6 5" }, hcp: 9, points: 11, bid: "Pass" },
    { name: "twelve total points qualify for Gerber", suits: { S: "A 9", H: "K 9", D: "J", C: "10 9 8 7 6 5 4 3" }, hcp: 8, points: 12, bid: "4C" },
    { name: "balanced twelve HCP invites 6NT before Gerber", suits: { S: "A 9 8", H: "K 9 8", D: "K Q 9 8", C: "9 8 7" }, hcp: 12, bid: "4NT" },
    { name: "thirteen HCP bids 6NT before Gerber", suits: { S: "A 9 8", H: "K 9 8", D: "K Q J 9", C: "9 8 7" }, hcp: 13, bid: "6NT" },
    { name: "fifteen HCP bids 6NT before Gerber", suits: { S: "A 9 8", H: "K 9 8", D: "K Q J 9", C: "Q 8 7" }, hcp: 15, bid: "6NT" },
    { name: "sixteen HCP invites 7NT before Gerber", suits: { S: "A K 9", H: "A Q 9", D: "Q J 9 8", C: "9 8 7" }, hcp: 16, bid: "5NT" },
    { name: "balanced seventeen HCP bids 7NT before Gerber", suits: { S: "A K 9", H: "A Q 9", D: "K J 9 8", C: "9 8 7" }, hcp: 17, bid: "7NT" },
    { name: "balanced eighteen HCP bids 7NT before Gerber", suits: { S: "A K 9", H: "A Q 9", D: "K Q 9 8", C: "9 8 7" }, hcp: 18, bid: "7NT" },
    { name: "unbalanced seventeen HCP falls back to Gerber", suits: { S: "A 9", H: "K 9", D: "A K Q J 9 8", C: "9 8 7" }, hcp: 17, bid: "4C" },
    { name: "unbalanced hand can still use Gerber", suits: { S: "A 9", H: "K 9", D: "Q J 9", C: "10 9 8 7 6 5" }, hcp: 10, bid: "4C" },
    { name: "one major Stayman precedes Gerber", suits: { S: "A K 9 8", H: "Q J 9", D: "9 8 7", C: "9 8 7" }, hcp: 10, bid: "3C" }
  ];
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const checkRulesOrder = async context => {
      const headings = await context.locator(".rule-heading").allTextContents();
      const after2NT = headings.indexOf("After 2NT");
      assert.ok(after2NT >= 0);
      assert.equal(headings[after2NT - 1], "After 2-level suit openings");
      assert.equal(headings[after2NT + 1], "After 3-level suit openings");
    };
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.setContent(instrumented);
    for (const testCase of cases) {
      const cards = makeHand(testCase.suits);
      assert.equal(cards.length, 13, testCase.name);
      const result = await page.evaluate(cards => window.testStayman.choose(cards), cards);
      assert.equal(result.stats.hcp, testCase.hcp, testCase.name);
      if (testCase.points !== undefined) assert.equal(result.stats.points, testCase.points, testCase.name);
      assert.equal(result.answer.bid, testCase.bid, testCase.name);
    }

    const hand = makeHand(cases[0].suits);
    const reason = "Stayman: 5+ HCP and 4+ cards in at least one major.";
    await page.evaluate(cards => window.testStayman.setHand(cards), hand);
    await page.locator('[data-bid="Pass"]').click();
    assert.equal(await page.locator("#feedback-copy").textContent(), `Rule for 3♣: ${reason}`);
    await page.evaluate(cards => window.testStayman.setHand(cards), hand);
    await page.locator('[data-bid="3C"]').click();
    assert.equal(await page.locator("#feedback-copy").textContent(), reason);
    assert.equal(await page.locator("#feedback-title").textContent(), "That's the right reply!");

    const zeroPointSpades = makeHand(cases.find(testCase => testCase.name === "spade transfer at zero HCP").suits);
    await page.evaluate(cards => window.testStayman.setHand(cards), zeroPointSpades);
    await page.locator('[data-bid="Pass"]').click();
    assert.equal(await page.locator("#feedback-copy").textContent(), "Rule for 3♥: Texas-style spade transfer: 5+ spades and at least as many spades as hearts.");
    await page.evaluate(cards => window.testStayman.setHand(cards), zeroPointSpades);
    await page.locator('[data-bid="3H"]').click();
    assert.equal(await page.locator("#feedback-copy").textContent(), "Texas-style spade transfer: 5+ spades and at least as many spades as hearts.");
    assert.equal(await page.locator("#feedback-title").textContent(), "That's the right reply!");

    const notrumpHand = makeHand(cases.find(testCase => testCase.name === "3NT with five clubs").suits);
    await page.evaluate(cards => window.testStayman.setHand(cards), notrumpHand);
    await page.locator('[data-bid="3S"]').click();
    assert.equal(await page.locator("#feedback-copy").textContent(), "Rule for 3NT: Balanced hand with 5-11 HCP and fewer than 4 cards in each major.");
    await page.evaluate(cards => window.testStayman.setHand(cards), notrumpHand);
    await page.locator('[data-bid="3NT"]').click();
    assert.equal(await page.locator("#feedback-title").textContent(), "That's the right reply!");

    const inviteHand = makeHand(cases.find(testCase => testCase.name === "balanced twelve HCP invites 6NT before Gerber").suits);
    await page.evaluate(cards => window.testStayman.setHand(cards), inviteHand);
    await page.locator('[data-bid="4C"]').click();
    assert.equal(await page.locator("#feedback-copy").textContent(), "Rule for 4NT: 12 HCP and balanced invite 6NT.");
    const gerberHand = makeHand(cases.find(testCase => testCase.name === "twelve total points qualify for Gerber").suits);
    await page.evaluate(cards => window.testStayman.setHand(cards), gerberHand);
    await page.locator('[data-bid="4C"]').click();
    assert.equal(await page.locator("#feedback-copy").textContent(), "12+ points and no other qualifying reply to 2NT; Gerber.");

    await page.locator("#rules-open").click();
    await checkRulesOrder(page);
    await page.locator("#rules-close").click();
    await page.goto(pathToFileURL(path.join(__dirname, "BBPS.html")).href);
    for (const button of ["#open-reply", "#open-weak-two", "#open-weak-three", "#open-two-nt"]) {
      await page.locator(button).click();
      const frame = page.frameLocator("#trainer-frame");
      await frame.locator("#rules-open").click();
      await checkRulesOrder(frame);
      const heading = frame.getByRole("heading", { name: "After 2NT", exact: true });
      if (button === "#open-reply" || button === "#open-two-nt") {
        const after2NT = heading.locator("xpath=following-sibling::table[1]");
        assert.equal(await after2NT.locator("tr").filter({ has: frame.locator("td:first-child", { hasText: /^3♠$/ }) }).count(), 0);
        assert.equal(await after2NT.locator("tr").filter({ has: frame.locator("td:first-child", { hasText: /^3NT$/ }) }).count(), 1);
        assert.equal(await after2NT.getByText("Balanced, 5-11 HCP, and fewer than 4 cards in each major. Takes precedence over higher-level replies.", { exact: true }).count(), 1);
        assert.equal(await after2NT.getByText("12+ points, using Gerber, if no other response to 2NT qualifies.", { exact: true }).count(), 1);
        assert.equal(await frame.getByText(/Stayman: 5\+ HCP and 4\+ cards in at least one major/).count(), 1);
        assert.equal(await frame.getByText("0+ HCP, 5+ spades, and fewer or equal hearts than spades, using a transfer.", { exact: true }).count(), 1);
      } else {
        assert.equal(await heading.count(), 0);
      }
      await frame.locator("#rules-close").click();
      await frame.getByRole("link", { name: "Apps" }).click();
    }
    assert.deepEqual(errors, []);
    console.log(`PASS: ${cases.length} 2NT Stayman and transfer cases, feedback, and standalone rules`);
  } finally {
    await browser.close();
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
