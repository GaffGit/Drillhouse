"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState, useTransition } from "react";
import type { Card } from "@/poker/cards";
import { summarizeSession, type AnswerRecord } from "@/poker/session";
import { fmtBb } from "@/components/format";
import { ChipStack } from "@/components/ChipStack";
import { DealerButton } from "@/components/DealerButton";
import { PlayingCard } from "@/components/PlayingCard";
import { DrillLayout, NextButton } from "@/components/DrillLayout";
import { RangeChart } from "@/components/RangeChart";
import { TableSurface } from "@/components/TableSurface";
import { CHIPS_PER_BB } from "@/poker/postflop";
import { GradedResult } from "@/components/ResultPanel";
import { answerPostflop, nextPostflopHand, type PostflopAnswer, type PostflopView } from "./postflopActions";

const KIND_STYLE: Record<string, { button: string }> = {
  fold: { button: "bg-act-fold/90 hover:bg-act-fold" },
  check: { button: "bg-act-call/90 hover:bg-act-call" },
  call: { button: "bg-act-call/90 hover:bg-act-call" },
  bet: { button: "bg-act-raise/80 hover:bg-act-raise" },
  raise: { button: "bg-act-raise/90 hover:bg-act-raise" },
  allin: { button: "bg-act-raise hover:brightness-110" },
};

function CardBack() {
  return (
    <div className="flex h-20 w-14 items-center justify-center rounded-md border-2 border-white/25 bg-[repeating-linear-gradient(45deg,#1f3a5f_0_6px,#2a4f80_6px_12px)] shadow-lg shadow-black/60 sm:h-24 sm:w-16" />
  );
}

function CardSlot() {
  return <div className="h-20 w-14 rounded-md border border-dashed border-white/15 bg-black/10 sm:h-24 sm:w-16" />;
}

/** Bubble colour for an action label from the log ("Fold", "Check", "Call 1.8bb", "Bet ..."). */
function bubbleColor(label: string): string {
  if (label.startsWith("Fold")) return "bg-act-fold";
  if (label.startsWith("Check") || label.startsWith("Call")) return "bg-act-call";
  return "bg-act-raise";
}

function Seat({ name, stack, bet, cards, hidden, hero, dim, action, dealKey, chipFrom }: {
  name: string; stack: number; bet: number; cards: [Card, Card]; hidden: boolean; hero?: boolean;
  /** Folded: grey the cards out. */
  dim?: boolean;
  /** Latest action by this player, shown as a popping bubble (key restarts the animation). */
  action?: { label: string; key: number | string };
  /** Changes on every new hand, so the hole cards are dealt again. */
  dealKey: number;
  /** Chips slide in from the seat: from above for the top seat, from below for the bottom. */
  chipFrom: "above" | "below";
}) {
  const chips = bet ? (
    <div key={bet} className="dh-chip-in" style={{ "--chip-from": chipFrom === "above" ? "-28px" : "28px" } as React.CSSProperties}>
      <ChipStack bb={bet} />
    </div>
  ) : <div className="h-5" />;
  return (
    <div className="flex flex-col items-center gap-2">
      {chipFrom === "below" && chips}
      <div key={dealKey} className={`flex gap-1.5 transition-all duration-500 ${dim ? "opacity-40 grayscale" : ""}`}>
        {hidden ? (
          <><div className="dh-deal"><CardBack /></div><div className="dh-deal" style={{ animationDelay: "100ms" }}><CardBack /></div></>
        ) : (
          <><div className="dh-deal"><PlayingCard card={cards[0]} /></div><div className="dh-deal" style={{ animationDelay: "100ms" }}><PlayingCard card={cards[1]} /></div></>
        )}
      </div>
      <div className={`relative rounded-lg border px-3 py-1 text-center text-sm shadow-lg shadow-black/60 ${hero ? "border-accent bg-panel-2 ring-2 ring-accent/50" : "border-line bg-panel"}`}>
        <span className="font-semibold">{name}</span>
        <span className="ml-2 font-mono text-xs">{fmtBb(stack, 2)}bb</span>
        {action && (
          <div
            key={action.key}
            className={`dh-pop absolute right-full top-1/2 mr-2 -translate-y-1/2 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-bold text-white shadow-lg shadow-black/60 ${bubbleColor(action.label)}`}
          >
            {action.label}
          </div>
        )}
      </div>
      {chipFrom === "above" && chips}
    </div>
  );
}

function Board({ view, potBb }: { view: PostflopView; potBb: number }) {
  const slots = [0, 1, 2, 3, 4];
  return (
    <div className="flex flex-col items-center gap-2">
      <div className="flex gap-1.5">
        {slots.map((i) => {
          const card = view.board[i];
          if (!card) return <CardSlot key={`slot-${i}`} />;
          // Keyed by card: a newly dealt card mounts and flips in; the flop staggers.
          return (
            <div key={`${view.handNo}-${card}`} className="dh-flip" style={{ animationDelay: i < 3 ? `${250 + i * 120}ms` : "0ms" }}>
              <PlayingCard card={card} />
            </div>
          );
        })}
      </div>
      <div className="rounded-full bg-black/45 px-3 py-1 text-sm shadow-inner shadow-black/60 ring-1 ring-white/10">
        Pot <span className="font-semibold text-accent">{fmtBb(potBb, 2)}bb</span>
      </div>
    </div>
  );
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
  /** Full-hand mode: called with the answers so far when the hand is over and Next is pressed. */
  onHandOver?: (answers: AnswerRecord[]) => void;
}

export function PostflopDrillClient({ label, initialAnswers, initial, answerAction = answerPostflop, onHandOver }: Props) {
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
    startTransition(async () => {
      try {
        const r = await answerAction(sessionId, actionId);
        setResult(r);
        setAnswers((a) => [...a, {
          spotId: "", handClass: "", cards: view.heroCards, actionId, bestActionId: r.bestActionId, grade: r.grade, evLoss: r.evLoss,
        }]);
      } catch (e) {
        setError(String(e));
      }
    });
  }, [result, pending, view, sessionId, answerAction]);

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
    const id = result.actionId;
    const before = t.streetBetsBb[0];
    const after = id === "f" || id === "x" ? before : id === "c" ? t.streetBetsBb[1] : Number(id.slice(1)) / CHIPS_PER_BB;
    return { label: result.rows.find((r) => r.id === id)!.label, delta: after - before, bet: after, folded: id === "f" };
  })() : undefined;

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

          <div className="relative mx-auto my-3 flex max-w-3xl flex-col items-center gap-3 px-6 py-6">
            <TableSurface className="absolute inset-0" round="rounded-[64px]" />
            {/* Dealer button, always on the felt: beside the player on the button, or off to the side
                when the button folded preflop (CO vs BB, SB vs BB). */}
            <DealerButton
              className={`absolute z-10 ${
                shown.villainPosition === "BTN" ? "left-[calc(50%+5.5rem)] top-[22%]"
                  : shown.heroPosition === "BTN" ? "left-[calc(50%+5.5rem)] top-[78%]"
                    : "left-[8%] top-1/2"
              } -translate-y-1/2`}
            />
            <div className="relative z-10 flex flex-col items-center gap-3">
              <Seat name={shown.villainPosition} stack={t.stacksBb[1]} bet={t.streetBetsBb[1]}
                cards={shown.end?.villainCards ?? shown.heroCards} hidden={!shown.end}
                action={lastAction && lastAction.who !== "You" ? lastAction : undefined}
                dealKey={shown.handNo} chipFrom="above" />
              <Board view={shown} potBb={t.potBb + (heroMove?.delta ?? 0)} />
              <Seat name={`${shown.heroPosition} (you)`} stack={t.stacksBb[0] - (heroMove?.delta ?? 0)} bet={heroMove?.bet ?? t.streetBetsBb[0]}
                cards={shown.heroCards} hidden={false} hero dim={heroMove?.folded}
                action={heroMove ? { label: heroMove.label, key: `hero-${answers.length}` } : lastAction?.who === "You" ? lastAction : undefined}
                dealKey={shown.handNo} chipFrom="below" />
            </div>
          </div>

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
            </div>
          )}

          {result && (
            <>
              <GradedResult result={result} rows={result.rows} compact />
              <div className="hidden md:block">
                <NextButton onClick={next}>{continueLabel}</NextButton>
              </div>
              <RangeChart
                title={`${shown.potLabel} · ${shown.street}${shown.decision ? ` · ${shown.decision.situation}` : ""} (${shown.heroPosition})`}
                actions={result.rows.map((r) => ({ id: r.id, label: r.label, kind: r.kind }))}
                chart={result.chart}
                heroClass={result.heroClass}
                chosenId={result.actionId}
              />
            </>
          )}

          {!result && shown.end && (
            <>
              <div className="dh-pop rounded-xl border border-line bg-panel p-4">
                <div className="text-lg font-semibold">{shown.end.text}</div>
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
        </>
      }
      mobileBar={showNext ? <NextButton onClick={next} disabled={pending}>{continueLabel}</NextButton> : undefined}
    />
  );
}
