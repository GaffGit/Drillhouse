import Link from "next/link";

export default function Home() {
  return (
    <div className="mx-auto max-w-xl py-16 text-center">
      <h1 className="text-4xl font-bold tracking-tight">
        Drill<span className="text-accent">house</span>
      </h1>
      <p className="mt-3 text-muted">
        6-max cash · 100bb · preflop. Get dealt a spot, pick an action, see how far off GTO you were.
      </p>
      <Link
        href="/drill"
        className="mt-8 inline-block rounded-md bg-accent px-6 py-3 font-semibold text-ink hover:brightness-110"
      >
        Start drilling
      </Link>
      <p className="mt-4 text-xs text-muted">Drill settings and session stats arrive in the next phases.</p>
    </div>
  );
}
