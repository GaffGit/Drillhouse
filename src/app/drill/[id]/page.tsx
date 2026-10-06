import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { getDb } from "@/db/db";
import { getAnswers, getSession } from "@/db/repo";
import { sessionLabel } from "@/components/sessionLabel";
import { settingsFromParams } from "@/poker/drillSettings";
import { dealHand } from "../actions";
import { DrillClient } from "../DrillClient";
import { currentPostflopHand } from "../postflopActions";
import { PostflopDrillClient } from "../PostflopDrillClient";
import { currentFullHand } from "../fullActions";
import { FullDrillClient } from "../FullDrillClient";

export const metadata = { title: "Drill · Drillhouse" };

export default async function DrillSessionPage({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  const id = Number((await params).id);
  const db = getDb();
  const session = Number.isInteger(id) ? getSession(db, id) : undefined;
  if (!session) notFound();

  // Resume after a refresh: answers so far come from the DB.
  // Answers so far (for the tally and the session log), with your EV vs the best EV.
  const answers = getAnswers(db, id).map(({ spotId, handClass, cards, actionId, bestActionId, grade, evLoss, detail, strategy, handNo }) => ({
    spotId, handClass, cards, actionId, bestActionId, grade, evLoss, handNo,
    ...(detail ? { detail } : {}),
    evs: { chosen: strategy[actionId]?.ev ?? 0, best: strategy[bestActionId]?.ev ?? 0 },
  }));

  const game = session.reviewQueue ? "preflop" : settingsFromParams(new URLSearchParams(session.settings)).game;
  if (game === "full") {
    if (session.endedAt) redirect(`/session/${id}`);
    const view = await currentFullHand(id);
    return <FullDrillClient label={sessionLabel(session)} initialAnswers={answers} initial={view} />;
  }

  if (game === "postflop") {
    if (session.endedAt) redirect(`/session/${id}`);
    const view = await currentPostflopHand(id);
    return <PostflopDrillClient label={sessionLabel(session)} initialAnswers={answers} initial={view} />;
  }

  if (answers.length >= session.handCount) redirect(`/session/${id}`);

  const first = await dealHand(id);
  return (
    <DrillClient
      sessionId={id}
      label={sessionLabel(session)}
      handCount={session.handCount}
      initialAnswers={answers}
      initial={first}
    />
  );
}
