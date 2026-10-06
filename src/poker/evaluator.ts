import { rankIndex, rankOf, suitOf, type Card } from "./cards";

export const CATEGORIES = [
  "High card", "Pair", "Two pair", "Three of a kind", "Straight",
  "Flush", "Full house", "Four of a kind", "Straight flush",
] as const;
export type Category = (typeof CATEGORIES)[number];

export interface HandValue {
  /** Comparable: higher is better, equal means a split pot. */
  score: number;
  category: Category;
  /** Rank indices (0 = 2 … 12 = A) of the five cards that matter, most significant first. */
  ranks: number[];
}

const RANK_NAMES = ["Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Jack", "Queen", "King", "Ace"];
const PLURAL = ["Twos", "Threes", "Fours", "Fives", "Sixes", "Sevens", "Eights", "Nines", "Tens", "Jacks", "Queens", "Kings", "Aces"];

function value(cat: number, ranks: number[]): HandValue {
  // Category, then up to five ranks, each in a base-13 digit.
  let score = cat;
  for (let i = 0; i < 5; i++) score = score * 13 + (ranks[i] ?? 0);
  return { score, category: CATEGORIES[cat]!, ranks };
}

/** Highest straight in a rank bitmask (bit r = rank r present); the wheel counts 5-high. */
function straightHigh(mask: number): number {
  for (let hi = 12; hi >= 4; hi--) {
    const need = 0b11111 << (hi - 4);
    if ((mask & need) === need) return hi;
  }
  const wheel = (1 << 12) | 0b1111; // A,2,3,4,5
  return (mask & wheel) === wheel ? 3 : -1;
}

/** Best five-card hand from 5 to 7 cards. */
export function evaluate(cards: readonly Card[]): HandValue {
  if (cards.length < 5 || cards.length > 7) throw new Error(`Need 5-7 cards, got ${cards.length}`);
  if (new Set(cards).size !== cards.length) throw new Error(`Duplicate cards: ${cards.join(" ")}`);

  const counts = new Array<number>(13).fill(0);
  const bySuit = new Map<string, number[]>();
  let mask = 0;
  for (const c of cards) {
    const r = rankIndex(rankOf(c));
    counts[r]!++;
    mask |= 1 << r;
    const list = bySuit.get(suitOf(c)) ?? [];
    list.push(r);
    bySuit.set(suitOf(c), list);
  }

  const flushRanks = [...bySuit.values()].find((l) => l.length >= 5);
  if (flushRanks) {
    const sf = straightHigh(flushRanks.reduce((m, r) => m | (1 << r), 0));
    if (sf >= 0) return value(8, [sf]);
  }

  // Ranks grouped by multiplicity, high ranks first within each group.
  const desc = [...Array(13).keys()].reverse();
  const quads = desc.filter((r) => counts[r] === 4);
  const trips = desc.filter((r) => counts[r] === 3);
  const pairs = desc.filter((r) => counts[r] === 2);
  const kickers = (exclude: number[], n: number) => desc.filter((r) => counts[r]! > 0 && !exclude.includes(r)).slice(0, n);

  if (quads.length) return value(7, [quads[0]!, ...kickers([quads[0]!], 1)]);
  if (trips.length && (trips.length > 1 || pairs.length)) {
    // Second trips can play as the pair part of a full house.
    const pair = [trips[1] ?? -1, pairs[0] ?? -1].reduce((a, b) => Math.max(a, b));
    return value(6, [trips[0]!, pair]);
  }
  if (flushRanks) return value(5, flushRanks.sort((a, b) => b - a).slice(0, 5));
  const st = straightHigh(mask);
  if (st >= 0) return value(4, [st]);
  if (trips.length) return value(3, [trips[0]!, ...kickers([trips[0]!], 2)]);
  if (pairs.length >= 2) return value(2, [pairs[0]!, pairs[1]!, ...kickers([pairs[0]!, pairs[1]!], 1)]);
  if (pairs.length) return value(1, [pairs[0]!, ...kickers([pairs[0]!], 3)]);
  return value(0, kickers([], 5));
}

/** "Pair of Aces", "Flush, King high", "Full house, Sevens full of Twos". */
export function describeHand(v: HandValue): string {
  const [a, b] = v.ranks;
  switch (v.category) {
    case "High card": return `${RANK_NAMES[a!]} high`;
    case "Pair": return `Pair of ${PLURAL[a!]}`;
    case "Two pair": return `Two pair, ${PLURAL[a!]} and ${PLURAL[b!]}`;
    case "Three of a kind": return `Three ${PLURAL[a!]}`;
    case "Straight": return `Straight, ${RANK_NAMES[a!]} high`;
    case "Flush": return `Flush, ${RANK_NAMES[a!]} high`;
    case "Full house": return `Full house, ${PLURAL[a!]} full of ${PLURAL[b!]}`;
    case "Four of a kind": return `Four ${PLURAL[a!]}`;
    case "Straight flush": return a === 12 ? "Royal flush" : `Straight flush, ${RANK_NAMES[a!]} high`;
  }
}
