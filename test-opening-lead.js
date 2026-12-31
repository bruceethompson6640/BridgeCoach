const assert = require("node:assert/strict");
const fs = require("node:fs");
const { pathToFileURL } = require("node:url");
const { chromium } = require("playwright");

async function main() {
  const source = fs.readFileSync("bridge-opening-lead-trainer.html", "utf8");
  const standalone = fs.readFileSync("BBPS.html", "utf8");
  const embedded = standalone.match(/const leadHtml=decode64\('([^']+)'\)/);
  assert.ok(embedded);
  assert.equal(Buffer.from(embedded[1], "base64").toString("utf8"), source);
  const browser = await chromium.launch({ headless:true });
  try {
    const page = await browser.newPage({ viewport:{ width:390, height:844 } });
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(pathToFileURL(require("node:path").resolve("bridge-opening-lead-trainer.html")).href);
    const result = await page.evaluate(() => {
      const makeHand = holdings => Object.entries(holdings).flatMap(([suit, values]) => values.split(" ").filter(Boolean).map(rank => ({suit,rank})));
      const check = (cards, scenario) => chooseLead(makeHand(cards), scenario);
      const nt = makeScenario("test", [["N","1NT"],["S","3NT"]], [], [], {});
      const suit = makeScenario("test", [["N","1H",true],["S","4H",true]], [], [], {});
      const ntPartner = makeScenario("test", [["N","1NT"],["S","2C"],["W","2D",true],["N","3NT"]], [], [], {});
      const suitPartner = makeScenario("test", [["N","1H",true],["S","2C",true],["W","2S",true],["N","3H",true],["S","4H",true]], [], [], {});
      const ldnt = makeScenario("test", [["N","1NT"],["S","2C"],["W","X"],["N","2H",true],["S","3NT"]], [], [], {double:"C"});
      const ldsuit = makeScenario("test", [["N","1H",true],["S","2C"],["W","X"],["N","2H",true],["S","4H",true]], [], [], {double:"C"});
      const running = {...ntPartner, facts:{running:true}};
      const ruff = {...suit, facts:{ruff:true}};
      const discard = {...suit, facts:{discard:true}};
      const examples = [
        check({S:"Q J 10 8 2",H:"K 4 3",D:"A 5",C:"9 5 4"},nt),
        check({S:"A K 5 4 3",H:"8 7 6",D:"Q 7 2",C:"J 4"},nt),
        check({S:"8 7 6",H:"8 4 2",D:"Q J 7 6 5",C:"K 4"},makeScenario("test",[["N","1H",true],["S","2D",true],["W","3C",true],["N","3H",true],["S","4H",true]],[],[],{})),
        check({S:"5 4 3 2",H:"A 7 4",D:"4",C:"10 8 5 4 3"},suitPartner)
      ];
      const tie = check({S:"K 8 7 3",H:"K 8 7 3",D:"Q 7 4",C:"8 6"},nt);
      const exercise = {
        "NT-S1":check({S:"A 7 3",H:"K 7 2",D:"J 7 3",C:"Q 6 4 2"},ldnt),
        "NT-S2":check({S:"A K Q 8 2",H:"7 6 4",D:"7 5",C:"9 5 4"},nt),
        "NT-S3":check({S:"Q J 10 8",H:"8 7 4",D:"9 5 3",C:"8 5 4"},running),
        "NT-S4":check({S:"Q J 10 9",H:"8 7 4",D:"9 5 3",C:"8 5 4"},ntPartner),
        "NT-S5":check({S:"K 8 4 2",H:"8 7 4",D:"9 5 3",C:"8 5 4"},ntPartner),
        "NT-S6":examples[0],
        "NT-S7":check({S:"K 8 2",H:"9 8 7 6 5",D:"9 7 3",C:"8 4"},makeScenario("test",[["N","1NT"],["S","2C"],["N","2H",true],["S","3NT"]],[],[],{})),
        "NT-S8":check({S:"K 8 7 4 2",H:"9 8 7 6",D:"",C:"8 5 4 2"},catalog.find(s => s.family === "K")),
        "SU-S1":check({S:"A 7 3",H:"K 7 2",D:"J 7 3",C:"Q 6 4 2"},ldsuit),
        "SU-S2":check({S:"A 7 3",H:"K 7 2",D:"J 7 3",C:"Q 6 4 2"},ruff),
        "SU-S3":check({S:"A K 3",H:"7 6 2",D:"J 7 3",C:"Q 6 4 2"},discard),
        "SU-S4":examples[3],
        "SU-S5":examples[2],
        "SU-S6":check({S:"K Q 3",H:"7 6 2",D:"J 7 3",C:"9 6 4 2"},suit),
        "SU-S7":check({S:"8",H:"7 6 2",D:"J 7 5 3",C:"9 6 5 4 2"},suit),
        "SU-S8":check({S:"8 7 3",H:"7 6 5 2",D:"J 7 5",C:"9 6 4"},suit),
        "SU-S9":check({S:"Q 8 3",H:"7 6 5 2",D:"K 7 5",C:"A 6 4"},suit),
        "SU-S10":check({S:"",H:"A K Q J 10 9 8 7 6 5 4 3 2",D:"",C:""},suit)
      };
      const fill = club => {
        const cards = club.map(rank => ({suit:"C",rank}));
        for (const suit of ["S","H","D"]) for (const rank of ["A","K","Q","J","10","9","8","7","6","5","4","3","2"])
          if (cards.length < 13) cards.push({suit,rank});
        return cards;
      };
      const cardCases = [
        [ldnt,["2"],"NT-C1","2"],[ldnt,["K","2"],"NT-C2","K"],[ldnt,["A","K","2"],"NT-C3","A"],
        [ldnt,["K","Q","10","2"],"NT-C4","K"],[ldnt,["K","J","10","2"],"NT-C5","J"],[ldnt,["K","8","6","3"],"NT-C6","3"],
        [ldnt,["9","7","4","2"],"NT-C7","7"],[ldnt,["K","7","3"],"NT-C8","3"],[ldnt,["8","6","3"],"NT-C9","8"],
        [ldsuit,["2"],"SU-C2","2"],[ldsuit,["K","2"],"SU-C3","K"],[ldsuit,["A","J","10","4"],"SU-C4","A"],
        [ldsuit,["K","Q","10","2"],"SU-C5","K"],[ldsuit,["K","J","10","2"],"SU-C6","J"],[ldsuit,["K","Q","8","2"],"SU-C7","K"],
        [ldsuit,["K","9","8","6"],"SU-C8","6"],[ldsuit,["9","7","4","2"],"SU-C9","7"],[ldsuit,["K","7","3"],"SU-C10","3"],[ldsuit,["8","6","3"],"SU-C11","8"]
      ].map(([scenario,holding,rule,rank]) => ({expectedRule:rule, expectedRank:rank, result:chooseLead(fill(holding),scenario)}));
      const catalogTests = catalog.map(s => {
        const cards = dealHand(s);
        const r = chooseLead(cards,s);
        return {family:s.family, calls:s.calls, contract:s.contract, cards, r};
      });
      const failures = [];
      for (const [cards,scenario] of [
        [[...makeHand({S:"A K Q J 10 9 8 7 6 5 4 3"}),{suit:"S",rank:"A"}],nt],
        [makeHand({S:"Q J 10 8 2",H:"K 4 3",D:"A 5",C:"9 5 4"}),{...nt,facts:{double:"C"}}],
        [makeHand({S:"Q J 10 8 2",H:"K 4 3",D:"A 5",C:"9 5 4"}),{...nt,facts:{ruff:true}}]
      ]) {
        try { chooseLead(cards,scenario); failures.push(false); } catch (error) { failures.push(true); }
      }
      return {examples,tie,exercise,cardCases,catalogTests,failures};
    });
    assert.deepEqual(result.examples.map(x => [x.suitRule,x.cardRule,x.suit,x.rank]), [
      ["NT-S6","NT-C4","S","Q"],["NT-S6","NT-C3","S","A"],["SU-S5","SU-C3","C","K"],["SU-S4","SU-C2","D","4"]
    ]);
    assert.equal(result.tie.suit,"S");
    assert.equal(result.tie.rank,"3");
    assert.equal(result.tie.arbitraryTie,true);
    for (const [rule, lead] of Object.entries(result.exercise)) assert.equal(lead.suitRule,rule,rule);
    assert.equal(result.exercise["SU-S2"].cardRule,"SU-C1");
    for (const test of result.cardCases) {
      assert.equal(test.result.cardRule,test.expectedRule);
      assert.equal(test.result.rank,test.expectedRank);
    }
    assert.equal(result.catalogTests.length,81);
    assert.deepEqual(result.failures,[true,true,true]);
    assert.equal(new Set(result.catalogTests.map(x => x.calls.map(c => c.bid).join(" "))).size,81);
    for (const test of result.catalogTests) {
      assert.equal(test.cards.length,13);
      assert.ok(test.cards.some(c => c.suit === test.r.suit && c.rank === test.r.rank));
      assert.ok(test.cards.reduce((sum,c) => sum + ({A:4,K:3,Q:2,J:1}[c.rank] || 0),0) <= (test.contract[0] === "6" ? 7 : 12));
      for (const suit of ["S","H","D","C"]) assert.ok(test.cards.filter(c => c.suit === suit).length <= 5);
      if (test.family === "F") assert.equal(test.cards.some(c => c.suit === "C" && ["A","K","Q"].includes(c.rank)),false);
    }
    assert.equal(await page.locator(".card").count(),13);
    assert.equal(await page.locator("#score, #accuracy, #reset-button, .score").count(),0);
    assert.equal(await page.locator(".hand-actions > #deal-button + label #train").count(),1);
    assert.equal(await page.locator(".controls #train").count(),0);
    assert.equal(await page.locator("#train").isChecked(),true);
    assert.equal(await page.locator(".hand-heading h2").evaluate(element => getComputedStyle(element).fontSize),"16.2px");
    await page.locator("#train").uncheck();
    assert.equal(await page.locator(".card:not(:disabled)").count(),0);
    assert.equal(await page.locator("#feedback-title").textContent(),"Recommended opening lead");
    await page.locator("#deal-button").click();
    assert.equal(await page.locator("#feedback-title").textContent(),"Recommended opening lead");
    assert.equal(await page.locator(".card:not(:disabled)").count(),0);
    await page.locator("#train").check();
    assert.equal(await page.locator(".card:not(:disabled)").count(),0);
    assert.equal(await page.locator("#feedback-title").textContent(),"Answer already shown");
    await page.locator("#deal-button").click();
    assert.equal(await page.locator(".card:not(:disabled)").count(),13);
    const correctCard = await page.evaluate(() => `${recommendation.rank} of ${suitNames[recommendation.suit]}`);
    await page.getByRole("button",{name:correctCard,exact:true}).click();
    assert.equal(await page.locator("#feedback-title").textContent(),"Correct");
    assert.equal(await page.locator(".card:not(:disabled)").count(),0);
    await page.locator("#deal-button").click();
    const incorrectCard = await page.evaluate(() => {
      const card = hand.find(card => card.suit !== recommendation.suit || card.rank !== recommendation.rank);
      return `${card.rank} of ${suitNames[card.suit]}`;
    });
    await page.getByRole("button",{name:incorrectCard,exact:true}).click();
    assert.equal(await page.locator("#feedback-title").textContent(),"Not the prescribed lead");
    assert.equal(await page.locator(".card:not(:disabled)").count(),0);
    const cycle = await page.evaluate(() => {
      queue = [];
      const keys = [], targets = [];
      for (let i = 0; i < 81; i++) {
        newDeal();
        keys.push(current.calls.map(call => call.bid).join(" "));
        if (current.targetRule) targets.push([current.targetRule,recommendation.suitRule]);
      }
      return {unique:new Set(keys).size,remaining:queue.length,targets};
    });
    assert.equal(cycle.unique,81);
    assert.equal(cycle.remaining,0);
    assert.equal(cycle.targets.length,17);
    for (const [expected,actual] of cycle.targets) assert.equal(actual,expected);
    await page.locator("#hints").check();
    assert.equal(await page.locator("#auction-hints").isVisible(),true);
    await page.locator("#rules-open").click();
    assert.equal(await page.locator("#rules-modal").isVisible(),true);
    await page.keyboard.press("Escape");
    assert.equal(await page.locator("#rules-modal").isVisible(),false);
    await page.setViewportSize({width:320,height:568});
    assert.equal(await page.locator(".hand-heading h2").evaluate(element => getComputedStyle(element).fontSize),"16.2px");
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    for (const button of await page.locator(".card").all()) assert.ok((await button.boundingBox()).width >= 40);
    assert.deepEqual(errors,[]);
    await page.goto(pathToFileURL(require("node:path").resolve("BBPS.html")).href);
    await page.locator("#open-lead").click();
    const frame = page.frameLocator("#trainer-frame");
    await frame.getByText("Opening Lead Coach",{exact:true}).waitFor();
    assert.equal(await frame.locator(".card").count(),13);
    await frame.getByRole("link",{name:"Apps"}).click();
    await page.locator("#menu").waitFor({state:"visible"});
    assert.equal(await page.locator("#menu").isVisible(),true);
    console.log("PASS: lead rules, all 81 auctions, training controls, and standalone navigation");
  } finally {
    await browser.close();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
