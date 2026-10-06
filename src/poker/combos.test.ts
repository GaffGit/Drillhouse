import { describe, expect, it } from "vitest";
import { fullDeck } from "./cards";
import { ALL_COMBOS, comboBlocked, comboCards, comboClass, comboIndex, comboOf, isCombo } from "./combos";
import { ALL_HAND_CLASSES, comboCount } from "./handClass";

describe("combos", () => {
  it("has 1326 unique combos covering every card pair", () => {
    expect(ALL_COMBOS).toHaveLength(1326);
    expect(new Set(ALL_COMBOS).size).toBe(1326);
    const deck = fullDeck();
    for (let i = 0; i < 52; i++) for (let j = i + 1; j < 52; j++) expect(isCombo(comboOf(deck[i]!, deck[j]!))).toBe(true);
  });

  it("normalises card order", () => {
    expect(comboOf("Kd", "Ah")).toBe("AhKd");
    expect(comboOf("7c", "7s")).toBe("7s7c");
    expect(comboOf("7s", "7c")).toBe("7s7c");
    expect(() => comboOf("7s", "7s")).toThrow();
  });

  it("indexes round-trip and reject garbage", () => {
    ALL_COMBOS.forEach((c, i) => expect(comboIndex(c)).toBe(i));
    expect(() => comboIndex("KdAh")).toThrow();
    expect(comboCards("AhKd")).toEqual(["Ah", "Kd"]);
  });

  it("maps to hand classes with the right counts", () => {
    const counts = new Map<string, number>();
    for (const c of ALL_COMBOS) counts.set(comboClass(c), (counts.get(comboClass(c)) ?? 0) + 1);
    for (const cls of ALL_HAND_CLASSES) expect(counts.get(cls)).toBe(comboCount(cls));
  });

  it("detects board blockers", () => {
    expect(comboBlocked("AhKd", ["As", "Kd", "2c"])).toBe(true);
    expect(comboBlocked("AhKh", ["As", "Kd", "2c"])).toBe(false);
    expect(ALL_COMBOS.filter((c) => !comboBlocked(c, ["As", "Kd", "2c"]))).toHaveLength(1176);
  });
});
