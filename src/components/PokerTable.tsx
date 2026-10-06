"use client";

import { useEffect, useState } from "react";
import type { Card } from "@/poker/cards";
import { STACK_BB, actionLabel, seatsAfter, spotLine, type ActionDef, type SpotDef } from "@/poker/tree";
import { fmtBb } from "./format";
import { SixMaxTable, type TableSeat } from "./SixMaxTable";

/** Delay between replayed actions, ms. */
const STEP_MS = 420;

const NOTE: Record<string, string | undefined> = { folded: "Fold", raised: "Raise", hero: undefined, waiting: undefined };

/**
 * Preflop table. On mount it replays the action before hero's decision: blinds are in, then each
 * player acts in turn with a bubble, folds muck their cards and raises slide chips in. Remount
 * (via `key`) for every new hand.
 */
export function PokerTable({ spot, cards, heroAction }: {
  spot: SpotDef;
  cards: [Card, Card];
  /** The hero's answer: shown as a bubble, chips moved in, pot updated. */
  heroAction?: ActionDef;
}) {
  const line = spotLine(spot);
  const [stepState, setStep] = useState(0);
  // Answering before the replay ends skips straight to the end of it.
  const step = heroAction ? line.length : stepState;

  useEffect(() => {
    if (step >= line.length) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      setStep(line.length);
      return;
    }
    const t = setTimeout(() => setStep((s) => s + 1), step === 0 ? STEP_MS * 1.5 : STEP_MS);
    return () => clearTimeout(t);
  }, [step, line.length]);

  const last = step > 0 ? line[step - 1] : undefined;
  const seats: TableSeat[] = seatsAfter(spot, step).map((s) => {
    let betBb = s.betBb;
    let bubble: TableSeat["bubble"];
    if (s.pos === spot.hero && heroAction) {
      if (heroAction.kind === "raise") betBb = heroAction.toBb!;
      else if (heroAction.kind === "call") betBb = spot.heroInBb + spot.toCallBb;
      bubble = {
        label: actionLabel(heroAction, spot),
        color: heroAction.kind === "fold" ? "bg-act-fold" : heroAction.kind === "call" ? "bg-act-call" : "bg-act-raise",
        key: "hero",
      };
    } else if (last?.pos === s.pos && !heroAction) {
      bubble = {
        label: last.kind === "fold" ? "Fold" : `Raise ${fmtBb(last.to!)}bb`,
        color: last.kind === "fold" ? "bg-act-fold" : "bg-act-raise",
        key: String(step),
      };
    }
    return {
      pos: s.pos,
      status: s.status === "raised" ? "active" : s.status,
      stackBb: STACK_BB - betBb,
      betBb,
      cards: s.status === "hero" ? undefined : { up: false },
      note: NOTE[s.status],
      bubble,
    };
  });

  return (
    <SixMaxTable
      seats={seats}
      hero={spot.hero}
      heroCards={cards}
      heroDim={heroAction?.kind === "fold"}
      board={[]}
      potBb={seats.reduce((a, s) => a + s.betBb, 0)}
      dealKey={`${spot.id}-${cards.join("")}`}
    />
  );
}
