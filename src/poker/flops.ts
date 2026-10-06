import { RANKS, rankIndex, rankOf, suitOf, type Card, type Rank } from "./cards";

/**
 * Flops up to suit isomorphism: 22,100 raw flops collapse to 1,755 strategically distinct
 * ones. A canonical flop is written high card first with suits assigned s, h, d, c in order
 * of appearance, e.g. A♦7♣2♦ -> "As7h2s".
 */
export type Flop = string;

const CANON_SUITS = ["s", "h", "d", "c"] as const;
const PERMS: number[][] = (() => {
  const out: number[][] = [];
  const rec = (cur: number[], left: number[]) => {
    if (!left.length) out.push(cur);
    for (const x of left) rec([...cur, x], left.filter((y) => y !== x));
  };
  rec([], [0, 1, 2, 3]);
  return out;
})();
const SUIT_NUM: Record<string, number> = { c: 0, d: 1, h: 2, s: 3 };

export function canonicalFlop(cards: readonly Card[]): Flop {
  if (cards.length !== 3 || new Set(cards).size !== 3) throw new Error(`Bad flop: ${cards.join(" ")}`);
  // Every suit relabelling keeps the same rank sequence, so the canonical form is the
  // relabelling whose suit-code sequence is lexicographically smallest (code 0 = "s").
  let best: [number, number][] | undefined;
  let bestKey = "";
  for (const p of PERMS) {
    const mapped = cards
      .map((c) => [rankIndex(rankOf(c)), p[SUIT_NUM[suitOf(c)]!]!] as [number, number])
      .sort((a, b) => b[0] - a[0] || a[1] - b[1]);
    const key = mapped.map((m) => m[1]).join("");
    if (!best || key < bestKey) {
      best = mapped;
      bestKey = key;
    }
  }
  return best!.map(([r, s]) => `${RANKS[r]}${CANON_SUITS[s]}`).join("");
}

export function flopCards(f: Flop): [Card, Card, Card] {
  return [f.slice(0, 2), f.slice(2, 4), f.slice(4, 6)] as [Card, Card, Card];
}

export interface FlopInfo {
  flop: Flop;
  /** Raw flops (of 22,100) that map to this one. */
  weight: number;
}

/** All 1,755 canonical flops with their raw-flop counts. */
export const ALL_FLOPS: readonly FlopInfo[] = (() => {
  const deck: Card[] = [];
  for (const r of RANKS) for (const s of ["c", "d", "h", "s"]) deck.push(`${r}${s}` as Card);
  const counts = new Map<Flop, number>();
  for (let i = 0; i < 52; i++) for (let j = i + 1; j < 52; j++) for (let k = j + 1; k < 52; k++) {
    const f = canonicalFlop([deck[i]!, deck[j]!, deck[k]!]);
    counts.set(f, (counts.get(f) ?? 0) + 1);
  }
  return [...counts].map(([flop, weight]) => ({ flop, weight })).sort((a, b) => (a.flop < b.flop ? -1 : 1));
})();

// ---- texture ----

export type SuitTexture = "rainbow" | "twotone" | "monotone";
export type Pairing = "unpaired" | "paired" | "trips";

export interface Texture {
  high: Rank;
  suits: SuitTexture;
  pairing: Pairing;
  /** Unpaired and all three ranks within a 5-rank window (A also counts low): straights are possible. */
  connected: boolean;
}

export function texture(f: Flop): Texture {
  const cards = flopCards(f);
  const ranks = cards.map((c) => rankIndex(rankOf(c)));
  const suitCount = new Set(cards.map(suitOf)).size;
  const rankCount = new Set(ranks).size;
  const span = (rs: number[]) => Math.max(...rs) - Math.min(...rs);
  const low = ranks.map((r) => (r === 12 ? -1 : r)); // ace as 1
  return {
    high: rankOf(cards[0]),
    suits: suitCount === 3 ? "rainbow" : suitCount === 2 ? "twotone" : "monotone",
    pairing: rankCount === 3 ? "unpaired" : rankCount === 2 ? "paired" : "trips",
    connected: rankCount === 3 && (span(ranks) <= 4 || span(low) <= 4),
  };
}

export function describeTexture(t: Texture): string {
  const parts = [`${t.high}-high`, t.suits === "twotone" ? "two-tone" : t.suits];
  if (t.pairing !== "unpaired") parts.push(t.pairing);
  if (t.connected) parts.push("connected");
  return parts.join(", ");
}

// ---- drill subset ----

export interface SubsetFlop extends FlopInfo {
  /** Share of all real flops this pick stands for; sums to 1 over the subset. */
  share: number;
}

/**
 * Pick `n` flops covering the textures. Slots go to (suits x paired/unpaired) buckets in
 * proportion to how often they occur, with floors so rarer textures still appear
 * (monotone >= 2, paired >= 4). Inside a bucket, flops are ordered by high card and
 * connectedness and taken at evenly spaced points of cumulative frequency, which spreads
 * them from ace-high to low boards. Deterministic.
 */
export function pickFlopSubset(n = 25): SubsetFlop[] {
  const key = (f: FlopInfo) => {
    const t = texture(f.flop);
    return `${t.suits}|${t.pairing === "unpaired" ? "unpaired" : "paired"}`;
  };
  const buckets = new Map<string, FlopInfo[]>();
  for (const f of ALL_FLOPS) buckets.set(key(f), [...(buckets.get(key(f)) ?? []), f]);
  const total = ALL_FLOPS.reduce((a, f) => a + f.weight, 0);
  const wOf = (fs: FlopInfo[]) => fs.reduce((a, f) => a + f.weight, 0);

  // Largest-remainder allocation, then enforce floors by taking from the biggest buckets.
  const names = [...buckets.keys()].sort();
  const exact = names.map((k) => (wOf(buckets.get(k)!) / total) * n);
  const slots = exact.map(Math.floor);
  const order = names.map((_, i) => i).sort((a, b) => exact[b]! - Math.floor(exact[b]!) - (exact[a]! - Math.floor(exact[a]!)));
  for (let i = 0; slots.reduce((a, b) => a + b, 0) < n; i++) slots[order[i % order.length]!]!++;
  const take = (floorFor: (k: string) => boolean, min: number) => {
    const sum = () => names.reduce((a, k, i) => a + (floorFor(k) ? slots[i]! : 0), 0);
    while (sum() < min) {
      const give = names.map((k, i) => (floorFor(k) ? -1 : slots[i]!));
      const from = give.indexOf(Math.max(...give));
      const to = names.map((k, i) => (floorFor(k) ? exact[i]! - slots[i]! : -Infinity));
      slots[from]!--;
      slots[to.indexOf(Math.max(...to))]!++;
    }
  };
  take((k) => k.startsWith("monotone"), 2);
  take((k) => k.endsWith("|paired"), 4);

  const out: SubsetFlop[] = [];
  names.forEach((k, i) => {
    const m = slots[i]!;
    if (!m) return;
    const fs = [...buckets.get(k)!].sort((a, b) => {
      const ta = texture(a.flop), tb = texture(b.flop);
      return rankIndex(tb.high) - rankIndex(ta.high) || Number(tb.connected) - Number(ta.connected) || (a.flop < b.flop ? -1 : 1);
    });
    const bw = wOf(fs);
    let cum = 0;
    const cums = fs.map((f) => (cum += f.weight) - f.weight / 2);
    const used = new Set<number>();
    for (let j = 0; j < m; j++) {
      const target = ((j + 0.5) / m) * bw;
      let idx = cums.findIndex((c, ci) => c >= target || ci === cums.length - 1);
      while (used.has(idx)) idx = (idx + 1) % fs.length; // tiny buckets: never repeat a flop
      used.add(idx);
      out.push({ ...fs[idx]!, share: bw / total / m });
    }
  });
  return out;
}
