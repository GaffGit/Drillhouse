import type { HandStrategy } from "./solution";

export const GRADES = ["correct", "inaccuracy", "mistake", "blunder"] as const;
export type Grade = (typeof GRADES)[number];

/**
 * Grading (user's rules, 2026-10-06): the highest-EV action among those GTO plays at least
 * `blunderBelowFreq` (10%) is the correct move. An action GTO plays less often than that is a
 * blunder, whatever its EV (solver EVs of rarely played actions are noisy anyway). Any other action
 * is at best an inaccuracy, graded by how much EV it gives up.
 * Frequency tiebreak (user's rule): when played actions are close in EV (within `closeEvBb`) but far
 * apart in frequency (`freqGap`, e.g. 80% vs 10%), the frequent one is correct and the rare one is
 * an inaccuracy, even if its EV is marginally higher.
 */
export interface GradingConfig {
  /** Actions within this many bb of the best EV also count as best (storage rounding: 0.01bb). */
  evTieTolerance: number;
  /** Actions GTO plays less often than this are blunders and never the correct move. */
  blunderBelowFreq: number;
  /** EV window (bb) inside which a much more frequent action beats a slightly higher-EV one. */
  closeEvBb: number;
  /** Frequency lead (0-1) that makes an action "much more frequent". */
  freqGap: number;
  inaccuracyMaxLoss: number;
  mistakeMaxLoss: number;
}

export const DEFAULT_GRADING: GradingConfig = {
  evTieTolerance: 0.01,
  blunderBelowFreq: 0.095, // "under 10%" as displayed (whole percents)
  closeEvBb: 0.1,
  freqGap: 0.5,
  inaccuracyMaxLoss: 0.3,
  mistakeMaxLoss: 1.0,
};

export interface GradeResult {
  grade: Grade;
  /** bb lost vs the best action; never negative. */
  evLoss: number;
  /** The correct move (see the rules above) and its EV. */
  bestActionId: string;
  bestEv: number;
  /** True when the correct move won on frequency over a slightly higher-EV action. */
  byFreq: boolean;
  chosenFreq: number;
  /** GTO's most frequent action and its frequency (the "main play"). */
  mainActionId: string;
  mainFreq: number;
}

// Absorbs float noise so a loss of exactly a threshold lands on the lenient side.
const EPS = 1e-9;

/**
 * The correct move: the highest-EV action GTO plays at least `blunderBelowFreq` (all actions if
 * none does),
 * unless a played action within `closeEvBb` of it is played `freqGap` more often (`byFreq`).
 */
export function bestAction(
  strategy: HandStrategy, cfg: GradingConfig = DEFAULT_GRADING,
): { id: string; ev: number; freq: number; byFreq: boolean } {
  const all = Object.entries(strategy);
  const played = all.filter(([, r]) => r.freq >= cfg.blunderBelowFreq - EPS);
  const pool = played.length ? played : all;
  let top: [string, HandStrategy[string]] | undefined;
  for (const e of pool) if (!top || e[1].ev > top[1].ev) top = e;
  if (!top) throw new Error("Empty strategy");
  let freq: [string, HandStrategy[string]] | undefined;
  for (const e of pool) {
    if (top[1].ev - e[1].ev <= cfg.closeEvBb + EPS && (!freq || e[1].freq > freq[1].freq)) freq = e;
  }
  const byFreq = Boolean(freq && freq[0] !== top[0] && freq[1].freq - top[1].freq >= cfg.freqGap - EPS);
  const [id, r] = byFreq ? freq! : top;
  return { id, ev: r.ev, freq: r.freq, byFreq };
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
  const rarelyPlayed = chosen.freq < cfg.blunderBelowFreq - EPS && actionId !== best.id;
  // Rare play next to a much more frequent one of about the same EV (the frequency tiebreak).
  const outFrequented = best.freq - chosen.freq >= cfg.freqGap - EPS && best.ev - chosen.ev <= cfg.closeEvBb + EPS;
  const isBest = actionId === best.id
    || (!rarelyPlayed && !outFrequented && evLoss <= cfg.evTieTolerance + EPS);
  const grade: Grade = isBest ? "correct" : rarelyPlayed ? "blunder" : gradeFromLoss(evLoss, cfg);
  return {
    grade, evLoss, bestActionId: best.id, bestEv: best.ev, byFreq: best.byFreq, chosenFreq: chosen.freq,
    mainActionId: main.id, mainFreq: main.freq,
  };
}
