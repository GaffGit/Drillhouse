import type { HandStrategy } from "./solution";

export const GRADES = ["correct", "inaccuracy", "mistake", "blunder"] as const;
export type Grade = (typeof GRADES)[number];

export interface GradingConfig {
  /** Max EV loss (bb) still graded correct. */
  correctMaxLoss: number;
  inaccuracyMaxLoss: number;
  mistakeMaxLoss: number;
  /**
   * GTO's most frequent action is always correct; another action is correct only if GTO takes
   * it at least this often. Rarer actions are at best an inaccuracy, even when their EV is close.
   */
  mixedFreqThreshold: number;
}

export const DEFAULT_GRADING: GradingConfig = {
  correctMaxLoss: 0.05,
  inaccuracyMaxLoss: 0.3,
  mistakeMaxLoss: 1.0,
  mixedFreqThreshold: 0.15,
};

export interface GradeResult {
  grade: Grade;
  /** bb lost vs the best action; never negative. */
  evLoss: number;
  bestActionId: string;
  bestEv: number;
  chosenFreq: number;
  /** GTO's most frequent action and its frequency (the "main play"). */
  mainActionId: string;
  mainFreq: number;
}

// Absorbs float noise so a loss of exactly a threshold lands on the lenient side.
const EPS = 1e-9;

export function bestAction(strategy: HandStrategy): { id: string; ev: number } {
  let best: { id: string; ev: number } | undefined;
  for (const [id, r] of Object.entries(strategy)) {
    if (!best || r.ev > best.ev) best = { id, ev: r.ev };
  }
  if (!best) throw new Error("Empty strategy");
  return best;
}

/** The action GTO takes most often (first one on ties). */
export function mainAction(strategy: HandStrategy): { id: string; freq: number } {
  let main: { id: string; freq: number } | undefined;
  for (const [id, r] of Object.entries(strategy)) {
    if (!main || r.freq > main.freq + EPS) main = { id, freq: r.freq };
  }
  if (!main) throw new Error("Empty strategy");
  return main;
}

export function gradeFromLoss(evLoss: number, cfg: GradingConfig = DEFAULT_GRADING): Grade {
  if (evLoss <= cfg.correctMaxLoss + EPS) return "correct";
  if (evLoss <= cfg.inaccuracyMaxLoss + EPS) return "inaccuracy";
  if (evLoss <= cfg.mistakeMaxLoss + EPS) return "mistake";
  return "blunder";
}

export function gradeAction(
  strategy: HandStrategy,
  actionId: string,
  cfg: GradingConfig = DEFAULT_GRADING,
): GradeResult {
  const chosen = strategy[actionId];
  if (!chosen) throw new Error(`Action "${actionId}" not in strategy`);
  const best = bestAction(strategy);
  const main = mainAction(strategy);
  const evLoss = Math.max(0, best.ev - chosen.ev);
  let grade: Grade;
  if (actionId === main.id || chosen.freq >= main.freq - EPS || chosen.freq >= cfg.mixedFreqThreshold - EPS) {
    grade = "correct";
  } else {
    // Rarely played: never "correct", even when the EV is (nearly) the same.
    const byLoss = gradeFromLoss(evLoss, cfg);
    grade = byLoss === "correct" ? "inaccuracy" : byLoss;
  }
  return {
    grade, evLoss, bestActionId: best.id, bestEv: best.ev, chosenFreq: chosen.freq,
    mainActionId: main.id, mainFreq: main.freq,
  };
}
