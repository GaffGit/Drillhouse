import type { HandStrategy } from "./solution";

export const GRADES = ["correct", "inaccuracy", "mistake", "blunder"] as const;
export type Grade = (typeof GRADES)[number];

export interface GradingConfig {
  /** Max EV loss (bb) still graded correct. */
  correctMaxLoss: number;
  inaccuracyMaxLoss: number;
  mistakeMaxLoss: number;
  /** An action GTO takes at least this often is always correct (mixed strategies). */
  mixedFreqThreshold: number;
}

export const DEFAULT_GRADING: GradingConfig = {
  correctMaxLoss: 0.05,
  inaccuracyMaxLoss: 0.3,
  mistakeMaxLoss: 1.0,
  mixedFreqThreshold: 0.05,
};

export interface GradeResult {
  grade: Grade;
  /** bb lost vs the best action; never negative. */
  evLoss: number;
  bestActionId: string;
  bestEv: number;
  chosenFreq: number;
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
  const evLoss = Math.max(0, best.ev - chosen.ev);
  const grade = chosen.freq >= cfg.mixedFreqThreshold - EPS ? "correct" : gradeFromLoss(evLoss, cfg);
  return { grade, evLoss, bestActionId: best.id, bestEv: best.ev, chosenFreq: chosen.freq };
}
