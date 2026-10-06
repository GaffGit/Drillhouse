import { describe, expect, it } from "vitest";
import { fullDeck, isCard, parseCard, rankIndex, rankOf, suitOf } from "./cards";
import { deal, shuffle } from "./deck";
import { seededRng } from "./rng";

describe("cards", () => {
  it("parses valid cards and rejects invalid ones", () => {
    expect(parseCard("Ah")).toBe("Ah");
    expect(rankOf("Td")).toBe("T");
    expect(suitOf("Td")).toBe("d");
    for (const bad of ["", "A", "1h", "Ax", "AhK", "ah"]) {
      expect(isCard(bad)).toBe(false);
      expect(() => parseCard(bad)).toThrow();
    }
  });

  it("orders ranks low to high", () => {
    expect(rankIndex("2")).toBe(0);
    expect(rankIndex("A")).toBe(12);
    expect(rankIndex("T")).toBeLessThan(rankIndex("J"));
  });

  it("builds a 52-card deck with no duplicates", () => {
    const deck = fullDeck();
    expect(deck).toHaveLength(52);
    expect(new Set(deck).size).toBe(52);
  });
});

describe("rng + deck", () => {
  it("seeded rng is deterministic and in [0, 1)", () => {
    const a = seededRng(42);
    const b = seededRng(42);
    const xs = Array.from({ length: 1000 }, () => a());
    expect(xs).toEqual(Array.from({ length: 1000 }, () => b()));
    expect(xs.every((x) => x >= 0 && x < 1)).toBe(true);
    expect(seededRng(1)()).not.toBe(seededRng(2)());
  });

  it("shuffle keeps all items and is deterministic per seed", () => {
    const deck = fullDeck();
    const s1 = shuffle(deck, seededRng(7));
    expect([...s1].sort()).toEqual([...deck].sort());
    expect(s1).toEqual(shuffle(deck, seededRng(7)));
    expect(s1).not.toEqual(deck);
  });

  it("deal skips dead cards and never repeats", () => {
    const rng = seededRng(3);
    for (let i = 0; i < 200; i++) {
      const cards = deal(5, rng, ["As", "Kd"]);
      expect(new Set(cards).size).toBe(5);
      expect(cards).not.toContain("As");
      expect(cards).not.toContain("Kd");
    }
    expect(() => deal(51, rng, ["As", "Kd"])).toThrow();
  });
});
