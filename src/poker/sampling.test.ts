import { describe, expect, it } from "vitest";
import { comboCount, handClassOf } from "./handClass";
import { seededRng } from "./rng";
import { closenessWeight, dealSpot, handWeights, pickWeighted, sampleHandClass } from "./sampling";
import { validateSolution } from "./solution";
import { makeSolutionFile } from "./testFixtures";

const s = (pairs: Record<string, [number, number]>) =>
  Object.fromEntries(Object.entries(pairs).map(([k, [freq, ev]]) => [k, { freq, ev }]));

describe("closenessWeight", () => {
  it("is 1 for mixed strategies", () => {
    expect(closenessWeight(s({ fold: [0.5, 0], raise: [0.5, 0] }))).toBe(1);
  });

  it("is 1 for pure strategies with a small EV gap", () => {
    expect(closenessWeight(s({ fold: [1, 0], raise: [0, -0.2] }))).toBe(1);
  });

  it("decays with EV gap and has a floor", () => {
    expect(closenessWeight(s({ fold: [1, 0], raise: [0, -0.6] }))).toBeCloseTo(0.25);
    expect(closenessWeight(s({ fold: [1, 0], raise: [0, -1.2] }))).toBeCloseTo(0.0625);
    expect(closenessWeight(s({ fold: [1, 0], raise: [0, -50] }))).toBe(0.03);
  });
});

describe("pickWeighted", () => {
  it("never picks zero-weight items and follows proportions", () => {
    const rng = seededRng(5);
    const counts = [0, 0, 0];
    for (let i = 0; i < 30000; i++) counts[pickWeighted([1, 0, 3], rng)]!++;
    expect(counts[1]).toBe(0);
    expect(counts[2]! / counts[0]!).toBeGreaterThan(2.7);
    expect(counts[2]! / counts[0]!).toBeLessThan(3.3);
  });

  it("throws when there is nothing to pick", () => {
    expect(() => pickWeighted([0, 0], seededRng(1))).toThrow();
    expect(() => pickWeighted([], seededRng(1))).toThrow();
  });
});

describe("hand sampling", () => {
  // AA and KK are close decisions; everything else is a clear fold.
  const sol = validateSolution({
    ...makeSolutionFile("rfi__BTN", (cls) =>
      cls === "AA" || cls === "KK"
        ? { fold: [0.5, 0], "raise_2.5": [0.5, 0.01] }
        : { fold: [1, 0], "raise_2.5": [0, -2] }),
    range: { KK: 0 },
  });

  it("uniform weights are combo counts times range", () => {
    const w = handWeights(sol, "uniform");
    expect(w[0]).toBe(6); // AA
    expect(w[1]).toBe(4); // AKs
    expect(w[14]).toBe(0); // KK out of range
  });

  it("never samples hands outside the range", () => {
    const rng = seededRng(9);
    for (let i = 0; i < 2000; i++) expect(sampleHandClass(sol, "weighted", rng)).not.toBe("KK");
  });

  it("weighted mode oversamples close spots vs uniform", () => {
    const rng = seededRng(13);
    const share = (mode: "weighted" | "uniform") => {
      let aa = 0;
      for (let i = 0; i < 5000; i++) if (sampleHandClass(sol, mode, rng) === "AA") aa++;
      return aa / 5000;
    };
    const uniformExpected = comboCount("AA") / (1326 - comboCount("KK"));
    expect(share("uniform")).toBeCloseTo(uniformExpected, 2);
    expect(share("weighted")).toBeGreaterThan(0.1);
  });

  it("dealSpot returns consistent spot, class and cards", () => {
    const rng = seededRng(21);
    const other = validateSolution(makeSolutionFile("rfi__CO", () => ({ fold: [1, 0], "raise_2.5": [0, -1] })));
    const seen = new Set<string>();
    for (let i = 0; i < 200; i++) {
      const d = dealSpot([sol, other], "weighted", rng);
      seen.add(d.spotId);
      expect(handClassOf(d.cards[0], d.cards[1])).toBe(d.handClass);
    }
    expect(seen).toEqual(new Set(["rfi__BTN", "rfi__CO"]));
    expect(() => dealSpot([], "weighted", rng)).toThrow();
  });
});
