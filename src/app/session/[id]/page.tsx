import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { summarizeSession } from "@/poker/session";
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

  const summary = summarizeSession(getAnswers(db, id));
  const done = summary.hands >= session.handCount;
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
              Continue ({summary.hands}/{session.handCount})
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

      {summary.hands ? (
        <SessionSummaryView
          summary={summary}
          actions={
            summary.mistakes.length > 0 && (
              <form action={startReview.bind(null, id)}>
                <SubmitButton variant="secondary">Replay these {summary.mistakes.length} mistakes</SubmitButton>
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
