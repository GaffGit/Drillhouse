"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState, useTransition } from "react";
import { summarizeSession, type AnswerRecord } from "@/poker/session";
import { STACK_BB, actionLabel, type ActionKind } from "@/poker/tree";
import { DrillLayout, NextButton } from "@/components/DrillLayout";
import { fmtBb } from "@/components/format";
import { PlaceholderBanner } from "@/components/PlaceholderBanner";
import { SixMaxTable, type TableSeat } from "@/components/SixMaxTable";
import { POSITIONS } from "@/poker/positions";
import { PokerTable } from "@/components/PokerTable";
import { RangeChart } from "@/components/RangeChart";
import { SessionLog } from "@/components/SessionLog";
import { ResultPanel } from "@/components/ResultPanel";
import { describeSpot, spotTitle } from "@/components/spotText";
import { answerFullPostflop, answerFullPreflop, continueFullPostflop, nextFullHand, type FullPreflopAnswer, type FullView } from "./fullActions";
import { PostflopDrillClient } from "./PostflopDrillClient";

const KEY_FOR: Record<ActionKind, string> = { fold: "f", call: "c", raise: "r" };
const BUTTON_STYLE: Record<ActionKind, string> = {
  fold: "bg-act-fold/90 hover:bg-act-fold",
  call: "bg-act-call/90 hover:bg-act-call",
  raise: "bg-act-raise/90 hover:bg-act-raise",
};

const bubbleColor = (label: string) =>
  label.startsWith("Fold") ? "bg-act-fold" : label.startsWith("Call") || label.startsWith("Check") ? "bg-act-call" : "bg-act-raise";

/** The finished preflop hand on the same table: both hands face up, last actions and chips. */
function overSeats(v: Extract<FullView, { kind: "over" }>): TableSeat[] {
  return POSITIONS.map((pos) => {
    if (pos === v.heroPosition) {
      return {
        pos, status: "hero", stackBb: STACK_BB - v.heroBetBb, betBb: v.heroBetBb,
        bubble: v.heroAction ? { label: v.heroAction, color: bubbleColor(v.heroAction), key: "hero" } : undefined,
      };
    }
    if (pos === v.villainPosition) {
      const folded = v.villainAction === "Fold";
      return {
        pos, status: folded ? "folded" : "active", stackBb: STACK_BB - v.villainBetBb, betBb: v.villainBetBb,
        cards: { up: true, cards: v.villainCards }, note: folded ? "Fold" : undefined,
        bubble: v.villainAction ? { label: v.villainAction, color: bubbleColor(v.villainAction), key: "villain" } : undefined,
      };
    }
    return { pos, status: "folded", stackBb: pos === "SB" ? STACK_BB - 0.5 : STACK_BB, betBb: pos === "SB" ? 0.5 : 0, note: "Fold" };
  });
}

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
          evs: { chosen: r.strategy[actionId]!.ev, best: r.bestEv },
          handNo: view.handNo,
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
        continueAction={continueFullPostflop}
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
            <SixMaxTable
              seats={overSeats(view)}
              hero={view.heroPosition}
              heroCards={view.heroCards}
              heroDim={view.heroAction?.startsWith("Fold")}
              board={[]}
              potBb={view.potBb}
              dealKey={`over-${view.handNo}`}
              foldedMuck={false}
              silent
            />
          </>
        }
        panel={
          <>
            <div className="dh-pop rounded-xl border border-line bg-panel p-4 text-sm">{view.text}</div>
            <div className="hidden md:block"><NextButton onClick={next} disabled={pending}>{label2}</NextButton></div>
            {error && <p className="text-sm text-grade-blunder">Error: {error}</p>}
            <SessionLog answers={answers} />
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
            <SessionLog answers={answers} />
          </>
        }
        mobileBar={result ? <NextButton onClick={next}>Continue</NextButton> : undefined}
      />
    </div>
  );
}
