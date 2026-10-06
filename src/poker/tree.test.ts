import { describe, expect, it } from "vitest";
import { isInPosition } from "./positions";
import {
  ALL_SPOTS, actionLabel, fourBetSize, getSpot, seatStates, seatsAfter, spotLine, threeBetSize,
} from "./tree";

describe("positions", () => {
  it("knows who is in position postflop", () => {
    expect(isInPosition("BTN", "CO")).toBe(true);
    expect(isInPosition("BTN", "BB")).toBe(true);
    expect(isInPosition("BB", "SB")).toBe(true);
    expect(isInPosition("SB", "UTG")).toBe(false);
    expect(isInPosition("UTG", "BB")).toBe(true);
  });
});

describe("sizing tree", () => {
  it("has 5 RFI + 15 vs open + 15 vs 3-bet spots with unique ids", () => {
    expect(ALL_SPOTS).toHaveLength(35);
    expect(new Set(ALL_SPOTS.map((s) => s.id)).size).toBe(35);
    const count = (t: string) => ALL_SPOTS.filter((s) => s.type === t).length;
    expect(count("rfi")).toBe(5);
    expect(count("vs_open")).toBe(15);
    expect(count("vs_3bet")).toBe(15);
  });

  it("3-bets 3x from non-blinds and 4x from the blinds", () => {
    expect(threeBetSize("BTN", "CO")).toBe(7.5);
    expect(threeBetSize("SB", "BTN")).toBe(10);
    expect(threeBetSize("BB", "CO")).toBe(10);
    expect(threeBetSize("BB", "SB")).toBe(12);
  });

  it("4-bets exactly 2.2x, without float noise", () => {
    expect(fourBetSize(7.5)).toBe(16.5);
    expect(fourBetSize(10)).toBe(22);
    expect(fourBetSize(12)).toBe(26.4);
  });

  it("RFI: folded to hero, fold or open", () => {
    const btn = getSpot("rfi__BTN");
    expect(btn.potBb).toBe(1.5);
    expect(btn.toCallBb).toBe(0);
    expect(btn.actions.map((a) => a.id)).toEqual(["fold", "raise_2.5"]);
    expect(getSpot("rfi__SB").actions.map((a) => a.id)).toEqual(["fold", "raise_3"]);
    expect(getSpot("rfi__SB").heroInBb).toBe(0.5);
  });

  it("vs open: pot, call amount and 3-bet size", () => {
    const s = getSpot("vs_open__BTN_vs_CO");
    expect(s.potBb).toBe(4);
    expect(s.toCallBb).toBe(2.5);
    expect(s.actions.map((a) => a.id)).toEqual(["fold", "call", "raise_7.5"]);

    const bb = getSpot("vs_open__BB_vs_SB");
    expect(bb.potBb).toBe(4);
    expect(bb.heroInBb).toBe(1);
    expect(bb.toCallBb).toBe(2);
    expect(bb.actions.map((a) => a.id)).toEqual(["fold", "call", "raise_12"]);
  });

  it("vs 3-bet: hero is the opener facing a 3-bet", () => {
    const s = getSpot("vs_3bet__CO_vs_BTN");
    expect(s.hero).toBe("CO");
    expect(s.villain).toBe("BTN");
    expect(s.heroInBb).toBe(2.5);
    expect(s.toCallBb).toBe(5);
    expect(s.potBb).toBe(11.5);
    expect(s.actions.map((a) => a.id)).toEqual(["fold", "call", "raise_16.5"]);
  });

  it("labels actions", () => {
    const s = getSpot("vs_open__BTN_vs_CO");
    expect(s.actions.map((a) => actionLabel(a, s))).toEqual(["Fold", "Call 2.5bb", "Raise 7.5bb"]);
  });

  it("seat states: RFI from CO", () => {
    const seats = seatStates(getSpot("rfi__CO"));
    expect(seats.map((s) => [s.pos, s.status, s.betBb])).toEqual([
      ["UTG", "folded", 0], ["HJ", "folded", 0], ["CO", "hero", 0],
      ["BTN", "waiting", 0], ["SB", "waiting", 0.5], ["BB", "waiting", 1],
    ]);
  });

  it("seat states: BB vs BTN open", () => {
    const seats = seatStates(getSpot("vs_open__BB_vs_BTN"));
    expect(seats.map((s) => [s.pos, s.status, s.betBb])).toEqual([
      ["UTG", "folded", 0], ["HJ", "folded", 0], ["CO", "folded", 0],
      ["BTN", "raised", 2.5], ["SB", "folded", 0.5], ["BB", "hero", 1],
    ]);
  });

  it("seat states: CO facing BTN 3-bet, blinds folded but dead money shown", () => {
    const seats = seatStates(getSpot("vs_3bet__CO_vs_BTN"));
    expect(seats.map((s) => [s.pos, s.status, s.betBb])).toEqual([
      ["UTG", "folded", 0], ["HJ", "folded", 0], ["CO", "hero", 2.5],
      ["BTN", "raised", 7.5], ["SB", "folded", 0.5], ["BB", "folded", 1],
    ]);
  });

  it("replaying the action line step by step ends in the spot's seat states", () => {
    for (const spot of ALL_SPOTS) {
      const line = spotLine(spot);
      expect(seatsAfter(spot, line.length)).toEqual(seatStates(spot));
    }
    // Before anyone acts only the blinds have chips in.
    const start = seatsAfter(getSpot("vs_3bet__CO_vs_BTN"), 0);
    expect(start.map((s) => [s.pos, s.status, s.betBb])).toEqual([
      ["UTG", "waiting", 0], ["HJ", "waiting", 0], ["CO", "hero", 0],
      ["BTN", "waiting", 0], ["SB", "waiting", 0.5], ["BB", "waiting", 1],
    ]);
  });

  it("rejects unknown spot ids", () => {
    expect(() => getSpot("nope")).toThrow();
  });
});
