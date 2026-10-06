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
    expect(bestAction(pureRaise)).toMatchObject({ id: "raise", ev: 2.0, byFreq: false });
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
    const mixed: HandStrategy = { fold: { freq: 0.2, ev: 0 }, call: { freq: 0.3, ev: 1.0 }, raise: { freq: 0.5, ev: 2.0 } };
    expect(gradeAction(mixed, "call")).toMatchObject({ grade: "mistake", evLoss: 1 });
    expect(gradeAction(mixed, "fold")).toMatchObject({ grade: "blunder", evLoss: 2 });
  });

  it("frequency doesn't matter: a frequent but lower-EV play is not correct", () => {
    const s: HandStrategy = { call: { freq: 0.9, ev: 1.0 }, raise: { freq: 0.1, ev: 1.2 } };
    expect(gradeAction(s, "raise")).toMatchObject({ grade: "correct", mainActionId: "call", mainFreq: 0.9 });
    expect(gradeAction(s, "call").grade).toBe("inaccuracy");
    // The user's example: a 1% check with slightly lower EV than the 80% bet.
    const ex: HandStrategy = { x: { freq: 0.01, ev: 3.9 }, b80: { freq: 0.8, ev: 4.0 }, b182: { freq: 0.19, ev: 3.95 } };
    expect(gradeAction(ex, "b80").grade).toBe("correct");
    expect(gradeAction(ex, "x").grade).toBe("blunder"); // 1%: under 10%
  });

  it("near-ties within rounding count as best", () => {
    const s: HandStrategy = { call: { freq: 0.55, ev: 1.004 }, raise: { freq: 0.45, ev: 1.0 } };
    expect(gradeAction(s, "raise").grade).toBe("correct"); // 0.004bb behind: storage rounding
    expect(gradeAction({ call: { freq: 0.5, ev: 1.02 }, raise: { freq: 0.5, ev: 1.0 } }, "raise").grade).toBe("inaccuracy");
  });

  it("an action GTO plays under 10% is a blunder and never the correct move", () => {
    // 0% with an EV tied with the played action.
    const tie: HandStrategy = { fold: { freq: 0, ev: 0 }, call: { freq: 0, ev: -0.1 }, check: { freq: 1, ev: -0.1 } };
    expect(gradeAction(tie, "call")).toMatchObject({ grade: "blunder", evLoss: 0, bestActionId: "check" });
    expect(gradeAction(tie, "check").grade).toBe("correct");
    // A 5% action with clearly higher EV is still not the correct move: the frequent one is.
    const noisy: HandStrategy = { bet: { freq: 0.05, ev: 1.5 }, check: { freq: 0.95, ev: 1.0 } };
    expect(bestAction(noisy)).toMatchObject({ id: "check", ev: 1.0 });
    expect(gradeAction(noisy, "check")).toMatchObject({ grade: "correct", evLoss: 0 });
    expect(gradeAction(noisy, "bet").grade).toBe("blunder");
    // Boundary as displayed: 9% is a blunder, 10% (even 9.6% stored) is not.
    const at = (f: number): HandStrategy => ({ a: { freq: f, ev: 1 }, b: { freq: 1 - f, ev: 1.2 } });
    expect(gradeAction(at(0.09), "a").grade).toBe("blunder");
    expect(gradeAction(at(0.096), "a").grade).toBe("inaccuracy");
    expect(gradeAction(at(0.1), "a").grade).toBe("inaccuracy");
    // A 12% action with the best EV (no close, much more frequent rival) is correct.
    expect(gradeAction({ x: { freq: 0.12, ev: 2.5 }, b: { freq: 0.88, ev: 2 } }, "x").grade).toBe("correct");
  });

  it("close EVs, far-apart frequencies: the frequent play is correct, the rare one an inaccuracy", () => {
    // Rare bet 0.05bb above a 90% check: the check is correct.
    const s: HandStrategy = { x: { freq: 0.9, ev: 2.0 }, b: { freq: 0.1, ev: 2.05 } };
    expect(gradeAction(s, "x")).toMatchObject({ grade: "correct", evLoss: 0, bestActionId: "x", byFreq: true });
    expect(gradeAction(s, "b")).toMatchObject({ grade: "inaccuracy", evLoss: 0, bestActionId: "x" });
    // Equal EVs, 80% vs 20%: same.
    const eq: HandStrategy = { c: { freq: 0.8, ev: 1 }, r: { freq: 0.2, ev: 1 } };
    expect(gradeAction(eq, "c").grade).toBe("correct");
    expect(gradeAction(eq, "r").grade).toBe("inaccuracy");
    // Gap under 50 points (60/40): both stay correct when tied.
    const mix: HandStrategy = { c: { freq: 0.6, ev: 1 }, r: { freq: 0.4, ev: 1 } };
    expect(gradeAction(mix, "r").grade).toBe("correct");
    expect(gradeAction(mix, "c").grade).toBe("correct");
    // EV gap over 0.1bb: highest EV wins regardless of frequency.
    const far: HandStrategy = { x: { freq: 0.9, ev: 2.0 }, b: { freq: 0.1, ev: 2.15 } };
    expect(gradeAction(far, "b")).toMatchObject({ grade: "correct", byFreq: false });
    expect(gradeAction(far, "x").grade).toBe("inaccuracy");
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
