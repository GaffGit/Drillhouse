import type { Card } from "./cards";
import { comboCards, comboClass, type Combo } from "./combos";
import { ALL_HAND_CLASSES, comboCount, combosOf, type HandClass } from "./handClass";
import type { ChartCell } from "./solution";
import { evaluate } from "./evaluator";
import { flopCards } from "./flops";
import type { HandStrategy } from "./solution";
import { CHIPS_PER_BB } from "./postflop";
import { pickWeighted } from "./sampling";
import type { Rng } from "./rng";

/**
 * Pure postflop hand engine. Walks a solved tree one action at a time: the hero's actions come
 * from the user, the villain's are sampled from its strategy for its own combo. Streets end on
 * check-check or a call; a fold ends the hand; a called all-in runs the board out.
 */

/** What the engine needs from a decision node (decoded from storage). */
export interface DecisionNode {
  actor: 0 | 1;
  potBb: number;
  betsBb: [number, number];
  actions: string[];
  combos: Combo[];
  strategy: number[][];
  ev: number[][];
}

export type NodeLookup = (path: string) => DecisionNode | undefined;

const isCardToken = (t: string) => /^[2-9TJQKA][cdhs]$/.test(t);
export const pathKey = (tokens: readonly string[]) => tokens.join("-");

/** 0 = flop, 1 = turn, 2 = river. */
export function streetOf(tokens: readonly string[]): number {
  return tokens.filter(isCardToken).length;
}

/** Tokens of the current street only. */
function streetTokens(tokens: readonly string[]): string[] {
  let i = tokens.length;
  while (i > 0 && !isCardToken(tokens[i - 1]!)) i--;
  return tokens.slice(i);
}

/**
 * What each player [OOP, IP] has put in on the current street, bb. Solver amounts are per
 * street: Bet(n) and Raise(n)/AllIn(n) are the actor's street total, a call matches the other.
 * OOP acts first on every street.
 */
export function streetContributions(tokens: readonly string[]): [number, number] {
  return segmentContributions(streetTokens(tokens));
}

function segmentContributions(street: readonly string[]): [number, number] {
  const put: [number, number] = [0, 0];
  street.forEach((t, i) => {
    const actor = i % 2;
    if (t === "c") put[actor] = put[1 - actor]!;
    else if (/^[bra]/.test(t)) put[actor] = Number(t.slice(1)) / CHIPS_PER_BB;
  });
  return put;
}

/** Everything each player [OOP, IP] has put in postflop over the whole hand, bb. */
export function totalContributions(tokens: readonly string[]): [number, number] {
  const total: [number, number] = [0, 0];
  let segment: string[] = [];
  const flush = () => {
    const [a, b] = segmentContributions(segment);
    total[0] += a;
    total[1] += b;
    segment = [];
  };
  for (const t of tokens) {
    if (isCardToken(t)) flush();
    else segment.push(t);
  }
  flush();
  return total;
}

export type ActionOutcome ="continue" | "street_end" | "fold" | "allin_called";

/** What happens after `action` is taken at the end of `tokens`. */
export function outcomeOf(tokens: readonly string[], action: string): ActionOutcome {
  const street = streetTokens(tokens);
  if (action === "f") return "fold";
  if (action === "c") return street.some((t) => t.startsWith("a")) ? "allin_called" : "street_end";
  if (action === "x") return street.at(-1) === "x" ? "street_end" : "continue";
  return "continue";
}

/** "Check", "Call 1.8bb", "Fold", "Bet 1.8bb (33%)", "Raise to 5.4bb", "All-in 97.5bb". */
export function actionLabel(action: string, node: Pick<DecisionNode, "potBb" | "betsBb" | "actor">): string {
  if (action === "f") return "Fold";
  if (action === "x") return "Check";
  const fmt = (x: number) => String(Math.round(x * 100) / 100);
  if (action === "c") {
    // Totals so far are cumulative, so the difference is what this street's bet asks for.
    const toCall = node.betsBb[1 - node.actor]! - node.betsBb[node.actor];
    return toCall > 0 ? `Call ${fmt(toCall)}bb` : "Call";
  }
  const bb = Number(action.slice(1)) / CHIPS_PER_BB;
  if (action.startsWith("a")) return `All-in ${fmt(bb)}bb`;
  if (action.startsWith("r")) return `Raise to ${fmt(bb)}bb`;
  // A bet's % is of the pot before betting; at a first bet that is the node's pot.
  return `Bet ${fmt(bb)}bb (${Math.round((bb / node.potBb) * 100)}%)`;
}

export function actionKind(action: string): "fold" | "check" | "call" | "bet" | "raise" | "allin" {
  return ({ f: "fold", x: "check", c: "call", b: "bet", r: "raise", a: "allin" } as const)[action[0] as "f"]!;
}

/** The actor's strategy for one combo as {action: {freq, ev}}, or undefined if out of range here. */
export function comboStrategy(node: DecisionNode, combo: Combo): HandStrategy | undefined {
  const i = node.combos.indexOf(combo);
  if (i < 0) return undefined;
  return Object.fromEntries(node.actions.map((a, k) => [a, { freq: node.strategy[k]![i]!, ev: node.ev[k]![i]! }]));
}

/**
 * Chart of a postflop node by hand class: each class's action frequencies averaged over its
 * combos still in range here (equal weight per combo), and `range` = the share of the class's
 * combos (that don't clash with the board) still in range.
 */
export function nodeChart(node: DecisionNode, board: readonly Card[]): Record<HandClass, ChartCell> {
  const sums = new Map<HandClass, { n: number; freqs: number[] }>();
  node.combos.forEach((c, i) => {
    const cls = comboClass(c);
    const e = sums.get(cls) ?? { n: 0, freqs: node.actions.map(() => 0) };
    e.n++;
    node.actions.forEach((_, a) => (e.freqs[a]! += node.strategy[a]![i]!));
    sums.set(cls, e);
  });
  const out: Record<HandClass, ChartCell> = {};
  for (const cls of ALL_HAND_CLASSES) {
    const e = sums.get(cls);
    // Combos of this class that don't use a board card.
    const live = comboCount(cls) - blockedCombos(cls, board);
    out[cls] = e
      ? { range: live > 0 ? e.n / live : 0, freqs: e.freqs.map((f) => f / e.n) }
      : { range: 0, freqs: node.actions.map(() => 0) };
  }
  return out;
}

function blockedCombos(cls: HandClass, board: readonly Card[]): number {
  const ranks = new Set([cls[0], cls[1]]);
  if (!board.some((c) => ranks.has(c[0]!))) return 0; // no board card of these ranks
  return combosOf(cls).filter(([a, b]) => board.includes(a) || board.includes(b)).length;
}

export function sampleAction(node: DecisionNode, combo: Combo, rng: Rng): string {
  const s = comboStrategy(node, combo);
  if (!s) throw new Error(`${combo} is not in range at this node`);
  return node.actions[pickWeighted(node.actions.map((a) => s[a]!.freq), rng)]!;
}

// ---- hand state ----

export interface HandSetup {
  flop: string;
  /** The sampled turn and river for this hand. */
  runout: [Card, Card];
  /** 0 = hero is OOP, 1 = hero is IP. */
  heroSide: 0 | 1;
  heroCombo: Combo;
  villainCombo: Combo;
}

export type HandEnd =
  | { reason: "fold"; folder: 0 | 1 }
  | { reason: "showdown"; winner: 0 | 1 | "split"; heroHand: string; villainHand: string }
  | { reason: "off_tree" };

export interface HandState extends HandSetup {
  tokens: string[];
  /** Every action taken so far, by either player, for the UI's action log. */
  log: { actor: 0 | 1; action: string; label: string; street: number }[];
  end?: HandEnd;
}

export function boardOf(s: Pick<HandState, "flop" | "runout" | "tokens" | "end">): Card[] {
  const n = s.end?.reason === "showdown" ? 2 : streetOf(s.tokens);
  return [...flopCards(s.flop), ...s.runout.slice(0, n)];
}

function showdown(s: HandState): HandEnd {
  const board = [...flopCards(s.flop), ...s.runout];
  const hero = evaluate([...board, ...comboCards(s.heroCombo)]);
  const villain = evaluate([...board, ...comboCards(s.villainCombo)]);
  const heroSide = s.heroSide;
  const winner = hero.score === villain.score ? "split" : hero.score > villain.score ? heroSide : ((1 - heroSide) as 0 | 1);
  return { reason: "showdown", winner, heroHand: hero.category, villainHand: villain.category };
}

/** Apply one action (by either player), dealing the next card or ending the hand as needed. */
export function applyAction(s: HandState, node: DecisionNode, action: string): HandState {
  if (s.end) throw new Error("Hand is over");
  if (!node.actions.includes(action)) throw new Error(`Action ${action} not available`);
  const out: HandState = { ...s, tokens: [...s.tokens, action], log: [...s.log] };
  out.log.push({ actor: node.actor, action, label: actionLabel(action, node), street: streetOf(s.tokens) });
  const what = outcomeOf(s.tokens, action);
  if (what === "fold") return { ...out, end: { reason: "fold", folder: node.actor } };
  if (what === "allin_called") return { ...out, end: showdown(out) };
  if (what === "street_end") {
    const street = streetOf(s.tokens);
    if (street === 2) return { ...out, end: showdown(out) };
    out.tokens.push(s.runout[street]!);
  }
  return out;
}

/**
 * Advance until it is the hero's turn or the hand is over: villain decisions are sampled.
 * Ends the hand as "off_tree" when the current player's combo has left the solved range.
 */
export function advance(
  s: HandState,
  lookup: NodeLookup,
  rng: Rng,
  /**
   * Stop at the hero's one-option nodes too (e.g. the BB may only check to the raiser) so the UI
   * can show them as a forced, ungraded click instead of skipping a street the user never saw.
   */
  opts: { stopAtForced?: boolean; toRiver?: boolean } = {},
): { state: HandState; node?: DecisionNode } {
  let state = s;
  for (let guard = 0; guard < 50 && !state.end; guard++) {
    const node = lookup(pathKey(state.tokens));
    if (!node) return { state: { ...state, end: { reason: "off_tree" } } };
    const combo = node.actor === state.heroSide ? state.heroCombo : state.villainCombo;
    if (!node.combos.includes(combo)) return { state: { ...state, end: { reason: "off_tree" } } };
    if (node.actor === state.heroSide && (node.actions.length > 1 || opts.stopAtForced)) return { state, node };
    if (node.actions.length > 1 && opts.toRiver) {
      const r = villainToRiver(state, node, lookup, rng);
      if (r) {
        state = applyAction(r.state, node, r.action);
        continue;
      }
    }
    state = applyAction(state, node, node.actions.length === 1 ? node.actions[0]! : sampleAction(node, combo, rng));
  }
  return { state };
}

// ---- "to the river" practice (postflop mode): hands never end early ----

/** Whether the hero can keep playing at the next node: their combo is there with a non-fold option. */
function heroContinues(state: HandState, lookup: NodeLookup): boolean {
  if (state.end) return state.end.reason !== "fold";
  const next = lookup(pathKey(state.tokens));
  if (!next) return false;
  if (next.actor !== state.heroSide) return true;
  const s = comboStrategy(next, state.heroCombo);
  return Boolean(s && next.actions.some((a) => a !== "f" && s[a]!.freq > 0));
}

/**
 * The opponent's move when every hand should reach the river: never a fold, and only moves after
 * which the hero still has a solved way to continue. If the opponent's (hidden) hand would never
 * take any of those moves, it is swapped for a hand from their range here that does (weighted by
 * how often each combo takes them), so their cards stay consistent with the line.
 * Undefined when no such move exists (then the normal sampling applies).
 */
export function villainToRiver(
  state: HandState, node: DecisionNode, lookup: NodeLookup, rng: Rng,
): { state: HandState; action: string } | undefined {
  const ok = node.actions.filter((a) => a !== "f" && heroContinues(applyAction(state, node, a), lookup));
  if (!ok.length) return undefined;
  const weightOf = (c: Combo) => {
    const s = comboStrategy(node, c);
    return s ? ok.reduce((t, a) => t + s[a]!.freq, 0) : 0;
  };
  let next = state;
  if (weightOf(state.villainCombo) <= 0) {
    const dead = new Set<Card>([...flopCards(state.flop), ...state.runout, ...comboCards(state.heroCombo)]);
    const cands = node.combos.filter((c) => !comboCards(c).some((x) => dead.has(x)));
    const w = cands.map(weightOf);
    if (!w.some((x) => x > 0)) return undefined;
    next = { ...state, villainCombo: cands[pickWeighted(w, rng)]! };
  }
  const s = comboStrategy(node, next.villainCombo)!;
  return { state: next, action: ok[pickWeighted(ok.map((a) => s[a]!.freq), rng)]! };
}

/**
 * The hero's move that the hand continues with when every hand should reach the river: the chosen
 * one if it keeps the hand going on the solved tree, else `preferred` (the graded best move), else
 * the highest-EV move the hero's hand does take that isn't a fold.
 */
export function heroToRiver(node: DecisionNode, combo: Combo, chosen: string, preferred: string): string {
  const s = comboStrategy(node, combo);
  if (!s) return chosen;
  const keeps = (a: string) => a !== "f" && (s[a]?.freq ?? 0) > 0;
  if (keeps(chosen)) return chosen;
  if (keeps(preferred)) return preferred;
  return node.actions.filter(keeps).sort((a, b) => s[b]!.ev - s[a]!.ev)[0] ?? chosen;
}

export function newHand(setup: HandSetup): HandState {
  return { ...setup, tokens: [], log: [] };
}

// ---- dealing ----

export interface DealableFlop {
  flop: string;
  turns: Card[];
  rivers: Record<string, Card[]>;
  /** Starting hand lists and weights [OOP, IP]. */
  hands: [Combo[], Combo[]];
  weights: [number[], number[]];
}

/** Draw a combo by weight, skipping any that collide with `dead` cards. */
export function drawCombo(hands: readonly Combo[], weights: readonly number[], dead: readonly Card[], rng: Rng): Combo {
  const w = hands.map((c, i) => {
    const [a, b] = comboCards(c);
    return dead.includes(a) || dead.includes(b) ? 0 : weights[i]!;
  });
  return hands[pickWeighted(w, rng)]!;
}

/** Sampled runout first, then both players' cards from their ranges, avoiding the whole board. */
export function dealSetup(f: DealableFlop, heroSide: 0 | 1, rng: Rng): HandSetup {
  const turn = f.turns[Math.floor(rng() * f.turns.length)]!;
  const rivers = f.rivers[turn]!;
  const river = rivers[Math.floor(rng() * rivers.length)]!;
  const board = [...flopCards(f.flop), turn, river];
  const heroCombo = drawCombo(f.hands[heroSide], f.weights[heroSide], board, rng);
  const villain = (1 - heroSide) as 0 | 1;
  const villainCombo = drawCombo(f.hands[villain], f.weights[villain], [...board, ...comboCards(heroCombo)], rng);
  return { flop: f.flop, runout: [turn, river], heroSide, heroCombo, villainCombo };
}

// ---- labels for stats ----

export const STREETS = ["flop", "turn", "river"] as const;

/** What the player to act is facing: "first to act", "after check", "facing bet", ... */
export function situationOf(tokens: readonly string[]): string {
  const last = streetTokens(tokens).at(-1);
  if (!last) return "first to act";
  return ({ x: "after check", b: "facing bet", r: "facing raise", a: "facing all-in", c: "after call", f: "after fold" } as const)[
    last[0] as "x"
  ];
}

/** Stats key for a postflop decision: pot type, hero seat, street and situation. */
export function postflopSpotId(potType: string, heroPosition: string, tokens: readonly string[]): string {
  return `pf|${potType}|${heroPosition}|${STREETS[streetOf(tokens)]}|${situationOf(tokens)}`;
}

export function isPostflopSpotId(spotId: string): boolean {
  return spotId.startsWith("pf|");
}

/** "BTN vs BB · flop · facing bet (as BB)". */
export function postflopSpotTitle(spotId: string): string {
  const [, potType, hero, street, situation] = spotId.split("|");
  const [, raiser, , caller] = (potType ?? "").split("_");
  return `${raiser} vs ${caller} · ${street} · ${situation} (as ${hero})`;
}
