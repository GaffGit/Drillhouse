/** 6-max positions in preflop action order. */
export const POSITIONS = ["UTG", "HJ", "CO", "BTN", "SB", "BB"] as const;
export type Position = (typeof POSITIONS)[number];

export const BLINDS: Readonly<Record<Position, number>> = {
  UTG: 0, HJ: 0, CO: 0, BTN: 0, SB: 0.5, BB: 1,
};

export function isPosition(s: string): s is Position {
  return (POSITIONS as readonly string[]).includes(s);
}

/** Index in preflop action order (UTG = 0 ... BB = 5). */
export function preflopOrder(pos: Position): number {
  return POSITIONS.indexOf(pos);
}

// Postflop the blinds act first; BTN is always last.
const POSTFLOP_ORDER: readonly Position[] = ["SB", "BB", "UTG", "HJ", "CO", "BTN"];

/** True if `a` acts after `b` postflop (i.e. `a` is in position on `b`). */
export function isInPosition(a: Position, b: Position): boolean {
  if (a === b) throw new Error(`Same position: ${a}`);
  return POSTFLOP_ORDER.indexOf(a) > POSTFLOP_ORDER.indexOf(b);
}
