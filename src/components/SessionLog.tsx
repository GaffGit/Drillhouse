import type { Card } from "@/poker/cards";
import type { AnswerRecord } from "@/poker/session";
import { actionLabel, getSpot } from "@/poker/tree";
import { fmtBb, fmtSignedBb } from "./format";
import { PlayingCard } from "./PlayingCard";
import { GRADE_STYLE } from "./ResultPanel";
import { anySpotTitle } from "./spotText";

/** Action label for a stored answer: postflop answers carry their own, preflop come from the spot. */
function labelOf(a: AnswerRecord, id: string): string {
  if (a.detail) return a.detail.labels[id] ?? id;
  try {
    const spot = getSpot(a.spotId);
    const act = spot.actions.find((x) => x.id === id);
    return act ? actionLabel(act, spot) : id;
  } catch {
    return id;
  }
}

function titleOf(a: AnswerRecord): string {
  try {
    return anySpotTitle(a.spotId);
  } catch {
    return a.spotId;
  }
}

/** This session's decisions, newest first: cards, board, your play vs the best, EV and grade. */
export function SessionLog({ answers }: { answers: AnswerRecord[] }) {
  if (!answers.length) return null;
  const rows = [...answers].reverse();
  return (
    <section className="rounded-xl border border-line bg-panel p-3">
      <div className="mb-2 flex items-baseline justify-between">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">This session</h3>
        <span className="font-mono text-xs text-muted">{answers.length} decisions</span>
      </div>
      <ul className="max-h-72 space-y-1.5 overflow-y-auto pr-1">
        {rows.map((a, i) => {
          const g = GRADE_STYLE[a.grade];
          const wrong = a.grade !== "correct";
          return (
            <li key={answers.length - i} className="rounded-lg bg-panel-2 p-2 text-xs">
              <div className="flex items-start gap-2">
                <div className="flex shrink-0 gap-0.5">
                  <PlayingCard card={a.cards[0]} size="sm" />
                  <PlayingCard card={a.cards[1]} size="sm" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium text-text" title={titleOf(a)}>{titleOf(a)}</div>
                  {a.detail && a.detail.board.length > 0 && (
                    <div className="mt-0.5 flex gap-0.5">
                      {(a.detail.board as Card[]).map((c) => <MiniCard key={c} card={c} />)}
                    </div>
                  )}
                  <div className="mt-0.5 text-muted">
                    You: <span className={wrong ? "text-grade-blunder" : "text-grade-correct"}>{labelOf(a, a.actionId)}</span>
                    {wrong && <> · Best: <span className="text-text">{labelOf(a, a.bestActionId)}</span></>}
                  </div>
                  {a.evs && (
                    <div className="font-mono text-muted">
                      EV {fmtSignedBb(a.evs.chosen)}{wrong && <> (best {fmtSignedBb(a.evs.best)})</>}
                    </div>
                  )}
                </div>
                <div className="shrink-0 text-right">
                  <div className={`font-semibold ${g.text}`}>{g.label}</div>
                  {a.evLoss > 0.005 && <div className="font-mono text-muted">−{fmtBb(a.evLoss, 2)}bb</div>}
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

const SUIT_COLOR: Record<string, string> = { s: "text-slate-900", h: "text-red-600", d: "text-blue-600", c: "text-green-700" };
const SUIT_SYMBOL: Record<string, string> = { s: "♠", h: "♥", d: "♦", c: "♣" };

/** Tiny inline board card. */
function MiniCard({ card }: { card: Card }) {
  return (
    <span className={`inline-flex h-5 w-4 items-center justify-center rounded-[3px] bg-white text-[9px] font-bold leading-none ${SUIT_COLOR[card[1]!]}`}>
      {card[0] === "T" ? "10" : card[0]}
      {SUIT_SYMBOL[card[1]!]}
    </span>
  );
}
