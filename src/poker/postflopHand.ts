import type { Card } from "./cards";
import { comboCards, type Combo } from "./combos";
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

export type ActionOutcome = "continue" | "street_end" | "fold" | "allin_called";

/** What happens after `action` is taken at the end of `tokens`. */
export function outcomeOf(tokens: readonly string[], action: string): ActionOutcome {
  const street = streetTokens(tokens);
  if (action === "f") return "fold";
  if (action === "c") return street.some((t) => t.startsWith("a")) ? "allin_called" : "street_end";
  if (action === "x") return street.at(-1) === "x" ? "street_end" : "continue";
  return "continue";
}

/** "Check", "Call", "Fold", "Bet 1.8 (33%)", "Raise to 5.4", "All-in 97.5". */
export function actionLabel(action: string, node: Pick<DecisionNode, "potBb" | "betsBb" | "actor">): string {
  if (action === "f") return "Fold";
  if (action === "x") return "Check";
  if (action === "c") return "Call";
  const bb = Number(action.slice(1)) / CHIPS_PER_BB;
  const fmt = (x: number) => String(Math.round(x * 10) / 10);
  if (action.startsWith("a")) return `All-in ${fmt(bb)}`;
  if (action.startsWith("r")) return `Raise to ${fmt(bb)}`;
  // A bet's % is of the pot before betting; at a first bet that is the node's pot.
  return `Bet ${fmt(bb)} (${Math.round((bb / node.potBb) * 100)}%)`;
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
export function advance(s: HandState, lookup: NodeLookup, rng: Rng): { state: HandState; node?: DecisionNode } {
  let state = s;
  for (let guard = 0; guard < 50 && !state.end; guard++) {
    const node = lookup(pathKey(state.tokens));
    if (!node) return { state: { ...state, end: { reason: "off_tree" } } };
    const combo = node.actor === state.heroSide ? state.heroCombo : state.villainCombo;
    if (!node.combos.includes(combo)) return { state: { ...state, end: { reason: "off_tree" } } };
    if (node.actor === state.heroSide) return { state, node };
    state = applyAction(state, node, sampleAction(node, combo, rng));
  }
  return { state };
}

export function newHand(setup: HandSetup): HandState {
  return { ...setup, tokens: [], log: [] };
}
