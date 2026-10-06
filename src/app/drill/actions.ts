"use server";

import { redirect } from "next/navigation";
import type { Card } from "@/poker/cards";
import { matchingSpots, settingsFromParams, settingsToParams, spotMatches } from "@/poker/drillSettings";
import { gradeAction, type GradeResult } from "@/poker/grading";
import { isHandClass, type HandClass } from "@/poker/handClass";
import { defaultRng } from "@/poker/rng";
import { dealSpot } from "@/poker/sampling";
import { spotChart, type ChartCell, type HandStrategy } from "@/poker/solution";
import type { SpotDef } from "@/poker/tree";
import { getDb } from "@/db/db";
import {
  countAnswers, createSession, getAnswers, getSession, recentMistakes, recordAnswer, type QueuedHand,
} from "@/db/repo";
import { getSolution, getSolutions } from "@/solutions/load";
import { getPostflopDb, listFlops } from "@/solutions/postflopStore";

export interface DealtHand {
  spot: SpotDef;
  handClass: HandClass;
  cards: [Card, Card];
  placeholder: boolean;
}

export interface AnswerResult extends GradeResult {
  actionId: string;
  strategy: HandStrategy;
  /** Whole-spot strategy by hand class, for the 13x13 chart shown after answering. */
  chart: Record<HandClass, ChartCell>;
  /** Answers recorded in this session so far, including this one. */
  answered: number;
}

/** Settings string stored for replay sessions (their hands come from the queue). */
const REVIEW_SETTINGS = "review";

/** Create a session from a settings query string and go to it. */
export async function startSession(settingsQuery: string): Promise<void> {
  const settings = settingsFromParams(new URLSearchParams(settingsQuery));
  if (settings.game === "postflop" || settings.game === "full") {
    if (!settings.potTypes.some((p) => { const db = getPostflopDb(p); return db && listFlops(db).length > 0; })) {
      throw new Error("No postflop solutions imported for these pot types yet");
    }
  } else if (!matchingSpots(settings).length) throw new Error("No spots match these settings");
  const id = createSession(getDb(), settingsToParams(settings).toString(), settings.handCount);
  redirect(`/drill/${id}`);
}

/**
 * Start a session that re-deals earlier preflop mistakes: one session's, or the most recent
 * overall. Postflop decisions depend on the whole hand before them, so they are not replayed.
 */
export async function startReview(source: number | "recent"): Promise<void> {
  const db = getDb();
  const mistakes = (
    source === "recent"
      ? recentMistakes(db, 50).reverse()
      : getAnswers(db, source).filter((a) => a.grade !== "correct")
  ).filter((a) => !a.detail).slice(-20);
  if (!mistakes.length) throw new Error("No mistakes to review");
  const queue: QueuedHand[] = mistakes.map((m) => ({ spotId: m.spotId, handClass: m.handClass, cards: m.cards }));
  const id = createSession(db, REVIEW_SETTINGS, queue.length, queue);
  redirect(`/drill/${id}`);
}

/**
 * Deal the session's next hand: the next queued hand for replays, otherwise a random spot
 * matching the session settings. The solution stays on the server until the user answers.
 */
export async function dealHand(sessionId: number): Promise<DealtHand> {
  const db = getDb();
  const session = getSession(db, sessionId);
  if (!session) throw new Error(`No session ${sessionId}`);
  const answered = countAnswers(db, sessionId);
  if (answered >= session.handCount) throw new Error("Session is complete");

  if (session.reviewQueue) {
    const q = session.reviewQueue[answered]!;
    const sol = getSolution(q.spotId);
    return { spot: sol.spot, handClass: q.handClass, cards: q.cards, placeholder: sol.meta.placeholder };
  }

  const settings = settingsFromParams(new URLSearchParams(session.settings));
  const solutions = [...getSolutions().values()].filter((s) => spotMatches(s.spot, settings));
  if (!solutions.length) throw new Error("No spots match these settings");
  const dealt = dealSpot(solutions, settings.mode, defaultRng, settings.focus);
  const sol = getSolution(dealt.spotId);
  return { spot: sol.spot, handClass: dealt.handClass, cards: dealt.cards, placeholder: sol.meta.placeholder };
}

export async function submitAnswer(
  sessionId: number,
  hand: { spotId: string; handClass: string; cards: [Card, Card] },
  actionId: string,
): Promise<AnswerResult> {
  if (!isHandClass(hand.handClass)) throw new Error(`Invalid hand class "${hand.handClass}"`);
  const sol = getSolution(hand.spotId);
  const strategy = sol.hands[hand.handClass]!;
  const graded = gradeAction(strategy, actionId);
  const answered = recordAnswer(getDb(), sessionId, {
    spotId: hand.spotId,
    handClass: hand.handClass,
    cards: hand.cards,
    actionId,
    bestActionId: graded.bestActionId,
    grade: graded.grade,
    evLoss: graded.evLoss,
  }, strategy);
  return { actionId, strategy, answered, chart: spotChart(sol), ...graded };
}
