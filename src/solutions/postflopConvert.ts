import { isCard, type Card } from "@/poker/cards";
import { comboBlocked, comboOf, type Combo } from "@/poker/combos";
import { canonicalFlop, flopCards } from "@/poker/flops";
import type { PostflopNode } from "./postflopCodec";

/** Raw per-flop output of tools/postflop (see src/main.rs there). */
export interface RawFlopOutput {
  pot_type: string;
  flop: string;
  chips_per_bb: number;
  starting_pot_bb: number;
  effective_stack_bb: number;
  exploitability_pct: number;
  solve_seconds: number;
  /** [OOP hands, IP hands] in solver notation ("5c4c"). */
  hands: [string[], string[]];
  turns: string[];
  rivers: Record<string, string[]>;
  nodes: {
    path: string[];
    actor: 0 | 1;
    pot: number;
    bets: [number, number];
    actions: string[];
    hands: number[];
    reach: number[];
    strategy: number[][];
    ev: number[][];
  }[];
}

export interface FlopData {
  potType: string;
  flop: string;
  startingPotBb: number;
  stackBb: number;
  exploitabilityPct: number;
  solveSeconds: number;
  turns: Card[];
  rivers: Record<string, Card[]>;
  /** Each player's starting hand list [OOP, IP]; node combos are subsets in this order. */
  hands: [Combo[], Combo[]];
  /** Starting range weight of each hand in `hands` (preflop reach x frequency). */
  weights: [number[], number[]];
  nodes: PostflopNode[];
}

const ACTION_RE = /^(f|x|c|[bra]\d+)$/;
const FREQ_TOLERANCE = 0.01;

/** Convert + validate one flop's solver output. Throws listing the first problems found. */
export function convertFlopOutput(raw: RawFlopOutput): FlopData {
  const errors: string[] = [];
  const err = (m: string) => errors.length < 20 && errors.push(m);

  const flop = flopCards(raw.flop);
  if (canonicalFlop(flop) !== raw.flop) err(`flop ${raw.flop} is not canonical`);
  const cards = (xs: string[], what: string) =>
    xs.map((c) => {
      if (!isCard(c)) err(`${what}: bad card "${c}"`);
      return c as Card;
    });
  const turns = cards(raw.turns, "turns");
  const rivers: Record<string, Card[]> = {};
  for (const [t, rs] of Object.entries(raw.rivers)) rivers[t] = cards(rs, `rivers[${t}]`);
  for (const t of turns) if (!rivers[t]) err(`no river sample for turn ${t}`);

  const handLists = raw.hands.map((list) => list.map((h) => comboOf(h.slice(0, 2) as Card, h.slice(2, 4) as Card))) as [Combo[], Combo[]];
  for (const list of handLists) for (const c of list) if (comboBlocked(c, flop)) err(`hand ${c} overlaps the flop`);

  const nodes: PostflopNode[] = raw.nodes.map((n) => {
    const path = n.path.join("-");
    const board = [...flop, ...n.path.filter(isCard)] as Card[];
    const na = n.actions.length;
    if (!na) err(`${path}: no actions`);
    for (const a of n.actions) if (!ACTION_RE.test(a)) err(`${path}: bad action "${a}"`);
    if (n.strategy.length !== na || n.ev.length !== na) err(`${path}: arrays do not match ${na} actions`);
    const combos = n.hands.map((h) => handLists[n.actor][h]!);
    combos.forEach((c, i) => {
      if (c === undefined) return err(`${path}: hand index ${n.hands[i]} out of range`);
      if (comboBlocked(c, board)) err(`${path}: ${c} overlaps the board`);
      const sum = n.strategy.reduce((s, row) => s + (row[i] ?? NaN), 0);
      if (!(Math.abs(sum - 1) <= FREQ_TOLERANCE)) err(`${path}: ${c} frequencies sum to ${sum}`);
      const fold = n.actions.indexOf("f");
      if (fold >= 0 && Math.abs(n.ev[fold]![i]!) > 1e-6) err(`${path}: ${c} fold EV ${n.ev[fold]![i]}`);
    });
    for (let i = 1; i < n.hands.length; i++) if (n.hands[i]! <= n.hands[i - 1]!) err(`${path}: hand indices not ascending`);
    return {
      path, actor: n.actor, potBb: n.pot, betsBb: n.bets, actions: n.actions,
      combos, strategy: n.strategy, ev: n.ev,
    };
  });

  const paths = new Set(nodes.map((n) => n.path));
  if (paths.size !== nodes.length) err("duplicate node paths");
  if (!paths.has("")) err("missing root node");

  // Starting weights: each player's first decision, before they have acted. OOP acts at the
  // root; IP's first decision is after OOP checks ("x").
  const first = (actor: 0 | 1, p: string[]) => raw.nodes.find((n) => n.actor === actor && n.path.join("-") === p.join("-"));
  const weights = ([0, 1] as const).map((actor) => {
    const n = first(actor, actor === 0 ? [] : ["x"]);
    if (!n || n.hands.length !== handLists[actor].length) {
      err(`player ${actor}: first node missing or not covering the full starting range`);
      return [];
    }
    return n.reach.map((r) => Math.round(r * 10000) / 10000);
  }) as [number[], number[]];

  if (errors.length) throw new Error(`${raw.pot_type}/${raw.flop}: ${errors.length} problem(s)\n  ${errors.join("\n  ")}`);
  return {
    potType: raw.pot_type,
    flop: raw.flop,
    startingPotBb: raw.starting_pot_bb,
    stackBb: raw.effective_stack_bb,
    exploitabilityPct: raw.exploitability_pct,
    solveSeconds: raw.solve_seconds,
    turns,
    rivers,
    hands: handLists,
    weights,
    nodes,
  };
}
