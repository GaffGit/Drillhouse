"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState, useTransition } from "react";
import type { Card } from "@/poker/cards";
import { summarizeSession, type AnswerRecord } from "@/poker/session";
import { fmtBb, fmtPct, fmtSignedBb } from "@/components/format";
import { ChipStack } from "@/components/ChipStack";
import { DealerButton } from "@/components/DealerButton";
import { PlayingCard } from "@/components/PlayingCard";
import { GRADE_STYLE } from "@/components/ResultPanel";
import { answerPostflop, nextPostflopHand, type PostflopAnswer, type PostflopView } from "./postflopActions";

const KIND_STYLE: Record<string, { button: string; bar: string }> = {
  fold: { button: "bg-act-fold/90 hover:bg-act-fold", bar: "bg-act-fold" },
  check: { button: "bg-act-call/90 hover:bg-act-call", bar: "bg-act-call" },
  call: { button: "bg-act-call/90 hover:bg-act-call", bar: "bg-act-call" },
  bet: { button: "bg-act-raise/80 hover:bg-act-raise", bar: "bg-act-raise" },
  raise: { button: "bg-act-raise/90 hover:bg-act-raise", bar: "bg-act-raise" },
  allin: { button: "bg-act-raise hover:brightness-110", bar: "bg-act-raise" },
};

function CardBack() {
  return (
    <div className="flex h-20 w-14 items-center justify-center rounded-md border-2 border-white/20 bg-[repeating-linear-gradient(45deg,#1f3a5f_0_6px,#24456f_6px_12px)] shadow-lg shadow-black/40 sm:h-24 sm:w-16" />
  );
}

function CardSlot() {
  return <div className="h-20 w-14 rounded-md border border-dashed border-white/15 sm:h-24 sm:w-16" />;
}

function Seat({ name, stack, bet, cards, hidden, hero }: {
  name: string; stack: number; bet: number; cards: [Card, Card]; hidden: boolean; hero?: boolean;
}) {
  return (
    <div className="flex flex-col items-center gap-2">
      <div className="flex gap-1.5">
        {hidden ? <><CardBack /><CardBack /></> : <><PlayingCard card={cards[0]} /><PlayingCard card={cards[1]} /></>}
      </div>
      <div className={`relative rounded-lg border px-3 py-1 text-center text-sm ${hero ? "border-accent bg-panel-2" : "border-line bg-panel"}`}>
        <span className="font-semibold">{name}</span>
        <span className="ml-2 font-mono text-xs">{fmtBb(stack, 2)}bb</span>
      </div>
      {bet ? <ChipStack bb={bet} /> : <div className="h-5" />}
    </div>
  );
}

function Board({ view }: { view: PostflopView }) {
  const slots = [0, 1, 2, 3, 4];
  return (
    <div className="flex flex-col items-center gap-2">
      <div className="flex gap-1.5">
        {slots.map((i) => (view.board[i] ? <PlayingCard key={i} card={view.board[i]!} /> : <CardSlot key={i} />))}
      </div>
      <div className="rounded-full bg-black/30 px-3 py-1 text-sm">
        Pot <span className="font-semibold">{fmtBb(view.table.potBb, 2)}bb</span>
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

function Result({ res }: { res: PostflopAnswer }) {
  const g = GRADE_STYLE[res.grade];
  const chosen = res.rows.find((r) => r.id === res.actionId)!;
  return (
    <div className="rounded-xl border border-line bg-panel p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className={`text-2xl font-bold ${g.text}`}>{g.label}</div>
        <div className="text-sm text-muted">
          You chose <span className="text-text">{chosen.label}</span>
          {" · "}EV loss <span className="font-mono text-text">{fmtBb(res.evLoss, 3)}bb</span>
        </div>
      </div>
      <table className="mt-4 w-full text-sm">
        <thead className="text-left text-xs uppercase tracking-wide text-muted">
          <tr>
            <th className="pb-2 font-medium">Action</th>
            <th className="w-1/2 pb-2 font-medium">GTO frequency</th>
            <th className="pb-2 text-right font-medium">EV (bb)</th>
          </tr>
        </thead>
        <tbody>
          {res.rows.map((r) => (
            <tr key={r.id} className={r.id === res.actionId ? "bg-panel-2" : ""}>
              <td className="py-1.5 pl-2">
                {r.label}
                {r.id === res.actionId && <span className="ml-2 text-xs text-accent">you</span>}
                {r.id === res.bestActionId && <span className="ml-2 text-xs text-grade-correct">best</span>}
              </td>
              <td className="py-1.5">
                <div className="flex items-center gap-2">
                  <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-ink">
                    <div className={`h-full ${KIND_STYLE[r.kind]?.bar}`} style={{ width: fmtPct(r.freq) }} />
                  </div>
                  <span className="w-10 text-right font-mono text-xs">{fmtPct(r.freq)}</span>
                </div>
              </td>
              <td className="py-1.5 pr-2 text-right font-mono">{fmtSignedBb(r.ev)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

interface Props {
  label: string;
  initialAnswers: AnswerRecord[];
  initial: PostflopView;
}

export function PostflopDrillClient({ label, initialAnswers, initial }: Props) {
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
        const r = await answerPostflop(sessionId, actionId);
        setResult(r);
        setAnswers((a) => [...a, {
          spotId: "", handClass: "", cards: view.heroCards, actionId, bestActionId: r.bestActionId, grade: r.grade, evLoss: r.evLoss,
        }]);
      } catch (e) {
        setError(String(e));
      }
    });
  }, [result, pending, view, sessionId]);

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
    startTransition(async () => {
      try {
        setView(await nextPostflopHand(sessionId));
        setError(null);
      } catch (e) {
        setError(String(e));
      }
    });
  }, [pending, result, view, sessionId, router]);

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

  return (
    <div>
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

      <div className="relative mx-auto my-4 flex max-w-3xl flex-col items-center gap-4 rounded-[48px] border-[10px] border-felt-rim bg-felt px-4 py-5 shadow-inner shadow-black/50">
        {/* Dealer button, always on the felt: beside the player on the button, or off to the side
            when the button folded preflop (CO vs BB, SB vs BB). */}
        <DealerButton
          className={`absolute ${
            shown.villainPosition === "BTN" ? "left-[calc(50%+5.5rem)] top-[22%]"
              : shown.heroPosition === "BTN" ? "left-[calc(50%+5.5rem)] top-[78%]"
                : "left-[8%] top-1/2"
          } -translate-y-1/2`}
        />
        <Seat name={shown.villainPosition} stack={t.stacksBb[1]} bet={t.streetBetsBb[1]}
          cards={shown.end?.villainCards ?? shown.heroCards} hidden={!shown.end} />
        <Board view={shown} />
        <Seat name={`${shown.heroPosition} (you)`} stack={t.stacksBb[0]} bet={t.streetBetsBb[0]}
          cards={shown.heroCards} hidden={false} hero />
      </div>

      <div className="mx-auto max-w-2xl space-y-4">
        <ActionLog view={shown} />

        {shown.decision && !result && (
          <div className="flex flex-wrap justify-center gap-3">
            {shown.decision.actions.map((a, i) => (
              <button
                key={a.id}
                onClick={() => answer(a.id)}
                disabled={pending}
                className={`${KIND_STYLE[a.kind]?.button} min-w-28 rounded-md px-4 py-3 font-semibold text-white disabled:opacity-50`}
              >
                {a.label}
                <span className="ml-2 text-xs font-normal opacity-70">{i + 1}</span>
              </button>
            ))}
          </div>
        )}

        {result && (
          <>
            <Result res={result} />
            <div className="flex justify-end">
              <button onClick={next} className="rounded-md bg-accent px-5 py-2.5 font-semibold text-ink hover:brightness-110">
                Continue <span className="ml-1 text-xs font-normal opacity-70">Enter</span>
              </button>
            </div>
          </>
        )}

        {!result && shown.end && (
          <div className="rounded-xl border border-line bg-panel p-4">
            <div className="text-lg font-semibold">{shown.end.text}</div>
            {shown.end.heroHand && (
              <p className="mt-1 text-sm text-muted">
                You: <span className="text-text">{shown.end.heroHand}</span> · {shown.villainPosition}:{" "}
                <span className="text-text">{shown.end.villainHand}</span>
              </p>
            )}
            <div className="mt-3 flex justify-end">
              <button onClick={next} disabled={pending} className="rounded-md bg-accent px-5 py-2.5 font-semibold text-ink hover:brightness-110 disabled:opacity-50">
                {shown.end.sessionDone ? "See summary" : "Next hand"} <span className="ml-1 text-xs font-normal opacity-70">Enter</span>
              </button>
            </div>
          </div>
        )}

        {error && <p className="text-sm text-grade-blunder">Error: {error}</p>}
      </div>
    </div>
  );
}
