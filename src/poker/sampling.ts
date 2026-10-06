import { ALL_HAND_CLASSES, comboCount, dealCombo, type HandClass } from "./handClass";
import type { Card } from "./cards";
import type { HandStrategy, Solution } from "./solution";
import { randInt, type Rng } from "./rng";

export type SamplingMode = "weighted" | "uniform";

/** Second action taken at least this often => the hand is "mixed" and worth drilling. */
const MIXED_FREQ = 0.05;
/** Top-two EV gap (bb) under which a hand counts as close. */
const CLOSE_EV_GAP = 0.3;
/** Floor so clear-cut hands still show up occasionally. */
const MIN_WEIGHT = 0.03;

/**
 * 1 for mixed or close decisions, decaying with the EV gap for clear-cut ones
 * (gap 0.6bb -> 0.25, gap 1.2bb -> 0.0625).
 */
export function closenessWeight(strategy: HandStrategy): number {
  const results = Object.values(strategy);
  const freqs = results.map((r) => r.freq).sort((a, b) => b - a);
  if ((freqs[1] ?? 0) >= MIXED_FREQ) return 1;
  const evs = results.map((r) => r.ev).sort((a, b) => b - a);
  const gap = (evs[0] ?? 0) - (evs[1] ?? 0);
  if (gap <= CLOSE_EV_GAP) return 1;
  return Math.max(MIN_WEIGHT, (CLOSE_EV_GAP / gap) ** 2);
}

/** Pick an index with probability proportional to its weight. */
export function pickWeighted(weights: readonly number[], rng: Rng): number {
  const total = weights.reduce((a, b) => a + b, 0);
  if (!(total > 0)) throw new Error("No positive weights to pick from");
  let r = rng() * total;
  for (let i = 0; i < weights.length; i++) {
    r -= weights[i]!;
    if (r < 0) return i;
  }
  // Float rounding can leave r at ~0; return the last positive weight.
  for (let i = weights.length - 1; i >= 0; i--) if (weights[i]! > 0) return i;
  throw new Error("unreachable");
}

/**
 * Practice focus: deal more of the hands where a leak shows up. "continue" = hands GTO calls or
 * raises (for overfolding), "fold" = hands GTO folds (for calling/raising too wide), "raise" /
 * "call" = hands GTO raises / calls.
 */
export const FOCUSES = ["continue", "fold", "raise", "call"] as const;
export type Focus = (typeof FOCUSES)[number];

/** Share of a hand's strategy that matches the focus. */
export function focusShare(strategy: HandStrategy, focus: Focus): number {
  let share = 0;
  for (const [id, r] of Object.entries(strategy)) {
    const kind = id === "fold" ? "fold" : id === "call" ? "call" : "raise";
    if (focus === "continue" ? kind !== "fold" : kind === focus) share += r.freq;
  }
  return share;
}

/** Floor so a focused session still sees some other hands (and never runs dry). */
const FOCUS_FLOOR = 0.1;

/** Sampling weight of every hand class: range reach x combos x (closeness if weighted) x focus. */
export function handWeights(solution: Solution, mode: SamplingMode, focus?: Focus): number[] {
  return ALL_HAND_CLASSES.map((cls) => {
    const base = (solution.range[cls] ?? 0) * comboCount(cls);
    if (base === 0) return 0;
    const strat = solution.hands[cls]!;
    const close = mode === "weighted" ? closenessWeight(strat) : 1;
    const f = focus ? FOCUS_FLOOR + focusShare(strat, focus) : 1;
    return base * close * f;
  });
}

export function sampleHandClass(solution: Solution, mode: SamplingMode, rng: Rng, focus?: Focus): HandClass {
  return ALL_HAND_CLASSES[pickWeighted(handWeights(solution, mode, focus), rng)]!;
}

export interface DealtSpot {
  spotId: string;
  handClass: HandClass;
  cards: [Card, Card];
}

/** Uniform spot, then a weighted hand class, then concrete cards for it. */
export function dealSpot(solutions: readonly Solution[], mode: SamplingMode, rng: Rng, focus?: Focus): DealtSpot {
  if (!solutions.length) throw new Error("No spots enabled");
  const solution = solutions[randInt(solutions.length, rng)]!;
  const handClass = sampleHandClass(solution, mode, rng, focus);
  return { spotId: solution.spot.id, handClass, cards: dealCombo(handClass, rng) };
}
