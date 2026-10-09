import { describe, expect, it } from "vitest";
import type { Card } from "./cards";
import { classRange, handEquity, preflopRanges, randomHandRange, type WeightedCombo } from "./equity";
import { seededRng } from "./rng";
import { validateSolution } from "./solution";
import { makeSolutionFile } from "./testFixtures";

const c = (s: string) => s.match(/../g) as Card[];
const hand = (s: string, weight = 1): WeightedCombo => ({ cards: c(s) as [Card, Card], weight });
const opts = { rng: seededRng(7) };

describe("handEquity", () => {
  it("AA vs KK preflop is about 82%", () => {
    const r = handEquity(c("AhAs"), [], [hand("KdKc")], opts)!;
    expect(r.exact).toBe(false);
    expect(r.equity).toBeGreaterThan(0.8);
    expect(r.equity).toBeLessThan(0.84);
  });

  it("72o vs a random hand", () => {
    const r = handEquity(c("7h2c"), [], randomHandRange(), opts)!;
    expect(r.equity).toBeLessThan(0.36);
    expect(r.liveCombos).toBe(1225);
  });

  it("is exact on the river", () => {
    const r = handEquity(c("AhKh"), c("Qh7h2c3h9s"), [hand("QdQs"), hand("2d2s")], opts)!;
    expect(r.exact).toBe(true);
    expect(r.equity).toBe(1);
    expect(r.samples).toBe(2);
  });

  it("enumerates the turn: 7 clean flush outs out of 44", () => {
    // Hero AhKh vs a set of queens on Qh 7h 2c 3d: 9 hearts, but 2h / 3h fill the set up.
    const r = handEquity(c("AhKh"), c("Qh7h2c3d"), [hand("QdQs")], opts)!;
    expect(r.exact).toBe(true);
    expect(r.equity).toBeCloseTo(7 / 44);
  });

  it("counts board-only hands as ties", () => {
    const r = handEquity(c("2c3d"), c("AhKhQhJhTh"), [hand("4s5s")], opts)!;
    expect(r.tie).toBe(1);
    expect(r.equity).toBe(0.5);
  });

  it("removes opponent combos that are blocked", () => {
    expect(handEquity(c("AhAs"), c("Kc7c2d"), classRange({ AA: 1 }), opts)!.liveCombos).toBe(1); // AcAd
    expect(handEquity(c("AhAs"), c("Ad7c2d"), classRange({ AA: 1 }), opts)).toBeNull();
  });

  it("weights combos", () => {
    // 3:1 weight on a hand hero beats vs one hero loses to.
    const r = handEquity(c("AhKh"), c("Kd7c2s3d9c"), [hand("QdQs", 3), hand("7d7s", 1)], opts)!;
    expect(r.equity).toBeCloseTo(0.75);
  });

  it("rejects bad input", () => {
    expect(handEquity(c("AhAh"), [], [hand("KdKc")], opts)).toBeNull();
    expect(handEquity(c("AhAs"), c("2c3c"), [hand("KdKc")], opts)).toBeNull();
    expect(handEquity(c("AhAs"), [], [hand("AhKc")], opts)).toBeNull();
  });
});

describe("preflopRanges", () => {
  it("names every non-fold action and weights it by reach x frequency", () => {
    const sol = validateSolution({
      ...makeSolutionFile("vs_open__BB_vs_BTN", (cls) =>
        cls === "AA" ? { fold: [0, 0], call: [0.25, 1], raise_10: [0.75, 2] }
          : { fold: [1, 0], call: [0, 0], raise_10: [0, 0] }),
      range: { AA: 0.5 },
    });
    const r = preflopRanges([sol]);
    expect(r.map((x) => x.label)).toEqual(["BB 3-bets vs BTN's open", "BB calls BTN's open"]);
    expect(r[1]!.weights.AA).toBeCloseTo(0.125);
    expect(r[1]!.weights.KK).toBe(0);
  });
});
