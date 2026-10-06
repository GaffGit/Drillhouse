import { describe, expect, it } from "vitest";
import { fullDeck } from "./cards";
import {
  ALL_HAND_CLASSES, comboCount, combosOf, dealCombo, handClassOf, handKind, isHandClass,
} from "./handClass";
import { seededRng } from "./rng";

describe("hand classes", () => {
  it("has 169 unique classes: 13 pairs, 78 suited, 78 offsuit", () => {
    expect(ALL_HAND_CLASSES).toHaveLength(169);
    expect(new Set(ALL_HAND_CLASSES).size).toBe(169);
    const kinds = ALL_HAND_CLASSES.map(handKind);
    expect(kinds.filter((k) => k === "pair")).toHaveLength(13);
    expect(kinds.filter((k) => k === "suited")).toHaveLength(78);
    expect(kinds.filter((k) => k === "offsuit")).toHaveLength(78);
  });

  it("uses grid order starting AA, AKs and ending 22", () => {
    expect(ALL_HAND_CLASSES.slice(0, 3)).toEqual(["AA", "AKs", "AQs"]);
    expect(ALL_HAND_CLASSES[13]).toBe("AKo");
    expect(ALL_HAND_CLASSES[168]).toBe("22");
  });

  it("maps combos to classes regardless of card order", () => {
    expect(handClassOf("Ah", "Kh")).toBe("AKs");
    expect(handClassOf("Kh", "Ah")).toBe("AKs");
    expect(handClassOf("2c", "7d")).toBe("72o");
    expect(handClassOf("Ts", "Td")).toBe("TT");
    expect(() => handClassOf("Ah", "Ah")).toThrow();
  });

  it("combo counts total 1326", () => {
    expect(comboCount("AA")).toBe(6);
    expect(comboCount("AKs")).toBe(4);
    expect(comboCount("AKo")).toBe(12);
    expect(ALL_HAND_CLASSES.reduce((n, c) => n + comboCount(c), 0)).toBe(1326);
  });

  it("combosOf produces every combo exactly once across all classes", () => {
    const seen = new Set<string>();
    for (const cls of ALL_HAND_CLASSES) {
      const combos = combosOf(cls);
      expect(combos).toHaveLength(comboCount(cls));
      for (const [a, b] of combos) {
        expect(handClassOf(a, b)).toBe(cls);
        seen.add([a, b].sort().join(""));
      }
    }
    expect(seen.size).toBe(1326);
  });

  it("every pair of distinct deck cards maps to a valid class", () => {
    const deck = fullDeck();
    for (let i = 0; i < deck.length; i++) {
      for (let j = i + 1; j < deck.length; j++) {
        expect(isHandClass(handClassOf(deck[i]!, deck[j]!))).toBe(true);
      }
    }
  });

  it("dealCombo returns cards of the requested class", () => {
    const rng = seededRng(11);
    for (const cls of ["AA", "T9s", "K2o"]) {
      for (let i = 0; i < 50; i++) {
        const [a, b] = dealCombo(cls, rng);
        expect(handClassOf(a, b)).toBe(cls);
      }
    }
    expect(() => combosOf("AKx")).toThrow();
  });
});
