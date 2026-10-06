import { ALL_HAND_CLASSES, comboCount } from "@/poker/handClass";
import type { ChartCell } from "@/poker/solution";
import { fmtPct } from "./format";

export interface ChartAction {
  id: string;
  label: string;
  kind: string;
}

const PASSIVE: Record<string, string> = { fold: "#5f6b78", check: "#3b8fe6", call: "#3b8fe6" };
// Aggressive actions get warmer-to-darker reds as they get bigger.
const AGGRESSIVE = ["#f2994a", "#e2504b", "#b8323a", "#7f1d2d"];

/** Colour per action, in menu order (bets/raises are listed smallest first). */
export function actionColors(actions: readonly ChartAction[]): string[] {
  // A single raise size uses the same red as the buttons; several sizes get shades.
  const aggressive = actions.filter((a) => !PASSIVE[a.kind]).length;
  let k = 0;
  return actions.map((a) =>
    PASSIVE[a.kind] ?? (aggressive === 1 ? "#e2504b" : AGGRESSIVE[Math.min(k++, AGGRESSIVE.length - 1)]!));
}

/**
 * 13x13 strategy chart: each cell is filled from the bottom by how much of that hand is in range
 * here, split left-to-right by action frequency. The hero's hand is outlined.
 * Postflop a cell is the average over the class's combos (suits matter there), so the hero's exact
 * combo can differ from its cell: pass `heroCombo` to show the exact numbers (as in the result table).
 */
export function RangeChart({ title, actions, chart, heroClass, chosenId, heroCombo }: {
  title: string;
  actions: ChartAction[];
  chart: Record<string, ChartCell>;
  heroClass: string;
  chosenId: string;
  /** The hero's exact cards ("K♥Q♦") and their frequencies, in `actions` order. */
  heroCombo?: { label: string; freqs: number[] };
}) {
  const colors = actionColors(actions);

  // Overall frequencies, weighted by combos in range.
  let total = 0;
  const overall = actions.map(() => 0);
  for (const cls of ALL_HAND_CLASSES) {
    const c = chart[cls];
    if (!c || c.range <= 0) continue;
    const w = c.range * comboCount(cls);
    total += w;
    c.freqs.forEach((f, i) => (overall[i]! += f * w));
  }

  const hero = chart[heroClass];
  const chosenIdx = actions.findIndex((a) => a.id === chosenId);
  // The class average differs from the exact combo by a shown percentage point or more.
  const classDiffers = Boolean(heroCombo && hero && heroCombo.freqs.some((f, i) => Math.abs(f - hero.freqs[i]!) >= 0.005));
  const freqLine = (freqs: number[], strong: boolean) => actions.map((a, i) => (
    <span key={a.id} className={strong && i === chosenIdx ? "font-semibold text-accent" : ""}>
      {a.label} {fmtPct(freqs[i]!)}{i < actions.length - 1 ? " · " : ""}
    </span>
  ));

  return (
    <div className="rounded-xl border border-line bg-panel p-3">
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <h3 className="text-sm font-semibold">{title}</h3>
        <span className="text-xs text-muted">GTO chart</span>
      </div>

      <div className="grid aspect-square w-full grid-cols-13 gap-px overflow-hidden rounded-md bg-black/60">
        {ALL_HAND_CLASSES.map((cls) => {
          const c = chart[cls];
          const inRange = c && c.range > 0;
          const isHero = cls === heroClass;
          // The hero's own cell shows their exact combo (as in the result table), not the class average.
          const freqs = isHero && heroCombo ? heroCombo.freqs : c?.freqs ?? [];
          let at = 0;
          const stops = inRange
            ? freqs.map((f, i) => {
                const from = at;
                at += f * 100;
                return `${colors[i]} ${from}% ${at}%`;
              }).join(", ")
            : "";
          const mix = (fs: number[]) => actions.map((a, i) => `${a.label} ${fmtPct(fs[i]!)}`).join(", ");
          const tip = isHero && heroCombo
            ? `Your hand ${heroCombo.label}: ${mix(heroCombo.freqs)}${inRange && classDiffers ? `
All ${cls} combos: ${mix(c.freqs)}` : ""}`
            : inRange
              ? `${cls}: ${mix(c.freqs)}${c.range < 0.999 ? ` (${fmtPct(c.range)} of combos in range)` : ""}`
              : `${cls}: not in range here`;
          return (
            <div
              key={cls}
              title={tip}
              className={`relative bg-panel-2 ${isHero ? "z-10 outline outline-2 outline-white shadow-[0_0_10px_rgba(255,255,255,0.7)]" : ""}`}
            >
              {inRange && (
                <div
                  className="absolute inset-x-0 bottom-0"
                  style={{ height: `${Math.max(8, c.range * 100)}%`, background: `linear-gradient(to right, ${stops})` }}
                />
              )}
              <span className={`absolute inset-0 flex items-center justify-center text-[8px] font-semibold leading-none sm:text-[9px] ${inRange ? "text-white drop-shadow-[0_1px_1px_rgba(0,0,0,0.9)]" : "text-white/20"}`}>
                {cls}
              </span>
            </div>
          );
        })}
      </div>

      <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs">
        <span className="text-muted">Whole range:</span>
        {actions.map((a, i) => (
          <span key={a.id} className="flex items-center gap-1">
            <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: colors[i] }} />
            {a.label} <span className="font-mono text-muted">{total ? fmtPct(overall[i]! / total) : "–"}</span>
          </span>
        ))}
      </div>

      {heroCombo ? (
        <div className="mt-2 space-y-0.5 text-xs text-muted">
          <p>
            Your hand <span className="font-semibold text-text">{heroCombo.label}</span>: {freqLine(heroCombo.freqs, true)}
            {chosenIdx >= 0 && <span> (you chose <span className="text-accent">{actions[chosenIdx]!.label}</span>)</span>}
          </p>
          {hero && classDiffers && (
            <p>
              All {heroClass} combos: {freqLine(hero.freqs, false)}
              <span className="block text-[11px] text-muted/80">Other cells average every suit combination; your outlined cell shows your exact cards.</span>
            </p>
          )}
        </div>
      ) : hero && (
        <p className="mt-2 text-xs text-muted">
          Your hand <span className="font-semibold text-text">{heroClass}</span>: {freqLine(hero.freqs, true)}
          {chosenIdx >= 0 && <span> (you chose <span className="text-accent">{actions[chosenIdx]!.label}</span>)</span>}
        </p>
      )}
    </div>
  );
}
