import type { Card } from "./cards";
import { GRADES, type Grade } from "./grading";
import type { HandClass } from "./handClass";

/** One answered hand. Plain data so it can live in React state now and in SQLite later. */
export interface AnswerRecord {
  spotId: string;
  handClass: HandClass;
  cards: [Card, Card];
  actionId: string;
  bestActionId: string;
  grade: Grade;
  evLoss: number;
  /** Postflop only: board, line and action labels needed to show the decision later. */
  detail?: PostflopAnswerDetail;
  /** For display only (not stored): EV of your action and of the best action, bb. */
  evs?: { chosen: number; best: number };
}

export interface PostflopAnswerDetail {
  potType: string;
  flop: string;
  board: string[];
  /** Action path to the decision (solver tokens joined by "-"). */
  path: string;
  street: "flop" | "turn" | "river";
  /** Display labels of the action menu, by action id. */
  labels: Record<string, string>;
  /** e.g. "facing bet". */
  situation: string;
  heroPosition: string;
}

export interface SpotStats {
  spotId: string;
  hands: number;
  correct: number;
  evLoss: number;
}

export interface SessionSummary {
  hands: number;
  correct: number;
  /** 0..1; 0 when no hands. */
  accuracy: number;
  totalEvLoss: number;
  avgEvLoss: number;
  grades: Record<Grade, number>;
  /** Spots by total EV lost, worst first; ties broken by accuracy. */
  bySpot: SpotStats[];
  /** Every non-correct answer, biggest EV loss first. */
  mistakes: AnswerRecord[];
}

export function summarizeSession(answers: readonly AnswerRecord[]): SessionSummary {
  const grades = Object.fromEntries(GRADES.map((g) => [g, 0])) as Record<Grade, number>;
  const spots = new Map<string, SpotStats>();
  let correct = 0;
  let totalEvLoss = 0;

  for (const a of answers) {
    grades[a.grade]++;
    const isCorrect = a.grade === "correct";
    if (isCorrect) correct++;
    totalEvLoss += a.evLoss;
    const s = spots.get(a.spotId) ?? { spotId: a.spotId, hands: 0, correct: 0, evLoss: 0 };
    s.hands++;
    s.correct += isCorrect ? 1 : 0;
    s.evLoss += a.evLoss;
    spots.set(a.spotId, s);
  }

  const hands = answers.length;
  return {
    hands,
    correct,
    accuracy: hands ? correct / hands : 0,
    totalEvLoss,
    avgEvLoss: hands ? totalEvLoss / hands : 0,
    grades,
    bySpot: [...spots.values()].sort(
      (a, b) => b.evLoss - a.evLoss || a.correct / a.hands - b.correct / b.hands,
    ),
    mistakes: answers.filter((a) => a.grade !== "correct").sort((a, b) => b.evLoss - a.evLoss),
  };
}
