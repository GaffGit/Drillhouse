/** A random source returning floats in [0, 1). Injected everywhere so tests are deterministic. */
export type Rng = () => number;

/** Mulberry32: small, fast, seedable PRNG. Fine for dealing, not for crypto. */
export function seededRng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const defaultRng: Rng = Math.random;

/** Uniform integer in [0, n). */
export function randInt(n: number, rng: Rng): number {
  return Math.floor(rng() * n);
}
