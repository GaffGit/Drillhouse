import { settingsFromParams } from "@/poker/drillSettings";
import { SettingsForm } from "@/components/SettingsForm";

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const raw = await searchParams;
  const fromUrl = Object.keys(raw).length
    ? settingsFromParams({ get: (k) => (typeof raw[k] === "string" ? raw[k] : null) })
    : null;

  return (
    <div className="mx-auto max-w-xl py-8">
      <h1 className="text-3xl font-bold tracking-tight">
        Drill<span className="text-accent">house</span>
      </h1>
      <p className="mt-2 text-muted">
        6-max cash · 100bb · preflop. Pick what to practise, then play through a session.
      </p>
      <div className="mt-6">
        <SettingsForm initial={fromUrl} />
      </div>
    </div>
  );
}
