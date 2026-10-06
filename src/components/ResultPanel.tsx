import { DEFAULT_GRADING, type Grade, type GradeResult } from "@/poker/grading";
import { actionLabel, type SpotDef } from "@/poker/tree";
import type { AnswerResult } from "@/app/drill/actions";
import { fmtBb, fmtPct, fmtSignedBb } from "./format";

export const GRADE_STYLE: Record<Grade, { label: string; text: string; bg: string }> = {
  correct: { label: "Correct", text: "text-grade-correct", bg: "bg-grade-correct" },
  inaccuracy: { label: "Inaccuracy", text: "text-grade-inaccuracy", bg: "bg-grade-inaccuracy" },
  mistake: { label: "Mistake", text: "text-grade-mistake", bg: "bg-grade-mistake" },
  blunder: { label: "Blunder", text: "text-grade-blunder", bg: "bg-grade-blunder" },
};

// Frame, tint, icon and animation per grade: wrong answers should be impossible to miss.
const FRAME: Record<Grade, { box: string; icon: string; iconBg: string; anim: string }> = {
  correct: { box: "border-grade-correct/70 bg-grade-correct/10 shadow-[0_0_24px_rgba(63,207,142,0.25)]", icon: "✓", iconBg: "bg-grade-correct", anim: "dh-pop" },
  inaccuracy: { box: "border-grade-inaccuracy/70 bg-grade-inaccuracy/10 shadow-[0_0_24px_rgba(230,211,79,0.2)]", icon: "!", iconBg: "bg-grade-inaccuracy", anim: "dh-pop" },
  mistake: { box: "border-grade-mistake/80 bg-grade-mistake/10 shadow-[0_0_28px_rgba(240,145,60,0.35)]", icon: "✗", iconBg: "bg-grade-mistake", anim: "dh-shake" },
  blunder: { box: "border-grade-blunder bg-grade-blunder/15 shadow-[0_0_32px_rgba(240,84,76,0.45)]", icon: "✗", iconBg: "bg-grade-blunder", anim: "dh-shake" },
};

const BAR: Record<string, string> = {
  fold: "bg-act-fold", check: "bg-act-call", call: "bg-act-call",
  bet: "bg-act-raise", raise: "bg-act-raise", allin: "bg-act-raise",
};

export interface ResultRow {
  id: string;
  label: string;
  kind: string;
  freq: number;
  ev: number;
}

/** Grade banner plus the GTO frequency / EV table, shared by the preflop and postflop drills. */
export function GradedResult({ result, rows, compact = false }: {
  result: GradeResult & { actionId: string };
  rows: ResultRow[];
  /** Tighter spacing for the side panel. */
  compact?: boolean;
}) {
  const g = GRADE_STYLE[result.grade];
  const f = FRAME[result.grade];
  const chosen = rows.find((r) => r.id === result.actionId)!;
  const best = rows.find((r) => r.id === result.bestActionId)!;
  const main = rows.find((r) => r.id === result.mainActionId)!;
  const wrong = result.grade !== "correct";
  // The highest-EV play decides the grade; GTO's most frequent play is extra information.
  const mainDiffers = result.mainActionId !== result.bestActionId;

  const rarelyPlayed = wrong && result.chosenFreq < DEFAULT_GRADING.blunderBelowFreq - 1e-9;
  // Frequency tiebreak: about the same EV as the best play, but GTO plays that far more often.
  const rare = wrong && !rarelyPlayed && best.ev - chosen.ev <= DEFAULT_GRADING.closeEvBb + 1e-9;
  const message = !wrong
    ? result.byFreq
      ? `That's GTO's main play (${fmtPct(best.freq)}); the alternatives are about equal in EV but played much less.`
      : "That's the highest-EV play."
    : rare
      ? `Almost the same EV, but GTO plays ${best.label} much more often (${fmtPct(best.freq)} vs ${fmtPct(chosen.freq)}). A small inaccuracy.`
      : rarelyPlayed
      ? `GTO plays this only ${fmtPct(result.chosenFreq)} of the time here (under ${fmtPct(DEFAULT_GRADING.blunderBelowFreq)}), so it counts as a blunder${result.evLoss >= 0.005 ? `; it also loses ${fmtBb(result.evLoss, 2)}bb against the best play` : ""}.`
      : `You lost ${fmtBb(result.evLoss, 2)}bb compared with the best play.`;

  return (
    // key on the action restarts the entrance animation for every answer
    <div key={result.actionId} className={`${f.anim} rounded-xl border-2 ${compact ? "p-3" : "p-4"} ${f.box}`}>
      <div className="flex items-start gap-3">
        <div className={`flex shrink-0 items-center justify-center rounded-full font-black text-ink ${compact ? "h-8 w-8 text-lg" : "h-10 w-10 text-xl"} ${f.iconBg}`}>
          {f.icon}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3">
            <div className={`${compact ? "text-xl" : "text-2xl"} font-bold ${g.text}`}>{g.label}</div>
            <div className="text-sm text-muted">
              You chose <span className="font-semibold text-text">{chosen.label}</span>
              {" · "}EV loss <span className="font-mono text-text">{fmtBb(result.evLoss, 3)}bb</span>
            </div>
          </div>
          <p className="mt-1 text-sm">{message}</p>
          {wrong && (
            <p className="mt-1 text-sm">
              Best play: <span className="font-semibold text-grade-correct">{best.label}</span>{" "}
              <span className="font-mono text-muted">(EV {fmtSignedBb(best.ev)}bb)</span>
            </p>
          )}
          {mainDiffers && (
            <p className="mt-1 text-xs text-muted">
              GTO plays <span className="text-text">{main.label}</span> most often ({fmtPct(result.mainFreq)}), but its EV is lower.
            </p>
          )}
        </div>
      </div>

      <table className={`w-full ${compact ? "mt-2 text-xs" : "mt-4 text-sm"}`}>
        <thead className="text-left text-xs uppercase tracking-wide text-muted">
          <tr>
            <th className="pb-2 font-medium">Action</th>
            <th className={`${compact ? "w-[38%]" : "w-1/2"} pb-2 font-medium`}>GTO freq.</th>
            <th className="pb-2 text-right font-medium">EV (bb)</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const isChosen = r.id === result.actionId;
            const isBestRow = r.id === result.bestActionId;
            const rowTint = isChosen ? (wrong ? "bg-grade-blunder/15 ring-1 ring-inset ring-grade-blunder/50" : "bg-grade-correct/15 ring-1 ring-inset ring-grade-correct/50")
              : isBestRow && wrong ? "bg-grade-correct/10" : "";
            return (
              <tr key={r.id} className={rowTint}>
                <td className="py-1.5 pl-2">
                  {r.label}
                  {isChosen && <span className={`ml-2 text-xs font-semibold ${wrong ? "text-grade-blunder" : "text-grade-correct"}`}>you</span>}
                  {isBestRow && <span className="ml-2 text-xs font-semibold text-grade-correct">best</span>}
                  {r.id === result.mainActionId && mainDiffers && <span className="ml-2 text-xs text-muted">GTO most</span>}
                </td>
                <td className="py-1.5">
                  <div className="flex items-center gap-2">
                    <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-ink">
                      <div className={`h-full ${BAR[r.kind] ?? "bg-act-raise"}`} style={{ width: fmtPct(r.freq) }} />
                    </div>
                    <span className="w-9 shrink-0 text-right font-mono text-xs">{fmtPct(r.freq)}</span>
                  </div>
                </td>
                <td className="whitespace-nowrap py-1.5 pl-2 pr-2 text-right font-mono">{fmtSignedBb(r.ev)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** Preflop result: rows from the spot's action menu. */
export function ResultPanel({ spot, result, compact }: { spot: SpotDef; result: AnswerResult; compact?: boolean }) {
  const rows = spot.actions.map((a) => ({
    id: a.id, label: actionLabel(a, spot), kind: a.kind, freq: result.strategy[a.id]!.freq, ev: result.strategy[a.id]!.ev,
  }));
  return <GradedResult result={result} rows={rows} compact={compact} />;
}
