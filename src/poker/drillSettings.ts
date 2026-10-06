import { POSITIONS, isPosition, type Position } from "./positions";
import type { SamplingMode } from "./sampling";
import { ALL_SPOTS, SPOT_TYPES, type SpotDef, type SpotType } from "./tree";

export const HAND_COUNTS = [10, 25, 50, 100] as const;

export interface DrillSettings {
  /** Hero positions to drill. */
  positions: Position[];
  spotTypes: SpotType[];
  handCount: number;
  mode: SamplingMode;
}

export const DEFAULT_SETTINGS: DrillSettings = {
  positions: [...POSITIONS],
  spotTypes: [...SPOT_TYPES],
  handCount: 25,
  mode: "weighted",
};

export function spotMatches(spot: SpotDef, s: DrillSettings): boolean {
  return s.positions.includes(spot.hero) && s.spotTypes.includes(spot.type);
}

/** Spots selected by the settings. Can be empty, e.g. BB + RFI (BB never opens). */
export function matchingSpots(s: DrillSettings, spots: readonly SpotDef[] = ALL_SPOTS): SpotDef[] {
  return spots.filter((spot) => spotMatches(spot, s));
}

const isSpotType = (x: string): x is SpotType => (SPOT_TYPES as readonly string[]).includes(x);

/** Keeps canonical order and drops duplicates. */
function pickList<T extends string>(raw: string | null, all: readonly T[], guard: (x: string) => x is T): T[] | undefined {
  if (raw === null) return undefined;
  const wanted = new Set(raw.split(",").filter(guard));
  const out = all.filter((x) => wanted.has(x));
  return out.length ? out : undefined;
}

type ParamSource = { get(name: string): string | null };

/** Lenient parse: anything missing or invalid falls back to the default. */
export function settingsFromParams(params: ParamSource): DrillSettings {
  const n = Number(params.get("n"));
  const mode = params.get("mode");
  return {
    positions: pickList(params.get("pos"), POSITIONS, isPosition) ?? DEFAULT_SETTINGS.positions,
    spotTypes: pickList(params.get("types"), SPOT_TYPES, isSpotType) ?? DEFAULT_SETTINGS.spotTypes,
    handCount: (HAND_COUNTS as readonly number[]).includes(n) ? n : DEFAULT_SETTINGS.handCount,
    mode: mode === "uniform" || mode === "weighted" ? mode : DEFAULT_SETTINGS.mode,
  };
}

export function settingsToParams(s: DrillSettings): URLSearchParams {
  return new URLSearchParams({
    pos: s.positions.join(","),
    types: s.spotTypes.join(","),
    n: String(s.handCount),
    mode: s.mode,
  });
}
