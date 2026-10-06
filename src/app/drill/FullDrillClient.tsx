"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState, useTransition } from "react";
import { summarizeSession, type AnswerRecord } from "@/poker/session";
import { actionLabel, type ActionKind } from "@/poker/tree";
import { DrillLayout, NextButton } from "@/components/DrillLayout";
import { fmtBb } from "@/components/format";
import { PlaceholderBanner } from "@/components/PlaceholderBanner";
import { PlayingCard } from "@/components/PlayingCard";
import { PokerTable } from "@/components/PokerTable";
import { RangeChart } from "@/components/RangeChart";
import { ResultPanel } from "@/components/ResultPanel";
import { describeSpot, spotTitle } from "@/components/spotText";
import { answerFullPostflop, answerFullPreflop, nextFullHand, type FullPreflopAnswer, type FullView } from "./fullActions";
import { PostflopDrillClient } from "./PostflopDrillClient";

const KEY_FOR: Record<ActionKind, string> = { fold: "f", call: "c", raise: "r" };
const BUTTON_STYLE: Record<ActionKind, string> = {
  fold: "bg-act-fold/90 hover:bg-act-fold",
  call: "bg-act-call/90 hover:bg-act-call",
  raise: "bg-act-raise/90 hover:bg-act-raise",
};

interface Props {
  label: string;
  initialAnswers: AnswerRecord[];
  initial: FullView;
}

/** Full-hand drill: a preflop decision (or two), then the postflop drill if it's a solved pot. */
export function FullDrillClient({ label, initialAnswers, initial }: Props) {
  const router = useRouter();
  const [view, setView] = useState(initial);
  const [result, setResult] = useState<FullPreflopAnswer | null>(null);
  const [answers, setAnswers] = useState(initialAnswers);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const summary = useMemo(() => summarizeSession(answers), [answers]);
  const sessionId = view.kind === "postflop" ? view.view.sessionId : view.sessionId;

  const dealNext = useCallback(() => {
    startTransition(async () => {
      try {
        setView(await nextFullHand(sessionId));
        setResult(null);
        setError(null);
      } catch (e) {
        setError(String(e));
      }
    });
  }, [sessionId]);

  const answer = useCallback((actionId: string) => {
    if (view.kind !== "preflop" || result || pending) return;
    startTransition(async () => {
      try {
        const r = await answerFullPreflop(sessionId, actionId);
        setResult(r);
        setAnswers((a) => [...a, {
          spotId: view.spot.id, handClass: view.handClass, cards: view.cards, actionId,
          bestActionId: r.bestActionId, grade: r.grade, evLoss: r.evLoss,
        }]);
      } catch (e) {
        setError(String(e));
      }
    });
  }, [view, result, pending, sessionId]);

  /** Enter / button: continue after a graded preflop decision, or deal after a finished hand. */
  const next = useCallback(() => {
    if (pending) return;
    if (result) {
      setView(result.next);
      setResult(null);
      return;
    }
    if (view.kind !== "over") return;
    if (view.sessionDone) router.push(`/session/${sessionId}`);
    else dealNext();
  }, [pending, result, view, sessionId, router, dealNext]);

  useEffect(() => {
    if (view.kind === "postflop") return; // the postflop drill handles its own keys
    function onKey(e: KeyboardEvent) {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const key = e.key.toLowerCase();
      if (result || view.kind === "over") {
        if (key === "enter" || key === " " || key === "n") {
          e.preventDefault();
          next();
        }
        return;
      }
      if (view.kind === "preflop") {
        const a = view.spot.actions.find((x) => KEY_FOR[x.kind] === key);
        if (a) answer(a.id);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [view, result, answer, next]);

  if (view.kind === "postflop") {
    return (
      <PostflopDrillClient
        key={`pf-${view.view.handNo}`}
        label={label}
        initialAnswers={answers}
        initial={view.view}
        answerAction={answerFullPostflop}
        onHandOver={(a) => {
          setAnswers(a);
          dealNext();
        }}
      />
    );
  }

  const tally = (
    <div className="text-right font-mono text-xs text-muted">
      <div>{label}</div>
      <div>Hand <span className="text-text">{view.handNo}</span> / {view.handCount}</div>
      <div>{answers.length} decisions · {Math.round(summary.accuracy * 100)}% correct · {fmtBb(summary.totalEvLoss)}bb lost</div>
    </div>
  );

  if (view.kind === "over") {
    const label2 = view.sessionDone ? "See summary" : "Next hand";
    return (
      <DrillLayout
        left={
          <>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h1 className="text-lg font-semibold">Hand over</h1>
              {tally}
            </div>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-10 rounded-[48px] bg-[radial-gradient(ellipse_at_50%_40%,#1f7a69_0%,#0f4a40_60%,#082b25_100%)] px-6 py-10 shadow-[0_30px_70px_rgba(0,0,0,0.8)] ring-8 ring-[#2a1c11]">
              <div className="flex flex-col items-center gap-2">
                <div className="flex gap-1.5"><PlayingCard card={view.heroCards[0]} /><PlayingCard card={view.heroCards[1]} /></div>
                <span className="rounded-md bg-panel px-2 py-0.5 text-sm font-semibold ring-1 ring-accent">You</span>
              </div>
              <div className="flex flex-col items-center gap-2">
                <div className="dh-flip flex gap-1.5"><PlayingCard card={view.villainCards[0]} /><PlayingCard card={view.villainCards[1]} /></div>
                <span className="rounded-md bg-panel px-2 py-0.5 text-sm font-semibold ring-1 ring-line">{view.villainPosition}</span>
              </div>
            </div>
          </>
        }
        panel={
          <>
            <div className="dh-pop rounded-xl border border-line bg-panel p-4 text-sm">{view.text}</div>
            <div className="hidden md:block"><NextButton onClick={next} disabled={pending}>{label2}</NextButton></div>
            {error && <p className="text-sm text-grade-blunder">Error: {error}</p>}
          </>
        }
        mobileBar={<NextButton onClick={next} disabled={pending}>{label2}</NextButton>}
      />
    );
  }

  // Preflop decision.
  const spot = view.spot;
  return (
    <div>
      {view.placeholder && <PlaceholderBanner />}
      <DrillLayout
        left={
          <>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <h1 className="text-lg font-semibold">{spotTitle(spot)} <span className="text-sm font-normal text-muted">· preflop</span></h1>
                <p className="text-sm text-muted">{view.note ?? describeSpot(spot)}</p>
              </div>
              {tally}
            </div>
            <PokerTable
              key={`${view.handNo}-${spot.id}`}
              spot={spot}
              cards={view.cards}
              heroAction={result ? spot.actions.find((a) => a.id === result.actionId) : undefined}
            />
          </>
        }
        panel={
          <>
            {!result && (
              <div className="rounded-xl border border-line bg-panel p-3">
                <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Your move</div>
                <div className="flex flex-col gap-2">
                  {spot.actions.map((a) => (
                    <button
                      key={a.id}
                      onClick={() => answer(a.id)}
                      disabled={pending}
                      className={`${BUTTON_STYLE[a.kind]} flex items-center justify-between rounded-md px-4 py-3 font-semibold text-white disabled:opacity-50`}
                    >
                      {actionLabel(a, spot)}
                      <span className="rounded bg-black/25 px-1.5 text-xs font-normal">{KEY_FOR[a.kind].toUpperCase()}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
            {result && (
              <>
                <ResultPanel spot={spot} result={{ ...result, answered: answers.length }} compact />
                <div className="hidden md:block"><NextButton onClick={next}>Continue</NextButton></div>
                <RangeChart
                  title={spotTitle(spot)}
                  actions={spot.actions.map((a) => ({ id: a.id, label: actionLabel(a, spot), kind: a.kind }))}
                  chart={result.chart}
                  heroClass={view.handClass}
                  chosenId={result.actionId}
                />
              </>
            )}
            {error && <p className="text-sm text-grade-blunder">Error: {error}</p>}
          </>
        }
        mobileBar={result ? <NextButton onClick={next}>Continue</NextButton> : undefined}
      />
    </div>
  );
}
