import { describe, expect, it } from "vitest";
import type { Card } from "./cards";
import { comboCards, comboClass } from "./combos";
import { dealHero, drawAny, drawFromSpot, firstSpotId, pickRunout, sampleResponse, threeBetSpotId } from "./fullHand";
import { getPotType } from "./postflop";
import { seededRng } from "./rng";
import { validateSolution } from "./solution";
import { makeSolutionFile } from "./testFixtures";

const btn = getPotType("srp_BTN_vs_BB");

// BTN opens only AA and KK; everything else folds.
const rfi = validateSolution(makeSolutionFile("rfi__BTN", (cls) =>
  cls === "AA" || cls === "KK" ? { fold: [0, 0], "raise_2.5": [1, 1] } : { fold: [1, 0], "raise_2.5": [0, -1] }));

describe("full hand", () => {
  it("starts from the raiser's RFI or the BB's defence", () => {
    expect(firstSpotId(btn, "raiser")).toBe("rfi__BTN");
    expect(firstSpotId(btn, "caller")).toBe("vs_open__BB_vs_BTN");
    expect(threeBetSpotId(btn)).toBe("vs_3bet__BTN_vs_BB");
  });

  it("deals the hero mostly hands that go to the flop, with a few folds left", () => {
    const rng = seededRng(3);
    let played = 0;
    for (let i = 0; i < 2000; i++) if (["AA", "KK"].includes(comboClass(dealHero(rfi, "raiser", rng)))) played++;
    // AA+KK are 12 of 1326 combos; weighting by open frequency (floor 8%) makes them ~10%.
    expect(played / 2000).toBeGreaterThan(0.05);
    expect(played / 2000).toBeLessThan(0.2);
  });

  it("as the BB, leans toward calling hands rather than 3-bets", () => {
    // AA 3-bets, KK calls, the rest folds.
    const vsOpen = validateSolution(makeSolutionFile("vs_open__BB_vs_BTN", (cls) =>
      cls === "AA" ? { fold: [0, 0], call: [0, 1], raise_10: [1, 2] }
        : cls === "KK" ? { fold: [0, 0], call: [1, 1], raise_10: [0, 0] } : { fold: [1, 0], call: [0, -1], raise_10: [0, -2] }));
    const rng = seededRng(8);
    let kk = 0, aa = 0;
    for (let i = 0; i < 4000; i++) {
      const c = comboClass(dealHero(vsOpen, "caller", rng));
      if (c === "KK") kk++;
      if (c === "AA") aa++;
    }
    expect(kk).toBeGreaterThan(aa * 5);
  });

  it("draws the opener's hand from its range with card removal", () => {
    const rng = seededRng(5);
    for (let i = 0; i < 300; i++) {
      const c = drawFromSpot(rfi, ["raise_2.5"], ["As", "Ah"], rng);
      expect(["AA", "KK"]).toContain(comboClass(c));
      expect(comboCards(c).some((x) => x === "As" || x === "Ah")).toBe(false);
    }
    const any = drawAny(["As"], rng);
    expect(comboCards(any)).not.toContain("As");
  });

  it("samples responses by frequency", () => {
    const rng = seededRng(1);
    expect(sampleResponse(rfi, "AA", rng)).toBe("raise_2.5");
    expect(sampleResponse(rfi, "72o", rng)).toBe("fold");
  });

  it("picks a flop and runout that avoid both hands", () => {
    const flops = [
      { flop: "As7h4d", share: 0.5, turns: ["Kd", "2c"] as Card[], rivers: { Kd: ["3s"], "2c": ["Qh"] } as Record<string, Card[]> },
      { flop: "KsQh5d", share: 0.5, turns: ["2c"] as Card[], rivers: { "2c": ["3s"] } as Record<string, Card[]> },
    ];
    const rng = seededRng(2);
    for (let i = 0; i < 100; i++) {
      const r = pickRunout(flops, ["As", "Kd"] as Card[], rng)!; // first flop blocked by As
      expect(r.flop.flop).toBe("KsQh5d");
      expect([r.turn, r.river]).toEqual(["2c", "3s"]);
    }
    expect(pickRunout(flops, ["As", "Ks"] as Card[], rng)).toBeUndefined();
  });
});
