import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { settingsFromParams } from "@/poker/drillSettings";
import { summarizeLeaks } from "@/poker/leaks";
import { summarizeSession } from "@/poker/session";
import { LeakList } from "@/components/LeakList";
import { getDb } from "@/db/db";
import { getAnswers, getSession } from "@/db/repo";
import { getSolutions } from "@/solutions/load";
import { PlaceholderBanner } from "@/components/PlaceholderBanner";
import { SessionSummaryView } from "@/components/SessionSummaryView";
import { SubmitButton } from "@/components/SubmitButton";
import { fmtDateTime, sessionLabel } from "@/components/sessionLabel";
import { startReview, startSession } from "@/app/drill/actions";

export const metadata = { title: "Session · Drillhouse" };

export default async function SessionPage({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  const id = Number((await params).id);
  const db = getDb();
  const session = Number.isInteger(id) ? getSession(db, id) : undefined;
  if (!session) notFound();

  const answers = getAnswers(db, id);
  const summary = summarizeSession(answers);
  // Postflop and full-hand sessions count finished hands; preflop sessions count answers.
  const postflop = answers.some((a) => a.detail) || settingsFromParams(new URLSearchParams(session.settings)).game !== "preflop";
  // Postflop sessions count finished hands (several decisions each); preflop ones count answers.
  const progress = postflop && !session.reviewQueue ? session.handsDone : summary.hands;
  const done = session.endedAt !== null || progress >= session.handCount;
  const replayable = summary.mistakes.filter((m) => !m.detail).length;
  const placeholder = [...getSolutions().values()].some((s) => s.meta.placeholder);

  return (
    <div>
      {placeholder && <PlaceholderBanner />}
      <div className="mb-6 flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold">{done ? "Session complete" : "Session in progress"}</h1>
          <p className="text-sm text-muted">
            {sessionLabel(session)} · {fmtDateTime(session.startedAt)}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {!done && (
            <Link href={`/drill/${id}`} className="rounded-md bg-accent px-4 py-2 text-sm font-semibold text-ink">
              Continue ({progress}/{session.handCount})
            </Link>
          )}
          {done && !session.reviewQueue && (
            <form action={startSession.bind(null, session.settings)}>
              <SubmitButton>Same settings again</SubmitButton>
            </form>
          )}
          <Link
            href={session.reviewQueue ? "/" : `/?${session.settings}`}
            className="rounded-md border border-line px-4 py-2 text-sm hover:bg-panel"
          >
            New session
          </Link>
        </div>
      </div>

      {summary.hands > 0 && (
        <div className="mb-6">
          <LeakList leaks={summarizeLeaks(answers)} limit={5} title="Leaks this session" />
        </div>
      )}

      {summary.hands ? (
        <SessionSummaryView
          summary={summary}
          actions={
            replayable > 0 && (
              <form action={startReview.bind(null, id)}>
                <SubmitButton variant="secondary">
                  Replay {replayable === summary.mistakes.length ? `these ${replayable}` : `the ${replayable} preflop`} mistakes
                </SubmitButton>
              </form>
            )
          }
        />
      ) : (
        <p className="text-muted">No hands answered yet.</p>
      )}
    </div>
  );
}
