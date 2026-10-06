import { describe, expect, it } from "vitest";
import { spotChart, validateSolution } from "./solution";
import { makeSolutionFile } from "./testFixtures";

const allFold = () => ({ fold: [1, 0] as [number, number], "raise_2.5": [0, -1] as [number, number] });

describe("validateSolution", () => {
  it("accepts a well-formed file and converts it", () => {
    const sol = validateSolution(makeSolutionFile("rfi__BTN", allFold));
    expect(sol.spot.id).toBe("rfi__BTN");
    expect(Object.keys(sol.hands)).toHaveLength(169);
    expect(sol.hands["AA"]).toEqual({ fold: { freq: 1, ev: 0 }, "raise_2.5": { freq: 0, ev: -1 } });
    expect(sol.range["72o"]).toBe(1); // missing range defaults to 1
  });

  it("keeps explicit range weights", () => {
    const file = { ...makeSolutionFile("rfi__BTN", allFold), range: { "72o": 0, AKs: 0.5 } };
    const sol = validateSolution(file);
    expect(sol.range["72o"]).toBe(0);
    expect(sol.range["AKs"]).toBe(0.5);
    expect(sol.range["AA"]).toBe(1);
  });

  it("rejects a missing hand", () => {
    const file = makeSolutionFile("rfi__BTN", allFold);
    delete file.hands["AA"];
    expect(() => validateSolution(file)).toThrow(/missing hand AA/);
  });

  it("rejects frequencies that don't sum to 1", () => {
    const file = makeSolutionFile("rfi__BTN", allFold);
    file.hands["KK"] = { fold: [0.5, 0], "raise_2.5": [0.3, 1] };
    expect(() => validateSolution(file)).toThrow(/KK: frequencies sum to 0.800/);
  });

  it("tolerates small rounding in frequency sums", () => {
    const file = makeSolutionFile("rfi__BTN", allFold);
    file.hands["KK"] = { fold: [0.333, 0], "raise_2.5": [0.666, 1] };
    expect(() => validateSolution(file)).not.toThrow();
  });

  it("rejects unknown or missing actions on a hand", () => {
    const file = makeSolutionFile("rfi__BTN", allFold);
    file.hands["QQ"] = { fold: [0, 0], raise_3: [1, 1] };
    expect(() => validateSolution(file)).toThrow(/QQ: unknown actions raise_3/);
  });

  it("rejects actions that don't match the sizing tree", () => {
    const file = makeSolutionFile("rfi__BTN", allFold);
    file.actions = [{ id: "fold", kind: "fold" }, { id: "raise_3", kind: "raise", toBb: 3 }];
    expect(() => validateSolution(file)).toThrow(/actions \[fold,raise_3\] != tree/);
  });

  it("rejects unknown spots, invalid hand classes and schema errors", () => {
    const file = makeSolutionFile("rfi__BTN", allFold);
    expect(() => validateSolution({ ...file, spot: { ...file.spot, id: "rfi__BB" } }))
      .toThrow(/unknown spot id/);
    expect(() => validateSolution({ ...file, hands: { ...file.hands, XYs: { fold: [1, 0] } } }))
      .toThrow(/invalid hand class "XYs"/);
    expect(() => validateSolution({ ...file, meta: { ...file.meta, stackBb: 200 } }))
      .toThrow(/schema error/);
    expect(() => validateSolution(null)).toThrow(/schema error/);
  });

  it("includes the label in errors", () => {
    expect(() => validateSolution({}, "foo.json")).toThrow(/^foo\.json/);
  });

  it("builds a 13x13 chart in action order with range weights", () => {
    const file = { ...makeSolutionFile("rfi__BTN", (cls) => cls === "AA"
      ? { fold: [0.25, 0], "raise_2.5": [0.75, 1] } : { fold: [1, 0], "raise_2.5": [0, -1] }), range: { "72o": 0 } };
    const chart = spotChart(validateSolution(file));
    expect(Object.keys(chart)).toHaveLength(169);
    expect(chart["AA"]).toEqual({ range: 1, freqs: [0.25, 0.75] });
    expect(chart["72o"]).toEqual({ range: 0, freqs: [1, 0] });
  });
});
