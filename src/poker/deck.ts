import { fullDeck, type Card } from "./cards";
import { randInt, type Rng } from "./rng";

/** Fisher-Yates shuffle; returns a new array. */
export function shuffle<T>(items: readonly T[], rng: Rng): T[] {
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = randInt(i + 1, rng);
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/** Deal `n` cards from a fresh shuffled deck, skipping any `dead` cards. */
export function deal(n: number, rng: Rng, dead: readonly Card[] = []): Card[] {
  const live = fullDeck().filter((c) => !dead.includes(c));
  if (n > live.length) throw new Error(`Cannot deal ${n} cards from ${live.length}`);
  return shuffle(live, rng).slice(0, n);
}
