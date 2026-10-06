import { describe, expect, it } from "vitest";
import type { Grade } from "./grading";
import { classifyLeak, contextLabel, focusFor, hasMadeHand, moveOf, practiceSettings, summarizeLeaks } from "./leaks";
import { handWeights } from "./sampling";
import type { AnswerRecord, PostflopAnswerDetail } from "./session";
import type { HandStrategy } from "./solution";
import { validateSolution } from "./solution";
import { makeSolutionFile } from "./testFixtures";
import { ALL_HAND_CLASSES } from "./handClass";

/** Frequencies; the most frequent action is also given the highest EV (EV = frequency). */
const strat = (pairs: Record<string, number>): HandStrategy =>
  Object.fromEntries(Object.entries(pairs).map(([id, freq]) => [id, { freq, ev: freq }]));

const pre = (spotId: string, actionId: string, grade: Grade = "mistake"): AnswerRecord => ({
  spotId, handClass: "AJo", cards: ["Ah", "Jd"], actionId, bestActionId: "", grade, evLoss: 0.5,
});

const post = (actionId: string, cards: [string, string], board: string[], heroPosition = "BB"): AnswerRecord => {
  const detail: PostflopAnswerDetail = {
    potType: "srp_BTN_vs_BB", flop: board.slice(0, 3).join(""), board, path: "x", street: "flop",
    labels: {}, situation: "facing bet", heroPosition,
  };
  return { spotId: "pf|srp_BTN_vs_BB|BB|flop|facing bet", handClass: "", cards: cards as AnswerRecord["cards"],
    actionId, bestActionId: "", grade: "mistake", evLoss: 1, detail };
};

describe("moves and made hands", () => {
  it("maps actions to fold / passive / aggressive", () => {
    expect(["fold", "f"].map(moveOf)).toEqual(["fold", "fold"]);
    expect(["call", "c", "x"].map(moveOf)).toEqual(["passive", "passive", "passive"]);
    expect(["raise_7.5", "b36", "r108", "a1950"].map(moveOf)).toEqual(["aggressive", "aggressive", "aggressive", "aggressive"]);
  });

  it("only counts pairs that use a hole card", () => {
    expect(hasMadeHand(["Ah", "Kd"], ["As", "7h", "2c"])).toBe(true); // top pair
    expect(hasMadeHand(["9h", "9d"], ["As", "7h", "2c"])).toBe(true); // pocket pair
    expect(hasMadeHand(["Qh", "Jd"], ["As", "7h", "2c"])).toBe(false); // nothing
    expect(hasMadeHand(["Qh", "Jd"], ["7s", "7h", "2c"])).toBe(false); // board pair only
    expect(hasMadeHand(["Qh", "Jh"], ["Th", "9h", "2c", "8c"])).toBe(true); // straight
    expect(hasMadeHand(["Ah", "Kd"], [])).toBe(false);
  });
});

describe("classifyLeak", () => {
  const vsOpen = strat({ fold: 0, call: 0.8, raise_10: 0.2 });

  it("correct answers are never leaks", () => {
    expect(classifyLeak(pre("vs_open__BB_vs_BTN", "fold", "correct"), vsOpen)).toBeUndefined();
  });

  it("classifies preflop leaks by your move vs GTO's main move", () => {
    expect(classifyLeak(pre("vs_open__BB_vs_BTN", "fold"), vsOpen)).toEqual({ type: "overfold", context: "pre|vs_open" });
    expect(classifyLeak(pre("vs_open__BB_vs_BTN", "raise_10"), vsOpen)!.type).toBe("raise_not_call");
    expect(classifyLeak(pre("vs_open__BB_vs_BTN", "call"), strat({ fold: 0.9, call: 0.1, raise_10: 0 }))!.type).toBe("overcall");
    expect(classifyLeak(pre("vs_open__BB_vs_BTN", "call"), strat({ fold: 0, call: 0.1, raise_10: 0.9 }))!.type).toBe("too_passive");
    expect(classifyLeak(pre("rfi__UTG", "raise_2.5"), strat({ fold: 1, "raise_2.5": 0 }))).toEqual({ type: "too_loose_raise", context: "pre|rfi" });
  });

  it("splits postflop aggression and passivity by hand strength", () => {
    const checkMain = strat({ x: 0.9, b36: 0.1 });
    const betMain = strat({ x: 0.1, b36: 0.9 });
    const board = ["As", "7h", "2c"];
    expect(classifyLeak(post("b36", ["Qh", "Jd"], board), checkMain)!.type).toBe("overbluff");
    expect(classifyLeak(post("b36", ["7d", "6d"], board), checkMain)!.type).toBe("thin_value");
    expect(classifyLeak(post("x", ["Ah", "Kd"], board), betMain)!.type).toBe("missed_value");
    expect(classifyLeak(post("x", ["Qh", "Jd"], board), betMain)!.type).toBe("missed_bluff");
    expect(classifyLeak(post("f", ["Qh", "Jd"], board), strat({ f: 0.2, c: 0.8 }))!.type).toBe("overfold");
    expect(classifyLeak(post("b83", ["Ah", "Kd"], board), strat({ x: 0, b36: 0.9, b83: 0.1 }))!.type).toBe("sizing");
    expect(classifyLeak(post("x", ["Ah", "Kd"], board), betMain)!.context).toBe("post|flop|caller");
    expect(classifyLeak(post("x", ["Ah", "Kd"], board, "BTN"), betMain)!.context).toBe("post|flop|raiser");
  });
});

describe("summarizeLeaks", () => {
  it("groups by leak and situation with rates, EV and where it happened", () => {
    const vsOpen = strat({ fold: 0, call: 0.8, raise_10: 0.2 });
    const answers = [
      { ...pre("vs_open__BB_vs_BTN", "fold"), strategy: vsOpen },
      { ...pre("vs_open__BB_vs_CO", "fold"), strategy: vsOpen },
      { ...pre("vs_open__BB_vs_CO", "call", "correct"), strategy: vsOpen },
      { ...pre("rfi__UTG", "raise_2.5"), evLoss: 2, strategy: strat({ fold: 1, "raise_2.5": 0 }) },
    ];
    const leaks = summarizeLeaks(answers);
    expect(leaks.map((l) => l.key)).toEqual(["too_loose_raise|pre|rfi", "overfold|pre|vs_open"]);
    expect(leaks[1]).toMatchObject({ count: 2, decisions: 3, evLoss: 1, positions: ["BB"] });
    expect(contextLabel("pre|vs_3bet")).toBe("Preflop · vs 3-bet");
    expect(contextLabel("post|turn|caller")).toBe("Postflop · turn · as caller");
  });
});

describe("practice focus", () => {
  it("builds practice settings for preflop and postflop leaks", () => {
    expect(practiceSettings({ type: "overfold", context: "pre|vs_3bet", positions: ["CO", "BTN"], potTypes: [] }))
      .toMatchObject({ game: "preflop", spotTypes: ["vs_3bet"], positions: ["CO", "BTN"], focus: "continue", mode: "weighted" });
    expect(practiceSettings({ type: "overbluff", context: "post|river|caller", positions: ["BB"], potTypes: ["srp_CO_vs_BB"] }))
      .toMatchObject({ game: "postflop", potTypes: ["srp_CO_vs_BB"], heroSide: "caller" });
  });

  it("maps leaks to the hands worth practising", () => {
    expect(focusFor("overfold")).toBe("continue");
    expect(focusFor("overcall")).toBe("fold");
    expect(focusFor("sizing")).toBeUndefined();
  });

  it("deals far more of the focus hands", () => {
    // AA always raises, everything else folds.
    const sol = validateSolution(makeSolutionFile("rfi__BTN", (cls) =>
      cls === "AA" ? { fold: [0, 0], "raise_2.5": [1, 1] } : { fold: [1, 0], "raise_2.5": [0, -1] }));
    const share = (w: number[]) => w[ALL_HAND_CLASSES.indexOf("AA")]! / w.reduce((a, b) => a + b, 0);
    const plain = share(handWeights(sol, "uniform"));
    const focused = share(handWeights(sol, "uniform", "continue"));
    expect(focused).toBeGreaterThan(plain * 5);
    expect(share(handWeights(sol, "uniform", "fold"))).toBeLessThan(plain);
  });
});
