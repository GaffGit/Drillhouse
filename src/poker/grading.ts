import type { HandStrategy } from "./solution";

export const GRADES = ["correct", "inaccuracy", "mistake", "blunder"] as const;
export type Grade = (typeof GRADES)[number];

/**
 * Grading (user's rules, 2026-10-06): the highest-EV action that GTO actually plays is the correct
 * move. An action GTO never plays (shown as 0%) is never correct, even if its EV looks as good
 * (solver EVs of unplayed actions are noisy). Any other action is at best an inaccuracy, graded by
 * how much EV it gives up. Beyond "played at all", GTO frequency does not decide it.
 */
export interface GradingConfig {
  /** Actions within this many bb of the best EV also count as best (storage rounding: 0.01bb). */
  evTieTolerance: number;
  /** Actions below this frequency count as "GTO never plays this" (displayed as 0%). */
  minPlayedFreq: number;
  inaccuracyMaxLoss: number;
  mistakeMaxLoss: number;
}

export const DEFAULT_GRADING: GradingConfig = {
  evTieTolerance: 0.01,
  minPlayedFreq: 0.005,
  inaccuracyMaxLoss: 0.3,
  mistakeMaxLoss: 1.0,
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

/** Highest-EV action among those GTO plays (all actions if none reaches `minPlayedFreq`). */
export function bestAction(strategy: HandStrategy, cfg: GradingConfig = DEFAULT_GRADING): { id: string; ev: number } {
  const all = Object.entries(strategy);
  const played = all.filter(([, r]) => r.freq >= cfg.minPlayedFreq);
  let best: { id: string; ev: number } | undefined;
  for (const [id, r] of played.length ? played : all) {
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

/** Grade of a non-best action from the EV it gives up (never "correct"). */
export function gradeFromLoss(evLoss: number, cfg: GradingConfig = DEFAULT_GRADING): Grade {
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
  const best = bestAction(strategy, cfg);
  const main = mainAction(strategy);
  const evLoss = Math.max(0, best.ev - chosen.ev);
  const neverPlayed = chosen.freq < cfg.minPlayedFreq && actionId !== best.id;
  const grade: Grade = !neverPlayed && evLoss <= cfg.evTieTolerance + EPS ? "correct" : gradeFromLoss(evLoss, cfg);
  return {
    grade, evLoss, bestActionId: best.id, bestEv: best.ev, chosenFreq: chosen.freq,
    mainActionId: main.id, mainFreq: main.freq,
  };
}
