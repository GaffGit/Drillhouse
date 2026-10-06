import type { DrillSettings } from "@/poker/drillSettings";
import { POSITIONS } from "@/poker/positions";
import { SPOT_TYPES, SPOT_TYPE_LABELS, type SpotDef } from "@/poker/tree";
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

/** "BTN, CO · RFI, vs Open · 25 hands"; "All positions" / "All scenarios" when nothing is filtered. */
export function describeSettings(s: DrillSettings): string {
  const pos = s.positions.length === POSITIONS.length ? "All positions" : s.positions.join(", ");
  const types = s.spotTypes.length === SPOT_TYPES.length
    ? "All scenarios"
    : s.spotTypes.map((t) => SPOT_TYPE_LABELS[t]).join(", ");
  return `${pos} · ${types} · ${s.handCount} hands`;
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
