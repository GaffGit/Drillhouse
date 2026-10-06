import { describe, expect, it } from "vitest";
import { DEFAULT_GRADING, bestAction, gradeAction, gradeFromLoss, mainAction } from "./grading";
import type { HandStrategy } from "./solution";

const pureRaise: HandStrategy = {
  fold: { freq: 0, ev: 0 },
  call: { freq: 0, ev: 1.0 },
  raise: { freq: 1, ev: 2.0 },
};

describe("grading: the highest-EV action is correct", () => {
  it("finds the highest-EV and the most frequent action", () => {
    expect(bestAction(pureRaise)).toEqual({ id: "raise", ev: 2.0 });
    expect(mainAction({ a: { freq: 0.3, ev: 1 }, b: { freq: 0.7, ev: 0 } })).toEqual({ id: "b", freq: 0.7 });
  });

  it("the best action is correct with zero loss", () => {
    expect(gradeAction(pureRaise, "raise")).toMatchObject({ grade: "correct", evLoss: 0, bestActionId: "raise" });
  });

  it("anything else is graded by EV loss, never correct", () => {
    const g = DEFAULT_GRADING;
    expect(gradeFromLoss(0.02)).toBe("inaccuracy");
    expect(gradeFromLoss(g.inaccuracyMaxLoss)).toBe("inaccuracy");
    expect(gradeFromLoss(g.inaccuracyMaxLoss + 0.001)).toBe("mistake");
    expect(gradeFromLoss(g.mistakeMaxLoss)).toBe("mistake");
    expect(gradeFromLoss(g.mistakeMaxLoss + 0.001)).toBe("blunder");
    expect(gradeAction(pureRaise, "call")).toMatchObject({ grade: "mistake", evLoss: 1 });
    expect(gradeAction(pureRaise, "fold")).toMatchObject({ grade: "blunder", evLoss: 2 });
  });

  it("frequency doesn't matter: a frequent but lower-EV play is not correct", () => {
    const s: HandStrategy = { call: { freq: 0.9, ev: 1.0 }, raise: { freq: 0.1, ev: 1.2 } };
    expect(gradeAction(s, "raise")).toMatchObject({ grade: "correct", mainActionId: "call", mainFreq: 0.9 });
    expect(gradeAction(s, "call").grade).toBe("inaccuracy");
    // The user's example: a 1% check with slightly lower EV than the 80% bet.
    const ex: HandStrategy = { x: { freq: 0.01, ev: 3.9 }, b80: { freq: 0.8, ev: 4.0 }, b182: { freq: 0.19, ev: 3.95 } };
    expect(gradeAction(ex, "b80").grade).toBe("correct");
    expect(gradeAction(ex, "x").grade).toBe("inaccuracy");
  });

  it("near-ties within rounding count as best", () => {
    const s: HandStrategy = { call: { freq: 0.55, ev: 1.004 }, raise: { freq: 0.45, ev: 1.0 } };
    expect(gradeAction(s, "raise").grade).toBe("correct"); // 0.004bb behind: storage rounding
    expect(gradeAction({ call: { freq: 0.5, ev: 1.02 }, raise: { freq: 0.5, ev: 1.0 } }, "raise").grade).toBe("inaccuracy");
  });

  it("an action GTO never plays (0%) is never correct", () => {
    // The user's example: a 0% action with an EV tied with (or above) the played one.
    const tie: HandStrategy = { fold: { freq: 0, ev: 0 }, call: { freq: 0, ev: -0.1 }, check: { freq: 1, ev: -0.1 } };
    expect(gradeAction(tie, "call")).toMatchObject({ grade: "inaccuracy", bestActionId: "check" });
    expect(gradeAction(tie, "check").grade).toBe("correct");
    // Solver noise: the unplayed action's EV is slightly higher; the played action is still best.
    const noisy: HandStrategy = { bet: { freq: 0.004, ev: 1.05 }, check: { freq: 0.996, ev: 1.0 } };
    expect(bestAction(noisy)).toEqual({ id: "check", ev: 1.0 });
    expect(gradeAction(noisy, "check")).toMatchObject({ grade: "correct", evLoss: 0 });
    expect(gradeAction(noisy, "bet")).toMatchObject({ grade: "inaccuracy", evLoss: 0 });
    // A 1% action is played, so it can still be correct.
    expect(gradeAction({ x: { freq: 0.01, ev: 2 }, b: { freq: 0.99, ev: 2 } }, "x").grade).toBe("correct");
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
