import { POSITIONS, isPosition, type Position } from "./positions";
import { POT_TYPES } from "./postflop";
import { FOCUSES, type Focus, type SamplingMode } from "./sampling";
import { ALL_SPOTS, SPOT_TYPES, type SpotDef, type SpotType } from "./tree";

export const HAND_COUNTS = [10, 25, 50, 100] as const;

export const GAMES = ["preflop", "postflop", "full"] as const;
export type Game = (typeof GAMES)[number];

export const HERO_SIDES = ["random", "raiser", "caller"] as const;
export type HeroSide = (typeof HERO_SIDES)[number];

const POT_TYPE_IDS = POT_TYPES.map((p) => p.id);

export interface DrillSettings {
  game: Game;
  /** Preflop: hero positions to drill. */
  positions: Position[];
  /** Preflop: scenario types. */
  spotTypes: SpotType[];
  /** Postflop: pot types (ids from POT_TYPES). */
  potTypes: string[];
  /** Postflop: play as the preflop raiser, the caller, or either at random. */
  heroSide: HeroSide;
  handCount: number;
  /** Preflop: weighted toward close spots, or natural frequency. */
  mode: SamplingMode;
  /** Preflop leak practice: deal more of the hands where the leak shows up (see sampling). */
  focus?: Focus;
}

export const DEFAULT_SETTINGS: DrillSettings = {
  game: "preflop",
  positions: [...POSITIONS],
  spotTypes: [...SPOT_TYPES],
  potTypes: [...POT_TYPE_IDS],
  heroSide: "random",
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
const isPotType = (x: string): x is string => POT_TYPE_IDS.includes(x);
const oneOf = <T extends string>(all: readonly T[], x: string | null, fallback: T): T =>
  (all as readonly string[]).includes(x ?? "") ? (x as T) : fallback;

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
    game: oneOf(GAMES, params.get("game"), DEFAULT_SETTINGS.game),
    positions: pickList(params.get("pos"), POSITIONS, isPosition) ?? DEFAULT_SETTINGS.positions,
    spotTypes: pickList(params.get("types"), SPOT_TYPES, isSpotType) ?? DEFAULT_SETTINGS.spotTypes,
    potTypes: pickList(params.get("pots"), POT_TYPE_IDS, isPotType) ?? DEFAULT_SETTINGS.potTypes,
    heroSide: oneOf(HERO_SIDES, params.get("side"), DEFAULT_SETTINGS.heroSide),
    handCount: (HAND_COUNTS as readonly number[]).includes(n) ? n : DEFAULT_SETTINGS.handCount,
    mode: mode === "uniform" || mode === "weighted" ? mode : DEFAULT_SETTINGS.mode,
    ...(FOCUSES.includes(params.get("focus") as Focus) ? { focus: params.get("focus") as Focus } : {}),
  };
}

export function settingsToParams(s: DrillSettings): URLSearchParams {
  return new URLSearchParams({
    game: s.game,
    pos: s.positions.join(","),
    types: s.spotTypes.join(","),
    pots: s.potTypes.join(","),
    side: s.heroSide,
    n: String(s.handCount),
    mode: s.mode,
    ...(s.focus ? { focus: s.focus } : {}),
  });
}
