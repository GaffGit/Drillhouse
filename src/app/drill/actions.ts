"use server";

import type { Card } from "@/poker/cards";
import { gradeAction, type GradeResult } from "@/poker/grading";
import { isHandClass, type HandClass } from "@/poker/handClass";
import { defaultRng } from "@/poker/rng";
import { dealSpot, type SamplingMode } from "@/poker/sampling";
import type { HandStrategy } from "@/poker/solution";
import type { SpotDef } from "@/poker/tree";
import { getSolution, getSolutions } from "@/solutions/load";

export interface DealtHand {
  spot: SpotDef;
  handClass: HandClass;
  cards: [Card, Card];
  placeholder: boolean;
}

export interface AnswerResult extends GradeResult {
  actionId: string;
  strategy: HandStrategy;
}

/** Deals a new spot + hand. The solution stays on the server until the user answers. */
export async function dealHand(mode: SamplingMode = "weighted"): Promise<DealtHand> {
  const solutions = [...getSolutions().values()];
  const dealt = dealSpot(solutions, mode, defaultRng);
  const sol = getSolution(dealt.spotId);
  return {
    spot: sol.spot,
    handClass: dealt.handClass,
    cards: dealt.cards,
    placeholder: sol.meta.placeholder,
  };
}

export async function submitAnswer(spotId: string, handClass: string, actionId: string): Promise<AnswerResult> {
  if (!isHandClass(handClass)) throw new Error(`Invalid hand class "${handClass}"`);
  const strategy = getSolution(spotId).hands[handClass]!;
  return { actionId, strategy, ...gradeAction(strategy, actionId) };
}
