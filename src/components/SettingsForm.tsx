"use client";

import { useEffect, useState, useTransition } from "react";
import { startSession } from "@/app/drill/actions";
import {
  DEFAULT_SETTINGS, HAND_COUNTS, matchingSpots, settingsFromParams, settingsToParams, type DrillSettings, type Game,
  type HeroSide,
} from "@/poker/drillSettings";
import { POT_TYPES } from "@/poker/postflop";
import { POSITIONS } from "@/poker/positions";
import type { SamplingMode } from "@/poker/sampling";
import { SPOT_TYPES, SPOT_TYPE_LABELS } from "@/poker/tree";

const STORAGE_KEY = "drillhouse.settings";

/** The standalone postflop mode is hidden in the form: old saved settings/links open as full hands. */
function withoutPostflop(s: DrillSettings): DrillSettings {
  return s.game === "postflop" ? { ...s, game: "full" } : s;
}

const FOCUS_TEXT: Record<string, string> = {
  continue: "hands GTO continues with",
  fold: "hands GTO folds",
  raise: "hands GTO raises",
  call: "hands GTO calls",
};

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
export function SettingsForm({ initial, postflopFlops }: {
  initial: DrillSettings | null;
  /** Imported flops per postflop pot type id (0 = not solved yet). */
  postflopFlops: Record<string, number>;
}) {
  const [s, setS] = useState<DrillSettings>(withoutPostflop(initial ?? DEFAULT_SETTINGS));
  const [starting, startTransition] = useTransition();

  useEffect(() => {
    if (initial) return;
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) setS(withoutPostflop(settingsFromParams(new URLSearchParams(saved))));
    } catch {
      // storage unavailable: keep defaults
    }
  }, [initial]);

  // Full hands use the postflop options (pot types, side) since they end in a solved flop.
  const postflop = s.game === "postflop" || s.game === "full";
  const readyPots = s.potTypes.filter((p) => (postflopFlops[p] ?? 0) > 0);
  const spotCount = postflop ? readyPots.length : matchingSpots(s).length;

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
      <Field label="Street">
        {/* The standalone "postflop" mode is hidden for now (full hands cover it); its code remains. */}
        {(["preflop", "full"] as Game[]).map((g) => (
          <Chip key={g} on={s.game === g} onClick={() => setS({ ...s, game: g })}>
            {{ preflop: "Preflop", postflop: "Postflop", full: "Full hand (preflop → river)" }[g]}
          </Chip>
        ))}
      </Field>

      {postflop ? (
        <>
          <Field label="Pot type">
            {POT_TYPES.map((p) => {
              const n = postflopFlops[p.id] ?? 0;
              return (
                <Chip key={p.id} on={s.potTypes.includes(p.id)} onClick={() => setS({ ...s, potTypes: toggle(s.potTypes, p.id, POT_TYPES.map((x) => x.id)) })}>
                  {p.raiser} vs {p.caller}
                  <span className="ml-1.5 text-xs opacity-70">{n ? `${n} flops` : "not solved yet"}</span>
                </Chip>
              );
            })}
          </Field>
          <Field label="You play">
            {(
              [
                ["random", "Either side"],
                ["raiser", "Preflop raiser"],
                ["caller", "Big blind (caller)"],
              ] as [HeroSide, string][]
            ).map(([side, text]) => (
              <Chip key={side} on={s.heroSide === side} onClick={() => setS({ ...s, heroSide: side })}>
                {text}
              </Chip>
            ))}
          </Field>
        </>
      ) : (
        <>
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

        </>
      )}

      <Field label="Hands per session">
        {HAND_COUNTS.map((n) => (
          <Chip key={n} on={s.handCount === n} onClick={() => setS({ ...s, handCount: n })}>
            {n}
          </Chip>
        ))}
      </Field>

      {!postflop && s.focus && (
        <div className="flex items-center justify-between rounded-md border border-accent/40 bg-accent/10 px-3 py-2 text-sm">
          <span>
            Leak practice: dealing mostly <span className="font-semibold">{FOCUS_TEXT[s.focus]}</span>
          </span>
          <button type="button" onClick={() => setS({ ...s, focus: undefined })} className="text-xs text-muted hover:text-text">
            Remove
          </button>
        </div>
      )}

      {!postflop && <Field label="Dealing">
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
      </Field>}

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
        <span className={`text-sm ${spotCount ? "text-muted" : "text-grade-blunder"}`}>
          {postflop
            ? spotCount
              ? `${spotCount} pot type${spotCount === 1 ? "" : "s"} ready · ${s.game === "full" ? "preflop decision first, then the flop if it's a single-raised pot" : "hands play to showdown or a fold"}`
              : "None of the selected pot types has solved flops yet."
            : spotCount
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
