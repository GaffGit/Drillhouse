import { RANKS, SUITS, rankIndex, rankOf, suitOf, type Card, type Rank } from "./cards";
import { randInt, type Rng } from "./rng";

/** One of the 169 preflop hand classes: "AA", "AKs", "AKo", ... High rank always first. */
export type HandClass = string;

const DESC_RANKS = [...RANKS].reverse();

/**
 * All 169 classes in the usual 13x13 grid order (row by row, A..2):
 * diagonal = pairs, above diagonal = suited, below = offsuit.
 */
export const ALL_HAND_CLASSES: readonly HandClass[] = (() => {
  const out: HandClass[] = [];
  DESC_RANKS.forEach((r1, i) => {
    DESC_RANKS.forEach((r2, j) => {
      if (i === j) out.push(r1 + r2);
      else if (i < j) out.push(r1 + r2 + "s");
      else out.push(r2 + r1 + "o");
    });
  });
  return out;
})();

const CLASS_SET = new Set(ALL_HAND_CLASSES);

export function isHandClass(s: string): s is HandClass {
  return CLASS_SET.has(s);
}

export function handClassOf(a: Card, b: Card): HandClass {
  if (a === b) throw new Error(`Duplicate card: ${a}`);
  const [hi, lo] = rankIndex(rankOf(a)) >= rankIndex(rankOf(b)) ? [a, b] : [b, a];
  const r1 = rankOf(hi);
  const r2 = rankOf(lo);
  if (r1 === r2) return r1 + r2;
  return r1 + r2 + (suitOf(hi) === suitOf(lo) ? "s" : "o");
}

export type HandKind = "pair" | "suited" | "offsuit";

export function handKind(cls: HandClass): HandKind {
  if (cls.length === 2) return "pair";
  return cls[2] === "s" ? "suited" : "offsuit";
}

/** 6 for pairs, 4 for suited, 12 for offsuit. */
export function comboCount(cls: HandClass): number {
  return { pair: 6, suited: 4, offsuit: 12 }[handKind(cls)];
}

/** Every concrete two-card combo belonging to a class. */
export function combosOf(cls: HandClass): [Card, Card][] {
  if (!isHandClass(cls)) throw new Error(`Invalid hand class: "${cls}"`);
  const r1 = cls[0] as Rank;
  const r2 = cls[1] as Rank;
  const kind = handKind(cls);
  const out: [Card, Card][] = [];
  for (let i = 0; i < SUITS.length; i++) {
    for (let j = 0; j < SUITS.length; j++) {
      const s1 = SUITS[i]!;
      const s2 = SUITS[j]!;
      if (kind === "pair" && j <= i) continue;
      if (kind === "suited" && i !== j) continue;
      if (kind === "offsuit" && i === j) continue;
      out.push([`${r1}${s1}`, `${r2}${s2}`]);
    }
  }
  return out;
}

/** Pick a uniformly random concrete combo for a class. */
export function dealCombo(cls: HandClass, rng: Rng): [Card, Card] {
  const combos = combosOf(cls);
  return combos[randInt(combos.length, rng)]!;
}
