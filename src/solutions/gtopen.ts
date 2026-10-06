import { ALL_HAND_CLASSES, isHandClass } from "@/poker/handClass";
import { BLINDS, POSITIONS, preflopOrder, type Position } from "@/poker/positions";
import { validateSolution, type SolutionFile } from "@/poker/solution";
import {
  ALL_SPOTS, ALLIN_THRESHOLD, BLIND_THREE_BET_MULT, FOUR_BET_MULT, OPEN_BB, SB_OPEN_BB, STACK_BB,
  THREE_BET_MULT, getSpot, type SpotDef,
} from "@/poker/tree";

/**
 * Bridge to GTOpen's preflop solver (tools/gtopen): job generation and output conversion.
 * Pure functions; the scripts in scripts/ do the file IO.
 */

export const GTOPEN_COMMIT = "b69ea07c79884fc598757dc45c712e73976db810";

/** GTOpen PreflopConfig mirroring src/poker/tree.ts. Rake-free, no limps. */
export function gtopenConfig() {
  return {
    positions: [...POSITIONS],
    stack: STACK_BB,
    posts: POSITIONS.map((p) => BLINDS[p]),
    ante: 0,
    limp: false,
    open_raises: [OPEN_BB],
    open_raises_by_seat: POSITIONS.map((p) => (p === "SB" ? [SB_OPEN_BB] : [])),
    raise_mults: [THREE_BET_MULT],
    raise_mults_by_seat: POSITIONS.map((p) => (BLINDS[p] > 0 ? [BLIND_THREE_BET_MULT] : [])),
    fourbet_mults: [FOUR_BET_MULT],
    max_raises: 4,
    add_allin: false,
    allin_threshold: ALLIN_THRESHOLD,
    rake_pct: 0,
    rake_cap: 0,
    no_flop_no_drop: true,
    realization: "balanced",
    call_only_seats: [],
  };
}

export interface LineStep {
  pos: Position;
  kind: "fold" | "raise";
  to?: number;
}

const folds = (from: number, to: number): LineStep[] =>
  POSITIONS.filter((p) => preflopOrder(p) >= from && preflopOrder(p) < to).map((pos) => ({ pos, kind: "fold" }));

/** Every action from the start of the hand until hero's decision. */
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

export function buildJob(solve = { max_iterations: 3000, check_every: 50, target_gap: 0.005 }) {
  return {
    config: gtopenConfig(),
    solve,
    spots: ALL_SPOTS.map((s) => ({ id: s.id, hero: s.hero, line: spotLine(s) })),
  };
}

// ---- output conversion ----

export interface GtopenSpotOut {
  id: string;
  actor_pos: string;
  pot: number;
  actions: { label: string; kind: string; to: number }[];
  /** actions x 169, action-major, hands in `hands` order. */
  strategy: number[];
  /** Fraction of each class's combos in hero's range here. */
  reach: number[];
  /** evs[action][hand], bb relative to folding. */
  evs: number[][];
}

export interface GtopenOutput {
  iterations: number;
  gap_total_bb: number;
  stop_reason: string;
  multiway_model: string;
  hands: string[];
  spots: GtopenSpotOut[];
}

const round = (x: number, dp: number) => Math.round(x * 10 ** dp) / 10 ** dp;

/** Map a GTOpen action onto the tree's action id for this spot. */
function actionId(a: { kind: string; to: number }, spot: SpotDef): string {
  if (a.kind === "fold" || a.kind === "call") return a.kind;
  const match = spot.actions.find((x) => x.kind === "raise" && Math.abs(x.toBb! - a.to) < 1e-6);
  if (!match) throw new Error(`${spot.id}: GTOpen action ${a.kind} to ${a.to} is not in the sizing tree`);
  return match.id;
}

/** Frequencies to 4dp, nudging the largest so the hand sums to exactly 1. */
function normalizeFreqs(raw: number[]): number[] {
  const total = raw.reduce((a, b) => a + b, 0);
  const f = raw.map((x) => round(total > 0 ? x / total : 1 / raw.length, 4));
  const top = f.indexOf(Math.max(...f));
  f[top] = round(f[top]! + 1 - f.reduce((a, b) => a + b, 0), 4);
  return f;
}

export function convertSpot(out: GtopenSpotOut, hands: string[], source: string): SolutionFile {
  const spot = getSpot(out.id);
  if (out.actor_pos !== spot.hero) throw new Error(`${out.id}: actor ${out.actor_pos} != hero ${spot.hero}`);
  if (Math.abs(out.pot - spot.potBb) > 1e-6) throw new Error(`${out.id}: pot ${out.pot} != tree ${spot.potBb}`);
  const ids = out.actions.map((a) => actionId(a, spot));
  const n = hands.length;
  if (out.strategy.length !== ids.length * n || out.reach.length !== n || out.evs.length !== ids.length) {
    throw new Error(`${out.id}: array sizes do not match ${ids.length} actions x ${n} hands`);
  }

  const handsOut: SolutionFile["hands"] = {};
  const range: Record<string, number> = {};
  hands.forEach((cls, h) => {
    if (!isHandClass(cls)) throw new Error(`${out.id}: unknown hand label "${cls}"`);
    const freqs = normalizeFreqs(ids.map((_, a) => out.strategy[a * n + h]!));
    const strat: Record<string, [number, number]> = {};
    ids.forEach((id, a) => {
      const ev = out.evs[a]![h]!;
      if (id === "fold" && Math.abs(ev) > 1e-6) throw new Error(`${out.id} ${cls}: fold EV ${ev}, expected 0`);
      strat[id] = [freqs[a]!, id === "fold" ? 0 : round(ev, 3)];
    });
    handsOut[cls] = strat;
    range[cls] = round(Math.min(1, Math.max(0, out.reach[h]!)), 4);
  });

  // Keep the file's action order identical to the tree's.
  const ordered: SolutionFile["hands"] = {};
  for (const cls of ALL_HAND_CLASSES) {
    ordered[cls] = Object.fromEntries(spot.actions.map((a) => [a.id, handsOut[cls]![a.id]!]));
  }

  const file: SolutionFile = {
    meta: { format: "6max-cash", stackBb: 100, rakeModel: "none", source, placeholder: false, version: 1 },
    spot: {
      id: spot.id, type: spot.type, hero: spot.hero, villain: spot.villain,
      history: spot.history, potBb: spot.potBb,
    },
    actions: spot.actions,
    ...(Object.values(range).some((r) => r < 1) ? { range } : {}),
    hands: ordered,
  };
  validateSolution(file, out.id); // never hand back something the app would reject
  return file;
}

export function sourceLabel(o: GtopenOutput): string {
  return `GTOpen ${GTOPEN_COMMIT.slice(0, 7)} preflop (balanced realization, ${o.multiway_model}), ` +
    `${o.iterations} iterations, total BR gap ${o.gap_total_bb.toFixed(4)}bb (${o.stop_reason})`;
}

export function convertOutput(o: GtopenOutput): SolutionFile[] {
  const seen = new Set(o.spots.map((s) => s.id));
  const missing = ALL_SPOTS.filter((s) => !seen.has(s.id)).map((s) => s.id);
  if (missing.length) throw new Error(`GTOpen output is missing spots: ${missing.join(", ")}`);
  const source = sourceLabel(o);
  return o.spots.map((s) => convertSpot(s, o.hands, source));
}
