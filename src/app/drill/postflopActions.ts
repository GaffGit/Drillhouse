"use server";

import type { Card } from "@/poker/cards";
import { comboCards, comboClass } from "@/poker/combos";
import { describeHand, evaluate } from "@/poker/evaluator";
import { describeTexture, flopCards, texture } from "@/poker/flops";
import { gradeAction, type GradeResult } from "@/poker/grading";
import { getPotType, type PotType } from "@/poker/postflop";
import {
  STREETS, actionKind, actionLabel, advance, nodeChart, applyAction, boardOf, comboStrategy, dealSetup, newHand, pathKey,
  postflopSpotId, situationOf, streetContributions, streetOf, totalContributions, type DecisionNode, type HandState,
} from "@/poker/postflopHand";
import { defaultRng, randInt } from "@/poker/rng";
import { pickWeighted } from "@/poker/sampling";
import { settingsFromParams } from "@/poker/drillSettings";
import type { ChartCell, HandStrategy } from "@/poker/solution";
import { getDb } from "@/db/db";
import { completeHand, getSession, recordAnswer } from "@/db/repo";
import { getFlop, getPostflopDb, listFlops, readNode } from "@/solutions/postflopStore";

/** What the client may see: never the villain's cards until the hand is over. */
export interface PostflopView {
  sessionId: number;
  handNo: number;
  handCount: number;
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
  decision?: { actions: { id: string; label: string; kind: string }[]; situation: string };
  end?: { text: string; villainCards: [Card, Card]; heroHand?: string; villainHand?: string; sessionDone: boolean };
}

export interface PostflopAnswer extends GradeResult {
  actionId: string;
  rows: { id: string; label: string; kind: string; freq: number; ev: number }[];
  /** This decision's strategy by hand class (averaged over combos), for the 13x13 chart. */
  chart: Record<string, ChartCell>;
  heroClass: string;
  view: PostflopView;
}

interface LiveHand {
  handNo: number;
  potType: string;
  startingPotBb: number;
  stackBb: number;
  state: HandState;
  /** The hero's pending decision, if any. */
  node?: DecisionNode;
}

// Hand state lives in server memory (lost on restart: a new hand is dealt then).
const g = globalThis as { __drillhouseHands?: Map<number, LiveHand> };
const hands = (g.__drillhouseHands ??= new Map<number, LiveHand>());

function lookupFor(potType: string, flop: string) {
  const db = getPostflopDb(potType);
  const f = db && getFlop(db, flop);
  if (!db || !f) throw new Error(`No postflop data for ${potType} ${flop}`);
  return (p: string): DecisionNode | undefined => readNode(db, flop, p, f.hands);
}

/** Pot types in the session settings that have imported data. */
async function availablePotTypes(potTypes: string[]): Promise<PotType[]> {
  return potTypes.filter((id) => {
    const db = getPostflopDb(id);
    return db && listFlops(db).length > 0;
  }).map(getPotType);
}

function heroPosition(pot: PotType, side: 0 | 1) {
  return side === 0 ? pot.oop : pot.ip;
}

function toView(sessionId: number, handCount: number, live: LiveHand, sessionDone = false): PostflopView {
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
  };
  if (node && !s.end) {
    view.decision = {
      actions: node.actions.map((a) => ({ id: a, label: actionLabel(a, node), kind: actionKind(a) })),
      situation: situationOf(s.tokens),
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
    view.end = { text, villainCards: comboCards(s.villainCombo), heroHand, villainHand, sessionDone };
  }
  return view;
}

async function sessionFor(sessionId: number) {
  const session = getSession(getDb(), sessionId);
  if (!session) throw new Error(`No session ${sessionId}`);
  const settings = settingsFromParams(new URLSearchParams(session.settings));
  if (settings.game !== "postflop") throw new Error("Not a postflop session");
  return { session, settings };
}

async function dealNew(sessionId: number): Promise<PostflopView> {
  const { session, settings } = await sessionFor(sessionId);
  if (session.endedAt) throw new Error("Session is complete");
  const pots = await availablePotTypes(settings.potTypes);
  if (!pots.length) throw new Error("No postflop solutions imported for these pot types yet");
  const rng = defaultRng;
  const pot = pots[randInt(pots.length, rng)]!;
  const db = getPostflopDb(pot.id)!;
  const flops = listFlops(db);
  const f = flops[pickWeighted(flops.map((x) => x.share || 1 / flops.length), rng)]!;
  const raiserSide: 0 | 1 = pot.oop === pot.raiser ? 0 : 1;
  const side: 0 | 1 = settings.heroSide === "raiser" ? raiserSide
    : settings.heroSide === "caller" ? ((1 - raiserSide) as 0 | 1)
      : (randInt(2, rng) as 0 | 1);
  const start = newHand(dealSetup(f, side, rng));
  const { state, node } = advance(start, lookupFor(pot.id, f.flop), rng);
  const live: LiveHand = {
    handNo: session.handsDone + 1, potType: pot.id, startingPotBb: f.startingPotBb, stackBb: f.stackBb, state, node,
  };
  hands.set(sessionId, live);
  if (state.end) return finishHand(sessionId, session.handCount, live);
  return toView(sessionId, session.handCount, live);
}

function finishHand(sessionId: number, handCount: number, live: LiveHand): PostflopView {
  const { done } = completeHand(getDb(), sessionId);
  return toView(sessionId, handCount, live, done);
}

/** Current hand for this session (dealing one if needed, e.g. after a refresh). */
export async function currentPostflopHand(sessionId: number): Promise<PostflopView> {
  const { session } = await sessionFor(sessionId);
  const live = hands.get(sessionId);
  if (live && !live.state.end) return toView(sessionId, session.handCount, live);
  return dealNew(sessionId);
}

/**
 * Deal the next hand. If an unfinished hand already exists (e.g. a page refresh dealt it after
 * the previous hand ended), that one is the next hand: return it rather than dealing another.
 */
export async function nextPostflopHand(sessionId: number): Promise<PostflopView> {
  return currentPostflopHand(sessionId);
}

export async function answerPostflop(sessionId: number, actionId: string): Promise<PostflopAnswer> {
  const { session } = await sessionFor(sessionId);
  const live = hands.get(sessionId);
  if (!live || !live.node || live.state.end) throw new Error("No decision pending; deal a hand first");
  const node = live.node;
  const s = live.state;
  const strategy: HandStrategy | undefined = comboStrategy(node, s.heroCombo);
  if (!strategy) throw new Error("Hand is not in range at this node");
  if (!node.actions.includes(actionId)) throw new Error(`Action ${actionId} not available`);
  const graded = gradeAction(strategy, actionId);
  const pot = getPotType(live.potType);
  const heroPos = heroPosition(pot, s.heroSide);
  const labels = Object.fromEntries(node.actions.map((a) => [a, actionLabel(a, node)]));
  recordAnswer(getDb(), sessionId, {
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
  let state = applyAction(s, node, actionId);
  let next: DecisionNode | undefined;
  if (!state.end) ({ state, node: next } = advance(state, lookupFor(live.potType, s.flop), defaultRng));
  const updated: LiveHand = { ...live, state, node: next };
  hands.set(sessionId, updated);
  const view = state.end ? finishHand(sessionId, session.handCount, updated) : toView(sessionId, session.handCount, updated);
  return { ...graded, actionId, rows, chart: nodeChart(node, boardOf(s)), heroClass: comboClass(s.heroCombo), view };
}
