import { describe, expect, it } from "vitest";
import type { Grade } from "./grading";
import { groupHands, summarizeSession, type AnswerRecord } from "./session";

const rec = (spotId: string, grade: Grade, evLoss: number, handClass = "AKo"): AnswerRecord => ({
  spotId, handClass, cards: ["Ah", "Kd"], actionId: "call", bestActionId: "raise_7.5", grade, evLoss,
});

describe("summarizeSession", () => {
  it("handles an empty session", () => {
    const s = summarizeSession([]);
    expect(s).toMatchObject({ hands: 0, correct: 0, accuracy: 0, totalEvLoss: 0, avgEvLoss: 0 });
    expect(s.grades).toEqual({ correct: 0, inaccuracy: 0, mistake: 0, blunder: 0 });
    expect(s.bySpot).toEqual([]);
    expect(s.mistakes).toEqual([]);
  });

  it("totals accuracy, EV loss and grades", () => {
    const s = summarizeSession([
      rec("a", "correct", 0),
      rec("a", "correct", 0.02),
      rec("b", "inaccuracy", 0.2),
      rec("b", "blunder", 1.5),
    ]);
    expect(s.hands).toBe(4);
    expect(s.correct).toBe(2);
    expect(s.accuracy).toBe(0.5);
    expect(s.totalEvLoss).toBeCloseTo(1.72);
    expect(s.avgEvLoss).toBeCloseTo(0.43);
    expect(s.grades).toEqual({ correct: 2, inaccuracy: 1, mistake: 0, blunder: 1 });
  });

  it("ranks spots by EV lost, then by accuracy", () => {
    const s = summarizeSession([
      rec("small", "inaccuracy", 0.1),
      rec("big", "blunder", 2),
      rec("zeroGood", "correct", 0),
      rec("zeroBad", "correct", 0),
      rec("zeroBad", "inaccuracy", 0),
    ]);
    expect(s.bySpot.map((x) => x.spotId)).toEqual(["big", "small", "zeroBad", "zeroGood"]);
    expect(s.bySpot[0]).toEqual({ spotId: "big", hands: 1, correct: 0, evLoss: 2 });
  });

  it("lists non-correct answers, worst first", () => {
    const s = summarizeSession([
      rec("a", "mistake", 0.5, "KQs"),
      rec("a", "correct", 0, "AA"),
      rec("b", "blunder", 3, "72o"),
      rec("c", "inaccuracy", 0.1, "T9s"),
    ]);
    expect(s.mistakes.map((m) => m.handClass)).toEqual(["72o", "KQs", "T9s"]);
  });
});

describe("groupHands", () => {
  const a = (cards: string, handNo?: number): AnswerRecord => ({
    spotId: "x", handClass: "", cards: [cards.slice(0, 2), cards.slice(2)] as AnswerRecord["cards"],
    actionId: "call", bestActionId: "call", grade: "correct", evLoss: 0, ...(handNo !== undefined ? { handNo } : {}),
  });

  it("groups by hand number", () => {
    const g = groupHands([a("AhKd", 1), a("AhKd", 1), a("AhKd", 2), a("7c7d", 3)]);
    expect(g.map((h) => [h.key, h.decisions.length])).toEqual([["h1", 2], ["h2", 1], ["h3", 1]]);
  });

  it("falls back to consecutive same cards for old answers", () => {
    const g = groupHands([a("AhKd"), a("AhKd"), a("7c7d"), a("AhKd")]);
    expect(g.map((h) => h.decisions.length)).toEqual([2, 1, 1]);
  });
});
