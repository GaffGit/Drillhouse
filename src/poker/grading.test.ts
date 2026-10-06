import { describe, expect, it } from "vitest";
import { DEFAULT_GRADING, bestAction, gradeAction, gradeFromLoss } from "./grading";
import type { HandStrategy } from "./solution";

const pureRaise: HandStrategy = {
  fold: { freq: 0, ev: 0 },
  call: { freq: 0, ev: 1.0 },
  raise: { freq: 1, ev: 2.0 },
};

describe("grading", () => {
  it("finds the highest-EV action", () => {
    expect(bestAction(pureRaise)).toEqual({ id: "raise", ev: 2.0 });
  });

  it("best action is correct with zero loss", () => {
    const r = gradeAction(pureRaise, "raise");
    expect(r).toMatchObject({ grade: "correct", evLoss: 0, bestActionId: "raise" });
  });

  it("grades by EV loss at each threshold boundary (inclusive)", () => {
    const g = DEFAULT_GRADING;
    expect(gradeFromLoss(0)).toBe("correct");
    expect(gradeFromLoss(g.correctMaxLoss)).toBe("correct");
    expect(gradeFromLoss(g.correctMaxLoss + 0.001)).toBe("inaccuracy");
    expect(gradeFromLoss(g.inaccuracyMaxLoss)).toBe("inaccuracy");
    expect(gradeFromLoss(g.inaccuracyMaxLoss + 0.001)).toBe("mistake");
    expect(gradeFromLoss(g.mistakeMaxLoss)).toBe("mistake");
    expect(gradeFromLoss(g.mistakeMaxLoss + 0.001)).toBe("blunder");
  });

  it("is robust to float noise at boundaries", () => {
    // 0.1 + 0.2 === 0.30000000000000004, a hair over the inaccuracy limit
    expect(gradeFromLoss(0.1 + 0.2)).toBe("inaccuracy");
  });

  it("reports loss for unplayed actions", () => {
    expect(gradeAction(pureRaise, "call")).toMatchObject({ grade: "mistake", evLoss: 1 });
    expect(gradeAction(pureRaise, "fold")).toMatchObject({ grade: "blunder", evLoss: 2 });
  });

  it("mixed actions at or above the frequency threshold are always correct", () => {
    const mixed: HandStrategy = {
      fold: { freq: 0.3, ev: 0 },
      raise: { freq: 0.7, ev: 0.4 },
    };
    expect(gradeAction(mixed, "fold")).toMatchObject({ grade: "correct", chosenFreq: 0.3, mainActionId: "raise", mainFreq: 0.7 });
    expect(gradeAction(mixed, "fold").evLoss).toBeCloseTo(0.4);
    expect(gradeAction({ fold: { freq: 0.15, ev: 0 }, raise: { freq: 0.85, ev: 0 } }, "fold").grade).toBe("correct");

    const rare: HandStrategy = {
      fold: { freq: 0.04, ev: 0 },
      raise: { freq: 0.96, ev: 0.4 },
    };
    expect(gradeAction(rare, "fold").grade).toBe("mistake");
  });

  it("a rarely played action is at best an inaccuracy, even with equal EV", () => {
    // The user's example: check 1%, bet 4bb 80%, bet 9.1bb 20%, all near-equal EV.
    const s: HandStrategy = {
      x: { freq: 0.01, ev: 3.98 },
      b80: { freq: 0.8, ev: 4.0 },
      b182: { freq: 0.19, ev: 3.99 },
    };
    expect(gradeAction(s, "x")).toMatchObject({ grade: "inaccuracy", mainActionId: "b80" });
    expect(gradeAction(s, "b80").grade).toBe("correct");
    expect(gradeAction(s, "b182").grade).toBe("correct"); // 19% is a real mix
    // Rare and costly stays as bad as its EV loss says.
    expect(gradeAction({ x: { freq: 0.01, ev: 2 }, b: { freq: 0.99, ev: 4 } }, "x").grade).toBe("blunder");
  });

  it("the most frequent action is correct even if its EV is a hair lower (solver noise)", () => {
    const s: HandStrategy = { call: { freq: 0.9, ev: 1.0 }, raise: { freq: 0.1, ev: 1.2 } };
    expect(gradeAction(s, "call").grade).toBe("correct");
    expect(gradeAction(s, "raise").grade).toBe("inaccuracy");
  });

  it("respects a custom config", () => {
    const strict = { ...DEFAULT_GRADING, mistakeMaxLoss: 0.5 };
    expect(gradeAction(pureRaise, "call", strict).grade).toBe("blunder");
  });

  it("throws on unknown action or empty strategy", () => {
    expect(() => gradeAction(pureRaise, "allin")).toThrow();
    expect(() => bestAction({})).toThrow();
  });
});
