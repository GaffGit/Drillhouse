import { describe, expect, it } from "vitest";
import { getPotType, POT_TYPES, rangeString, rangeWeights } from "./postflop";
import { validateSolution } from "./solution";
import { makeSolutionFile } from "./testFixtures";

describe("pot types", () => {
  it("are the three single-raised pots vs the BB", () => {
    expect(POT_TYPES.map((p) => p.id)).toEqual(["srp_BTN_vs_BB", "srp_CO_vs_BB", "srp_SB_vs_BB"]);
  });

  it("compute pot, stacks and positions from the preflop tree", () => {
    expect(getPotType("srp_BTN_vs_BB")).toMatchObject({ potBb: 5.5, stackBb: 97.5, oop: "BB", ip: "BTN" });
    expect(getPotType("srp_CO_vs_BB")).toMatchObject({ potBb: 5.5, stackBb: 97.5, oop: "BB", ip: "CO" });
    expect(getPotType("srp_SB_vs_BB")).toMatchObject({ potBb: 6, stackBb: 97, oop: "SB", ip: "BB" });
    expect(() => getPotType("nope")).toThrow();
  });

  it("point at the preflop spots that define the ranges", () => {
    expect(getPotType("srp_BTN_vs_BB").raiserRange).toEqual({ spotId: "rfi__BTN", actionId: "raise_2.5" });
    expect(getPotType("srp_SB_vs_BB").raiserRange).toEqual({ spotId: "rfi__SB", actionId: "raise_3" });
    expect(getPotType("srp_CO_vs_BB").callerRange).toEqual({ spotId: "vs_open__BB_vs_CO", actionId: "call" });
  });
});

describe("ranges", () => {
  const sol = validateSolution({
    ...makeSolutionFile("vs_open__BB_vs_BTN", (cls) =>
      cls === "AA" ? { fold: [0, 0], call: [0.25, 1], raise_10: [0.75, 2] }
        : cls === "72o" ? { fold: [1, 0], call: [0, -1], raise_10: [0, -2] }
          : { fold: [0, 0], call: [1, 1], raise_10: [0, 0] }),
    range: { KK: 0.5 },
  });

  it("weights are reach x frequency", () => {
    const w = rangeWeights(sol, "call");
    expect(w["AA"]).toBe(0.25);
    expect(w["KK"]).toBe(0.5);
    expect(w["72o"]).toBe(0);
    expect(() => rangeWeights(sol, "raise_7.5")).toThrow();
  });

  it("formats a Pio-style range string", () => {
    expect(rangeString({ AA: 1, AKs: 0.7504, KK: 0.0004, "72o": 0 })).toBe("AA,AKs:0.75");
    const s = rangeString(rangeWeights(sol, "call"));
    expect(s.startsWith("AA:0.25,AKs,")).toBe(true);
    expect(s).toContain("KK:0.5");
    expect(s).not.toContain("72o");
  });
});
