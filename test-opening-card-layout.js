const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { chromium } = require("playwright");

async function main() {
  const source = fs.readFileSync(path.join(__dirname, "bridge-bid-trainer.html"), "utf8");
  const bundle = fs.readFileSync(path.join(__dirname, "BBPS.html"), "utf8");
  const embedded = bundle.match(/const openingHtml=decode64\('([^']+)'\)/);
  assert.ok(embedded);
  assert.equal(Buffer.from(embedded[1], "base64").toString("utf8"), source);
  const marker = 'document.getElementById("deal-button").addEventListener';
  assert.equal(source.split(marker).length, 2);
  const html = source.replace(marker, `
    window.setTestHand = cards => { hand = cards; renderHand(); };
    window.setTestFeedback = () => setFeedback("incorrect", "Not quite — the answer is 3♣.",
      "Rule for 3♣: 6–11 HCP, 6 or 7 clubs, at least 4 HCP and more than half of the hand's HCP in that suit.", "↻");
    ${marker}`);
  const ranks = ["A", "K", "Q", "J", "10", "9", "8", "7", "6", "5", "4", "3", "2"];
  const shapes = [[13, 0, 0, 0], [0, 13, 0, 0], [0, 0, 13, 0], [0, 0, 0, 13],
    [12, 1, 0, 0], [11, 2, 0, 0], [10, 3, 0, 0], [9, 4, 0, 0], [8, 5, 0, 0],
    [7, 6, 0, 0], [5, 3, 3, 2], [4, 3, 3, 3]];
  const makeHand = shape => shape.flatMap((length, i) =>
    ranks.slice(0, length).map(rank => ({ suit: ["S", "H", "D", "C"][i], rank })));
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    for (const viewport of [{ width: 320, height: 568 }, { width: 320, height: 600 }, { width: 320, height: 601 },
      { width: 360, height: 640 },
      { width: 320, height: 690 }, { width: 320, height: 691 }, { width: 320, height: 741 },
      { width: 320, height: 810 }, { width: 320, height: 811 },
      { width: 390, height: 844 }, { width: 700, height: 691 }, { width: 1024, height: 768 }]) {
      await page.setViewportSize(viewport);
      await page.setContent(html);
      for (const shape of shapes) {
        await page.evaluate(cards => window.setTestHand(cards), makeHand(shape));
        const layout = await page.evaluate(() => {
          const box = element => {
            const rect = element.getBoundingClientRect();
            return { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom };
          };
          const textBox = element => {
            const range = document.createRange();
            range.selectNodeContents(element);
            return box(range);
          };
          return {
            viewport: { left: 0, top: 0, right: innerWidth, bottom: innerHeight },
            handPanel: box(document.querySelector(".hand-panel")),
            bidPanel: box(document.querySelector(".bid-panel")),
            hand: box(document.querySelector("#hand")),
            actions: box(document.querySelector(".hand-actions")),
            score: box(document.querySelector(".score-card")),
            scoreVisible: getComputedStyle(document.querySelector(".score-card")).display !== "none",
            bids: box(document.querySelector("#bid-grid")),
            feedback: box(document.querySelector("#feedback")),
            cards: [...document.querySelectorAll(".rank")].map(card => ({
              box: box(card), text: textBox(card), row: box(card.parentElement),
              fontSize: parseFloat(getComputedStyle(card).fontSize)
            })),
            buttons: [...document.querySelectorAll(".bid-button")].map(button => ({
              box: box(button), text: textBox(button), fontSize: parseFloat(getComputedStyle(button).fontSize),
              invalid: button.classList.contains("invalid")
            }))
          };
        });
        const label = `${viewport.width}x${viewport.height} ${shape.join("-")}`;
        const within = (inner, outer, what) => {
          assert.ok(inner.left >= outer.left - 0.1 && inner.top >= outer.top - 0.1 &&
            inner.right <= outer.right + 0.1 && inner.bottom <= outer.bottom + 0.1,
          `${label}: ${what} ${JSON.stringify({ inner, outer })}`);
        };
        within(layout.hand, layout.handPanel, "hand inside panel");
        within(layout.actions, layout.handPanel, "controls inside panel");
        assert.ok(layout.scoreVisible, `${label}: score stays visible`);
        within(layout.score, layout.handPanel, "score inside panel");
        within(layout.bids, layout.bidPanel, "bids inside panel");
        within(layout.feedback, layout.bidPanel, "feedback inside panel");
        within(layout.handPanel, layout.viewport, "hand panel inside viewport");
        within(layout.bidPanel, layout.viewport, "bid panel inside viewport");
        assert.ok(layout.hand.bottom <= layout.actions.top && layout.actions.bottom <= layout.score.top,
          `${label}: hand controls and score do not overlap`);
        assert.ok(layout.bids.bottom <= layout.feedback.top, `${label}: bid grid does not overlap feedback`);
        for (const card of layout.cards) {
          within(card.box, card.row, "card inside suit row");
          assert.ok(card.text.left >= card.box.left - 0.1 && card.text.right <= card.box.right + 0.1,
            `${label}: card value fits horizontally`);
          assert.ok(card.fontSize > 9, `${label}: enlarged card value`);
        }
        if (shape[0] === 4) {
          assert.ok(layout.cards[0].fontSize >= (viewport.height <= 690 && viewport.width <= 700 ? 20 : 22),
            `${label}: ordinary hand has enlarged values`);
        }
        for (const button of layout.buttons) {
          within(button.text, button.box, "bid label inside button");
          assert.ok(button.fontSize >= (button.invalid ? 10 : 16), `${label}: enlarged bid label`);
        }
      }
      await page.evaluate(() => window.setTestFeedback());
      const feedback = await page.evaluate(() => {
        const panel = document.querySelector(".bid-panel").getBoundingClientRect();
        const grid = document.querySelector("#bid-grid").getBoundingClientRect();
        const element = document.querySelector("#feedback");
        const rect = element.getBoundingClientRect();
        const helper = document.querySelector(".helper");
        return { gridBottom: grid.bottom, top: rect.top, bottom: rect.bottom, panelBottom: panel.bottom,
          fontSize: parseFloat(getComputedStyle(document.querySelector("#feedback-copy")).fontSize),
          weights: [...element.querySelectorAll(".feedback-title, .feedback-mark, .feedback-copy")]
            .map(text => parseInt(getComputedStyle(text).fontWeight, 10)),
          colors: ["#feedback-title", "#feedback-copy"].map(selector =>
            getComputedStyle(document.querySelector(selector)).color.match(/\d+/g).map(Number)),
          scrollHeight: element.scrollHeight, clientHeight: element.clientHeight,
          overflow: getComputedStyle(element).overflowY, tabIndex: element.tabIndex,
          helperBottom: getComputedStyle(helper).display === "none" ? 0 : helper.getBoundingClientRect().bottom };
      });
      assert.ok(feedback.gridBottom <= feedback.top && feedback.bottom <= feedback.panelBottom &&
        feedback.helperBottom <= feedback.panelBottom, `${viewport.width}x${viewport.height}: feedback and helper fit`);
      assert.ok(feedback.top - feedback.gridBottom <= 6.1, `${viewport.width}x${viewport.height}: feedback immediately follows bids`);
      assert.ok(Math.abs(feedback.fontSize - (viewport.width <= 700 ? 16.245 : 18.81)) < 0.01,
        `${viewport.width}x${viewport.height}: feedback text reduced by 5%`);
      assert.ok(feedback.weights.every(weight => weight >= 700), `${viewport.width}x${viewport.height}: all feedback text is bold`);
      assert.ok(feedback.colors[1].every((channel, i) => channel > feedback.colors[0][i] && channel < [101, 103, 123][i]),
        `${viewport.width}x${viewport.height}: feedback text is darker than before but lighter than the title`);
      const previousBox = await page.evaluate(() => {
        const style = document.createElement("style");
        style.textContent = ".feedback-copy { font-size: 22px } @media (max-width: 700px) { .feedback-copy { font-size: 19px } }";
        document.head.append(style);
        const rect = document.querySelector("#feedback").getBoundingClientRect();
        const box = { top: rect.top, bottom: rect.bottom };
        style.remove();
        return box;
      });
      assert.ok(Math.abs(previousBox.top - feedback.top) < 0.1 && Math.abs(previousBox.bottom - feedback.bottom) < 0.1,
        `${viewport.width}x${viewport.height}: feedback box stays the same size and position`);
      assert.ok(feedback.tabIndex === 0 && (feedback.scrollHeight <= feedback.clientHeight || feedback.overflow === "auto"),
        `${viewport.width}x${viewport.height}: long feedback is accessible`);
      if (feedback.scrollHeight > feedback.clientHeight) {
        await page.locator("#feedback").focus();
        await page.keyboard.press("End");
        await page.waitForFunction(() => document.querySelector("#feedback").scrollTop > 0);
      }
    }

    await page.setViewportSize({ width: 320, height: 568 });
    await page.setContent(html);
    await page.evaluate(cards => window.setTestHand(cards), makeHand([13, 0, 0, 0]));
    const narrow = parseFloat(await page.locator(".rank").first().evaluate(element => getComputedStyle(element).fontSize));
    await page.setViewportSize({ width: 390, height: 568 });
    const wider = parseFloat(await page.locator(".rank").first().evaluate(element => getComputedStyle(element).fontSize));
    assert.ok(wider > narrow, "card values grow when the screen is widened");
    await page.setViewportSize({ width: 320, height: 568 });
    assert.equal(parseFloat(await page.locator(".rank").first().evaluate(element => getComputedStyle(element).fontSize)), narrow);

    await page.goto(pathToFileURL(path.join(__dirname, "BBPS.html")).href);
    await page.locator("#open-opening").click();
    const frame = page.frameLocator("#trainer-frame");
    assert.ok(parseFloat(await frame.locator(".rank").first().evaluate(element => getComputedStyle(element).fontSize)) > 9);
    assert.ok(parseFloat(await frame.locator(".bid-button[data-bid]").first().evaluate(element => getComputedStyle(element).fontSize)) >= 16);
    await frame.getByRole("link", { name: "Apps" }).click();
    assert.deepEqual(errors, []);
    console.log("PASS: opening coach enlarged cards, bid labels, score, and responsive layout");
  } finally {
    await browser.close();
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
