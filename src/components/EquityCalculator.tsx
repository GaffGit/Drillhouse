"use client";

import { useEffect, useState } from "react";
import type { NamedRange } from "@/poker/equity";
import { bountyToBb, callEv, callOdds } from "@/poker/potOdds";
import { HandEquity } from "./HandEquity";

const STORAGE_KEY = "drillhouse.equityCalc";

type BountyUnit = "usd" | "bb";
type KoType = "pko" | "ko";

interface Fields {
  pot: string;
  toCall: string;
  equity: string;
  bountyOn: boolean;
  bountyUnit: BountyUnit;
  koType: KoType;
  bounty: string;
  bountyBb: string;
  prizePoolBuyIn: string;
  startingStack: string;
  bigBlind: string;
}

const DEFAULTS: Fields = {
  pot: "20",
  toCall: "10",
  equity: "",
  bountyOn: false,
  bountyUnit: "usd",
  koType: "pko",
  bounty: "5",
  bountyBb: "",
  prizePoolBuyIn: "5",
  startingStack: "10000",
  bigBlind: "100",
};

const num = (s: string) => (s.trim() === "" ? NaN : Number(s.replace(",", ".")));
const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
const bb = (x: number) => `${Number(x.toFixed(2))}bb`;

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

function NumberField({ label, hint, value, onChange, suffix }: {
  label: string; hint?: string; value: string; onChange: (v: string) => void; suffix?: string;
}) {
  return (
    <label className="block">
      <span className="text-sm font-semibold uppercase tracking-wide text-muted">{label}</span>
      <div className="mt-1 flex items-center rounded-md border border-line bg-panel focus-within:border-accent">
        <input
          type="text"
          inputMode="decimal"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="w-full bg-transparent px-3 py-2 font-mono outline-none"
        />
        {suffix && <span className="pr-3 text-sm text-muted">{suffix}</span>}
      </div>
      {hint && <span className="mt-1 block text-xs text-muted">{hint}</span>}
    </label>
  );
}

export function EquityCalculator({ ranges }: { ranges: NamedRange[] }) {
  const [f, setF] = useState<Fields>(DEFAULTS);
  const set = (patch: Partial<Fields>) => setF((prev) => ({ ...prev, ...patch }));

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) setF({ ...DEFAULTS, ...JSON.parse(saved) });
    } catch {
      // storage unavailable or bad JSON: keep defaults
    }
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(f));
    } catch {
      // not fatal
    }
  }, [f]);

  const pot = num(f.pot);
  const toCall = num(f.toCall);
  const plain = callOdds({ pot, toCall });

  let bountyBb = 0;
  let bountyError = false;
  if (f.bountyOn) {
    const value = f.bountyUnit === "bb"
      ? num(f.bountyBb)
      : bountyToBb({
        bounty: num(f.bounty),
        prizePoolBuyIn: num(f.prizePoolBuyIn),
        startingStack: num(f.startingStack),
        bigBlind: num(f.bigBlind),
        share: f.koType === "pko" ? 0.5 : 1,
      });
    if (value === null || !(value >= 0)) bountyError = true;
    else bountyBb = value;
  }
  const withBounty = f.bountyOn && !bountyError ? callOdds({ pot, toCall, bountyBb }) : null;
  const result = withBounty ?? plain;

  const equity = num(f.equity) / 100;
  const hasEquity = equity >= 0 && equity <= 1;
  const ev = result && hasEquity ? callEv({ pot, toCall, bountyBb: withBounty ? bountyBb : 0 }, equity) : null;

  return (
    <div className="space-y-6">
      <HandEquity ranges={ranges} onUse={(e) => set({ equity: (e * 100).toFixed(1) })} />
      <h2 className="text-lg font-semibold">Pot odds</h2>
      <div className="grid gap-6 md:grid-cols-[1fr_1fr]">
        <form className="space-y-5 rounded-xl border border-line bg-panel/50 p-5" onSubmit={(e) => e.preventDefault()}>
          <div className="grid grid-cols-2 gap-4">
            <NumberField
              label="Pot"
              suffix="bb"
              value={f.pot}
              onChange={(v) => set({ pot: v })}
              hint="Everything in the middle, including their bet"
            />
            <NumberField label="To call" suffix="bb" value={f.toCall} onChange={(v) => set({ toCall: v })} />
          </div>

          <NumberField
            label="Your equity (optional)"
            suffix="%"
            value={f.equity}
            onChange={(v) => set({ equity: v })}
            hint="Enter it to see the EV of calling"
          />

          <div className="border-t border-line pt-5">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={f.bountyOn}
                onChange={(e) => set({ bountyOn: e.target.checked })}
                className="h-4 w-4 accent-[var(--color-accent)]"
              />
              <span className="font-semibold">Bounty on the opponent</span>
            </label>
            <p className="mt-1 text-xs text-muted">
              Only counts if you cover them and they are all-in: you win the bounty when you win the pot.
            </p>

            {f.bountyOn && (
              <div className="mt-4 space-y-4">
                <div className="flex flex-wrap gap-2">
                  <Chip on={f.bountyUnit === "usd"} onClick={() => set({ bountyUnit: "usd" })}>Bounty in $</Chip>
                  <Chip on={f.bountyUnit === "bb"} onClick={() => set({ bountyUnit: "bb" })}>Bounty in bb</Chip>
                </div>

                {f.bountyUnit === "bb" ? (
                  <NumberField
                    label="Bounty value"
                    suffix="bb"
                    value={f.bountyBb}
                    onChange={(v) => set({ bountyBb: v })}
                    hint="What winning the bounty is worth to you, in big blinds"
                  />
                ) : (
                  <>
                    <div className="flex flex-wrap gap-2">
                      <Chip on={f.koType === "pko"} onClick={() => set({ koType: "pko" })}>Progressive KO (½ cash)</Chip>
                      <Chip on={f.koType === "ko"} onClick={() => set({ koType: "ko" })}>Regular KO (full)</Chip>
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                      <NumberField
                        label="Their bounty"
                        suffix="$"
                        value={f.bounty}
                        onChange={(v) => set({ bounty: v })}
                        hint="As shown at the table"
                      />
                      <NumberField
                        label="Buy-in to prize pool"
                        suffix="$"
                        value={f.prizePoolBuyIn}
                        onChange={(v) => set({ prizePoolBuyIn: v })}
                        hint="E.g. $5 of a $10 PKO"
                      />
                      <NumberField
                        label="Starting stack"
                        suffix="chips"
                        value={f.startingStack}
                        onChange={(v) => set({ startingStack: v })}
                      />
                      <NumberField
                        label="Big blind now"
                        suffix="chips"
                        value={f.bigBlind}
                        onChange={(v) => set({ bigBlind: v })}
                      />
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        </form>

        <section className="space-y-4 rounded-xl border border-line bg-panel/50 p-5">
          {!result ? (
            <p className="text-muted">Enter a pot and an amount to call (both above 0).</p>
          ) : (
            <>
              <div>
                <div className="text-sm font-semibold uppercase tracking-wide text-muted">Equity needed to call</div>
                <div className="mt-1 font-mono text-5xl font-bold text-accent">{pct(result.requiredEquity)}</div>
                <div className="mt-1 text-sm text-muted">
                  Pot odds {result.oddsToOne.toFixed(2)} : 1 · risk {bb(toCall)} to win {bb(result.winAmount)}
                </div>
              </div>

              {f.bountyOn && (
                bountyError ? (
                  <p className="text-sm text-grade-blunder">Fill in the bounty fields with valid numbers (buy-in, stack and big blind above 0).</p>
                ) : plain && (
                  <div className="rounded-lg border border-line bg-panel-2 p-3 text-sm">
                    <div>Bounty worth <span className="font-mono font-semibold">{bb(bountyBb)}</span></div>
                    <div className="text-muted">
                      Without it you'd need {pct(plain.requiredEquity)}: the bounty saves{" "}
                      {((plain.requiredEquity - result.requiredEquity) * 100).toFixed(1)} points of equity.
                    </div>
                  </div>
                )
              )}

              {ev !== null && (
                <div className="rounded-lg border border-line bg-panel-2 p-3">
                  <div className="text-sm text-muted">EV of calling with {pct(equity)} equity (vs folding)</div>
                  <div className={`font-mono text-2xl font-bold ${ev >= 0 ? "text-grade-correct" : "text-grade-blunder"}`}>
                    {ev >= 0 ? "+" : ""}{bb(ev)}
                  </div>
                  <div className="text-sm text-muted">{ev >= 0 ? "Call is profitable" : "Fold is better"}</div>
                </div>
              )}

              <details className="text-sm text-muted">
                <summary className="cursor-pointer hover:text-text">How it's calculated</summary>
                <div className="mt-2 space-y-2">
                  <p>Equity needed = to call ÷ (pot + bounty + to call).</p>
                  <p>EV of calling = equity × (pot + bounty + to call) − to call.</p>
                  <p>
                    Bounty in $ is converted at the starting chip value: a starting stack is worth the prize-pool
                    part of the buy-in. In a progressive KO you get half the bounty in cash; the other half goes
                    onto your own head and is not counted (so this is slightly conservative). Chip EV only: no ICM.
                  </p>
                </div>
              </details>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
