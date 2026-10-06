// Ranks ordered low -> high so the index doubles as relative strength.
export const RANKS = ["2", "3", "4", "5", "6", "7", "8", "9", "T", "J", "Q", "K", "A"] as const;
export const SUITS = ["c", "d", "h", "s"] as const;

export type Rank = (typeof RANKS)[number];
export type Suit = (typeof SUITS)[number];

/** A card is a 2-char string: rank + suit, e.g. "Ah", "Td". */
export type Card = `${Rank}${Suit}`;

export function isRank(s: string): s is Rank {
  return (RANKS as readonly string[]).includes(s);
}

export function isSuit(s: string): s is Suit {
  return (SUITS as readonly string[]).includes(s);
}

export function isCard(s: string): s is Card {
  return s.length === 2 && isRank(s[0]!) && isSuit(s[1]!);
}

export function parseCard(s: string): Card {
  if (!isCard(s)) throw new Error(`Invalid card: "${s}"`);
  return s;
}

export function rankOf(card: Card): Rank {
  return card[0] as Rank;
}

export function suitOf(card: Card): Suit {
  return card[1] as Suit;
}

/** 0 for "2" up to 12 for "A". */
export function rankIndex(rank: Rank): number {
  return RANKS.indexOf(rank);
}

export function fullDeck(): Card[] {
  const deck: Card[] = [];
  for (const r of RANKS) for (const s of SUITS) deck.push(`${r}${s}`);
  return deck;
}
