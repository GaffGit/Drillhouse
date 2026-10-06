import { connection } from "next/server";
import { dealHand } from "./actions";
import { DrillClient } from "./DrillClient";

export const metadata = { title: "Drill · Drillhouse" };

export default async function DrillPage() {
  // Deal per request; without this Next would prerender a single fixed hand at build time.
  await connection();
  const first = await dealHand();
  return <DrillClient initial={first} />;
}
