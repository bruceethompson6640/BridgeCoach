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
      choose(cards, opening, overrides = {}) {
        const s = stats(cards);
        for (const key of ["lengths", "stopper"]) {
          if (overrides[key]) overrides[key] = { ...s[key], ...overrides[key] };
        }
        return choose({ ...s, ...overrides }, opening);
      },
      stats(cards) { return stats(cards); },
      setHand(cards, north) { hand = cards; opening = north; renderHand(); renderBids(); renderReplyPrompt(); },
      setNextPair(north, south) { dealReplyPair = () => ({ north, south }); },
      submit(bid) { submit(bid, document.querySelector('[data-bid="' + bid + '"]')); }
    };
    ${marker}`);
  const hand = suits => Object.entries(suits).flatMap(([suit, ranks]) =>
    ranks.split(" ").filter(Boolean).map(rank => ({ suit, rank })));
  const swap = (cards, a, b) => cards.map(card => ({
    ...card, suit: card.suit === a ? b : card.suit === b ? a : card.suit
  }));
  const natural = hand({ S: "A K 9 8", H: "A 9 8", D: "A 9 8", C: "K 9 8" });
  const raise = hand({ S: "A K 9", H: "A Q 9", D: "A 9 8", C: "9 8 7 6" });
  const bothMinor = hand({ S: "A K 9", H: "A 9 8", D: "A 9 8", C: "K 9 8 7" });
  const major = hand({ S: "A K 9 8 7 6 5", H: "A 9", D: "J 9 8", C: "9" });
  const blackwood = hand({ S: "9", H: "A K J 9 8", D: "K Q 9 8", C: "A K 9" });
  const overlap = hand({ S: "A K Q J 9 8 7", H: "A K", D: "A 9", C: "A 9" });
  const noControl = hand({ S: "Q 9", H: "A K Q 9", D: "K Q 9 8", C: "A K 9" });
  const voidSide = hand({ S: "", H: "A K J 9 8", D: "K Q 9 8", C: "A K 9 7" });
  const ordinary = hand({ S: "9 8 7", H: "9 8 7", D: "9 8 7", C: "9 8 7 6" });

  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 320, height: 568 } });
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.setContent(instrumented);
    const check = async (name, cards, opening, expected, overrides = {}, metrics = {}) => {
      assert.equal(cards.length, 13, name);
      assert.equal(new Set(cards.map(card => `${card.suit}:${card.rank}`)).size, 13, name);
      const actual = await page.evaluate(({ cards, opening, overrides }) => ({
        result: window.testReply.choose(cards, opening, overrides),
        stats: window.testReply.stats(cards)
      }), { cards, opening, overrides });
      assert.equal(actual.result.bid, expected, name);
      for (const [key, value] of Object.entries(metrics)) {
        assert.equal(actual.stats[key], value, `${name}: ${key}`);
      }
    };

    for (const opening of ["4C", "4D"]) {
      const convert = cards => opening === "4C" ? cards : swap(cards, "C", "D");
      const suit = opening.slice(-1);
      await check(`${opening} natural notrump at four side quick tricks`, convert(natural), opening, "4NT", {}, { quickTricks: 4.5, hcp: 18 });
      await check(`${opening} 15 HCP boundary`, convert(natural), opening, "4NT", { hcp: 15 });
      await check(`${opening} 14 HCP boundary falls back to minor game`, convert(natural), opening, `5${suit}`, { hcp: 14 });
      await check(`${opening} needs two-card support`, convert(natural), opening, "Pass", { lengths: { [suit]: 1 } });
      const noHonor = natural.map(card => card.suit === "C" && card.rank === "K" ? { ...card, rank: "Q" } : card);
      await check(`${opening} requires the ace or king for natural notrump`, convert(noHonor), opening, `5${suit}`);
      await check(`${opening} requires side stoppers for natural notrump`, convert(natural), opening, `5${suit}`, { stopper: { H: false } });
      const queenStopper = hand({ S: "A K 9", H: "A K 9", D: "Q 9 8", C: "K 9 8 7" });
      await check(`${opening} stopped queen without control falls back to minor game`, convert(queenStopper), opening, `5${suit}`, {}, { hcp: 19, quickTricks: 4.5 });
      const queenStopperStrong = hand({ S: "A K 9 7", H: "A K J", D: "Q 9 8", C: "K 9 8" });
      await check(`${opening} uncontrolled side suit falls back to minor game at 20 HCP`, convert(queenStopperStrong), opening, `5${suit}`, {}, { hcp: 20 });
      const tooFewSideTricks = natural.map(card => card.suit === "H" && card.rank === "A" ? { ...card, rank: "K" } : card);
      await check(`${opening} needs four outside quick tricks`, convert(tooFewSideTricks), opening, "Pass", {}, { quickTricks: 4 });
      await check(`${opening} minor game`, convert(raise), opening, `5${suit}`);
      const fourSideTricks = raise.map(card => card.suit === "H" && card.rank === "Q" ? { ...card, rank: "J" } : card);
      await check(`${opening} minor game at four side quick tricks`, convert(fourSideTricks), opening, `5${suit}`, {}, { quickTricks: 4 });
      const threeAndHalfSideTricks = fourSideTricks.map(card => card.suit === "D" && card.rank === "A" ? { ...card, rank: "K" } : card);
      await check(`${opening} minor game below four side quick tricks`, convert(threeAndHalfSideTricks), opening, "Pass", {}, { quickTricks: 3.5 });
      const trumpTricksOnly = hand({ S: "A K 9", H: "K 9 8", D: "A 9 8", C: "K 9 8 7" });
      await check(`${opening} trump quick tricks do not count for minor game`, convert(trumpTricksOnly), opening, "Pass", {}, { quickTricks: 4 });
      const threeSupport = fourSideTricks.map(card => card.suit === "C" && card.rank === "6" ? { suit: "S", rank: "6" } : card);
      const twoSupport = threeSupport.map(card => card.suit === "C" && card.rank === "7" ? { suit: "S", rank: "7" } : card);
      await check(`${opening} minor game with three-card support`, convert(threeSupport), opening, `5${suit}`, {}, { quickTricks: 4 });
      await check(`${opening} minor game needs three-card support`, convert(twoSupport), opening, "Pass", {}, { quickTricks: 4 });
      await check(`${opening} natural notrump precedes minor game`, convert(bothMinor), opening, "4NT");
      await check(`${opening} spades at 15 points`, convert(major), opening, "4S", {}, { points: 15 });
      await check(`${opening} hearts`, swap(convert(major), "S", "H"), opening, "4H");
      await check(`${opening} 14 points`, convert(major), opening, "Pass", { points: 14 });
      await check(`${opening} six-card major`, convert(major), opening, "Pass", { lengths: { S: 6 } });
      await check(`${opening} three-card minor support`, convert(major), opening, "Pass", { lengths: { [suit]: 3 } });
      await check(`${opening} major precedes natural notrump`, convert(overlap), opening, "4S");
      await check(`${opening} ordinary pass`, convert(ordinary), opening, "Pass");
      await check(`${opening} uncovered 20+ HCP passes`, convert(noControl), opening, "Pass", {}, { hcp: 23 });
    }

    for (const opening of ["4H", "4S"]) {
      const convert = cards => opening === "4H" ? cards : swap(cards, "H", "S");
      const suit = opening.slice(-1);
      await check(`${opening} Blackwood at 20 HCP and four losers`, convert(blackwood), opening, "4NT", {}, { hcp: 20, losers: 4, quickTricks: 5 });
      await check(`${opening} 19 HCP is not Blackwood`, convert(blackwood), opening, "Pass", { hcp: 19 });
      await check(`${opening} needs two-card support`, convert(blackwood), opening, "Pass", { lengths: { [suit]: 1 } });
      await check(`${opening} needs four quick tricks`, convert(blackwood), opening, "4NT", { quickTricks: 4 });
      await check(`${opening} 3.5 quick tricks`, convert(blackwood), opening, "Pass", { quickTricks: 3.5 });
      await check(`${opening} five losers`, convert(blackwood), opening, "Pass", { losers: 5 });
      await check(`${opening} side suit needs control`, convert(noControl), opening, "Pass", {}, { losers: 4 });
      const guardedKing = noControl.map(card => card.suit === "S" && card.rank === "Q" ? { ...card, rank: "K" } : card);
      await check(`${opening} guarded king is a side-suit control`, convert(guardedKing), opening, "4NT");
      await check(`${opening} no void`, convert(voidSide), opening, "Pass", {}, { hcp: 20, losers: 3, quickTricks: 5 });
      await check(`${opening} ordinary pass`, convert(ordinary), opening, "Pass");
    }
    await check("4H natural spades", major, "4H", "4S");
    await check("4H Blackwood precedes spades", overlap, "4H", "4NT");
    await check("4S does not allow a new major", major, "4S", "Pass");
    await check("4H qualifying natural bid precedes Pass", overlap, "4H", "4S", { quickTricks: 3.5 });

    const manualNorth = hand({ S: "6 5 4", H: "A K 10 8 7 6 5 4", D: "2", C: "4" });
    const manualSouth = hand({ S: "A 9 8", H: "Q J 9", D: "A K 9 8", C: "A K 9" });
    assert.equal(new Set([...manualNorth, ...manualSouth].map(card => `${card.suit}:${card.rank}`)).size, 26);
    await page.evaluate(({ north, south }) => window.testReply.setNextPair(north, south), { north: manualNorth, south: manualSouth });
    await page.locator("#deal-button").click();
    assert.equal(await page.locator("#opening-value").textContent(), "4♥");
    assert.equal(await page.locator("#feedback-title").textContent(), "Your reply?");
    assert.equal(await page.locator('[data-bid="Pass"]').isEnabled(), true);
    await page.locator('[data-bid="Pass"]').click();
    assert.equal(await page.locator("#feedback-title").textContent(), "That's the right reply!");
    assert.equal(await page.locator("#feedback-copy").textContent(), "No other reply qualifies.");
    assert.equal(await page.locator("#score-value").textContent(), "1 / 1");
    for (const selector of ["#hand", "#bid-grid", "#feedback", "#deal-button"]) {
      const box = await page.locator(selector).boundingBox();
      assert.ok(box && box.x >= 0 && box.y >= 0 && box.x + box.width <= 320 && box.y + box.height <= 568, selector);
    }
    const north = hand({ S: "A K Q J 10 6 5", H: "A K", D: "A K", C: "A K" });
    await page.evaluate(({ north, south }) => window.testReply.setNextPair(north, south), { north, south: ordinary });
    await page.locator("#deal-button").click();
    assert.equal(await page.locator("#feedback-title").textContent(), "Your reply?");
    assert.ok(await page.locator(".bid-button:not(:disabled)").count() > 0);
    assert.equal(await page.locator("#score-value").textContent(), "1 / 1");
    await page.evaluate(cards => window.testReply.setHand(cards, "4S"), ordinary);
    await page.locator('[data-bid="Pass"]').click();
    assert.equal(await page.locator("#feedback-title").textContent(), "That's the right reply!");
    assert.equal(await page.locator("#score-value").textContent(), "2 / 2");

    await page.goto(pathToFileURL(path.join(__dirname, "BBPS.html")).href);
    await page.locator("#open-reply").click();
    const frame = page.frameLocator("#trainer-frame");
    await frame.locator("#rules-open").click();
    assert.equal(await frame.getByRole("heading", { name: "After 4-level suit openings" }).count(), 1);
    const rules = frame.locator('section[data-rule-openings="4C 4D 4H 4S"]');
    assert.equal(await rules.getByText("Manual review").count(), 0);
    assert.equal(await rules.locator("tr").last().innerText(), "Pass\tNo other reply qualifies.");
    assert.deepEqual(errors, []);
    console.log("PASS: four-level reply boundaries, precedence, Pass scoring, mobile layout, and standalone");
  } finally {
    await browser.close();
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
