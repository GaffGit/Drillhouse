import type { Grade } from "@/poker/grading";
import { actionLabel, type ActionKind, type SpotDef } from "@/poker/tree";
import type { AnswerResult } from "@/app/drill/actions";
import { fmtBb, fmtPct, fmtSignedBb } from "./format";

export const GRADE_STYLE: Record<Grade, { label: string; text: string; bg: string }> = {
  correct: { label: "Correct", text: "text-grade-correct", bg: "bg-grade-correct" },
  inaccuracy: { label: "Inaccuracy", text: "text-grade-inaccuracy", bg: "bg-grade-inaccuracy" },
  mistake: { label: "Mistake", text: "text-grade-mistake", bg: "bg-grade-mistake" },
  blunder: { label: "Blunder", text: "text-grade-blunder", bg: "bg-grade-blunder" },
};

const BAR_COLOR: Record<ActionKind, string> = {
  fold: "bg-act-fold",
  call: "bg-act-call",
  raise: "bg-act-raise",
};

export function ResultPanel({ spot, result }: { spot: SpotDef; result: AnswerResult }) {
  const g = GRADE_STYLE[result.grade];
  const chosen = spot.actions.find((a) => a.id === result.actionId)!;
  return (
    <div className="rounded-xl border border-line bg-panel p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className={`text-2xl font-bold ${g.text}`}>{g.label}</div>
        <div className="text-sm text-muted">
          You chose <span className="text-text">{actionLabel(chosen, spot)}</span>
          {" · "}EV loss <span className="font-mono text-text">{fmtBb(result.evLoss, 3)}bb</span>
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
          {spot.actions.map((a) => {
            const r = result.strategy[a.id]!;
            const isChosen = a.id === result.actionId;
            const isBest = a.id === result.bestActionId;
            return (
              <tr key={a.id} className={isChosen ? "bg-panel-2" : ""}>
                <td className="py-1.5 pl-2">
                  {actionLabel(a, spot)}
                  {isChosen && <span className="ml-2 text-xs text-accent">you</span>}
                  {isBest && <span className="ml-2 text-xs text-grade-correct">best</span>}
                </td>
                <td className="py-1.5">
                  <div className="flex items-center gap-2">
                    <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-ink">
                      <div className={`h-full ${BAR_COLOR[a.kind]}`} style={{ width: fmtPct(r.freq) }} />
                    </div>
                    <span className="w-10 text-right font-mono text-xs">{fmtPct(r.freq)}</span>
                  </div>
                </td>
                <td className="py-1.5 pr-2 text-right font-mono">{fmtSignedBb(r.ev)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
