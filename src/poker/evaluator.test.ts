import { describe, expect, it } from "vitest";
import { rankIndex, rankOf, suitOf, type Card } from "./cards";
import { deal } from "./deck";
import { describeHand, evaluate } from "./evaluator";
import { seededRng } from "./rng";

const h = (s: string) => s.split(" ") as Card[];
const cat = (s: string) => evaluate(h(s)).category;
const beats = (a: string, b: string) => evaluate(h(a)).score > evaluate(h(b)).score;

/** Independent reference: classify exactly five cards the slow, obvious way. */
function naive5(cards: Card[]): number[] {
  const ranks = cards.map((c) => rankIndex(rankOf(c))).sort((a, b) => b - a);
  const flush = new Set(cards.map(suitOf)).size === 1;
  const uniq = [...new Set(ranks)];
  let straightHi = -1;
  if (uniq.length === 5 && ranks[0]! - ranks[4]! === 4) straightHi = ranks[0]!;
  if (uniq.length === 5 && ranks.join() === "12,3,2,1,0") straightHi = 3;
  // Ranks ordered by (count desc, rank desc).
  const byCount = uniq
    .map((r) => [ranks.filter((x) => x === r).length, r] as const)
    .sort((a, b) => b[0] - a[0] || b[1] - a[1]);
  const shape = byCount.map(([n]) => n).join("");
  const order = byCount.map(([, r]) => r);
  if (straightHi >= 0 && flush) return [8, straightHi];
  if (shape === "41") return [7, ...order];
  if (shape === "32") return [6, ...order];
  if (flush) return [5, ...ranks];
  if (straightHi >= 0) return [4, straightHi];
  if (shape === "311") return [3, ...order];
  if (shape === "221") return [2, ...order];
  if (shape === "2111") return [1, ...order];
  return [0, ...ranks];
}

const cmp = (a: number[], b: number[]) => {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const d = (a[i] ?? 0) - (b[i] ?? 0);
    if (d) return d;
  }
  return 0;
};

function naiveBest(cards: Card[]): number[] {
  let best: number[] = [-1];
  const n = cards.length;
  for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) {
    const five = cards.filter((_, i) => i !== a && i !== b).slice(0, 5);
    if (n === 7) { const v = naive5(five); if (cmp(v, best) > 0) best = v; }
  }
  return best;
}

describe("evaluate: categories", () => {
  it("recognises every category", () => {
    expect(cat("As Kd 9h 5c 2s 3d 7h")).toBe("High card");
    expect(cat("As Ad 9h 5c 2s 3d 7h")).toBe("Pair");
    expect(cat("As Ad 9h 9c 2s 3d 7h")).toBe("Two pair");
    expect(cat("As Ad Ah 9c 2s 3d 7h")).toBe("Three of a kind");
    expect(cat("9s Td Jh Qc Ks 2d 2h")).toBe("Straight");
    expect(cat("As 2d 3h 4c 5s Kd Kh")).toBe("Straight"); // wheel beats the pair of kings
    expect(cat("As Ks 9s 5s 2s 3d 7h")).toBe("Flush");
    expect(cat("As Ad Ah 9c 9s 3d 7h")).toBe("Full house");
    expect(cat("As Ad Ah Ac 9s 3d 7h")).toBe("Four of a kind");
    expect(cat("9s Ts Js Qs Ks 2d 2h")).toBe("Straight flush");
  });

  it("works with 5 and 6 cards", () => {
    expect(cat("As Ad 9h 5c 2s")).toBe("Pair");
    expect(cat("As Ad Ah 9c 9s 3d")).toBe("Full house");
    expect(() => evaluate(h("As Ad 9h 5c"))).toThrow();
    expect(() => evaluate(h("As As 9h 5c 2d"))).toThrow(/Duplicate/);
  });
});

describe("evaluate: tricky comparisons", () => {
  it("wheel is the lowest straight; steel wheel the lowest straight flush", () => {
    expect(beats("2s 3d 4h 5c 6s Kd Qh", "As 2d 3h 4c 5s Kd Qh")).toBe(true);
    expect(evaluate(h("As 2s 3s 4s 5s Kd Qh")).ranks).toEqual([3]);
  });

  it("uses the best five of seven: kickers and counterfeits", () => {
    // Board pairs twice: third pair counterfeits, best kicker plays.
    expect(evaluate(h("Ks Kd 9h 9c 4s 4d Ah")).ranks).toEqual([11, 7, 12]);
    // Two trips make a full house with the lower trips as the pair.
    expect(evaluate(h("9s 9d 9h 5c 5s 5d 2h")).ranks).toEqual([7, 3]);
    // Six-card flush keeps the top five.
    expect(evaluate(h("As Ks 9s 5s 3s 2s 7h")).ranks).toEqual([12, 11, 7, 3, 1]);
    // Straight flush beats a higher plain straight on the same board.
    expect(cat("5h 6h 7h 8h 9h Td Js")).toBe("Straight flush");
  });

  it("splits identical five-card hands", () => {
    // Board plays: both hold irrelevant cards.
    const board = "As Ks Qd Jc Th";
    expect(evaluate(h(`${board} 2c 3d`)).score).toBe(evaluate(h(`${board} 4c 5d`)).score);
  });

  it("orders categories correctly", () => {
    const ladder = [
      "As Kd 9h 5c 2s 3d 7h", "As Ad 9h 5c 2s 3d 7h", "As Ad 9h 9c 2s 3d 7h", "As Ad Ah 9c 2s 3d 7h",
      "9s Td Jh Qc Ks 2d 2h", "As Ks 9s 5s 2s 3d 7h", "As Ad Ah 9c 9s 3d 7h", "As Ad Ah Ac 9s 3d 7h",
      "9s Ts Js Qs Ks 2d 2h",
    ];
    for (let i = 1; i < ladder.length; i++) expect(beats(ladder[i]!, ladder[i - 1]!)).toBe(true);
  });
});

describe("evaluate: agrees with a brute-force reference", () => {
  it("on 3000 random seven-card hands", () => {
    const rng = seededRng(2024);
    for (let i = 0; i < 3000; i++) {
      const cards = deal(7, rng);
      const v = evaluate(cards);
      const ref = naiveBest(cards);
      expect(v.category, cards.join(" ")).toBe(["High card", "Pair", "Two pair", "Three of a kind",
        "Straight", "Flush", "Full house", "Four of a kind", "Straight flush"][ref[0]!]);
      expect(v.ranks.slice(0, ref.length - 1), cards.join(" ")).toEqual(ref.slice(1, v.ranks.length + 1));
    }
  });

  it("orders 2000 random pairs of hands the same way", () => {
    const rng = seededRng(77);
    for (let i = 0; i < 2000; i++) {
      const board = deal(9, rng);
      const a = board.slice(0, 7);
      const b = [...board.slice(2, 7), board[7]!, board[8]!];
      const d1 = Math.sign(evaluate(a).score - evaluate(b).score);
      const d2 = Math.sign(cmp(naiveBest(a), naiveBest(b)));
      expect(d1, `${a.join(" ")} vs ${b.join(" ")}`).toBe(d2);
    }
  });
});

describe("describeHand", () => {
  it("names hands", () => {
    const d = (s: string) => describeHand(evaluate(h(s)));
    expect(d("As Ad 9h 5c 2s 3d 7h")).toBe("Pair of Aces");
    expect(d("As Ad Ah 9c 9s 3d 7h")).toBe("Full house, Aces full of Nines");
    expect(d("Ts Js Qs Ks As 2d 2h")).toBe("Royal flush");
    expect(d("As 2d 3h 4c 5s Kd Qh")).toBe("Straight, Five high");
  });
});
