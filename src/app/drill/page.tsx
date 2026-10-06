import Link from "next/link";
import { connection } from "next/server";
import { matchingSpots, settingsFromParams, settingsToParams } from "@/poker/drillSettings";
import { dealHand } from "./actions";
import { DrillClient } from "./DrillClient";

export const metadata = { title: "Drill · Drillhouse" };

export default async function DrillPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  // Deal per request; without this Next would prerender a single fixed hand at build time.
  await connection();
  const raw = await searchParams;
  const settings = settingsFromParams({
    get: (k) => (typeof raw[k] === "string" ? raw[k] : null),
  });

  if (!matchingSpots(settings).length) {
    return (
      <div className="py-16 text-center">
        <p>No spots match these settings (the BB never opens, for example).</p>
        <Link href="/" className="mt-4 inline-block text-accent hover:underline">Change settings</Link>
      </div>
    );
  }

  const query = settingsToParams(settings).toString();
  const first = await dealHand(query);
  // key: a new settings query starts a fresh session instead of reusing client state.
  return <DrillClient key={query} initial={first} settings={settings} query={query} />;
}
