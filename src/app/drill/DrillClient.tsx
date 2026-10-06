"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState, useTransition } from "react";
import type { DrillSettings } from "@/poker/drillSettings";
import { handClassOf } from "@/poker/handClass";
import { summarizeSession, type AnswerRecord } from "@/poker/session";
import { actionLabel, type ActionKind } from "@/poker/tree";
import { fmtBb } from "@/components/format";
import { PlaceholderBanner } from "@/components/PlaceholderBanner";
import { PokerTable } from "@/components/PokerTable";
import { ResultPanel } from "@/components/ResultPanel";
import { SessionSummaryView } from "@/components/SessionSummaryView";
import { describeSpot, spotTitle } from "@/components/spotText";
import { dealHand, submitAnswer, type AnswerResult, type DealtHand } from "./actions";

const KEY_FOR: Record<ActionKind, string> = { fold: "f", call: "c", raise: "r" };

const BUTTON_STYLE: Record<ActionKind, string> = {
  fold: "bg-act-fold/90 hover:bg-act-fold",
  call: "bg-act-call/90 hover:bg-act-call",
  raise: "bg-act-raise/90 hover:bg-act-raise",
};

interface Props {
  initial: DealtHand;
  settings: DrillSettings;
  /** Canonical settings query string, passed back to the server on every deal. */
  query: string;
}

export function DrillClient({ initial, settings, query }: Props) {
  const [hand, setHand] = useState(initial);
  const [result, setResult] = useState<AnswerResult | null>(null);
  const [answers, setAnswers] = useState<AnswerRecord[]>([]);
  const [finished, setFinished] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const summary = useMemo(() => summarizeSession(answers), [answers]);
  const isLastHand = answers.length >= settings.handCount;

  const answer = useCallback(
    (actionId: string) => {
      if (result || pending) return;
      startTransition(async () => {
        try {
          const r = await submitAnswer(hand.spot.id, hand.handClass, actionId);
          setResult(r);
          setAnswers((list) => [
            ...list,
            {
              spotId: hand.spot.id,
              handClass: hand.handClass,
              cards: hand.cards,
              actionId,
              bestActionId: r.bestActionId,
              grade: r.grade,
              evLoss: r.evLoss,
            },
          ]);
        } catch (e) {
          setError(String(e));
        }
      });
    },
    [hand, result, pending],
  );

  const deal = useCallback(() => {
    startTransition(async () => {
      try {
        setHand(await dealHand(query));
        setResult(null);
        setError(null);
      } catch (e) {
        setError(String(e));
      }
    });
  }, [query]);

  const next = useCallback(() => {
    if (pending) return;
    if (isLastHand) setFinished(true);
    else deal();
  }, [pending, isLastHand, deal]);

  const restart = useCallback(() => {
    setAnswers([]);
    setResult(null);
    setFinished(false);
    deal();
  }, [deal]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.ctrlKey || e.metaKey || e.altKey || finished) return;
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
  }, [hand, result, finished, answer, next]);

  if (finished) {
    return (
      <div>
        {hand.placeholder && <PlaceholderBanner />}
        <SessionSummaryView summary={summary} />
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <button
            onClick={restart}
            disabled={pending}
            className="rounded-md bg-accent px-5 py-2.5 font-semibold text-ink hover:brightness-110 disabled:opacity-50"
          >
            Drill again
          </button>
          <Link href={`/?${query}`} className="rounded-md border border-line px-5 py-2.5 hover:bg-panel">
            Change settings
          </Link>
        </div>
      </div>
    );
  }

  const handNo = answers.length + (result ? 0 : 1);

  return (
    <div>
      {hand.placeholder && <PlaceholderBanner />}

      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h1 className="text-lg font-semibold">{spotTitle(hand.spot)}</h1>
          <p className="text-sm text-muted">{describeSpot(hand.spot)}</p>
        </div>
        <div className="text-right font-mono text-xs text-muted">
          <div>
            Hand <span className="text-text">{handNo}</span> / {settings.handCount}
          </div>
          <div>
            {Math.round(summary.accuracy * 100)}% correct · {fmtBb(summary.totalEvLoss)}bb lost
          </div>
        </div>
      </div>

      <div className="mt-2 h-1 overflow-hidden rounded-full bg-panel">
        <div
          className="h-full bg-accent transition-all"
          style={{ width: `${(answers.length / settings.handCount) * 100}%` }}
        />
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
                {isLastHand ? "See summary" : "Next hand"}
                <span className="ml-1 text-xs font-normal opacity-70">Enter</span>
              </button>
            </div>
          </>
        )}

        {error && <p className="text-sm text-grade-blunder">Error: {error}</p>}
      </div>
    </div>
  );
}
