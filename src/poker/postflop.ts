import { ALL_HAND_CLASSES, type HandClass } from "./handClass";
import { BLINDS, isInPosition, type Position } from "./positions";
import type { Solution } from "./solution";
import { STACK_BB, openSize, raiseAction, rfiSpotId, vsOpenSpotId } from "./tree";

/** The postflop solver works in integer chips: 20 per big blind (0.05bb resolution). */
export const CHIPS_PER_BB = 20;

/** A single-raised pot: `raiser` opened, the BB called, everyone else folded. */
export interface PotType {
  id: string;
  raiser: Position;
  caller: Position;
  oop: Position;
  ip: Position;
  /** Pot on the flop, dead blinds included. */
  potBb: number;
  /** Effective stack behind on the flop. */
  stackBb: number;
  /** Preflop spot + action whose frequencies define each player's postflop range. */
  raiserRange: { spotId: string; actionId: string };
  callerRange: { spotId: string; actionId: string };
}

function srp(raiser: Position): PotType {
  const caller: Position = "BB";
  const open = openSize(raiser);
  const ip = isInPosition(raiser, caller) ? raiser : caller;
  return {
    id: `srp_${raiser}_vs_${caller}`,
    raiser,
    caller,
    oop: ip === raiser ? caller : raiser,
    ip,
    potBb: 2 * open + (raiser === "SB" ? 0 : BLINDS.SB),
    stackBb: STACK_BB - open,
    raiserRange: { spotId: rfiSpotId(raiser), actionId: raiseAction(open).id },
    callerRange: { spotId: vsOpenSpotId(caller, raiser), actionId: "call" },
  };
}

export const POT_TYPES: readonly PotType[] = [srp("BTN"), srp("CO"), srp("SB")];

export function getPotType(id: string): PotType {
  const p = POT_TYPES.find((x) => x.id === id);
  if (!p) throw new Error(`Unknown pot type: "${id}"`);
  return p;
}

/** Weight of each class in the range that takes `actionId` at a preflop spot (reach x frequency). */
export function rangeWeights(sol: Solution, actionId: string): Record<HandClass, number> {
  const out: Record<HandClass, number> = {};
  for (const cls of ALL_HAND_CLASSES) {
    const a = sol.hands[cls]![actionId];
    if (!a) throw new Error(`${sol.spot.id}: no action "${actionId}"`);
    out[cls] = (sol.range[cls] ?? 1) * a.freq;
  }
  return out;
}

/**
 * Pio-style weighted range string ("AA,AKs:0.75,72o:0.004") as postflop solvers read it.
 * Weights are rounded to 3 decimals; anything that rounds to 0 is left out.
 */
export function rangeString(weights: Record<HandClass, number>): string {
  const parts: string[] = [];
  for (const cls of ALL_HAND_CLASSES) {
    const w = Math.round(Math.min(1, Math.max(0, weights[cls] ?? 0)) * 1000) / 1000;
    if (w <= 0) continue;
    parts.push(w === 1 ? cls : `${cls}:${w}`);
  }
  return parts.join(",");
}
