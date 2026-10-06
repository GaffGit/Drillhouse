import { LEAK_LABELS, LEAK_TIPS, contextLabel, practiceSettings, type LeakStat } from "@/poker/leaks";
import { settingsToParams } from "@/poker/drillSettings";
import { startSession } from "@/app/drill/actions";
import { fmtBb, fmtPct } from "./format";
import { SectionTitle } from "./SessionSummaryView";
import { SubmitButton } from "./SubmitButton";

/** Your leaks, biggest EV loss first, each with a button that starts a targeted session. */
export function LeakList({ leaks, limit = 8, title = "Your leaks" }: { leaks: LeakStat[]; limit?: number; title?: string }) {
  const shown = leaks.slice(0, limit);
  return (
    <section>
      <SectionTitle>{title}</SectionTitle>
      {shown.length === 0 ? (
        <p className="text-sm text-muted">No patterns yet: leaks show up once you have some non-correct answers.</p>
      ) : (
        <ul className="space-y-2">
          {shown.map((l) => {
            const rate = l.decisions ? l.count / l.decisions : 0;
            const where = l.potTypes.length
              ? l.potTypes.map((p) => p.split("_").slice(1).join(" ")).join(", ")
              : l.positions.join(", ");
            return (
              <li key={l.key} className="flex flex-wrap items-center gap-3 rounded-lg border border-line bg-panel p-3">
                <div className="min-w-48 flex-1">
                  <div className="font-semibold">
                    {LEAK_LABELS[l.type]} <span className="font-normal text-muted">· {contextLabel(l.context)}</span>
                  </div>
                  <div className="text-xs text-muted">
                    {LEAK_TIPS[l.type]}{where ? ` Seen as/in: ${where}.` : ""}
                  </div>
                </div>
                <div className="text-right font-mono text-xs">
                  <div>
                    <span className="text-text">{l.count}</span>
                    <span className="text-muted"> of {l.decisions} decisions ({fmtPct(rate)})</span>
                  </div>
                  <div className="text-grade-blunder">−{fmtBb(l.evLoss, 2)}bb</div>
                </div>
                <form action={startSession.bind(null, settingsToParams(practiceSettings(l)).toString())}>
                  <SubmitButton variant="secondary">Practice</SubmitButton>
                </form>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
