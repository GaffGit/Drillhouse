import { GRADES } from "@/poker/grading";
import type { SessionSummary } from "@/poker/session";
import { actionLabel, getSpot } from "@/poker/tree";
import { fmtBb } from "./format";
import { PlayingCard } from "./PlayingCard";
import { GRADE_STYLE } from "./ResultPanel";
import { spotTitle } from "./spotText";

const MAX_WEAK_SPOTS = 5;

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-line bg-panel p-3">
      <div className="text-xs uppercase tracking-wide text-muted">{label}</div>
      <div className="mt-1 font-mono text-2xl">{value}</div>
    </div>
  );
}

export function SessionSummaryView({ summary }: { summary: SessionSummary }) {
  const weak = summary.bySpot.filter((s) => s.evLoss > 0 || s.correct < s.hands).slice(0, MAX_WEAK_SPOTS);

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Session complete</h1>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Hands" value={String(summary.hands)} />
        <Stat label="Correct" value={`${Math.round(summary.accuracy * 100)}%`} />
        <Stat label="EV lost" value={`${fmtBb(summary.totalEvLoss)}bb`} />
        <Stat label="Per hand" value={`${fmtBb(summary.avgEvLoss, 3)}bb`} />
      </div>

      <section>
        <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted">Grades</h2>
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

      {weak.length > 0 && (
        <section>
          <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted">Weakest spots</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-muted">
                <tr>
                  <th className="pb-1 font-medium">Spot</th>
                  <th className="pb-1 text-right font-medium">Hands</th>
                  <th className="pb-1 text-right font-medium">Correct</th>
                  <th className="pb-1 text-right font-medium">EV lost</th>
                </tr>
              </thead>
              <tbody>
                {weak.map((s) => (
                  <tr key={s.spotId} className="border-t border-line">
                    <td className="py-1.5">{spotTitle(getSpot(s.spotId))}</td>
                    <td className="py-1.5 text-right font-mono">{s.hands}</td>
                    <td className="py-1.5 text-right font-mono">{Math.round((s.correct / s.hands) * 100)}%</td>
                    <td className="py-1.5 text-right font-mono">{fmtBb(s.evLoss)}bb</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section>
        <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted">
          Mistakes to review ({summary.mistakes.length})
        </h2>
        {summary.mistakes.length === 0 ? (
          <p className="text-sm text-muted">None. Every answer was graded correct.</p>
        ) : (
          <ul className="space-y-2">
            {summary.mistakes.map((m, i) => {
              const spot = getSpot(m.spotId);
              const label = (id: string) => actionLabel(spot.actions.find((a) => a.id === id)!, spot);
              const g = GRADE_STYLE[m.grade];
              return (
                <li key={i} className="flex flex-wrap items-center gap-3 rounded-lg border border-line bg-panel p-2.5">
                  <div className="flex gap-1">
                    <PlayingCard card={m.cards[0]} size="sm" />
                    <PlayingCard card={m.cards[1]} size="sm" />
                  </div>
                  <div className="min-w-40 flex-1">
                    <div className="text-sm font-medium">{spotTitle(spot)}</div>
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
        )}
      </section>
    </div>
  );
}
