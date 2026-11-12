# Drillhouse

A GTO drill trainer for 6-max No-Limit Hold'em (100bb cash). You're dealt a spot, you pick an
action, and it's graded against a solver solution by how much EV it loses.

## Features

- **Preflop drills**: 35 spots (open, vs open, vs 3-bet) for every 6-max position. Answers are graded
  *correct / inaccuracy / mistake / blunder* by EV loss, and a range chart shows the GTO strategy.
- **Full hands and postflop drills**: play hands from preflop through to the river on a 6-max table.
- **Session stats**: accuracy, EV lost, weakest spots, and a leak list that groups your mistakes into
  patterns so you can replay them.
- **Equity tools**: a pot-odds / equity-to-call calculator (bounties supported), hand-vs-range equity,
  and a reader that pulls the cards from a GGPoker screenshot.

## Tech

Next.js · React · TypeScript · Tailwind · SQLite (`node:sqlite`) · Vitest

The poker logic (cards, hand evaluator, equity, grading, hand engine) lives in `src/poker/`. It's pure
TypeScript with no UI or I/O, and every module has unit tests.

## Run it

Requires **Node.js 22.5+**.

```bash
npm install
npm run dev        # http://127.0.0.1:3000
npm test           # unit tests
npm run typecheck
```

## Data

- `data/solutions/preflop/` contains the preflop solutions, generated offline with the
  [GTOpen](https://github.com/MatthewPDingle/GTOpen) preflop solver and converted to this project's JSON format.
  GTOpen's model is approximate, not a full-game solve.
- Postflop solutions are generated locally with an open-source solver and are **not included**
  (they're about 10 MB per flop). Without them, preflop drills and the equity tools work, but
  postflop mode has no data.

Your progress is saved to `data/app.db`, which is created on first run.

## Disclaimer

A personal training tool. It isn't affiliated with GGPoker or any solver vendor, and it isn't meant
for use during real-money play.
