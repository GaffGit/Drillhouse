import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { validateSolution, type Solution } from "@/poker/solution";

/** Server-only: reads preflop solution JSON from disk. Never import from client components. */
export const PREFLOP_DIR = path.join(process.cwd(), "data", "solutions", "preflop");

let cache: Map<string, Solution> | undefined;

export function loadSolutionsFrom(dir: string): Map<string, Solution> {
  const out = new Map<string, Solution>();
  for (const name of readdirSync(dir).filter((f) => f.endsWith(".json")).sort()) {
    const raw: unknown = JSON.parse(readFileSync(path.join(dir, name), "utf8"));
    const sol = validateSolution(raw, name);
    if (out.has(sol.spot.id)) throw new Error(`${name}: duplicate spot ${sol.spot.id}`);
    out.set(sol.spot.id, sol);
  }
  return out;
}

/** All preflop solutions, validated once and cached for the life of the server. */
export function getSolutions(): Map<string, Solution> {
  cache ??= loadSolutionsFrom(PREFLOP_DIR);
  return cache;
}

export function getSolution(spotId: string): Solution {
  const sol = getSolutions().get(spotId);
  if (!sol) throw new Error(`No solution for spot "${spotId}"`);
  return sol;
}
