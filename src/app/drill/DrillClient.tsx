"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState, useTransition } from "react";
import { handClassOf } from "@/poker/handClass";
import { summarizeSession, type AnswerRecord } from "@/poker/session";
import { actionLabel, type ActionKind } from "@/poker/tree";
import { fmtBb } from "@/components/format";
import { PlaceholderBanner } from "@/components/PlaceholderBanner";
import { PokerTable } from "@/components/PokerTable";
import { DrillLayout, NextButton } from "@/components/DrillLayout";
import { RangeChart } from "@/components/RangeChart";
import { SessionLog } from "@/components/SessionLog";
import { ResultPanel } from "@/components/ResultPanel";
import { describeSpot, spotTitle } from "@/components/spotText";
import { dealHand, submitAnswer, type AnswerResult, type DealtHand } from "./actions";

const KEY_FOR: Record<ActionKind, string> = { fold: "f", call: "c", raise: "r" };

const BUTTON_STYLE: Record<ActionKind, string> = {
  fold: "bg-act-fold/90 hover:bg-act-fold",
  call: "bg-act-call/90 hover:bg-act-call",
  raise: "bg-act-raise/90 hover:bg-act-raise",
};

interface Props {
  sessionId: number;
  label: string;
  handCount: number;
  /** Answers already stored for this session (non-empty when resuming after a refresh). */
  initialAnswers: AnswerRecord[];
  initial: DealtHand;
}

export function DrillClient({ sessionId, label, handCount, initialAnswers, initial }: Props) {
  const router = useRouter();
  const [hand, setHand] = useState(initial);
  const [result, setResult] = useState<AnswerResult | null>(null);
  const [answers, setAnswers] = useState<AnswerRecord[]>(initialAnswers);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const summary = useMemo(() => summarizeSession(answers), [answers]);
  const isLastHand = answers.length >= handCount;

  const answer = useCallback(
    (actionId: string) => {
      if (result || pending) return;
      startTransition(async () => {
        try {
          const r = await submitAnswer(
            sessionId,
            { spotId: hand.spot.id, handClass: hand.handClass, cards: hand.cards },
            actionId,
          );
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
              evs: { chosen: r.strategy[actionId]!.ev, best: r.bestEv },
              handNo: list.length + 1,
            },
          ]);
        } catch (e) {
          setError(String(e));
        }
      });
    },
    [sessionId, hand, result, pending],
  );

  const next = useCallback(() => {
    if (pending) return;
    if (isLastHand) {
      router.push(`/session/${sessionId}`);
      return;
    }
    startTransition(async () => {
      try {
        setHand(await dealHand(sessionId));
        setResult(null);
        setError(null);
      } catch (e) {
        setError(String(e));
      }
    });
  }, [pending, isLastHand, router, sessionId]);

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

  const handNo = answers.length + (result ? 0 : 1);

  const nextLabel = isLastHand ? "See summary" : "Next hand";

  return (
    <div>
      {hand.placeholder && <PlaceholderBanner />}
      <DrillLayout
        left={
          <>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <h1 className="text-lg font-semibold">{spotTitle(hand.spot)}</h1>
                <p className="text-sm text-muted">{describeSpot(hand.spot)}</p>
              </div>
              <div className="text-right font-mono text-xs text-muted">
                <div>{label}</div>
                <div>
                  Hand <span className="text-text">{handNo}</span> / {handCount}
                </div>
                <div>
                  {Math.round(summary.accuracy * 100)}% correct · {fmtBb(summary.totalEvLoss)}bb lost
                </div>
              </div>
            </div>

            <div className="mt-2 h-1 overflow-hidden rounded-full bg-panel">
              <div className="h-full bg-accent transition-all" style={{ width: `${(answers.length / handCount) * 100}%` }} />
            </div>

            {/* key: remount per hand so the table replays the action before your decision */}
            <PokerTable
              key={`${hand.spot.id}-${hand.cards.join("")}-${answers.length - (result ? 1 : 0)}`}
              spot={hand.spot}
              cards={hand.cards}
              heroAction={result ? hand.spot.actions.find((a) => a.id === result.actionId) : undefined}
            />
          </>
        }
        panel={
          <>
            {!result && (
              <div className="rounded-xl border border-line bg-panel p-3">
                <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Your move</div>
                <div className="flex flex-col gap-2">
                  {hand.spot.actions.map((a) => (
                    <button
                      key={a.id}
                      onClick={() => answer(a.id)}
                      disabled={pending}
                      className={`${BUTTON_STYLE[a.kind]} flex items-center justify-between rounded-md px-4 py-3 font-semibold text-white disabled:opacity-50`}
                    >
                      {actionLabel(a, hand.spot)}
                      <span className="rounded bg-black/25 px-1.5 text-xs font-normal">{KEY_FOR[a.kind].toUpperCase()}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {result && (
              <>
                <ResultPanel spot={hand.spot} result={result} compact />
                <div className="hidden md:block">
                  <NextButton onClick={next} disabled={pending}>{nextLabel}</NextButton>
                </div>
                <RangeChart
                  title={spotTitle(hand.spot)}
                  actions={hand.spot.actions.map((a) => ({ id: a.id, label: actionLabel(a, hand.spot), kind: a.kind }))}
                  chart={result.chart}
                  heroClass={hand.handClass}
                  chosenId={result.actionId}
                />
                <p className="text-center text-xs text-muted">
                  {handClassOf(hand.cards[0], hand.cards[1])} · {hand.spot.id}
                </p>
              </>
            )}

            {error && <p className="text-sm text-grade-blunder">Error: {error}</p>}
            <SessionLog answers={answers} />
          </>
        }
        mobileBar={result ? <NextButton onClick={next} disabled={pending}>{nextLabel}</NextButton> : undefined}
      />
    </div>
  );
}
