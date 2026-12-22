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
  const html = source.replace(marker, `
    window.setTestHand = cards => { hand = cards; renderHand(); };
    window.setTestFeedback = () => setFeedback("incorrect", "Not quite — the answer is 4NT.",
      "Rule for 4NT: Blackwood: 2+ diamonds; 20+ HCP, or 8+ estimated tricks, 4+ quick tricks and fewer than 4 losers.", "↻");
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
      { width: 320, height: 620 }, { width: 360, height: 640 }, { width: 320, height: 650 },
      { width: 320, height: 651 }, { width: 375, height: 667 },
      { width: 320, height: 691 }, { width: 320, height: 740 }, { width: 320, height: 741 },
      { width: 320, height: 760 }, { width: 320, height: 779 }, { width: 320, height: 780 },
      { width: 320, height: 810 }, { width: 320, height: 811 },
      { width: 390, height: 844 }, { width: 700, height: 691 },
      { width: 1024, height: 768 }]) {
      await page.setViewportSize(viewport);
      await page.setContent(html);
      for (const shape of shapes) {
        await page.evaluate(cards => window.setTestHand(cards), makeHand(shape));
        const layout = await page.evaluate(() => {
          const box = element => {
            const rect = element.getBoundingClientRect();
            return { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom };
          };
          const visible = element => getComputedStyle(element).display !== "none";
          return {
            viewport: { left: 0, top: 0, right: innerWidth, bottom: innerHeight },
            handPanel: box(document.querySelector(".hand-panel")),
            bidPanel: box(document.querySelector(".bid-panel")),
            hand: box(document.querySelector("#hand")),
            actions: box(document.querySelector(".hand-actions")),
            score: visible(document.querySelector(".score-card")) ? box(document.querySelector(".score-card")) : null,
            bids: box(document.querySelector("#bid-grid")),
            feedback: box(document.querySelector("#feedback")),
            northLabel: { box: box(document.querySelector(".north-seat-label")),
              fontSize: parseFloat(getComputedStyle(document.querySelector(".north-seat-label")).fontSize) },
            northBid: box(document.querySelector("#opening-value")),
            buttons: [...document.querySelectorAll(".bid-button")].map(button => {
              const range = document.createRange();
              range.selectNodeContents(button);
              return { box: box(button), text: box(range), fontSize: parseFloat(getComputedStyle(button).fontSize),
                invalid: button.classList.contains("invalid") };
            }),
            cards: [...document.querySelectorAll(".rank")].map(card => {
              const range = document.createRange();
              range.selectNodeContents(card);
              return { box: box(card), text: box(range), row: box(card.parentElement),
                fontSize: parseFloat(getComputedStyle(card).fontSize) };
            })
          };
        });
        const label = `${viewport.width}x${viewport.height} ${shape.join("-")}`;
        const within = (inner, outer, what) => {
          assert.ok(inner.left >= outer.left - 0.1 && inner.top >= outer.top - 0.1 &&
            inner.right <= outer.right + 0.1 && inner.bottom <= outer.bottom + 0.1, `${label}: ${what} ${JSON.stringify({ inner, outer })}`);
        };
        within(layout.hand, layout.handPanel, "hand inside panel");
        within(layout.actions, layout.handPanel, "hand controls inside panel");
        if (layout.score) within(layout.score, layout.handPanel, "score inside panel");
        within(layout.bids, layout.bidPanel, "bids inside panel");
        within(layout.feedback, layout.bidPanel, "feedback inside panel");
        within(layout.handPanel, layout.viewport, "hand panel inside viewport");
        within(layout.bidPanel, layout.viewport, "bid panel inside viewport");
        assert.ok(layout.hand.bottom <= layout.actions.top, `${label}: hand controls overlap hand`);
        assert.ok(layout.bids.bottom <= layout.feedback.top, `${label}: bid grid overlaps feedback`);
        assert.ok(layout.northLabel.fontSize >= 14 &&
          layout.northBid.left - layout.northLabel.box.right >= 7 &&
          layout.northBid.left - layout.northLabel.box.right <= 9, `${label}: enlarged North label is next to bid`);
        for (const button of layout.buttons) {
          within(button.text, button.box, "bid label inside button");
          assert.ok(button.fontSize >= (button.invalid ? 12 : 16), `${label}: enlarged bid label`);
        }
        for (const card of layout.cards) {
          within(card.box, card.row, "card inside suit row");
          assert.ok(card.text.left >= card.box.left - 0.1 && card.text.right <= card.box.right + 0.1,
            `${label}: card value fits horizontally`);
          assert.ok(card.fontSize > 9, `${label}: values should be larger than the old mobile size`);
        }
        if (shape[0] === 4) {
          assert.ok(layout.cards[0].fontSize >= (viewport.height <= 740 && viewport.width <= 700 ? 20 : 22),
            `${label}: ordinary hands should use the largest intended card size`);
        }
      }
      await page.evaluate(() => window.setTestFeedback());
      const feedbackLayout = await page.evaluate(() => {
        const panel = document.querySelector(".bid-panel").getBoundingClientRect();
        const grid = document.querySelector("#bid-grid").getBoundingClientRect();
        const element = document.querySelector("#feedback");
        const feedback = element.getBoundingClientRect();
        const helper = document.querySelector(".helper");
        return { gridBottom: grid.bottom, feedbackTop: feedback.top, feedbackBottom: feedback.bottom,
          panelBottom: panel.bottom, feedbackScroll: element.scrollHeight, feedbackClient: element.clientHeight,
          feedbackOverflow: getComputedStyle(element).overflowY,
          feedbackFontSize: parseFloat(getComputedStyle(document.querySelector("#feedback-copy")).fontSize),
          feedbackWeights: [...element.querySelectorAll(".feedback-title, .feedback-mark, .feedback-copy")]
            .map(text => parseInt(getComputedStyle(text).fontWeight, 10)),
          feedbackColors: ["#feedback-title", "#feedback-copy"].map(selector =>
            getComputedStyle(document.querySelector(selector)).color.match(/\d+/g).map(Number)),
          feedbackTabIndex: element.tabIndex,
          helperBottom: getComputedStyle(helper).display === "none" ? 0 : helper.getBoundingClientRect().bottom };
      });
      assert.ok(feedbackLayout.gridBottom <= feedbackLayout.feedbackTop &&
        feedbackLayout.feedbackBottom <= feedbackLayout.panelBottom, `${viewport.width}x${viewport.height}: feedback must fit`);
      assert.ok((feedbackLayout.feedbackScroll <= feedbackLayout.feedbackClient || feedbackLayout.feedbackOverflow === "auto") &&
        feedbackLayout.helperBottom <= feedbackLayout.panelBottom, `${viewport.width}x${viewport.height}: feedback and helper must not be clipped ${JSON.stringify(feedbackLayout)}`);
      assert.ok(feedbackLayout.feedbackTop - feedbackLayout.gridBottom <= 6.1, `${viewport.width}x${viewport.height}: feedback immediately follows bids`);
      assert.ok(Math.abs(feedbackLayout.feedbackFontSize - (viewport.width <= 700 ? 15.39 : 17.1)) < 0.01 && feedbackLayout.feedbackTabIndex === 0,
        `${viewport.width}x${viewport.height}: feedback text reduced by 5% and keyboard-accessible`);
      assert.ok(feedbackLayout.feedbackWeights.every(weight => weight >= 700),
        `${viewport.width}x${viewport.height}: all feedback text is bold`);
      assert.ok(feedbackLayout.feedbackColors[1].every((channel, i) =>
        channel > feedbackLayout.feedbackColors[0][i] && channel < [101, 103, 123][i]),
      `${viewport.width}x${viewport.height}: feedback text is darker than before but lighter than the title`);
      const previousBox = await page.evaluate(() => {
        const style = document.createElement("style");
        style.textContent = ".feedback-copy { font-size: 20px } @media (max-width: 700px) { .feedback-copy { font-size: 18px } }";
        document.head.append(style);
        const rect = document.querySelector("#feedback").getBoundingClientRect();
        const box = { top: rect.top, bottom: rect.bottom };
        style.remove();
        return box;
      });
      assert.ok(Math.abs(previousBox.top - feedbackLayout.feedbackTop) < 0.1 && Math.abs(previousBox.bottom - feedbackLayout.feedbackBottom) < 0.1,
        `${viewport.width}x${viewport.height}: feedback box stays the same size and position`);
      if (feedbackLayout.feedbackScroll > feedbackLayout.feedbackClient) {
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
    assert.ok(wider > narrow, "card values grow when a narrow viewport is widened");
    await page.setViewportSize({ width: 320, height: 568 });
    assert.equal(parseFloat(await page.locator(".rank").first().evaluate(element => getComputedStyle(element).fontSize)), narrow);

    await page.goto(pathToFileURL(path.join(__dirname, "BBPS.html")).href);
    for (const button of ["#open-reply", "#open-weak-two", "#open-weak-three"]) {
      await page.locator(button).click();
      const frame = page.frameLocator("#trainer-frame");
      assert.ok(parseFloat(await frame.locator(".rank").first().evaluate(element => getComputedStyle(element).fontSize)) > 9);
      assert.ok(parseFloat(await frame.locator(".bid-button[data-bid]").first().evaluate(element => getComputedStyle(element).fontSize)) >= 16);
      assert.ok(parseFloat(await frame.locator(".north-seat-label").evaluate(element => getComputedStyle(element).fontSize)) >= 14);
      await frame.getByRole("link", { name: "Apps" }).click();
    }
    assert.deepEqual(errors, []);
    console.log("PASS: large card values fit all hand shapes and viewports in all reply coaches");
  } finally {
    await browser.close();
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
