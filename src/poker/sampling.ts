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

/** Sampling weight of every hand class: range reach x combos x (closeness if weighted). */
export function handWeights(solution: Solution, mode: SamplingMode): number[] {
  return ALL_HAND_CLASSES.map((cls) => {
    const base = (solution.range[cls] ?? 0) * comboCount(cls);
    if (base === 0) return 0;
    return mode === "weighted" ? base * closenessWeight(solution.hands[cls]!) : base;
  });
}

export function sampleHandClass(solution: Solution, mode: SamplingMode, rng: Rng): HandClass {
  return ALL_HAND_CLASSES[pickWeighted(handWeights(solution, mode), rng)]!;
}

export interface DealtSpot {
  spotId: string;
  handClass: HandClass;
  cards: [Card, Card];
}

/** Uniform spot, then a weighted hand class, then concrete cards for it. */
export function dealSpot(solutions: readonly Solution[], mode: SamplingMode, rng: Rng): DealtSpot {
  if (!solutions.length) throw new Error("No spots enabled");
  const solution = solutions[randInt(solutions.length, rng)]!;
  const handClass = sampleHandClass(solution, mode, rng);
  return { spotId: solution.spot.id, handClass, cards: dealCombo(handClass, rng) };
}
