"use client";

import { useEffect, useState, useTransition } from "react";
import { startSession } from "@/app/drill/actions";
import {
  DEFAULT_SETTINGS, HAND_COUNTS, matchingSpots, settingsFromParams, settingsToParams, type DrillSettings,
} from "@/poker/drillSettings";
import { POSITIONS } from "@/poker/positions";
import type { SamplingMode } from "@/poker/sampling";
import { SPOT_TYPES, SPOT_TYPE_LABELS } from "@/poker/tree";

const STORAGE_KEY = "drillhouse.settings";

function toggle<T>(list: readonly T[], item: T, all: readonly T[]): T[] {
  const set = new Set(list);
  if (set.has(item)) set.delete(item);
  else set.add(item);
  return all.filter((x) => set.has(x));
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      className={`rounded-md border px-3 py-1.5 text-sm transition-colors ${
        on ? "border-accent bg-accent/15 text-text" : "border-line bg-panel text-muted hover:text-text"
      }`}
    >
      {children}
    </button>
  );
}

function Field({ label, children, extra }: { label: string; children: React.ReactNode; extra?: React.ReactNode }) {
  return (
    <fieldset>
      <div className="mb-2 flex items-baseline justify-between">
        <legend className="text-sm font-semibold uppercase tracking-wide text-muted">{label}</legend>
        {extra}
      </div>
      <div className="flex flex-wrap gap-2">{children}</div>
    </fieldset>
  );
}

/** `initial` comes from the URL (e.g. "Change settings"); otherwise the last-used settings are restored. */
export function SettingsForm({ initial }: { initial: DrillSettings | null }) {
  const [s, setS] = useState<DrillSettings>(initial ?? DEFAULT_SETTINGS);
  const [starting, startTransition] = useTransition();

  useEffect(() => {
    if (initial) return;
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) setS(settingsFromParams(new URLSearchParams(saved)));
    } catch {
      // storage unavailable: keep defaults
    }
  }, [initial]);

  const spotCount = matchingSpots(s).length;

  function start() {
    const query = settingsToParams(s).toString();
    try {
      localStorage.setItem(STORAGE_KEY, query);
    } catch {
      // not fatal
    }
    // Creates the session row, then redirects to /drill/<id>.
    startTransition(() => startSession(query));
  }

  const allNone = (all: boolean, apply: (on: boolean) => void) => (
    <button type="button" onClick={() => apply(!all)} className="text-xs text-muted hover:text-text">
      {all ? "None" : "All"}
    </button>
  );

  return (
    <form
      className="space-y-6 rounded-xl border border-line bg-panel/50 p-5"
      onSubmit={(e) => {
        e.preventDefault();
        if (spotCount) start();
      }}
    >
      <Field
        label="Your position"
        extra={allNone(s.positions.length === POSITIONS.length, (on) =>
          setS({ ...s, positions: on ? [...POSITIONS] : [] }))}
      >
        {POSITIONS.map((p) => (
          <Chip key={p} on={s.positions.includes(p)} onClick={() => setS({ ...s, positions: toggle(s.positions, p, POSITIONS) })}>
            {p}
          </Chip>
        ))}
      </Field>

      <Field
        label="Scenarios"
        extra={allNone(s.spotTypes.length === SPOT_TYPES.length, (on) =>
          setS({ ...s, spotTypes: on ? [...SPOT_TYPES] : [] }))}
      >
        {SPOT_TYPES.map((t) => (
          <Chip key={t} on={s.spotTypes.includes(t)} onClick={() => setS({ ...s, spotTypes: toggle(s.spotTypes, t, SPOT_TYPES) })}>
            {SPOT_TYPE_LABELS[t]}
          </Chip>
        ))}
      </Field>

      <Field label="Hands per session">
        {HAND_COUNTS.map((n) => (
          <Chip key={n} on={s.handCount === n} onClick={() => setS({ ...s, handCount: n })}>
            {n}
          </Chip>
        ))}
      </Field>

      <Field label="Dealing">
        {(
          [
            ["weighted", "Focus on close spots"],
            ["uniform", "Natural frequency"],
          ] as [SamplingMode, string][]
        ).map(([mode, label]) => (
          <Chip key={mode} on={s.mode === mode} onClick={() => setS({ ...s, mode })}>
            {label}
          </Chip>
        ))}
      </Field>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
        <span className={`text-sm ${spotCount ? "text-muted" : "text-grade-blunder"}`}>
          {spotCount
            ? `${spotCount} spot${spotCount === 1 ? "" : "s"} selected`
            : "No spots match. Note the BB never opens and only openers face 3-bets."}
        </span>
        <button
          type="submit"
          disabled={!spotCount || starting}
          className="rounded-md bg-accent px-6 py-2.5 font-semibold text-ink hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40"
        >
          {starting ? "Starting…" : "Start session"}
        </button>
      </div>
    </form>
  );
}
