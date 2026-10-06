import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { getDb } from "@/db/db";
import { getAnswers, getSession } from "@/db/repo";
import { sessionLabel } from "@/components/sessionLabel";
import { dealHand } from "../actions";
import { DrillClient } from "../DrillClient";

export const metadata = { title: "Drill · Drillhouse" };

export default async function DrillSessionPage({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  const id = Number((await params).id);
  const db = getDb();
  const session = Number.isInteger(id) ? getSession(db, id) : undefined;
  if (!session) notFound();

  // Resume after a refresh: answers so far come from the DB.
  const answers = getAnswers(db, id).map(({ spotId, handClass, cards, actionId, bestActionId, grade, evLoss }) => ({
    spotId, handClass, cards, actionId, bestActionId, grade, evLoss,
  }));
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
