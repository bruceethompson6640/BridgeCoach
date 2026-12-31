# Bridge Practice

A mobile-friendly bridge practice project with eight practice choices:

- **Opening Bid Coach** — choose the opening call for a dealt 13-card hand.
- **Reply Bid Coach** — choose South's response to North's displayed opening.
- **Opening Lead Coach** — study a curated auction and choose East's opening lead.
- **Weak Two Reply Coach** — practice the same reply rules with North restricted
  to weak 2♦, 2♥, or 2♠ openings.
- **Weak Three Reply Coach** — practice the same reply rules with North restricted
  to weak 3♣, 3♦, 3♥, or 3♠ openings.
- **1NT Reply Coach** — practice replies to North's 1NT openings.
- **2NT Reply Coach** — practice replies to North's 2NT openings.
- **Strong 2♣ Reply Coach** — practice replies to North's strong 2♣ openings.

The Strong 2♣ Reply Coach weights its deals so each positive reply (2♥, 2♠,
2NT, 3♣, 3♦, 3♥, and 3♠) has a 10% chance, and the 2♦ waiting bid has a
30% chance. These practice deals are not uniformly random.

The Reply Coach includes responses to three-level suit openings, including
5♣ and 5♦ support raises. The specialized reply modes use the same reply rules,
but deal only their respective North openings and show only the applicable
in-app reply rules. The general Reply Bid Coach shows all reply rules.
The Opening Lead Coach uses 81 curated, heuristic auctions with North as
declarer. Its recommendations follow the in-app rules and are not statistically
validated optimal leads. Train off reveals a recommendation without changing
the score; Auction Hints shows additional tactical facts. Each auction cycle
includes selected hands exercising the auction-based lead rules. The specified
Catalog H SU-S7 example is impossible under the five-card suit limit, so its
exercise uses a no-overcall Catalog C auction. The trump-only SU-S10 fallback
is tested separately; it cannot occur under that hand limit.

When adding a reply practice mode, configure its opening bids in `practiceModes`
and scope rule sections and notes with `data-rule-openings` so the rules panel
remains filtered automatically.
In the bidding coaches, South's card values resize to fit each suit on the screen,
and bid labels are enlarged for readability.
After a 2NT opening, 3♣ Stayman requires 5+ HCP and a four-card major;
its priority relative to transfers is shown in the Reply Coach rules.
For a 2♣ opening below 22 HCP, the coaches use an unbalanced
6+ card suit, at most four losers, and at least four quick tricks.
Natural one-level suit openings require 12+ HCP when no higher-priority
opening applies. Equal-length minor and major tie-breaks continue to use total
points.

## Run the apps

Open [index.html](./index.html) in a browser to choose a coach. The
[Weak Two Reply Coach](./bridge-reply-trainer.html?practice=weak-two) and
[Weak Three Reply Coach](./bridge-reply-trainer.html?practice=weak-three)
can also be opened directly, as can the [1NT](./bridge-reply-trainer.html?practice=one-nt),
[2NT](./bridge-reply-trainer.html?practice=two-nt), and
[strong 2♣](./bridge-reply-trainer.html?practice=strong-two-clubs) reply coaches.
To run all choices from one self-contained file, open
[BBPS.html](./BBPS.html).

Run the layout checks with `npm run test:opening-card-layout` and
`npm run test:reply-card-layout`.
Run the opening-lead catalog, rule, and interface checks with
`node test-opening-lead.js`.

## Project files

- [bridge-bid-trainer.html](./bridge-bid-trainer.html) — Opening Bid Coach.
- [bridge-reply-trainer.html](./bridge-reply-trainer.html) — Reply Bid Coach.
- [bridge-opening-lead-trainer.html](./bridge-opening-lead-trainer.html) — Opening Lead Coach.
- [bridge-opening-rules-updated.pdf](./bridge-opening-rules-updated.pdf) and
  [bridge-reply-rules-updated.pdf](./bridge-reply-rules-updated.pdf) — rules
  documentation; the corresponding `*-print.html` files are their printable
  sources.
- [PROJECT_HISTORY.md](./PROJECT_HISTORY.md) — summary of the project decisions,
  milestones, and current behavior from the development chat.
- [opening-bids-nonpassing-10000.csv](./Historical/opening-bids-nonpassing-10000.csv)
  and [opening-bids-nonpassing-10000.png](./Historical/opening-bids-nonpassing-10000.png)
  — 10,000 random non-Passing Opening Coach hands and their correct bids.
- [opening-bids-until-two-4s.csv](./Historical/opening-bids-until-two-4s.csv)
  and [opening-bids-until-two-4s.png](./Historical/opening-bids-until-two-4s.png)
  — random non-Passing Opening Coach hands collected until 2 correct 4♠ bids.
- [opening-weighted-bids-5000.csv](./opening-weighted-bids-5000.csv)
  and [opening-weighted-bids-5000.png](./opening-weighted-bids-5000.png)
  — 5,000 weighted Opening Coach deals and the resulting bid frequencies.
  The latest rerun uses 15% Pass, 55% 1-level, 15% 2-level, 10% 3-level,
  and 5% 4-level deal targets.
- [reply-1nt-correct-responses-1000.csv](./reply-1nt-correct-responses-1000.csv)
  and [reply-1nt-correct-responses-1000.png](./reply-1nt-correct-responses-1000.png)
  — 1,000 North-1NT deals and their correct South replies. The
  [test script](./test-reply-1nt-1000.js) and
  [plot script](./plot-reply-1nt-1000.py) are included for reproducibility.
