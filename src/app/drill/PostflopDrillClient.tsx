"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState, useTransition } from "react";
import { summarizeSession, type AnswerRecord } from "@/poker/session";
import { fmtBb } from "@/components/format";
import { DrillLayout, NextButton } from "@/components/DrillLayout";
import { RangeChart } from "@/components/RangeChart";
import { SessionLog } from "@/components/SessionLog";
import { SixMaxTable, type TableSeat } from "@/components/SixMaxTable";
import { POSITIONS, type Position } from "@/poker/positions";
import { CHIPS_PER_BB } from "@/poker/postflop";
import { GradedResult } from "@/components/ResultPanel";
import { PlayingCard } from "@/components/PlayingCard";
import { answerPostflop, continuePostflop, nextPostflopHand, type PostflopAnswer, type PostflopView } from "./postflopActions";

const SUIT_SYMBOL: Record<string, string> = { s: "♠", h: "♥", d: "♦", c: "♣" };
const cardText = (c: string) => `${c[0] === "T" ? "10" : c[0]}${SUIT_SYMBOL[c[1]!]}`;

const KIND_STYLE: Record<string, { button: string }> = {
  fold: { button: "bg-act-fold/90 hover:bg-act-fold" },
  check: { button: "bg-act-call/90 hover:bg-act-call" },
  call: { button: "bg-act-call/90 hover:bg-act-call" },
  bet: { button: "bg-act-raise/80 hover:bg-act-raise" },
  raise: { button: "bg-act-raise/90 hover:bg-act-raise" },
  allin: { button: "bg-act-raise hover:brightness-110" },
};

/** Bubble colour for an action label from the log ("Fold", "Check", "Call 1.8bb", "Bet ..."). */
function bubbleColor(label: string): string {
  if (label.startsWith("Fold")) return "bg-act-fold";
  if (label.startsWith("Check") || label.startsWith("Call")) return "bg-act-call";
  return "bg-act-raise";
}

function ActionLog({ view }: { view: PostflopView }) {
  if (!view.log.length) return null;
  const streets = ["flop", "turn", "river"].filter((s) => view.log.some((l) => l.street === s));
  return (
    <div className="space-y-1 text-sm">
      {streets.map((s) => (
        <div key={s} className="flex flex-wrap gap-x-2">
          <span className="w-12 shrink-0 text-xs uppercase tracking-wide text-muted">{s}</span>
          {view.log.filter((l) => l.street === s).map((l, i) => (
            <span key={i} className={l.who === "You" ? "text-accent" : ""}>
              {l.who}: {l.label}{i < view.log.filter((x) => x.street === s).length - 1 ? "," : ""}
            </span>
          ))}
        </div>
      ))}
    </div>
  );
}

interface Props {
  label: string;
  initialAnswers: AnswerRecord[];
  initial: PostflopView;
  /** Server action that grades a decision (the full-hand mode passes its own). */
  answerAction?: (sessionId: number, actionId: string) => Promise<PostflopAnswer>;
  /** Server action that plays a forced (only) action without grading. */
  continueAction?: (sessionId: number) => Promise<PostflopView>;
  /** Full-hand mode: called with the answers so far when the hand is over and Next is pressed. */
  onHandOver?: (answers: AnswerRecord[]) => void;
}

export function PostflopDrillClient({ label, initialAnswers, initial, answerAction = answerPostflop, continueAction = continuePostflop, onHandOver }: Props) {
  const router = useRouter();
  const [view, setView] = useState(initial);
  const [result, setResult] = useState<PostflopAnswer | null>(null);
  const [answers, setAnswers] = useState(initialAnswers);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const summary = useMemo(() => summarizeSession(answers), [answers]);
  const sessionId = view.sessionId;

  const answer = useCallback((actionId: string) => {
    if (result || pending || !view.decision) return;
    if (view.decision.forced) {
      // The only option (e.g. the BB checks to the raiser): play it, nothing to grade.
      startTransition(async () => {
        try {
          setView(await continueAction(sessionId));
          setError(null);
        } catch (e) {
          setError(String(e));
        }
      });
      return;
    }
    startTransition(async () => {
      try {
        const r = await answerAction(sessionId, actionId);
        setResult(r);
        const situation = view.decision?.situation ?? "";
        setAnswers((a) => [...a, {
          spotId: `pf|${view.potType}|${view.heroPosition}|${view.street}|${situation}`,
          handClass: r.heroClass, cards: view.heroCards, actionId, bestActionId: r.bestActionId, grade: r.grade, evLoss: r.evLoss,
          detail: {
            potType: view.potType, flop: view.board.slice(0, 3).join(""), board: view.board, path: "",
            street: view.street, labels: Object.fromEntries(r.rows.map((x) => [x.id, x.label])), situation,
            heroPosition: view.heroPosition,
          },
          evs: { chosen: r.rows.find((x) => x.id === actionId)!.ev, best: r.bestEv },
          handNo: view.handNo,
        }]);
      } catch (e) {
        setError(String(e));
      }
    });
  }, [result, pending, view, sessionId, answerAction, continueAction]);

  /** Enter / button after a graded decision, or after a finished hand. */
  const next = useCallback(() => {
    if (pending) return;
    if (result) {
      setView(result.view);
      setResult(null);
      return;
    }
    if (!view.end) return;
    if (view.end.sessionDone) {
      router.push(`/session/${sessionId}`);
      return;
    }
    if (onHandOver) {
      onHandOver(answers);
      return;
    }
    startTransition(async () => {
      try {
        setView(await nextPostflopHand(sessionId));
        setError(null);
      } catch (e) {
        setError(String(e));
      }
    });
  }, [pending, result, view, sessionId, router, onHandOver, answers]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (result || view.end) {
        if (e.key === "Enter" || e.key === " " || e.key.toLowerCase() === "n") {
          e.preventDefault();
          next();
        }
        return;
      }
      if (view.decision?.forced && (e.key === "Enter" || e.key === " ")) {
        e.preventDefault();
        answer(view.decision.actions[0]!.id);
        return;
      }
      const i = Number(e.key) - 1;
      const a = view.decision?.actions[i];
      if (a) answer(a.id);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [result, view, answer, next]);

  // While a graded result is shown, `view` is still the table as it was at the decision.
  const shown = view;
  const t = shown.table;
  const latest = shown.log.at(-1);
  const lastAction = latest && { who: latest.who, label: latest.label, key: shown.log.length };

  // After answering, show the hero's own move on the table: bubble, chips, pot and stack.
  const heroMove = result ? (() => {
    // River mode may continue with a different move than the one you picked (e.g. instead of a fold).
    const id = result.continuedWith?.id ?? result.actionId;
    const before = t.streetBetsBb[0];
    const after = id === "f" || id === "x" ? before : id === "c" ? t.streetBetsBb[1] : Number(id.slice(1)) / CHIPS_PER_BB;
    return { label: result.rows.find((r) => r.id === id)!.label, delta: after - before, bet: after, folded: id === "f" };
  })() : undefined;

  // The opponent folded: their cards go to the muck and the hero takes the pot (an uncalled bet
  // comes back, so it isn't part of the winnings).
  const villainFolded = shown.end?.folded === "villain";
  const wonBb = t.potBb - Math.max(0, t.streetBetsBb[0] - t.streetBetsBb[1]);

  // Everyone except the two players folded preflop (the SB's blind is dead money in the pot).
  const tableSeats: TableSeat[] = POSITIONS.map((pos) => {
    if (pos === shown.heroPosition) {
      const bubble = heroMove
        ? { label: heroMove.label, color: bubbleColor(heroMove.label), key: `hero-${answers.length}` }
        : lastAction?.who === "You" ? { label: lastAction.label, color: bubbleColor(lastAction.label), key: String(lastAction.key) } : undefined;
      return { pos, status: "hero", stackBb: t.stacksBb[0] - (heroMove?.delta ?? 0), betBb: heroMove?.bet ?? t.streetBetsBb[0], bubble };
    }
    if (pos === shown.villainPosition && villainFolded) {
      return {
        pos, status: "folded", stackBb: t.stacksBb[1], betBb: t.streetBetsBb[1], note: "Folded", muck: true, cards: { up: false },
        bubble: { label: "Fold", color: "bg-act-fold", key: `fold-${shown.handNo}` },
      };
    }
    if (pos === shown.villainPosition) {
      const bubble = lastAction && lastAction.who !== "You"
        ? { label: lastAction.label, color: bubbleColor(lastAction.label), key: String(lastAction.key) } : undefined;
      return {
        pos, status: "active", stackBb: t.stacksBb[1], betBb: t.streetBetsBb[1], bubble,
        cards: shown.end ? { up: true, cards: shown.end.villainCards } : { up: false },
      };
    }
    return { pos, status: "folded", stackBb: pos === "SB" ? 99.5 : 100, betBb: 0, note: "Fold" };
  });

  const continueLabel = result ? "Continue" : shown.end?.sessionDone ? "See summary" : "Next hand";
  const showNext = Boolean(result || shown.end);

  return (
    <DrillLayout
      left={
        <>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h1 className="text-lg font-semibold">
                {shown.potLabel} · <span className="capitalize">{shown.street}</span>
                <span className="ml-2 text-sm font-normal text-muted">you are {shown.heroPosition} ({shown.heroIsIP ? "in position" : "out of position"})</span>
              </h1>
              <p className="text-sm text-muted">{shown.texture}{shown.decision ? ` · ${shown.decision.situation}` : ""}</p>
            </div>
            <div className="text-right font-mono text-xs text-muted">
              <div>{label}</div>
              <div>Hand <span className="text-text">{shown.handNo}</span> / {shown.handCount}</div>
              <div>{answers.length} decisions · {Math.round(summary.accuracy * 100)}% correct · {fmtBb(summary.totalEvLoss)}bb lost</div>
            </div>
          </div>

          <SixMaxTable
            seats={tableSeats}
            hero={shown.heroPosition as Position}
            heroCards={shown.heroCards}
            heroDim={heroMove?.folded}
            board={shown.board}
            potBb={t.potBb + (heroMove?.delta ?? 0)}
            dealKey={shown.handNo}
            foldedMuck={false}
            banner={villainFolded ? { title: `${shown.villainPosition} folds`, detail: `You win ${fmtBb(wonBb, 2)}bb` } : undefined}
          />

          {shown.preflopNote && (
            <div className="mb-1 flex gap-x-2 text-sm">
              <span className="w-12 shrink-0 text-xs uppercase tracking-wide text-muted">pre</span>
              <span>{shown.preflopNote}</span>
            </div>
          )}
          <ActionLog view={shown} />
        </>
      }
      panel={
        <>
          {shown.decision && !result && (
            <div className="rounded-xl border border-line bg-panel p-3">
              <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Your move</div>
              <div className="flex flex-col gap-2">
                {shown.decision.actions.map((a, i) => (
                  <button
                    key={a.id}
                    onClick={() => answer(a.id)}
                    disabled={pending}
                    className={`${KIND_STYLE[a.kind]?.button} flex items-center justify-between rounded-md px-4 py-3 font-semibold text-white disabled:opacity-50`}
                  >
                    {a.label}
                    <span className="rounded bg-black/25 px-1.5 text-xs font-normal">{i + 1}</span>
                  </button>
                ))}
              </div>
              {shown.decision.forced && (
                <p className="mt-2 text-xs text-muted">Your only option here, so it isn&apos;t graded.</p>
              )}
            </div>
          )}

          {result && (
            <>
              <GradedResult result={result} rows={result.rows} compact />
              {result.continuedWith && (
                <p className="rounded-lg border border-line bg-panel px-3 py-2 text-xs text-muted">
                  Every hand plays to the river here, so the hand continues as if you played{" "}
                  <span className="font-semibold text-text">{result.continuedWith.label}</span>.
                </p>
              )}
              <div className="hidden md:block">
                <NextButton onClick={next}>{continueLabel}</NextButton>
              </div>
              <RangeChart
                title={`${shown.potLabel} · ${shown.street}${shown.decision ? ` · ${shown.decision.situation}` : ""} (${shown.heroPosition})`}
                actions={result.rows.map((r) => ({ id: r.id, label: r.label, kind: r.kind }))}
                chart={result.chart}
                heroClass={result.heroClass}
                chosenId={result.actionId}
                heroCombo={{ label: shown.heroCards.map(cardText).join(""), freqs: result.rows.map((r) => r.freq) }}
              />
            </>
          )}

          {!result && shown.end && (
            <>
              <div className={`dh-pop rounded-xl border p-4 ${villainFolded ? "border-grade-correct/60 bg-grade-correct/10" : "border-line bg-panel"}`}>
                {villainFolded ? (
                  <>
                    <div className="text-lg font-semibold">{shown.villainPosition} folds on the {shown.street}.</div>
                    <p className="mt-1 text-sm">
                      You win the pot: <span className="font-mono font-semibold text-grade-correct">{fmtBb(wonBb, 2)}bb</span>
                    </p>
                    <div className="mt-2 flex items-center gap-2 text-xs text-muted">
                      They folded
                      <PlayingCard card={shown.end.villainCards[0]} size="sm" />
                      <PlayingCard card={shown.end.villainCards[1]} size="sm" />
                    </div>
                  </>
                ) : (
                  <div className="text-lg font-semibold">{shown.end.text}</div>
                )}
                {shown.end.heroHand && (
                  <p className="mt-1 text-sm text-muted">
                    You: <span className="text-text">{shown.end.heroHand}</span> · {shown.villainPosition}:{" "}
                    <span className="text-text">{shown.end.villainHand}</span>
                  </p>
                )}
              </div>
              <div className="hidden md:block">
                <NextButton onClick={next} disabled={pending}>{continueLabel}</NextButton>
              </div>
            </>
          )}

          {error && <p className="text-sm text-grade-blunder">Error: {error}</p>}
          <SessionLog answers={answers} />
        </>
      }
      mobileBar={showNext ? <NextButton onClick={next} disabled={pending}>{continueLabel}</NextButton> : undefined}
    />
  );
}
