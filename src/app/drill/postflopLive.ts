import type { Card } from "@/poker/cards";
import { comboCards, comboClass, type Combo } from "@/poker/combos";
import { describeHand, evaluate } from "@/poker/evaluator";
import { describeTexture, flopCards, texture } from "@/poker/flops";
import { gradeAction, type GradeResult } from "@/poker/grading";
import { getPotType, type PotType } from "@/poker/postflop";
import {
  STREETS, actionKind, actionLabel, advance, applyAction, boardOf, comboStrategy, heroToRiver, newHand, nodeChart, pathKey,
  postflopSpotId, situationOf, streetContributions, streetOf, totalContributions,
  type DecisionNode, type HandSetup, type HandState,
} from "@/poker/postflopHand";
import { defaultRng } from "@/poker/rng";
import type { ChartCell, HandStrategy } from "@/poker/solution";
import { getDb } from "@/db/db";
import { completeHand, recordAnswer } from "@/db/repo";
import { getFlop, getPostflopDb, listFlops, readNode, type FlopRow } from "@/solutions/postflopStore";

/**
 * Server-only postflop hand state and views, shared by the postflop drill and the full-hand
 * (preflop → postflop) drill. Hand state lives in server memory: a server restart deals anew.
 */

/** What the client may see: never the villain's cards until the hand is over. */
export interface PostflopView {
  sessionId: number;
  handNo: number;
  handCount: number;
  /** Pot type id, e.g. "srp_BTN_vs_BB". */
  potType: string;
  potLabel: string;
  heroPosition: string;
  villainPosition: string;
  heroIsIP: boolean;
  texture: string;
  board: Card[];
  heroCards: [Card, Card];
  street: (typeof STREETS)[number];
  /** Pot, stacks behind and this street's bets [hero, villain], from the actions so far. */
  table: { potBb: number; stacksBb: [number, number]; streetBetsBb: [number, number] };
  log: { who: string; label: string; street: string }[];
  /** Full-hand mode: how the hand got here, e.g. "You open BTN 2.5bb, BB calls." */
  preflopNote?: string;
  /** `forced`: the hero's only option (e.g. the BB must check to the raiser); not graded. */
  decision?: { actions: { id: string; label: string; kind: string }[]; situation: string; forced: boolean };
  /** `folded`: who folded, when the hand ended on a fold. */
  end?: {
    text: string; villainCards: [Card, Card]; heroHand?: string; villainHand?: string; sessionDone: boolean;
    folded?: "hero" | "villain";
  };
}

export interface PostflopAnswer extends GradeResult {
  actionId: string;
  rows: { id: string; label: string; kind: string; freq: number; ev: number }[];
  /** This decision's strategy by hand class (averaged over combos), for the 13x13 chart. */
  chart: Record<string, ChartCell>;
  heroClass: string;
  /** River mode: the move the hand continued with when yours would have ended it (label). */
  continuedWith?: { id: string; label: string };
  view: PostflopView;
}

export interface LiveHand {
  handNo: number;
  potType: string;
  startingPotBb: number;
  stackBb: number;
  state: HandState;
  /** The hero's pending decision, if any. */
  node?: DecisionNode;
  preflopNote?: string;
  /** Postflop practice: every hand plays to the river (no folds, no leaving the solved tree). */
  toRiver?: boolean;
}

const g = globalThis as { __drillhouseHands?: Map<number, LiveHand> };
export const liveHands = (g.__drillhouseHands ??= new Map<number, LiveHand>());

export function lookupFor(potType: string, flop: string) {
  const db = getPostflopDb(potType);
  const f = db && getFlop(db, flop);
  if (!db || !f) throw new Error(`No postflop data for ${potType} ${flop}`);
  return (p: string): DecisionNode | undefined => readNode(db, flop, p, f.hands);
}

/** Pot types (of those given) that have imported postflop data. */
export function availablePotTypes(potTypes: string[]): PotType[] {
  return potTypes.filter((id) => {
    const db = getPostflopDb(id);
    return db && listFlops(db).length > 0;
  }).map(getPotType);
}

export function flopsFor(potType: string): FlopRow[] {
  const db = getPostflopDb(potType);
  return db ? listFlops(db) : [];
}

export function heroPosition(pot: PotType, side: 0 | 1) {
  return side === 0 ? pot.oop : pot.ip;
}

export function toView(sessionId: number, handCount: number, live: LiveHand, sessionDone = false): PostflopView {
  const pot = getPotType(live.potType);
  const s = live.state;
  const hero = heroPosition(pot, s.heroSide);
  const villain = heroPosition(pot, (1 - s.heroSide) as 0 | 1);
  const node = live.node;
  const villainSide = (1 - s.heroSide) as 0 | 1;
  // Bets this street are only shown while the street is live (not after a showdown).
  const street = s.end?.reason === "showdown" ? [0, 0] : streetContributions(s.tokens);
  const total = totalContributions(s.tokens);
  const view: PostflopView = {
    sessionId,
    handNo: live.handNo,
    handCount,
    potType: live.potType,
    potLabel: `${pot.raiser} vs ${pot.caller}`,
    heroPosition: hero,
    villainPosition: villain,
    heroIsIP: s.heroSide === 1,
    texture: describeTexture(texture(s.flop)),
    board: boardOf(s),
    heroCards: comboCards(s.heroCombo),
    street: STREETS[Math.min(2, streetOf(s.tokens))]!,
    table: {
      potBb: live.startingPotBb + total[0] + total[1],
      stacksBb: [live.stackBb - total[s.heroSide], live.stackBb - total[villainSide]],
      streetBetsBb: [street[s.heroSide]!, street[villainSide]!],
    },
    log: s.log.map((l) => ({ who: l.actor === s.heroSide ? "You" : villain, label: l.label, street: STREETS[l.street]! })),
    ...(live.preflopNote ? { preflopNote: live.preflopNote } : {}),
  };
  if (node && !s.end) {
    view.decision = {
      actions: node.actions.map((a) => ({ id: a, label: actionLabel(a, node), kind: actionKind(a) })),
      situation: situationOf(s.tokens),
      forced: node.actions.length === 1,
    };
  }
  if (s.end) {
    const e = s.end;
    let text: string;
    let heroHand: string | undefined;
    let villainHand: string | undefined;
    if (e.reason === "fold") text = e.folder === s.heroSide ? "You folded." : `${villain} folded. You win the pot.`;
    else if (e.reason === "off_tree") {
      text = "Hand over: GTO never takes that line with your hand, so the solution has no data from here.";
    } else {
      const board = [...flopCards(s.flop), ...s.runout];
      heroHand = describeHand(evaluate([...board, ...comboCards(s.heroCombo)]));
      villainHand = describeHand(evaluate([...board, ...comboCards(s.villainCombo)]));
      text = e.winner === "split" ? "Showdown: split pot." : e.winner === s.heroSide ? "Showdown: you win." : `Showdown: ${villain} wins.`;
    }
    const folded = e.reason === "fold" ? (e.folder === s.heroSide ? "hero" : "villain") : undefined;
    view.end = { text, villainCards: comboCards(s.villainCombo), heroHand, villainHand, sessionDone, ...(folded ? { folded } : {}) };
  }
  return view;
}

export function finishHand(sessionId: number, handCount: number, live: LiveHand): PostflopView {
  const { done } = completeHand(getDb(), sessionId);
  return toView(sessionId, handCount, live, done);
}

/** Whether the hero's hand has a solved, non-fold way on from this node. */
function canContinue(node: DecisionNode, combo: Combo): boolean {
  const s = comboStrategy(node, combo);
  return Boolean(s && node.actions.some((a) => a !== "f" && s[a]!.freq > 0));
}

/** Start a postflop hand from a fixed setup (cards + runout already chosen) and store it. */
export function startLive(
  sessionId: number, handCount: number, handNo: number, potType: string, flop: FlopRow, setup: HandSetup,
  preflopNote?: string, toRiver = false,
  /** River mode: deals another setup when this one can't get past the first decision. */
  redeal?: () => HandSetup,
): PostflopView {
  const lookup = lookupFor(potType, flop.flop);
  let { state, node } = advance(newHand(setup), lookup, defaultRng, { stopAtForced: true, toRiver });
  // E.g. the raiser bets its whole range and the hero's hand only ever folds: deal another hand
  // (nothing has been shown yet).
  for (let i = 0; toRiver && redeal && i < 30 && (state.end || (node && !canContinue(node, state.heroCombo))); i++) {
    ({ state, node } = advance(newHand(redeal()), lookup, defaultRng, { stopAtForced: true, toRiver }));
  }
  const live: LiveHand = {
    handNo, potType, startingPotBb: flop.startingPotBb, stackBb: flop.stackBb, state, node, preflopNote, toRiver,
  };
  liveHands.set(sessionId, live);
  return state.end ? finishHand(sessionId, handCount, live) : toView(sessionId, handCount, live);
}

/** Grade and record the hero's postflop action, then advance the hand. */
export function answerLive(sessionId: number, handCount: number, actionId: string): PostflopAnswer {
  const live = liveHands.get(sessionId);
  if (!live || !live.node || live.state.end) throw new Error("No decision pending; deal a hand first");
  const node = live.node;
  if (node.actions.length === 1) throw new Error("Forced action: use continueLive");
  const s = live.state;
  const strategy: HandStrategy | undefined = comboStrategy(node, s.heroCombo);
  if (!strategy) throw new Error("Hand is not in range at this node");
  if (!node.actions.includes(actionId)) throw new Error(`Action ${actionId} not available`);
  const graded = gradeAction(strategy, actionId);
  const pot = getPotType(live.potType);
  const heroPos = heroPosition(pot, s.heroSide);
  const labels = Object.fromEntries(node.actions.map((a) => [a, actionLabel(a, node)]));
  recordAnswer(getDb(), sessionId, {
    handNo: live.handNo,
    spotId: postflopSpotId(live.potType, heroPos, s.tokens),
    handClass: comboClass(s.heroCombo),
    cards: comboCards(s.heroCombo),
    actionId,
    bestActionId: graded.bestActionId,
    grade: graded.grade,
    evLoss: graded.evLoss,
    detail: {
      potType: live.potType,
      flop: s.flop,
      board: boardOf(s),
      path: pathKey(s.tokens),
      street: STREETS[streetOf(s.tokens)]!,
      labels,
      situation: situationOf(s.tokens),
      heroPosition: heroPos,
    },
  }, strategy, { perHand: false });

  const rows = node.actions.map((a) => ({ id: a, label: labels[a]!, kind: actionKind(a), freq: strategy[a]!.freq, ev: strategy[a]!.ev }));
  // River mode: a fold (or a line GTO never takes with this hand) is graded, then the hand goes on.
  const played = live.toRiver ? heroToRiver(node, s.heroCombo, actionId, graded.bestActionId) : actionId;
  let state = applyAction(s, node, played);
  let next: DecisionNode | undefined;
  if (!state.end) {
    ({ state, node: next } = advance(state, lookupFor(live.potType, s.flop), defaultRng, { stopAtForced: true, toRiver: live.toRiver }));
  }
  const updated: LiveHand = { ...live, state, node: next };
  liveHands.set(sessionId, updated);
  const view = state.end ? finishHand(sessionId, handCount, updated) : toView(sessionId, handCount, updated);
  return {
    ...graded, actionId, rows, chart: nodeChart(node, boardOf(s)), heroClass: comboClass(s.heroCombo as Combo), view,
    ...(played !== actionId ? { continuedWith: { id: played, label: labels[played]! } } : {}),
  };
}

/** Play the hero's forced (only) action: not graded or recorded; the hand moves on. */
export function continueLive(sessionId: number, handCount: number): PostflopView {
  const live = liveHands.get(sessionId);
  if (!live?.node || live.state.end) throw new Error("No decision pending");
  if (live.node.actions.length !== 1) throw new Error("Not a forced action");
  let state = applyAction(live.state, live.node, live.node.actions[0]!);
  let next: DecisionNode | undefined;
  if (!state.end) {
    ({ state, node: next } = advance(state, lookupFor(live.potType, live.state.flop), defaultRng, { stopAtForced: true, toRiver: live.toRiver }));
  }
  const updated: LiveHand = { ...live, state, node: next };
  liveHands.set(sessionId, updated);
  return state.end ? finishHand(sessionId, handCount, updated) : toView(sessionId, handCount, updated);
}
