"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import { handClassOf } from "@/poker/handClass";
import { actionLabel, type ActionKind } from "@/poker/tree";
import { fmtBb } from "@/components/format";
import { PlaceholderBanner } from "@/components/PlaceholderBanner";
import { PokerTable } from "@/components/PokerTable";
import { ResultPanel } from "@/components/ResultPanel";
import { describeSpot, spotTitle } from "@/components/spotText";
import { dealHand, submitAnswer, type AnswerResult, type DealtHand } from "./actions";

const KEY_FOR: Record<ActionKind, string> = { fold: "f", call: "c", raise: "r" };

const BUTTON_STYLE: Record<ActionKind, string> = {
  fold: "bg-act-fold/90 hover:bg-act-fold",
  call: "bg-act-call/90 hover:bg-act-call",
  raise: "bg-act-raise/90 hover:bg-act-raise",
};

interface Tally {
  hands: number;
  correct: number;
  evLost: number;
}

export function DrillClient({ initial }: { initial: DealtHand }) {
  const [hand, setHand] = useState(initial);
  const [result, setResult] = useState<AnswerResult | null>(null);
  const [tally, setTally] = useState<Tally>({ hands: 0, correct: 0, evLost: 0 });
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const answer = useCallback(
    (actionId: string) => {
      if (result || pending) return;
      startTransition(async () => {
        try {
          const r = await submitAnswer(hand.spot.id, hand.handClass, actionId);
          setResult(r);
          setTally((t) => ({
            hands: t.hands + 1,
            correct: t.correct + (r.grade === "correct" ? 1 : 0),
            evLost: t.evLost + r.evLoss,
          }));
        } catch (e) {
          setError(String(e));
        }
      });
    },
    [hand, result, pending],
  );

  const next = useCallback(() => {
    if (pending) return;
    startTransition(async () => {
      try {
        setHand(await dealHand());
        setResult(null);
      } catch (e) {
        setError(String(e));
      }
    });
  }, [pending]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const key = e.key.toLowerCase();
      if (result) {
        if (key === "enter" || key === " " || key === "n") {
          e.preventDefault();
          next();
        }
        return;
      }
      const action = hand.spot.actions.find((a) => KEY_FOR[a.kind] === key);
      if (action) answer(action.id);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [hand, result, answer, next]);

  const accuracy = tally.hands ? Math.round((tally.correct / tally.hands) * 100) : 0;

  return (
    <div>
      {hand.placeholder && <PlaceholderBanner />}

      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h1 className="text-lg font-semibold">{spotTitle(hand.spot)}</h1>
          <p className="text-sm text-muted">{describeSpot(hand.spot)}</p>
        </div>
        <div className="font-mono text-xs text-muted">
          {tally.hands} hands · {accuracy}% correct · {fmtBb(tally.evLost)}bb lost
        </div>
      </div>

      <PokerTable spot={hand.spot} cards={hand.cards} />

      <div className="mx-auto max-w-2xl space-y-4">
        {!result && (
          <div className="flex flex-wrap justify-center gap-3">
            {hand.spot.actions.map((a) => (
              <button
                key={a.id}
                onClick={() => answer(a.id)}
                disabled={pending}
                className={`${BUTTON_STYLE[a.kind]} min-w-28 rounded-md px-5 py-3 font-semibold text-white disabled:opacity-50`}
              >
                {actionLabel(a, hand.spot)}
                <span className="ml-2 text-xs font-normal opacity-70">{KEY_FOR[a.kind].toUpperCase()}</span>
              </button>
            ))}
          </div>
        )}

        {result && (
          <>
            <ResultPanel spot={hand.spot} result={result} />
            <div className="flex items-center justify-between">
              <span className="text-xs text-muted">
                {handClassOf(hand.cards[0], hand.cards[1])} · {hand.spot.id}
              </span>
              <button
                onClick={next}
                disabled={pending}
                className="rounded-md bg-accent px-5 py-2.5 font-semibold text-ink hover:brightness-110 disabled:opacity-50"
              >
                Next hand <span className="ml-1 text-xs font-normal opacity-70">Enter</span>
              </button>
            </div>
          </>
        )}

        {error && <p className="text-sm text-grade-blunder">Error: {error}</p>}
      </div>
    </div>
  );
}
