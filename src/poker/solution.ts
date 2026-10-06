import { z } from "zod";
import { ALL_HAND_CLASSES, isHandClass, type HandClass } from "./handClass";
import { POSITIONS } from "./positions";
import { SPOT_TYPES, getSpot, type SpotDef } from "./tree";

/** Frequency + EV (in bb, relative to folding) of one action for one hand. */
export interface ActionResult {
  freq: number;
  ev: number;
}

/** actionId -> result, for one hand class. */
export type HandStrategy = Record<string, ActionResult>;

export interface SolutionMeta {
  format: "6max-cash";
  stackBb: 100;
  rakeModel: string;
  source: string;
  placeholder: boolean;
  version: 1;
}

export interface Solution {
  meta: SolutionMeta;
  spot: SpotDef;
  /** Probability hero holds each class when reaching this spot (1 = always possible). */
  range: Record<HandClass, number>;
  hands: Record<HandClass, HandStrategy>;
}

const FREQ_SUM_TOLERANCE = 0.01;

const FileSchema = z.object({
  meta: z.object({
    format: z.literal("6max-cash"),
    stackBb: z.literal(100),
    rakeModel: z.string(),
    source: z.string(),
    placeholder: z.boolean(),
    version: z.literal(1),
  }),
  spot: z.object({
    id: z.string(),
    type: z.enum(SPOT_TYPES),
    hero: z.enum(POSITIONS),
    villain: z.enum(POSITIONS).optional(),
    history: z.array(z.object({
      pos: z.enum(POSITIONS),
      action: z.literal("raise"),
      toBb: z.number().positive(),
    })),
    potBb: z.number().positive(),
  }),
  actions: z.array(z.object({
    id: z.string(),
    kind: z.enum(["fold", "call", "raise"]),
    toBb: z.number().positive().optional(),
  })).min(2),
  range: z.record(z.string(), z.number().min(0).max(1)).optional(),
  hands: z.record(z.string(), z.record(z.string(), z.tuple([z.number().min(0).max(1), z.number()]))),
});

export type SolutionFile = z.infer<typeof FileSchema>;

/**
 * Parse and check a solution file against the sizing tree.
 * Throws one error listing every problem found, so bad data fails loudly.
 */
export function validateSolution(raw: unknown, label = "solution"): Solution {
  const parsed = FileSchema.safeParse(raw);
  if (!parsed.success) {
    throw new Error(`${label}: schema error\n${z.prettifyError(parsed.error)}`);
  }
  const file = parsed.data;
  const errors: string[] = [];

  let spot: SpotDef | undefined;
  try {
    spot = getSpot(file.spot.id);
  } catch {
    errors.push(`unknown spot id "${file.spot.id}"`);
  }

  if (spot) {
    if (file.spot.type !== spot.type) errors.push(`spot.type ${file.spot.type} != tree ${spot.type}`);
    if (file.spot.hero !== spot.hero) errors.push(`spot.hero ${file.spot.hero} != tree ${spot.hero}`);
    if (file.spot.villain !== spot.villain) {
      errors.push(`spot.villain ${file.spot.villain} != tree ${spot.villain}`);
    }
    if (Math.abs(file.spot.potBb - spot.potBb) > 1e-9) {
      errors.push(`spot.potBb ${file.spot.potBb} != tree ${spot.potBb}`);
    }
    const want = spot.actions.map((a) => a.id).join(",");
    const got = file.actions.map((a) => a.id).join(",");
    if (want !== got) errors.push(`actions [${got}] != tree [${want}]`);
  }

  const actionIds = file.actions.map((a) => a.id);
  for (const cls of ALL_HAND_CLASSES) {
    const h = file.hands[cls];
    if (!h) {
      errors.push(`missing hand ${cls}`);
      continue;
    }
    const keys = Object.keys(h);
    const unknown = keys.filter((k) => !actionIds.includes(k));
    const missing = actionIds.filter((k) => !keys.includes(k));
    if (unknown.length) errors.push(`${cls}: unknown actions ${unknown.join(",")}`);
    if (missing.length) errors.push(`${cls}: missing actions ${missing.join(",")}`);
    const sum = Object.values(h).reduce((acc, [f]) => acc + f, 0);
    if (Math.abs(sum - 1) > FREQ_SUM_TOLERANCE) {
      errors.push(`${cls}: frequencies sum to ${sum.toFixed(3)}`);
    }
  }
  for (const cls of Object.keys(file.hands)) {
    if (!isHandClass(cls)) errors.push(`invalid hand class "${cls}"`);
  }
  for (const cls of Object.keys(file.range ?? {})) {
    if (!isHandClass(cls)) errors.push(`range: invalid hand class "${cls}"`);
  }

  if (errors.length || !spot) {
    throw new Error(`${label}: ${errors.length} problem(s)\n  ${errors.slice(0, 20).join("\n  ")}`);
  }

  const hands: Record<HandClass, HandStrategy> = {};
  const range: Record<HandClass, number> = {};
  for (const cls of ALL_HAND_CLASSES) {
    const strat: HandStrategy = {};
    for (const id of actionIds) {
      const [freq, ev] = file.hands[cls]![id]!;
      strat[id] = { freq, ev };
    }
    hands[cls] = strat;
    range[cls] = file.range?.[cls] ?? 1;
  }

  return { meta: file.meta, spot, range, hands };
}

/** One chart cell: share of the class still in range, and frequency per action (spot order). */
export interface ChartCell {
  range: number;
  freqs: number[];
}

/** 13x13 strategy chart of a preflop spot, keyed by hand class. */
export function spotChart(sol: Solution): Record<HandClass, ChartCell> {
  const ids = sol.spot.actions.map((a) => a.id);
  const out: Record<HandClass, ChartCell> = {};
  for (const cls of ALL_HAND_CLASSES) {
    out[cls] = { range: sol.range[cls] ?? 1, freqs: ids.map((id) => sol.hands[cls]![id]!.freq) };
  }
  return out;
}
