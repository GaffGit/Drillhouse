import type { Card } from "@/poker/cards";
import { GRADES } from "@/poker/grading";
import { groupHands, type AnswerRecord, type HandGroup } from "@/poker/session";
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

/** Hand title: the first decision's spot ("BB vs CO open") or, postflop-only, the pot ("BTN vs BB"). */
function titleOf(h: HandGroup): string {
  const first = h.decisions[0]!;
  if (first.detail) {
    const [, raiser, , caller] = first.detail.potType.split("_");
    return `${raiser} vs ${caller} (as ${first.detail.heroPosition})`;
  }
  try {
    return anySpotTitle(first.spotId);
  } catch {
    return first.spotId;
  }
}

const STREET_TAG: Record<string, string> = { flop: "Flop", turn: "Turn", river: "River" };

/** This session's hands, newest first: one card per hand with each decision and the board so far. */
export function SessionLog({ answers }: { answers: AnswerRecord[] }) {
  if (!answers.length) return null;
  const hands = groupHands(answers).reverse();
  return (
    <section className="rounded-xl border border-line bg-panel p-3">
      <div className="mb-2 flex items-baseline justify-between">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">This session</h3>
        <span className="font-mono text-xs text-muted">{hands.length} hands · {answers.length} decisions</span>
      </div>
      <ul className="max-h-80 space-y-1.5 overflow-y-auto pr-1">
        {hands.map((h) => {
          // Worst grade and total EV lost in the hand.
          const worst = h.decisions.reduce((w, d) => (GRADES.indexOf(d.grade) > GRADES.indexOf(w) ? d.grade : w), h.decisions[0]!.grade);
          const lost = h.decisions.reduce((s, d) => s + d.evLoss, 0);
          // The board as far as the hand was played: the last postflop decision's board.
          const lastPost = [...h.decisions].reverse().find((d) => d.detail && d.detail.board.length);
          const board = (lastPost?.detail?.board ?? []) as Card[];
          return (
            <li key={h.key} className="rounded-lg bg-panel-2 p-2 text-xs">
              <div className="flex items-start gap-2">
                <div className="flex shrink-0 gap-0.5">
                  <PlayingCard card={h.cards[0]} size="sm" />
                  <PlayingCard card={h.cards[1]} size="sm" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium text-text" title={titleOf(h)}>{titleOf(h)}</div>
                  {board.length > 0 && (
                    <div className="mt-0.5 flex gap-0.5">{board.map((c) => <MiniCard key={c} card={c} />)}</div>
                  )}
                </div>
                <div className="shrink-0 text-right">
                  <div className={`font-semibold ${GRADE_STYLE[worst].text}`}>{GRADE_STYLE[worst].label}</div>
                  {lost > 0.005 && <div className="font-mono text-muted">−{fmtBb(lost, 2)}bb</div>}
                </div>
              </div>

              <ul className="mt-1.5 space-y-0.5 border-t border-line/60 pt-1.5">
                {h.decisions.map((d, i) => {
                  const wrong = d.grade !== "correct";
                  return (
                    <li key={i} className="flex items-baseline gap-1.5">
                      <span className="w-9 shrink-0 text-[10px] uppercase tracking-wide text-muted">
                        {d.detail ? STREET_TAG[d.detail.street] : "Pre"}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className={wrong ? "text-grade-blunder" : "text-grade-correct"}>{labelOf(d, d.actionId)}</span>
                        {wrong && <span className="text-muted"> · best {labelOf(d, d.bestActionId)}</span>}
                      </span>
                      {d.evs && (
                        <span className="shrink-0 font-mono text-muted" title={wrong ? `best ${fmtSignedBb(d.evs.best)}` : undefined}>
                          EV {fmtSignedBb(d.evs.chosen)}
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>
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
