import { connection } from "next/server";
import { settingsFromParams } from "@/poker/drillSettings";
import { POT_TYPES } from "@/poker/postflop";
import { getPostflopDb, listFlops } from "@/solutions/postflopStore";
import { SettingsForm } from "@/components/SettingsForm";

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await connection();
  const raw = await searchParams;
  const postflopFlops = Object.fromEntries(POT_TYPES.map((p) => {
    const db = getPostflopDb(p.id);
    return [p.id, db ? listFlops(db).length : 0];
  }));
  const fromUrl = Object.keys(raw).length
    ? settingsFromParams({ get: (k) => (typeof raw[k] === "string" ? raw[k] : null) })
    : null;

  return (
    <div className="mx-auto max-w-xl py-8">
      <h1 className="text-3xl font-bold tracking-tight">
        Drill<span className="text-accent">house</span>
      </h1>
      <p className="mt-2 text-muted">
        6-max cash · 100bb. Pick what to practise, then play through a session.
      </p>
      <div className="mt-6">
        <SettingsForm initial={fromUrl} postflopFlops={postflopFlops} />
      </div>
    </div>
  );
}
