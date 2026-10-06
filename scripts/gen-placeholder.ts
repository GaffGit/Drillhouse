/**
 * Generates PLACEHOLDER preflop solution files. These are NOT real GTO solutions:
 * hands are ranked by the Chen formula and strategies come from made-up range widths.
 * They exist only so the app has well-formed data until real solutions are imported.
 *
 * Run: npm run gen:placeholder
 */
import { mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { ALL_HAND_CLASSES, comboCount, handKind, type HandClass } from "../src/poker/handClass";
import { isInPosition, type Position } from "../src/poker/positions";
import { validateSolution, type SolutionFile } from "../src/poker/solution";
import { ALL_SPOTS, type SpotDef } from "../src/poker/tree";

const OUT_DIR = path.resolve(import.meta.dirname, "../data/solutions/preflop");

// ---- hand strength: Chen formula -> percentile (0 = best, 1 = worst) ----

const CHEN_HIGH: Record<string, number> = { A: 10, K: 8, Q: 7, J: 6, T: 5 };
const RANK_VALUE: Record<string, number> = {
  "2": 2, "3": 3, "4": 4, "5": 5, "6": 6, "7": 7, "8": 8, "9": 9, T: 10, J: 11, Q: 12, K: 13, A: 14,
};

function chen(cls: HandClass): number {
  const hi = cls[0]!;
  const lo = cls[1]!;
  const high = (r: string) => CHEN_HIGH[r] ?? RANK_VALUE[r]! / 2;
  if (handKind(cls) === "pair") return Math.max(5, high(hi) * 2);
  let score = high(hi);
  if (handKind(cls) === "suited") score += 2;
  const gap = RANK_VALUE[hi]! - RANK_VALUE[lo]! - 1;
  score -= [0, 1, 2, 4][gap] ?? 5;
  if (gap <= 1 && RANK_VALUE[hi]! < 12) score += 1;
  return Math.ceil(score);
}

const PERCENTILE: Record<HandClass, number> = (() => {
  const sorted = [...ALL_HAND_CLASSES].sort((a, b) =>
    chen(b) - chen(a) || RANK_VALUE[b[0]!]! + RANK_VALUE[b[1]!]! - RANK_VALUE[a[0]!]! - RANK_VALUE[a[1]!]!);
  const out: Record<HandClass, number> = {};
  let above = 0;
  for (const cls of sorted) {
    out[cls] = (above + comboCount(cls) / 2) / 1326;
    above += comboCount(cls);
  }
  return out;
})();

// ---- made-up range widths (fraction of all combos) ----

const RFI_WIDTH: Record<string, number> = { UTG: 0.17, HJ: 0.21, CO: 0.28, BTN: 0.45, SB: 0.42 };

/** Percentile cut-offs: raise below `raiseUntil`, call until `callUntil`, fold after. */
function cutoffs(spot: SpotDef): { raiseUntil: number; callUntil: number } {
  const hero = spot.hero;
  const villain = spot.villain as Position;
  if (spot.type === "rfi") return { raiseUntil: RFI_WIDTH[hero]!, callUntil: RFI_WIDTH[hero]! };
  if (spot.type === "vs_open") {
    const openW = RFI_WIDTH[villain]!;
    const raiseUntil = 0.25 * openW + (hero === "SB" ? 0.02 : 0);
    const callW = hero === "BB" ? 0.9 * openW + 0.15 : hero === "SB" ? 0.02 : 0.35 * openW;
    return { raiseUntil, callUntil: raiseUntil + callW };
  }
  const openW = RFI_WIDTH[hero]!;
  return { raiseUntil: 0.03, callUntil: (isInPosition(hero, villain) ? 0.55 : 0.4) * openW };
}

// ---- EVs and frequencies ----

const CALL_SLOPE = 6; // bb of EV per unit of percentile
const RAISE_SLOPE = 8;
const SOFTMAX_TEMP = 0.08; // bb; smaller => fewer mixed hands
const MIN_FREQ = 0.01;

const round3 = (x: number) => Math.round(x * 1000) / 1000;

function evs(spot: SpotDef, p: number): Record<string, number> {
  const { raiseUntil, callUntil } = cutoffs(spot);
  const raise = spot.actions.find((a) => a.kind === "raise")!;
  const raiseCost = raise.toBb! - spot.heroInBb;
  const out: Record<string, number> = { fold: 0 };
  if (spot.type === "rfi") {
    out[raise.id] = Math.max(-raiseCost, CALL_SLOPE * (raiseUntil - p));
    return out;
  }
  const call = Math.max(-spot.toCallBb, CALL_SLOPE * (callUntil - p));
  out.call = call;
  out[raise.id] = Math.max(-raiseCost, call + RAISE_SLOPE * (raiseUntil - p));
  return out;
}

function frequencies(ev: Record<string, number>): Record<string, number> {
  const ids = Object.keys(ev);
  const max = Math.max(...Object.values(ev));
  const w = ids.map((id) => Math.exp((ev[id]! - max) / SOFTMAX_TEMP));
  let f = w.map((x) => x / w.reduce((a, b) => a + b, 0));
  f = f.map((x) => (x < MIN_FREQ ? 0 : x));
  const total = f.reduce((a, b) => a + b, 0);
  f = f.map((x) => round3(x / total));
  // Push any rounding residue onto the most frequent action so the sum is exactly 1.
  const top = f.indexOf(Math.max(...f));
  f[top] = round3(f[top]! + 1 - f.reduce((a, b) => a + b, 0));
  return Object.fromEntries(ids.map((id, i) => [id, f[i]!]));
}

function strategyFor(spot: SpotDef, cls: HandClass): Record<string, [number, number]> {
  const ev = evs(spot, PERCENTILE[cls]!);
  const freq = frequencies(ev);
  return Object.fromEntries(spot.actions.map((a) => [a.id, [freq[a.id]!, round3(ev[a.id]!)]]));
}

// ---- build files ----

function buildFile(spot: SpotDef, range?: Record<HandClass, number>): SolutionFile {
  const hands: SolutionFile["hands"] = {};
  for (const cls of ALL_HAND_CLASSES) hands[cls] = strategyFor(spot, cls);
  return {
    meta: {
      format: "6max-cash", stackBb: 100, rakeModel: "none",
      source: "PLACEHOLDER - generated by scripts/gen-placeholder.ts, not real GTO",
      placeholder: true, version: 1,
    },
    spot: {
      id: spot.id, type: spot.type, hero: spot.hero, villain: spot.villain,
      history: spot.history, potBb: spot.potBb,
    },
    actions: spot.actions,
    ...(range ? { range } : {}),
    hands,
  };
}

/** Hero's opening frequency per class: their range when facing a 3-bet. */
function rfiRange(hero: Position): Record<HandClass, number> {
  const rfi = ALL_SPOTS.find((s) => s.type === "rfi" && s.hero === hero)!;
  const raiseId = rfi.actions.find((a) => a.kind === "raise")!.id;
  const out: Record<HandClass, number> = {};
  for (const cls of ALL_HAND_CLASSES) out[cls] = strategyFor(rfi, cls)[raiseId]![0];
  return out;
}

/** JSON with one hand per line: readable diffs without a 3000-line file. */
function serialize(file: SolutionFile): string {
  const { hands, range, ...head } = file;
  const lines = Object.entries(hands).map(([cls, s]) => `    ${JSON.stringify(cls)}: ${JSON.stringify(s)}`);
  const headJson = JSON.stringify(head, null, 2).slice(0, -2);
  const rangeJson = range ? `,\n  "range": ${JSON.stringify(range)}` : "";
  return `${headJson}${rangeJson},\n  "hands": {\n${lines.join(",\n")}\n  }\n}\n`;
}

mkdirSync(OUT_DIR, { recursive: true });
for (const f of readdirSync(OUT_DIR)) if (f.endsWith(".json")) rmSync(path.join(OUT_DIR, f));

for (const spot of ALL_SPOTS) {
  const file = buildFile(spot, spot.type === "vs_3bet" ? rfiRange(spot.hero) : undefined);
  const text = serialize(file);
  validateSolution(JSON.parse(text), spot.id); // never write a file the app would reject
  writeFileSync(path.join(OUT_DIR, `${spot.id}.json`), text);
}
console.log(`Wrote ${ALL_SPOTS.length} PLACEHOLDER solution files to ${OUT_DIR}`);
