import { ALL_HAND_CLASSES, type HandClass } from "./handClass";
import type { SolutionFile } from "./solution";
import { getSpot } from "./tree";

/** Build a valid solution file for `spotId`; `strat` gives [freq, ev] per action id. */
export function makeSolutionFile(
  spotId: string,
  strat: (cls: HandClass) => Record<string, [number, number]>,
): SolutionFile {
  const spot = getSpot(spotId);
  const hands: SolutionFile["hands"] = {};
  for (const cls of ALL_HAND_CLASSES) hands[cls] = strat(cls);
  return {
    meta: {
      format: "6max-cash", stackBb: 100, rakeModel: "none",
      source: "test", placeholder: true, version: 1,
    },
    spot: {
      id: spot.id, type: spot.type, hero: spot.hero, villain: spot.villain,
      history: spot.history, potBb: spot.potBb,
    },
    actions: spot.actions,
    hands,
  };
}
