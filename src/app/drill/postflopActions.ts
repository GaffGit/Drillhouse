"use server";

import { getPotType } from "@/poker/postflop";
import { fmtBb } from "@/components/format";
import { dealSetup } from "@/poker/postflopHand";
import { defaultRng, randInt } from "@/poker/rng";
import { pickWeighted } from "@/poker/sampling";
import { settingsFromParams } from "@/poker/drillSettings";
import { getDb } from "@/db/db";
import { getSession } from "@/db/repo";
import {
  answerLive, availablePotTypes, continueLive, flopsFor, liveHands, startLive, toView,
  type PostflopAnswer, type PostflopView,
} from "./postflopLive";

export type { PostflopAnswer, PostflopView } from "./postflopLive";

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
  const pots = availablePotTypes(settings.potTypes);
  if (!pots.length) throw new Error("No postflop solutions imported for these pot types yet");
  const rng = defaultRng;
  const pot = getPotType(pots[randInt(pots.length, rng)]!.id);
  const flops = flopsFor(pot.id);
  const f = flops[pickWeighted(flops.map((x) => x.share || 1 / flops.length), rng)]!;
  const raiserSide: 0 | 1 = pot.oop === pot.raiser ? 0 : 1;
  const side: 0 | 1 = settings.heroSide === "raiser" ? raiserSide
    : settings.heroSide === "caller" ? ((1 - raiserSide) as 0 | 1)
      : (randInt(2, rng) as 0 | 1);
  const note = `${pot.raiser} opens, ${pot.caller} calls: ${fmtBb(f.startingPotBb)}bb pot. Every hand plays to the river.`;
  return startLive(sessionId, session.handCount, session.handsDone + 1, pot.id, f, dealSetup(f, side, rng), note, true,
    () => dealSetup(f, side, rng));
}

/** Current hand for this session (dealing one if needed, e.g. after a refresh). */
export async function currentPostflopHand(sessionId: number): Promise<PostflopView> {
  const { session } = await sessionFor(sessionId);
  const live = liveHands.get(sessionId);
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
  return answerLive(sessionId, session.handCount, actionId);
}

/** Play a forced action (e.g. the BB's only option, check): not graded. */
export async function continuePostflop(sessionId: number): Promise<PostflopView> {
  const { session } = await sessionFor(sessionId);
  return continueLive(sessionId, session.handCount);
}
