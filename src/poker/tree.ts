import { BLINDS, POSITIONS, preflopOrder, type Position } from "./positions";

/**
 * The v1 preflop sizing tree: 6-max cash, 100bb, one size per decision.
 * Solution files must match the spots and action ids generated here exactly.
 */
export const STACK_BB = 100;
export const OPEN_BB = 2.5;
export const SB_OPEN_BB = 3;
/** 3-bet multipliers depend on the 3-bettor's seat (GTOpen menus are per seat, not per matchup). */
export const THREE_BET_MULT = 3;
export const BLIND_THREE_BET_MULT = 4;
export const FOUR_BET_MULT = 2.2;
/** Raises to more than this share of the stack are jams: makes every 5-bet an all-in. */
export const ALLIN_THRESHOLD = 0.35;

export const SPOT_TYPES = ["rfi", "vs_open", "vs_3bet"] as const;
export type SpotType = (typeof SPOT_TYPES)[number];

export const SPOT_TYPE_LABELS: Readonly<Record<SpotType, string>> = {
  rfi: "RFI",
  vs_open: "vs Open",
  vs_3bet: "vs 3-bet",
};

export type ActionKind = "fold" | "call" | "raise";

export interface ActionDef {
  /** "fold", "call" or "raise_<toBb>", e.g. "raise_7.5". */
  id: string;
  kind: ActionKind;
  /** Total bet size for raises, in bb. */
  toBb?: number;
}

export interface HistoryEntry {
  pos: Position;
  action: "raise";
  toBb: number;
}

export interface SpotDef {
  id: string;
  type: SpotType;
  hero: Position;
  /** The last aggressor hero is facing; absent for RFI. */
  villain?: Position;
  /** Actions before hero. Positions not listed have folded (or not yet acted, for later seats). */
  history: HistoryEntry[];
  /** Pot when hero acts, blinds included. */
  potBb: number;
  /** What hero already has in the pot (their blind or open). */
  heroInBb: number;
  /** The bet hero is facing (0 for RFI). */
  toCallBb: number;
  actions: ActionDef[];
}

/** Strip float noise (2.2 * 12 = 26.400000000000002); sizes are exact multiples. */
function clean(x: number): number {
  return Math.round(x * 100) / 100;
}

export function openSize(opener: Position): number {
  return opener === "SB" ? SB_OPEN_BB : OPEN_BB;
}

export function threeBetSize(threeBettor: Position, opener: Position): number {
  const mult = BLINDS[threeBettor] > 0 ? BLIND_THREE_BET_MULT : THREE_BET_MULT;
  return clean(openSize(opener) * mult);
}

export function fourBetSize(threeBetBb: number): number {
  return clean(threeBetBb * FOUR_BET_MULT);
}

export function raiseAction(toBb: number): ActionDef {
  return { id: `raise_${toBb}`, kind: "raise", toBb };
}

/** Sum of every seat's contribution: blinds, overridden by any raise that seat made. */
function potAfter(history: HistoryEntry[]): number {
  const put: Record<string, number> = { ...BLINDS };
  for (const h of history) put[h.pos] = h.toBb;
  return Object.values(put).reduce((a, b) => a + b, 0);
}

function makeSpot(
  id: string,
  type: SpotType,
  hero: Position,
  villain: Position | undefined,
  history: HistoryEntry[],
  raiseTo: number,
): SpotDef {
  const heroIn = history.find((h) => h.pos === hero)?.toBb ?? BLINDS[hero];
  const facing = history.length ? history[history.length - 1]!.toBb : BLINDS.BB;
  const toCall = type === "rfi" ? 0 : facing - heroIn;
  const actions: ActionDef[] = [{ id: "fold", kind: "fold" }];
  if (type !== "rfi") actions.push({ id: "call", kind: "call" });
  actions.push(raiseAction(raiseTo));
  return {
    id, type, hero, villain, history,
    potBb: potAfter(history),
    heroInBb: heroIn,
    toCallBb: toCall,
    actions,
  };
}

export function rfiSpotId(hero: Position) {
  return `rfi__${hero}`;
}
export function vsOpenSpotId(hero: Position, opener: Position) {
  return `vs_open__${hero}_vs_${opener}`;
}
export function vs3betSpotId(hero: Position, threeBettor: Position) {
  return `vs_3bet__${hero}_vs_${threeBettor}`;
}

function buildSpots(): SpotDef[] {
  const spots: SpotDef[] = [];
  const openers = POSITIONS.filter((p) => p !== "BB");
  const after = (p: Position) => POSITIONS.filter((q) => preflopOrder(q) > preflopOrder(p));

  for (const hero of openers) {
    spots.push(makeSpot(rfiSpotId(hero), "rfi", hero, undefined, [], openSize(hero)));
  }
  for (const opener of openers) {
    const open: HistoryEntry = { pos: opener, action: "raise", toBb: openSize(opener) };
    for (const hero of after(opener)) {
      spots.push(makeSpot(vsOpenSpotId(hero, opener), "vs_open", hero, opener, [open],
        threeBetSize(hero, opener)));
    }
  }
  for (const opener of openers) {
    const open: HistoryEntry = { pos: opener, action: "raise", toBb: openSize(opener) };
    for (const tb of after(opener)) {
      const three = threeBetSize(tb, opener);
      const history: HistoryEntry[] = [open, { pos: tb, action: "raise", toBb: three }];
      spots.push(makeSpot(vs3betSpotId(opener, tb), "vs_3bet", opener, tb, history,
        fourBetSize(three)));
    }
  }
  return spots;
}

export const ALL_SPOTS: readonly SpotDef[] = buildSpots();

const SPOTS_BY_ID = new Map(ALL_SPOTS.map((s) => [s.id, s]));

export function getSpot(id: string): SpotDef {
  const spot = SPOTS_BY_ID.get(id);
  if (!spot) throw new Error(`Unknown spot: "${id}"`);
  return spot;
}

export interface LineStep {
  pos: Position;
  kind: "fold" | "raise";
  to?: number;
}

const folds = (from: number, to: number): LineStep[] =>
  POSITIONS.filter((p) => preflopOrder(p) >= from && preflopOrder(p) < to).map((pos) => ({ pos, kind: "fold" }));

/** Every action from the start of the hand (after the blinds) until hero's decision. */
export function spotLine(spot: SpotDef): LineStep[] {
  const hero = preflopOrder(spot.hero);
  if (spot.type === "rfi") return folds(0, hero);
  const [open, three] = spot.history;
  const opener = preflopOrder(open!.pos);
  const raise = (h: { pos: Position; toBb: number }): LineStep => ({ pos: h.pos, kind: "raise", to: h.toBb });
  if (spot.type === "vs_open") return [...folds(0, opener), raise(open!), ...folds(opener + 1, hero)];
  // vs_3bet: hero opened, someone behind 3-bet, everyone after them folds back to hero.
  const tb = preflopOrder(three!.pos);
  return [...folds(0, opener), raise(open!), ...folds(opener + 1, tb), raise(three!), ...folds(tb + 1, POSITIONS.length)];
}

/**
 * Seats after the first `steps` actions of `spotLine` (blinds already posted). With every step
 * applied this equals `seatStates(spot)`, which the tests check for all spots.
 */
export function seatsAfter(spot: SpotDef, steps: number): SeatState[] {
  const done = spotLine(spot).slice(0, steps);
  return POSITIONS.map((pos) => {
    const mine = done.filter((s) => s.pos === pos);
    const last = mine.at(-1);
    const raise = [...mine].reverse().find((s) => s.kind === "raise");
    const betBb = raise?.to ?? BLINDS[pos];
    if (pos === spot.hero) return { pos, status: "hero", betBb };
    if (last?.kind === "fold") return { pos, status: "folded", betBb };
    if (last?.kind === "raise") return { pos, status: "raised", betBb };
    return { pos, status: "waiting", betBb };
  });
}

export type SeatStatus = "hero" | "raised" | "folded" | "waiting";

export interface SeatState {
  pos: Position;
  status: SeatStatus;
  /** Chips this seat has in front of it (raise or posted blind). */
  betBb: number;
}

/** What every seat looks like at the moment hero acts. */
export function seatStates(spot: SpotDef): SeatState[] {
  return POSITIONS.map((pos) => {
    const raised = [...spot.history].reverse().find((h) => h.pos === pos);
    const betBb = raised?.toBb ?? BLINDS[pos];
    if (pos === spot.hero) return { pos, status: "hero", betBb: spot.heroInBb };
    if (raised) return { pos, status: "raised", betBb };
    // Facing a 3-bet, action is back on the opener: everyone else already folded.
    const folded = spot.type === "vs_3bet" || preflopOrder(pos) < preflopOrder(spot.hero);
    return { pos, status: folded ? "folded" : "waiting", betBb };
  });
}

export function actionLabel(action: ActionDef, spot: SpotDef): string {
  switch (action.kind) {
    case "fold":
      return "Fold";
    case "call":
      return `Call ${spot.toCallBb}bb`;
    case "raise":
      return `Raise ${action.toBb}bb`;
  }
}
