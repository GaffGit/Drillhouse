import type { Card } from "./cards";
import { ALL_COMBOS, comboCards, comboClass, comboOf, type Combo } from "./combos";
import { flopCards } from "./flops";
import { ALL_HAND_CLASSES, comboCount, dealCombo, type HandClass } from "./handClass";
import type { PotType } from "./postflop";
import type { Rng } from "./rng";
import { focusShare, pickWeighted } from "./sampling";
import type { Solution } from "./solution";
import { rfiSpotId, vsOpenSpotId, vs3betSpotId } from "./tree";

/**
 * Full-hand mode (preflop → postflop) helpers. Only single-raised pots have postflop solutions,
 * so a hand starts as either the raiser (folded to you) or the BB facing that raiser's open.
 */

export type FullSide = "raiser" | "caller";

/** The preflop decision a full hand starts with. */
export function firstSpotId(pot: PotType, side: FullSide): string {
  return side === "raiser" ? rfiSpotId(pot.raiser) : vsOpenSpotId(pot.caller, pot.raiser);
}

/** Spot where the raiser faces the BB's 3-bet (after opening). */
export function threeBetSpotId(pot: PotType): string {
  return vs3betSpotId(pot.raiser, pot.caller);
}

/**
 * Hero's hand class for the first decision: natural frequency, tilted toward hands GTO plays
 * (opens / defends) so most hands reach a decision worth practising. 25% floor keeps folds in.
 */
export function heroClassWeights(sol: Solution): number[] {
  return ALL_HAND_CLASSES.map((cls) => comboCount(cls) * (sol.range[cls] ?? 1) * (0.25 + focusShare(sol.hands[cls]!, "continue")));
}

export function dealHero(sol: Solution, rng: Rng): Combo {
  const cls = ALL_HAND_CLASSES[pickWeighted(heroClassWeights(sol), rng)]!;
  const [a, b] = dealCombo(cls, rng);
  return comboOf(a, b);
}

/**
 * A combo for a player whose range is "takes one of `actionIds` at this spot", with exact card
 * removal: every live combo is weighted by its class's frequency for those actions.
 */
export function drawFromSpot(sol: Solution, actionIds: string[], dead: readonly Card[], rng: Rng): Combo {
  const weights = ALL_COMBOS.map((c) => {
    const [a, b] = comboCards(c);
    if (dead.includes(a) || dead.includes(b)) return 0;
    const s = sol.hands[comboClass(c)]!;
    return (sol.range[comboClass(c)] ?? 1) * actionIds.reduce((acc, id) => acc + (s[id]?.freq ?? 0), 0);
  });
  return ALL_COMBOS[pickWeighted(weights, rng)]!;
}

/** Any two live cards (a player whose whole range is still possible, e.g. the BB before acting). */
export function drawAny(dead: readonly Card[], rng: Rng): Combo {
  const live = ALL_COMBOS.filter((c) => !comboCards(c).some((x) => dead.includes(x)));
  return live[Math.floor(rng() * live.length)]!;
}

/** Sample a player's action at a preflop spot for its hand class. */
export function sampleResponse(sol: Solution, cls: HandClass, rng: Rng): string {
  const ids = sol.spot.actions.map((a) => a.id);
  return ids[pickWeighted(ids.map((id) => sol.hands[cls]![id]!.freq), rng)]!;
}

export interface RunoutFlop {
  flop: string;
  share: number;
  turns: Card[];
  rivers: Record<string, Card[]>;
}

/**
 * Pick a solved flop and sampled runout that use none of the `dead` cards (both players' hands).
 * Flops are drawn by real-world share among the compatible ones. Undefined if none fit.
 */
export function pickRunout<F extends RunoutFlop>(flops: readonly F[], dead: readonly Card[], rng: Rng): { flop: F; turn: Card; river: Card } | undefined {
  const options = flops.flatMap((f) => {
    if (flopCards(f.flop).some((c) => dead.includes(c))) return [];
    const runouts = f.turns.filter((t) => !dead.includes(t)).flatMap((t) =>
      (f.rivers[t] ?? []).filter((r) => !dead.includes(r)).map((r) => [t, r] as [Card, Card]));
    return runouts.length ? [{ f, runouts }] : [];
  });
  if (!options.length) return undefined;
  const pick = options[pickWeighted(options.map((o) => o.f.share || 1), rng)]!;
  const [turn, river] = pick.runouts[Math.floor(rng() * pick.runouts.length)]!;
  return { flop: pick.f, turn, river };
}
