import { RANKS, SUITS, rankIndex, rankOf, suitOf, type Card } from "./cards";
import { handClassOf, type HandClass } from "./handClass";

/** A specific two-card holding, written high card first: "AhKd", "7c7s". */
export type Combo = string;

const SUIT_ORDER = (s: string) => SUITS.indexOf(s as (typeof SUITS)[number]);

/** Higher rank first; on equal ranks, the suit later in "cdhs" first (stable, unique key). */
function ordered(a: Card, b: Card): [Card, Card] {
  const d = rankIndex(rankOf(a)) - rankIndex(rankOf(b)) || SUIT_ORDER(suitOf(a)) - SUIT_ORDER(suitOf(b));
  if (d === 0) throw new Error(`Duplicate card: ${a}`);
  return d > 0 ? [a, b] : [b, a];
}

export function comboOf(a: Card, b: Card): Combo {
  const [x, y] = ordered(a, b);
  return x + y;
}

export function comboCards(c: Combo): [Card, Card] {
  return [c.slice(0, 2) as Card, c.slice(2, 4) as Card];
}

export function comboClass(c: Combo): HandClass {
  const [a, b] = comboCards(c);
  return handClassOf(a, b);
}

/** All 1326 combos in a fixed canonical order (by rank pair, then suits). */
export const ALL_COMBOS: readonly Combo[] = (() => {
  const deck: Card[] = [];
  for (const r of [...RANKS].reverse()) for (const s of [...SUITS].reverse()) deck.push(`${r}${s}`);
  const out: Combo[] = [];
  for (let i = 0; i < deck.length; i++) for (let j = i + 1; j < deck.length; j++) out.push(comboOf(deck[i]!, deck[j]!));
  return out;
})();

const INDEX = new Map(ALL_COMBOS.map((c, i) => [c, i]));

export function comboIndex(c: Combo): number {
  const i = INDEX.get(c);
  if (i === undefined) throw new Error(`Invalid combo: "${c}"`);
  return i;
}

export function isCombo(s: string): boolean {
  return INDEX.has(s);
}

/** True if the combo shares a card with any of `cards`. */
export function comboBlocked(c: Combo, cards: readonly Card[]): boolean {
  const [a, b] = comboCards(c);
  return cards.includes(a) || cards.includes(b);
}
