"use server";

import type { Card } from "@/poker/cards";
import { comboCards, comboClass, type Combo } from "@/poker/combos";
import { settingsFromParams } from "@/poker/drillSettings";
import {
  BB_CALLS_SHARE, dealHero, drawAny, drawFromSpot, firstSpotId, pickRunout, sampleResponse, threeBetSpotId, type FullSide,
} from "@/poker/fullHand";
import { gradeAction, type GradeResult } from "@/poker/grading";
import { getPotType, type PotType } from "@/poker/postflop";
import { defaultRng, randInt } from "@/poker/rng";
import { spotChart, type ChartCell, type HandStrategy } from "@/poker/solution";
import { BLINDS, type Position } from "@/poker/positions";
import { actionLabel, getSpot, openSize, type SpotDef } from "@/poker/tree";
import { getDb } from "@/db/db";
import { completeHand, getSession, recordAnswer } from "@/db/repo";
import { getSolution } from "@/solutions/load";
import { answerLive, availablePotTypes, continueLive, flopsFor, liveHands, startLive, toView, type PostflopAnswer, type PostflopView } from "./postflopLive";

/** What the full-hand client renders: a preflop decision, a postflop hand, or a finished hand. */
export type FullView =
  | {
      kind: "preflop";
      sessionId: number;
      handNo: number;
      handCount: number;
      spot: SpotDef;
      cards: [Card, Card];
      handClass: string;
      /** What happened before this decision in this hand, e.g. "BB 3-bets to 10bb." */
      note?: string;
      placeholder: boolean;
    }
  | { kind: "postflop"; view: PostflopView }
  | {
      kind: "over";
      sessionId: number;
      handNo: number;
      handCount: number;
      text: string;
      heroCards: [Card, Card];
      villainCards: [Card, Card];
      heroPosition: Position;
      villainPosition: Position;
      /** Chips each player put in preflop, and the pot (dead blind included). */
      heroBetBb: number;
      villainBetBb: number;
      potBb: number;
      /** Last actions, shown as bubbles on the table. */
      heroAction?: string;
      villainAction?: string;
      sessionDone: boolean;
    };

export interface FullPreflopAnswer extends GradeResult {
  actionId: string;
  strategy: HandStrategy;
  chart: Record<string, ChartCell>;
  /** Where the hand goes next. */
  next: FullView;
}

interface FullHand {
  handNo: number;
  pot: PotType;
  side: FullSide;
  heroCombo: Combo;
  villainCombo: Combo;
  /** Current preflop decision; undefined once the hand moved to postflop or ended. */
  spotId?: string;
  note?: string;
  over?: { text: string; sessionDone: boolean };
  /** Preflop chips in front of each player (their total for the street). */
  bets: { hero: number; villain: number };
  heroAction?: string;
  villainAction?: string;
}

const g = globalThis as { __drillhouseFull?: Map<number, FullHand> };
const fullHands = (g.__drillhouseFull ??= new Map<number, FullHand>());

async function sessionFor(sessionId: number) {
  const session = getSession(getDb(), sessionId);
  if (!session) throw new Error(`No session ${sessionId}`);
  const settings = settingsFromParams(new URLSearchParams(session.settings));
  if (settings.game !== "full") throw new Error("Not a full-hand session");
  return { session, settings };
}

const villainPos = (h: FullHand) => (h.side === "raiser" ? h.pot.caller : h.pot.raiser);
const heroPos = (h: FullHand) => (h.side === "raiser" ? h.pot.raiser : h.pot.caller);

/** The SB's blind is dead money when the SB is not one of the two players. */
const deadMoney = (h: FullHand) => ([heroPos(h), villainPos(h)].includes("SB") ? 0 : BLINDS.SB);

function viewOf(sessionId: number, handCount: number, h: FullHand): FullView {
  if (h.over) {
    return {
      kind: "over", sessionId, handNo: h.handNo, handCount, text: h.over.text,
      heroCards: comboCards(h.heroCombo), villainCards: comboCards(h.villainCombo),
      heroPosition: heroPos(h), villainPosition: villainPos(h),
      heroBetBb: h.bets.hero, villainBetBb: h.bets.villain, potBb: h.bets.hero + h.bets.villain + deadMoney(h),
      heroAction: h.heroAction, villainAction: h.villainAction, sessionDone: h.over.sessionDone,
    };
  }
  if (h.spotId) {
    const sol = getSolution(h.spotId);
    return {
      kind: "preflop", sessionId, handNo: h.handNo, handCount, spot: sol.spot, cards: comboCards(h.heroCombo),
      handClass: comboClass(h.heroCombo), note: h.note, placeholder: sol.meta.placeholder,
    };
  }
  const live = liveHands.get(sessionId);
  if (!live) throw new Error("Postflop hand missing");
  return { kind: "postflop", view: toView(sessionId, handCount, live) };
}

/** End the hand before the flop. */
function endPreflop(sessionId: number, handCount: number, h: FullHand, text: string): FullView {
  const { done } = completeHand(getDb(), sessionId);
  const ended: FullHand = { ...h, spotId: undefined, over: { text, sessionDone: done } };
  fullHands.set(sessionId, ended);
  return viewOf(sessionId, handCount, ended);
}

/** Single-raised pot reached: deal a compatible solved flop and hand over to the postflop engine. */
function goPostflop(sessionId: number, handCount: number, h: FullHand, note: string): FullView {
  const heroSide: 0 | 1 = (h.side === "raiser" ? h.pot.raiser : h.pot.caller) === h.pot.oop ? 0 : 1;
  const dead = [...comboCards(h.heroCombo), ...comboCards(h.villainCombo)];
  const pick = pickRunout(flopsFor(h.pot.id), dead, defaultRng);
  if (!pick) return endPreflop(sessionId, handCount, h, `${note} No solved flop fits these cards, so the hand ends here.`);
  if (!pick.flop.hands[heroSide].includes(h.heroCombo)) {
    return endPreflop(sessionId, handCount, h,
      `${note} GTO never plays your hand this way preflop, so there is no postflop solution for it.`);
  }
  if (!pick.flop.hands[1 - heroSide]!.includes(h.villainCombo)) {
    return endPreflop(sessionId, handCount, h, `${note} (The opponent's hand is outside the solved range; hand ends.)`);
  }
  const next: FullHand = { ...h, spotId: undefined };
  fullHands.set(sessionId, next);
  const view = startLive(sessionId, handCount, h.handNo, h.pot.id, pick.flop, {
    flop: pick.flop.flop, runout: [pick.turn, pick.river], heroSide, heroCombo: h.heroCombo, villainCombo: h.villainCombo,
  }, note);
  return { kind: "postflop", view };
}

async function dealNew(sessionId: number): Promise<FullView> {
  const { session, settings } = await sessionFor(sessionId);
  if (session.endedAt) throw new Error("Session is complete");
  const pots = availablePotTypes(settings.potTypes);
  if (!pots.length) throw new Error("No postflop solutions imported for these pot types yet");
  const rng = defaultRng;
  const pot = getPotType(pots[randInt(pots.length, rng)]!.id);
  const side: FullSide = settings.heroSide === "random" ? (randInt(2, rng) ? "raiser" : "caller") : settings.heroSide;
  const spotId = firstSpotId(pot, side);
  const heroCombo = dealHero(getSolution(spotId), side, rng);
  // The opponent: as the BB facing your open it usually holds a calling hand (so the hand goes
  // to the flop), otherwise any two cards playing plain GTO; as raiser it holds an actual open.
  const dead = comboCards(heroCombo);
  const villainCombo = side === "raiser"
    ? rng() < BB_CALLS_SHARE
      ? drawFromSpot(getSolution(firstSpotId(pot, "caller")), ["call"], dead, rng)
      : drawAny(dead, rng)
    : drawFromSpot(getSolution(firstSpotId(pot, "raiser")), [getSpot(firstSpotId(pot, "raiser")).actions.at(-1)!.id], dead, rng);
  const bets = side === "raiser"
    ? { hero: BLINDS[pot.raiser], villain: BLINDS[pot.caller] }
    : { hero: BLINDS[pot.caller], villain: openSize(pot.raiser) };
  const h: FullHand = { handNo: session.handsDone + 1, pot, side, heroCombo, villainCombo, spotId, bets };
  fullHands.set(sessionId, h);
  liveHands.delete(sessionId);
  return viewOf(sessionId, session.handCount, h);
}

/** Current hand (dealing one if there is none or the last one is over, e.g. after a refresh). */
export async function currentFullHand(sessionId: number): Promise<FullView> {
  const { session } = await sessionFor(sessionId);
  const h = fullHands.get(sessionId);
  if (h && !h.over) {
    if (h.spotId) return viewOf(sessionId, session.handCount, h);
    const live = liveHands.get(sessionId);
    if (live && !live.state.end) return viewOf(sessionId, session.handCount, h);
  }
  return dealNew(sessionId);
}

export async function nextFullHand(sessionId: number): Promise<FullView> {
  return currentFullHand(sessionId);
}

const sizeOf = (spot: SpotDef, id: string) => actionLabel(spot.actions.find((a) => a.id === id)!, spot).replace(/^Raise /, "");

export async function answerFullPreflop(sessionId: number, actionId: string): Promise<FullPreflopAnswer> {
  const { session } = await sessionFor(sessionId);
  const h = fullHands.get(sessionId);
  if (!h?.spotId || h.over) throw new Error("No preflop decision pending");
  const sol = getSolution(h.spotId);
  const cls = comboClass(h.heroCombo);
  const strategy = sol.hands[cls]!;
  if (!strategy[actionId]) throw new Error(`Action ${actionId} not available`);
  const graded = gradeAction(strategy, actionId);
  recordAnswer(getDb(), sessionId, {
    handNo: h.handNo, spotId: h.spotId, handClass: cls, cards: comboCards(h.heroCombo), actionId,
    bestActionId: graded.bestActionId, grade: graded.grade, evLoss: graded.evLoss,
  }, strategy, { perHand: false });

  const { pot } = h;
  const action = sol.spot.actions.find((a) => a.id === actionId)!;
  const kind = action.kind;
  // Hero's chips after this action; the villain's response updates theirs below.
  h.bets = { ...h.bets, hero: kind === "raise" ? action.toBb! : kind === "call" ? h.bets.villain : h.bets.hero };
  h.heroAction = actionLabel(action, sol.spot);
  h.villainAction = undefined;
  /** Record the villain's preflop response (chips + bubble label). */
  const villainDoes = (spot: SpotDef, id: string) => {
    const a = spot.actions.find((x) => x.id === id)!;
    h.villainAction = a.kind === "fold" ? "Fold" : a.kind === "call" ? "Call" : actionLabel(a, spot);
    if (a.kind === "call") h.bets = { ...h.bets, villain: h.bets.hero };
    if (a.kind === "raise") h.bets = { ...h.bets, villain: a.toBb! };
  };
  const villain = villainPos(h);
  const vCls = comboClass(h.villainCombo);
  const n = session.handCount;
  let next: FullView;

  if (sol.spot.type === "rfi") {
    if (kind === "fold") next = endPreflop(sessionId, n, h, "You folded preflop.");
    else {
      const bbSpot = getSolution(firstSpotId(pot, "caller"));
      const resp = sampleResponse(bbSpot, vCls, defaultRng);
      villainDoes(bbSpot.spot, resp);
      const open = `You open ${pot.raiser} to ${sizeOf(sol.spot, actionId)}`;
      if (resp === "fold") next = endPreflop(sessionId, n, h, `${open}. ${villain} folds: you win the blinds.`);
      else if (resp === "call") next = goPostflop(sessionId, n, h, `${open}, ${villain} calls.`);
      else {
        const spotId = threeBetSpotId(pot);
        const note = `${open}. ${villain} 3-bets to ${sizeOf(bbSpot.spot, resp)}.`;
        const nh: FullHand = { ...h, spotId, note };
        fullHands.set(sessionId, nh);
        next = viewOf(sessionId, n, nh);
      }
    }
  } else if (sol.spot.type === "vs_open") {
    const open = `${villain} opens to ${sol.spot.history[0]!.toBb}bb`;
    if (kind === "fold") next = endPreflop(sessionId, n, h, `${open}. You fold.`);
    else if (kind === "call") next = goPostflop(sessionId, n, h, `${open}, you call.`);
    else {
      const threeSol = getSolution(threeBetSpotId(pot));
      const resp = sampleResponse(threeSol, vCls, defaultRng);
      villainDoes(threeSol.spot, resp);
      const three = `${open}. You 3-bet to ${sizeOf(sol.spot, actionId)}.`;
      next = resp === "fold"
        ? endPreflop(sessionId, n, h, `${three} ${villain} folds: you win the pot.`)
        : endPreflop(sessionId, n, h, `${three} ${villain} ${resp === "call" ? "calls" : "4-bets"}. 3-bet pots aren't solved postflop yet, so the hand ends here.`);
    }
  } else {
    // Facing the BB's 3-bet after opening.
    next = kind === "fold"
      ? endPreflop(sessionId, n, h, `${h.note ?? ""} You fold.`.trim())
      : endPreflop(sessionId, n, h, `${h.note ?? ""} You ${kind === "call" ? "call" : "4-bet"}. 3-bet pots aren't solved postflop yet, so the hand ends here.`.trim());
  }
  return { ...graded, actionId, strategy, chart: spotChart(sol), next };
}

export async function answerFullPostflop(sessionId: number, actionId: string): Promise<PostflopAnswer> {
  const { session } = await sessionFor(sessionId);
  return answerLive(sessionId, session.handCount, actionId);
}

/** Play a forced postflop action (e.g. the BB's only option, check): not graded. */
export async function continueFullPostflop(sessionId: number): Promise<PostflopView> {
  const { session } = await sessionFor(sessionId);
  return continueLive(sessionId, session.handCount);
}
