import Link from "next/link";
import { connection } from "next/server";
import { summarizeLeaks } from "@/poker/leaks";
import { summarizeSession } from "@/poker/session";
import { LeakList } from "@/components/LeakList";
import { getDb } from "@/db/db";
import { allAnswers, listSessions, recentMistakes } from "@/db/repo";
import { fmtBb } from "@/components/format";
import {
  GradeBar, MistakeList, SectionTitle, StatTiles, WeakSpots,
} from "@/components/SessionSummaryView";
import { SubmitButton } from "@/components/SubmitButton";
import { fmtDateTime, sessionLabel } from "@/components/sessionLabel";
import { startReview } from "@/app/drill/actions";

export const metadata = { title: "History · Drillhouse" };

const RECENT_MISTAKES = 20;

export default async function HistoryPage() {
  await connection();
  const db = getDb();
  const sessions = listSessions(db);

  if (!sessions.length) {
    return (
      <div className="py-16 text-center">
        <p className="text-muted">No sessions yet.</p>
        <Link href="/" className="mt-4 inline-block text-accent hover:underline">Start one</Link>
      </div>
    );
  }

  // All-time stats are computed in JS from every answer: fine for a single user's history.
  const everything = allAnswers(db);
  const allTime = summarizeSession(everything);
  const leaks = summarizeLeaks(everything);
  const mistakes = recentMistakes(db, RECENT_MISTAKES);
  const replayable = mistakes.filter((m) => !m.detail).length;

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold">History</h1>
        <p className="text-sm text-muted">All sessions combined.</p>
      </div>

      <StatTiles summary={allTime} />
      <GradeBar summary={allTime} />
      <LeakList leaks={leaks} title="Your leaks (all time)" />
      <WeakSpots spots={allTime.bySpot} limit={10} title="Weakest spots (all time)" />

      <section>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <SectionTitle>Recent mistakes</SectionTitle>
          {replayable > 0 && (
            <form action={startReview.bind(null, "recent")}>
              <SubmitButton variant="secondary">
                Replay {replayable === mistakes.length ? `these ${replayable}` : `the ${replayable} preflop ones`}
              </SubmitButton>
            </form>
          )}
        </div>
        <MistakeList mistakes={mistakes} />
      </section>

      <section>
        <SectionTitle>Sessions</SectionTitle>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-muted">
              <tr>
                <th className="pb-1 font-medium">Started</th>
                <th className="pb-1 font-medium">Drill</th>
                <th className="pb-1 text-right font-medium">Decisions</th>
                <th className="pb-1 text-right font-medium">Correct</th>
                <th className="pb-1 text-right font-medium">EV lost</th>
              </tr>
            </thead>
            <tbody>
              {sessions.map((s) => (
                <tr key={s.id} className="border-t border-line">
                  <td className="whitespace-nowrap py-1.5 pr-3">
                    <Link href={`/session/${s.id}`} className="text-accent hover:underline">
                      {fmtDateTime(s.startedAt)}
                    </Link>
                  </td>
                  <td className="py-1.5 pr-3 text-muted">{sessionLabel(s)}</td>
                  <td className="py-1.5 text-right font-mono">
                    {s.answered}
                    {!s.endedAt && <span className="ml-1 text-xs text-muted">(in progress)</span>}
                  </td>
                  <td className="py-1.5 text-right font-mono">{Math.round((s.correct / s.answered) * 100)}%</td>
                  <td className="py-1.5 text-right font-mono">{fmtBb(s.evLoss)}bb</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
