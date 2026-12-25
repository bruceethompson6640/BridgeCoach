const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { chromium } = require("playwright");

async function main() {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "bridge-standalone-"));
  const standalone = path.join(directory, "BBPS.html");
  fs.copyFileSync(path.join(__dirname, "BBPS.html"), standalone);
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(pathToFileURL(standalone).href);

    const strongTwo = page.locator("#open-strong-two-clubs");
    assert.equal(await strongTwo.locator(".card-icon").textContent(), "♣");
    assert.equal(await strongTwo.locator("h2").textContent(), "Strong 2♣ Reply Coach");
    assert.equal(await strongTwo.locator("p").textContent(), "Practice South's replies to North's strong 2♣ openings.");
    assert.equal(await strongTwo.locator(".open").textContent(), "Open strong 2♣ trainer →");
    assert.equal(await page.locator("#open-one-nt .open").textContent(), "Open 1NT trainer →");
    assert.equal(await page.locator("#open-two-nt .open").textContent(), "Open 2NT trainer →");

    for (const [button, title] of [
      ["#open-opening", "Opening Bid Coach"],
      ["#open-reply", "Reply Bid Coach"],
      ["#open-weak-two", "Weak Two Reply Coach"],
      ["#open-weak-three", "Weak Three Reply Coach"],
      ["#open-one-nt", "1NT Reply Coach"],
      ["#open-two-nt", "2NT Reply Coach"],
      ["#open-strong-two-clubs", "Strong 2♣ Reply Coach"]
    ]) {
      await page.locator(button).click();
      const trainer = page.frameLocator("#trainer-frame");
      await trainer.getByText(title, { exact: true }).waitFor({ state: "visible" });
      const openingPatterns = {
        "#open-weak-two": /^2[♦♥♠]$/,
        "#open-weak-three": /^3[♣♦♥♠]$/,
        "#open-one-nt": /^1NT$/,
        "#open-two-nt": /^2NT$/,
        "#open-strong-two-clubs": /^2♣$/
      };
      const ruleHeadings = {
        "#open-weak-two": "After 2-level suit openings",
        "#open-weak-three": "After 3-level suit openings",
        "#open-one-nt": "After 1NT",
        "#open-two-nt": "After 2NT",
        "#open-strong-two-clubs": "After 2♣"
      };
      if (button !== "#open-opening") {
        await trainer.locator("#rules-open").click();
        const headings = trainer.locator("#rules-modal .rule-heading:visible");
        if (ruleHeadings[button]) assert.deepEqual(await headings.allTextContents(), [ruleHeadings[button]]);
        else assert.equal(await headings.count(), 10);
        await trainer.locator("#rules-close").click();
      }
      if (openingPatterns[button]) {
        for (let i = 0; i < 5; i++) {
          assert.match(await trainer.locator("#opening-value").textContent(), openingPatterns[button]);
          await trainer.locator("#deal-button").click();
        }
      }
      await trainer.getByRole("link", { name: "Apps" }).click();
      await page.locator("#menu").waitFor({ state: "visible", timeout: 5000 });
      assert.equal(await page.locator("#app-shell").isVisible(), false);
      console.log(`PASS: ${title} returns to the embedded menu`);
    }
    assert.deepEqual(errors, []);
  } finally {
    if (browser) await browser.close();
    fs.rmSync(directory, { recursive: true, force: true });
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
