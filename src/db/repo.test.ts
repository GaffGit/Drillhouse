import { beforeEach, describe, expect, it } from "vitest";
import type { DatabaseSync } from "node:sqlite";
import type { Grade } from "@/poker/grading";
import type { AnswerRecord } from "@/poker/session";
import { migrate, openDb } from "./db";
import {
  allAnswers, completeHand, countAnswers, createSession, getAnswers, getSession, listSessions, recentMistakes, recordAnswer,
} from "./repo";

const strat = { fold: { freq: 0, ev: 0 }, "raise_2.5": { freq: 1, ev: 1.2 } };

const rec = (grade: Grade, evLoss: number, handClass = "AKo"): AnswerRecord => ({
  spotId: "rfi__BTN", handClass, cards: ["Ah", "Kd"], actionId: "fold",
  bestActionId: "raise_2.5", grade, evLoss,
});

let db: DatabaseSync;
beforeEach(() => {
  db = openDb(":memory:");
});

describe("db", () => {
  it("migrations are idempotent", () => {
    migrate(db);
    migrate(db);
    expect((db.prepare("PRAGMA user_version").get() as { user_version: number }).user_version).toBe(3);
  });

  it("creates and reads a session", () => {
    const id = createSession(db, "pos=BTN&n=10", 10);
    const s = getSession(db, id)!;
    expect(s).toMatchObject({ id, settings: "pos=BTN&n=10", handCount: 10, endedAt: null, reviewQueue: null });
    expect(new Date(s.startedAt).getTime()).not.toBeNaN();
    expect(getSession(db, 999)).toBeUndefined();
  });

  it("stores answers round-trip including cards and strategy", () => {
    const id = createSession(db, "", 10);
    expect(recordAnswer(db, id, rec("blunder", 1.2), strat)).toBe(1);
    const [a] = getAnswers(db, id);
    expect(a).toMatchObject({ ...rec("blunder", 1.2), sessionId: id, strategy: strat });
    expect(a!.cards).toEqual(["Ah", "Kd"]);
  });

  it("closes the session on its last hand and refuses extra answers", () => {
    const id = createSession(db, "", 2);
    recordAnswer(db, id, rec("correct", 0), strat);
    expect(getSession(db, id)!.endedAt).toBeNull();
    expect(recordAnswer(db, id, rec("correct", 0), strat)).toBe(2);
    expect(getSession(db, id)!.endedAt).not.toBeNull();
    expect(() => recordAnswer(db, id, rec("correct", 0), strat)).toThrow(/already complete/);
    expect(countAnswers(db, id)).toBe(2);
  });

  it("refuses answers for unknown sessions", () => {
    expect(() => recordAnswer(db, 42, rec("correct", 0), strat)).toThrow(/No session/);
  });

  it("stores a review queue that must match the hand count", () => {
    const queue = [{ spotId: "rfi__BTN", handClass: "AKo", cards: ["Ah", "Kd"] as ["Ah", "Kd"] }];
    const id = createSession(db, "review", 1, queue);
    expect(getSession(db, id)!.reviewQueue).toEqual(queue);
    expect(() => createSession(db, "review", 2, queue)).toThrow();
  });

  it("lists sessions newest first with aggregates, skipping empty ones", () => {
    const a = createSession(db, "a", 10);
    recordAnswer(db, a, rec("correct", 0), strat);
    recordAnswer(db, a, rec("mistake", 0.5), strat);
    createSession(db, "empty", 10);
    const b = createSession(db, "b", 10);
    recordAnswer(db, b, rec("blunder", 2), strat);

    const list = listSessions(db);
    expect(list.map((s) => s.id)).toEqual([b, a]);
    expect(list[1]).toMatchObject({ answered: 2, correct: 1, evLoss: 0.5 });
  });

  it("all answers and recent mistakes span sessions", () => {
    const a = createSession(db, "a", 10);
    const b = createSession(db, "b", 10);
    recordAnswer(db, a, rec("mistake", 0.5, "KQs"), strat);
    recordAnswer(db, b, rec("correct", 0, "AA"), strat);
    recordAnswer(db, b, rec("blunder", 2, "72o"), strat);
    expect(allAnswers(db).map((x) => x.handClass)).toEqual(["KQs", "AA", "72o"]);
    expect(recentMistakes(db).map((x) => x.handClass)).toEqual(["72o", "KQs"]);
    expect(recentMistakes(db, 1)).toHaveLength(1);
  });

  it("postflop sessions count hands, not answers, and keep answer detail", () => {
    const id = createSession(db, "game=postflop", 2);
    const detail = {
      potType: "srp_BTN_vs_BB", flop: "As7h4d", board: ["As", "7h", "4d"], path: "x", street: "flop" as const,
      labels: { x: "Check", b36: "Bet 1.8 (33%)" }, situation: "after check", heroPosition: "BTN",
    };
    for (let i = 0; i < 3; i++) recordAnswer(db, id, { ...rec("mistake", 0.4), detail }, strat, { perHand: false });
    expect(getSession(db, id)!.endedAt).toBeNull();
    expect(completeHand(db, id)).toEqual({ handsDone: 1, done: false });
    expect(completeHand(db, id)).toEqual({ handsDone: 2, done: true });
    expect(getSession(db, id)!.endedAt).not.toBeNull();
    expect(() => recordAnswer(db, id, rec("correct", 0), strat, { perHand: false })).toThrow(/complete/);
    expect(getAnswers(db, id)[0]!.detail).toEqual(detail);
    expect(getAnswers(db, id)).toHaveLength(3);
  });

  it("stores hand numbers: explicit for multi-decision hands, answer number for preflop", () => {
    const pre = createSession(db, "pre", 10);
    recordAnswer(db, pre, rec("correct", 0), strat);
    recordAnswer(db, pre, rec("correct", 0), strat);
    expect(getAnswers(db, pre).map((a) => a.handNo)).toEqual([1, 2]);
    const full = createSession(db, "game=full", 5);
    recordAnswer(db, full, { ...rec("correct", 0), handNo: 1 }, strat, { perHand: false });
    recordAnswer(db, full, { ...rec("mistake", 0.4), handNo: 1 }, strat, { perHand: false });
    recordAnswer(db, full, { ...rec("correct", 0) }, strat, { perHand: false });
    expect(getAnswers(db, full).map((a) => a.handNo)).toEqual([1, 1, undefined]);
  });

  it("deleting a session cascades to its answers", () => {
    const a = createSession(db, "a", 10);
    recordAnswer(db, a, rec("correct", 0), strat);
    db.prepare("DELETE FROM sessions WHERE id = ?").run(a);
    expect(allAnswers(db)).toEqual([]);
  });
});
