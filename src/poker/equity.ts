import { fullDeck, type Card } from "./cards";
import { ALL_COMBOS, comboCards } from "./combos";
import { evaluate } from "./evaluator";
import { ALL_HAND_CLASSES, combosOf, type HandClass } from "./handClass";
import { rangeWeights } from "./postflop";
import type { Rng } from "./rng";
import type { Solution } from "./solution";
import { STACK_BB, type ActionDef, type SpotDef, type SpotType } from "./tree";

/** One opponent holding and how likely it is (relative weight). */
export interface WeightedCombo {
  cards: [Card, Card];
  weight: number;
}

export interface EquityResult {
  win: number;
  tie: number;
  lose: number;
  /** win + tie / 2. */
  equity: number;
  /** True when every runout was enumerated; otherwise a Monte Carlo estimate. */
  exact: boolean;
  /** Runouts evaluated (Monte Carlo: samples). */
  samples: number;
  /** Opponent combos still possible after removing the known cards. */
  liveCombos: number;
}

export interface EquityOptions {
  rng: Rng;
  /** Enumerate exactly when live combos x runouts is at most this. */
  exactLimit?: number;
  /** Monte Carlo sample count otherwise. */
  samples?: number;
}

export const BOARD_SIZES = [0, 3, 4, 5] as const;

/** Every combo, equally likely. */
export function randomHandRange(): WeightedCombo[] {
  return ALL_COMBOS.map((c) => ({ cards: comboCards(c), weight: 1 }));
}

/** Expand hand-class weights (e.g. from a preflop solution) into combos. */
export function classRange(weights: Record<HandClass, number>): WeightedCombo[] {
  const out: WeightedCombo[] = [];
  for (const cls of ALL_HAND_CLASSES) {
    const w = weights[cls] ?? 0;
    if (w > 0) for (const cards of combosOf(cls)) out.push({ cards, weight: w });
  }
  return out;
}

function choose(n: number, k: number): number {
  let r = 1;
  for (let i = 0; i < k; i++) r = (r * (n - i)) / (i + 1);
  return Math.round(r);
}

/** Calls `fn` with each k-card subset of `cards` (reusing one buffer). */
function forEachSubset(cards: readonly Card[], k: number, fn: (picked: Card[]) => void) {
  const picked: Card[] = [];
  const rec = (start: number) => {
    if (picked.length === k) return fn(picked);
    for (let i = start; i <= cards.length - (k - picked.length); i++) {
      picked.push(cards[i]!);
      rec(i + 1);
      picked.pop();
    }
  };
  rec(0);
}

/**
 * Hero's equity against an opponent range, given 0, 3, 4 or 5 board cards. Opponent combos that
 * share a card with the hero or the board are removed. Returns null if the input is invalid or no
 * opponent combo is left.
 */
export function handEquity(
  hero: readonly Card[],
  board: readonly Card[],
  villain: readonly WeightedCombo[],
  { rng, exactLimit = 60_000, samples = 40_000 }: EquityOptions,
): EquityResult | null {
  const known = [...hero, ...board];
  if (hero.length !== 2 || !(BOARD_SIZES as readonly number[]).includes(board.length)) return null;
  if (new Set(known).size !== known.length) return null;

  const knownSet = new Set<Card>(known);
  const live = villain.filter((v) => v.weight > 0 && !knownSet.has(v.cards[0]) && !knownSet.has(v.cards[1]));
  if (!live.length) return null;

  const rest = fullDeck().filter((c) => !knownSet.has(c));
  const need = 5 - board.length;
  let win = 0;
  let tie = 0;
  let total = 0;

  const play = (runout: readonly Card[], v: WeightedCombo) => {
    const full = [...board, ...runout];
    const h = evaluate([...hero, ...full]).score;
    const o = evaluate([...v.cards, ...full]).score;
    if (h > o) win += v.weight;
    else if (h === o) tie += v.weight;
    total += v.weight;
  };

  const runoutsPerCombo = choose(rest.length - 2, need);
  const exact = live.length * runoutsPerCombo <= exactLimit;
  let count = 0;

  if (exact) {
    for (const v of live) {
      const deck = rest.filter((c) => c !== v.cards[0] && c !== v.cards[1]);
      forEachSubset(deck, need, (runout) => play(runout, v));
      count += runoutsPerCombo;
    }
  } else {
    // Sample a combo by weight, then a runout from what's left. Each sample counts once.
    const cumulative: number[] = [];
    let sum = 0;
    for (const v of live) cumulative.push((sum += v.weight));
    const deck = [...rest];
    for (let s = 0; s < samples; s++) {
      const x = rng() * sum;
      let lo = 0;
      let hi = live.length - 1;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (cumulative[mid]! > x) hi = mid;
        else lo = mid + 1;
      }
      const v = live[lo]!;
      // Partial Fisher-Yates over the shared deck, skipping the opponent's cards.
      const runout: Card[] = [];
      let end = deck.length;
      while (runout.length < need) {
        const i = Math.floor(rng() * end);
        const c = deck[i]!;
        deck[i] = deck[end - 1]!;
        deck[end - 1] = c;
        end--;
        if (c !== v.cards[0] && c !== v.cards[1]) runout.push(c);
      }
      play(runout, { cards: v.cards, weight: 1 });
    }
    count = samples;
  }

  return {
    win: win / total,
    tie: tie / total,
    lose: (total - win - tie) / total,
    equity: (win + tie / 2) / total,
    exact,
    samples: count,
    liveCombos: live.length,
  };
}

/** An opponent range taken from a preflop solution: who did what. */
export interface NamedRange {
  id: string;
  label: string;
  group: string;
  weights: Record<HandClass, number>;
}

const RANGE_GROUPS: Record<SpotType, string> = { rfi: "Opens", vs_open: "Facing an open", vs_3bet: "Facing a 3-bet" };

function rangeLabel(spot: SpotDef, action: ActionDef): string {
  const allIn = action.toBb === STACK_BB;
  switch (spot.type) {
    case "rfi":
      return `${spot.hero} opens`;
    case "vs_open":
      if (action.kind === "call") return `${spot.hero} calls ${spot.villain}'s open`;
      return `${spot.hero} ${allIn ? "jams" : "3-bets"} vs ${spot.villain}'s open`;
    case "vs_3bet":
      if (action.kind === "call") return `${spot.hero} calls ${spot.villain}'s 3-bet`;
      return `${spot.hero} ${allIn ? "jams" : "4-bets"} vs ${spot.villain}'s 3-bet`;
  }
}

/** Every non-fold preflop range (reach x frequency per class), grouped for a picker. */
export function preflopRanges(solutions: Iterable<Solution>): NamedRange[] {
  const out: NamedRange[] = [];
  for (const sol of solutions) {
    for (const action of sol.spot.actions) {
      if (action.kind === "fold") continue;
      out.push({
        id: `${sol.spot.id}:${action.id}`,
        label: rangeLabel(sol.spot, action),
        group: RANGE_GROUPS[sol.spot.type],
        weights: rangeWeights(sol, action.id),
      });
    }
  }
  const groupOrder = Object.values(RANGE_GROUPS);
  return out.sort((a, b) => groupOrder.indexOf(a.group) - groupOrder.indexOf(b.group) || a.label.localeCompare(b.label));
}
