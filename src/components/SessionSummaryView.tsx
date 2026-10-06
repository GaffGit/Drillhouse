import { GRADES } from "@/poker/grading";
import type { AnswerRecord, SessionSummary, SpotStats } from "@/poker/session";
import { actionLabel, getSpot } from "@/poker/tree";
import { fmtBb } from "./format";
import { PlayingCard } from "./PlayingCard";
import { GRADE_STYLE } from "./ResultPanel";
import { anySpotTitle } from "./spotText";

export function SectionTitle({ children }: { children: React.ReactNode }) {
  return <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted">{children}</h2>;
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-line bg-panel p-3">
      <div className="text-xs uppercase tracking-wide text-muted">{label}</div>
      <div className="mt-1 font-mono text-2xl">{value}</div>
    </div>
  );
}

export function StatTiles({ summary }: { summary: SessionSummary }) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      <Stat label="Decisions" value={String(summary.hands)} />
      <Stat label="Correct" value={`${Math.round(summary.accuracy * 100)}%`} />
      <Stat label="EV lost" value={`${fmtBb(summary.totalEvLoss)}bb`} />
      <Stat label="Per decision" value={`${fmtBb(summary.avgEvLoss, 3)}bb`} />
    </div>
  );
}

export function GradeBar({ summary }: { summary: SessionSummary }) {
  return (
    <section>
      <SectionTitle>Grades</SectionTitle>
      <div className="flex h-3 overflow-hidden rounded-full bg-panel">
        {GRADES.map((g) =>
          summary.grades[g] ? (
            <div
              key={g}
              className={GRADE_STYLE[g].bg}
              style={{ width: `${(summary.grades[g] / summary.hands) * 100}%` }}
              title={`${GRADE_STYLE[g].label}: ${summary.grades[g]}`}
            />
          ) : null,
        )}
      </div>
      <div className="mt-2 flex flex-wrap gap-4 text-sm">
        {GRADES.map((g) => (
          <span key={g} className={GRADE_STYLE[g].text}>
            {GRADE_STYLE[g].label} <span className="font-mono">{summary.grades[g]}</span>
          </span>
        ))}
      </div>
    </section>
  );
}

/** Spots where something went wrong, worst first. Renders nothing if every spot was clean. */
export function WeakSpots({ spots, limit, title = "Weakest spots" }: { spots: SpotStats[]; limit: number; title?: string }) {
  const weak = spots.filter((s) => s.evLoss > 0 || s.correct < s.hands).slice(0, limit);
  if (!weak.length) return null;
  return (
    <section>
      <SectionTitle>{title}</SectionTitle>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-left text-xs text-muted">
            <tr>
              <th className="pb-1 font-medium">Spot</th>
              <th className="pb-1 text-right font-medium">Decisions</th>
              <th className="pb-1 text-right font-medium">Correct</th>
              <th className="pb-1 text-right font-medium">EV lost</th>
              <th className="pb-1 text-right font-medium">Per decision</th>
            </tr>
          </thead>
          <tbody>
            {weak.map((s) => (
              <tr key={s.spotId} className="border-t border-line">
                <td className="py-1.5">{anySpotTitle(s.spotId)}</td>
                <td className="py-1.5 text-right font-mono">{s.hands}</td>
                <td className="py-1.5 text-right font-mono">{Math.round((s.correct / s.hands) * 100)}%</td>
                <td className="py-1.5 text-right font-mono">{fmtBb(s.evLoss)}bb</td>
                <td className="py-1.5 text-right font-mono">{fmtBb(s.evLoss / s.hands, 3)}bb</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function MistakeList({ mistakes }: { mistakes: AnswerRecord[] }) {
  if (!mistakes.length) return <p className="text-sm text-muted">None. Every answer was graded correct.</p>;
  return (
    <ul className="space-y-2">
      {mistakes.map((m, i) => {
        // Postflop answers carry their own labels; old preflop answers can reference sizes the
        // tree no longer has, so fall back to the raw id.
        const label = (id: string) => {
          if (m.detail) return m.detail.labels[id] ?? id;
          const spot = getSpot(m.spotId);
          const a = spot.actions.find((x) => x.id === id);
          return a ? actionLabel(a, spot) : id;
        };
        const g = GRADE_STYLE[m.grade];
        return (
          <li key={i} className="flex flex-wrap items-center gap-3 rounded-lg border border-line bg-panel p-2.5">
            <div className="flex gap-1">
              <PlayingCard card={m.cards[0]} size="sm" />
              <PlayingCard card={m.cards[1]} size="sm" />
            </div>
            <div className="min-w-40 flex-1">
              <div className="text-sm font-medium">{anySpotTitle(m.spotId)}</div>
              {m.detail && (
                <div className="mt-0.5 font-mono text-xs text-muted">Board {m.detail.board.join(" ")}</div>
              )}
              <div className="text-xs text-muted">
                You: <span className="text-text">{label(m.actionId)}</span> · Best:{" "}
                <span className="text-text">{label(m.bestActionId)}</span>
              </div>
            </div>
            <div className="text-right">
              <div className={`text-sm font-semibold ${g.text}`}>{g.label}</div>
              <div className="font-mono text-xs text-muted">−{fmtBb(m.evLoss, 3)}bb</div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/** Full single-session summary. `actions` renders next to the mistakes heading (e.g. a replay button). */
export function SessionSummaryView({ summary, actions }: { summary: SessionSummary; actions?: React.ReactNode }) {
  return (
    <div className="space-y-6">
      <StatTiles summary={summary} />
      <GradeBar summary={summary} />
      <WeakSpots spots={summary.bySpot} limit={5} />
      <section>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <SectionTitle>Mistakes to review ({summary.mistakes.length})</SectionTitle>
          {actions}
        </div>
        <MistakeList mistakes={summary.mistakes} />
      </section>
    </div>
  );
}
