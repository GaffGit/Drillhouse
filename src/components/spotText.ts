import type { DrillSettings } from "@/poker/drillSettings";
import { POSITIONS } from "@/poker/positions";
import { POT_TYPES } from "@/poker/postflop";
import { isPostflopSpotId, postflopSpotTitle } from "@/poker/postflopHand";
import { SPOT_TYPES, SPOT_TYPE_LABELS, getSpot, type SpotDef } from "@/poker/tree";
import { fmtBb } from "./format";

/** One-line description of the action so far, from hero's point of view. */
export function describeSpot(spot: SpotDef): string {
  const [open, three] = spot.history;
  switch (spot.type) {
    case "rfi":
      return `Folds to you in the ${spot.hero}.`;
    case "vs_open":
      return `${open!.pos} opens to ${fmtBb(open!.toBb)}bb. You're in the ${spot.hero}.`;
    case "vs_3bet":
      return `You open the ${spot.hero} to ${fmtBb(open!.toBb)}bb. ${three!.pos} 3-bets to ${fmtBb(three!.toBb)}bb.`;
  }
}

const FOCUS_LABELS: Record<string, string> = {
  continue: "hands GTO continues with",
  fold: "hands GTO folds",
  raise: "hands GTO raises",
  call: "hands GTO calls",
};

/** Title for any stats spot id, preflop ("CO vs BTN 3-bet") or postflop ("BTN vs BB · flop · ..."). */
export function anySpotTitle(spotId: string): string {
  return isPostflopSpotId(spotId) ? postflopSpotTitle(spotId) : spotTitle(getSpot(spotId));
}

/** "BTN, CO · RFI, vs Open · 25 hands"; "All positions" / "All scenarios" when nothing is filtered. */
export function describeSettings(s: DrillSettings): string {
  if (s.game === "postflop" || s.game === "full") {
    const pots = s.potTypes.length === POT_TYPES.length
      ? "All pot types"
      : s.potTypes.map((id) => { const p = POT_TYPES.find((x) => x.id === id)!; return `${p.raiser} vs ${p.caller}`; }).join(", ");
    const side = { random: "either side", raiser: "as raiser", caller: "as caller" }[s.heroSide];
    return `${s.game === "full" ? "Full hand" : "Postflop"} · ${pots} · ${side} · ${s.handCount} hands`;
  }
  const pos = s.positions.length === POSITIONS.length ? "All positions" : s.positions.join(", ");
  const types = s.spotTypes.length === SPOT_TYPES.length
    ? "All scenarios"
    : s.spotTypes.map((t) => SPOT_TYPE_LABELS[t]).join(", ");
  const focus = s.focus ? ` · practice: ${FOCUS_LABELS[s.focus]}` : "";
  return `${pos} · ${types} · ${s.handCount} hands${focus}`;
}

/** "BTN · RFI", "BB vs SB open", "CO vs BTN 3-bet". */
export function spotTitle(spot: SpotDef): string {
  switch (spot.type) {
    case "rfi":
      return `${spot.hero} · ${SPOT_TYPE_LABELS.rfi}`;
    case "vs_open":
      return `${spot.hero} vs ${spot.villain} open`;
    case "vs_3bet":
      return `${spot.hero} vs ${spot.villain} 3-bet`;
  }
}
