import { describe, expect, it } from "vitest";
import { bountyToBb, callEv, callOdds } from "./potOdds";

describe("callOdds", () => {
  it("pot-sized bet needs 33%", () => {
    // 10bb pot, villain bets 10 → 20 in the middle, 10 to call.
    const o = callOdds({ pot: 20, toCall: 10 })!;
    expect(o.requiredEquity).toBeCloseTo(1 / 3);
    expect(o.oddsToOne).toBeCloseTo(2);
  });

  it("a bounty lowers the equity needed", () => {
    const o = callOdds({ pot: 20, toCall: 10, bountyBb: 10 })!;
    expect(o.requiredEquity).toBeCloseTo(0.25);
    expect(o.winAmount).toBe(30);
  });

  it("rejects bad input", () => {
    expect(callOdds({ pot: 0, toCall: 10 })).toBeNull();
    expect(callOdds({ pot: 10, toCall: 0 })).toBeNull();
    expect(callOdds({ pot: 10, toCall: NaN })).toBeNull();
    expect(callOdds({ pot: 10, toCall: 5, bountyBb: -1 })).toBeNull();
  });
});

describe("callEv", () => {
  it("is zero at the break-even equity", () => {
    const input = { pot: 20, toCall: 10, bountyBb: 10 };
    expect(callEv(input, callOdds(input)!.requiredEquity)).toBeCloseTo(0);
    expect(callEv(input, 0.5)).toBeCloseTo(10);
  });
});

describe("bountyToBb", () => {
  it("a starting PKO bounty is worth half a starting stack", () => {
    // $10 PKO: $5 prize pool + $5 bounty, 10,000 chips, 100 chip big blind.
    const bb = bountyToBb({ bounty: 5, prizePoolBuyIn: 5, startingStack: 10000, bigBlind: 100, share: 0.5 });
    expect(bb).toBeCloseTo(50);
  });

  it("a regular KO counts the full bounty", () => {
    expect(bountyToBb({ bounty: 5, prizePoolBuyIn: 5, startingStack: 10000, bigBlind: 100, share: 1 })).toBeCloseTo(100);
  });

  it("rejects bad input", () => {
    expect(bountyToBb({ bounty: 5, prizePoolBuyIn: 0, startingStack: 10000, bigBlind: 100, share: 1 })).toBeNull();
  });
});
