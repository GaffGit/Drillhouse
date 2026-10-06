import { describe, expect, it } from "vitest";
import { ALL_HAND_CLASSES } from "@/poker/handClass";
import { getSpot } from "@/poker/tree";
import { buildJob, convertOutput, convertSpot, gtopenConfig, spotLine, type GtopenSpotOut } from "./gtopen";

const hands = [...ALL_HAND_CLASSES];
const n = hands.length;

/** Synthetic GTOpen output for vs_open__BTN_vs_CO: AA raises, KK mixes, rest folds. */
function fakeSpot(over: Partial<GtopenSpotOut> = {}): GtopenSpotOut {
  const actions = [
    { label: "Fold", kind: "fold", to: 0 },
    { label: "Call", kind: "call", to: 2.5 },
    { label: "Raise 7.5", kind: "raise", to: 7.5 },
  ];
  const strategy = new Array(3 * n).fill(0);
  const evs = [new Array(n).fill(0), new Array(n).fill(-1.5), new Array(n).fill(-4)];
  hands.forEach((cls, h) => {
    if (cls === "AA") { strategy[2 * n + h] = 1; evs[1]![h] = 3; evs[2]![h] = 4.12345; }
    else if (cls === "KK") { strategy[1 * n + h] = 0.3; strategy[2 * n + h] = 0.7; evs[1]![h] = 2; evs[2]![h] = 2.01; }
    else strategy[h] = 1;
  });
  return { id: "vs_open__BTN_vs_CO", actor_pos: "BTN", pot: 4, actions, strategy, reach: new Array(n).fill(1), evs, ...over };
}

describe("GTOpen job", () => {
  it("config mirrors the sizing tree", () => {
    const c = gtopenConfig();
    expect(c.positions).toEqual(["UTG", "HJ", "CO", "BTN", "SB", "BB"]);
    expect(c.posts).toEqual([0, 0, 0, 0, 0.5, 1]);
    expect(c.open_raises_by_seat).toEqual([[], [], [], [], [3], []]);
    expect(c.raise_mults_by_seat).toEqual([[], [], [], [], [4], [4]]);
    expect(c.limp).toBe(false);
  });

  it("builds the action line to each spot", () => {
    expect(spotLine(getSpot("rfi__UTG"))).toEqual([]);
    expect(spotLine(getSpot("rfi__BTN")).map((s) => s.pos)).toEqual(["UTG", "HJ", "CO"]);
    expect(spotLine(getSpot("vs_open__BB_vs_CO"))).toEqual([
      { pos: "UTG", kind: "fold" }, { pos: "HJ", kind: "fold" },
      { pos: "CO", kind: "raise", to: 2.5 },
      { pos: "BTN", kind: "fold" }, { pos: "SB", kind: "fold" },
    ]);
    expect(spotLine(getSpot("vs_3bet__HJ_vs_BTN"))).toEqual([
      { pos: "UTG", kind: "fold" },
      { pos: "HJ", kind: "raise", to: 2.5 },
      { pos: "CO", kind: "fold" },
      { pos: "BTN", kind: "raise", to: 7.5 },
      { pos: "SB", kind: "fold" }, { pos: "BB", kind: "fold" },
    ]);
    expect(spotLine(getSpot("vs_3bet__SB_vs_BB"))).toEqual([
      { pos: "UTG", kind: "fold" }, { pos: "HJ", kind: "fold" }, { pos: "CO", kind: "fold" }, { pos: "BTN", kind: "fold" },
      { pos: "SB", kind: "raise", to: 3 },
      { pos: "BB", kind: "raise", to: 12 },
    ]);
  });

  it("job covers all 35 spots", () => {
    expect(buildJob().spots).toHaveLength(35);
  });
});

describe("GTOpen conversion", () => {
  it("converts strategy, EVs and actions into a valid solution file", () => {
    const f = convertSpot(fakeSpot(), hands, "test");
    expect(f.meta.placeholder).toBe(false);
    expect(f.hands["AA"]).toEqual({ fold: [0, 0], call: [0, 3], "raise_7.5": [1, 4.123] });
    expect(f.hands["KK"]).toEqual({ fold: [0, 0], call: [0.3, 2], "raise_7.5": [0.7, 2.01] });
    expect(f.hands["72o"]!.fold).toEqual([1, 0]);
    expect(f.range).toBeUndefined(); // full range omits the field
  });

  it("keeps partial reach as a range and normalizes frequency noise", () => {
    const s = fakeSpot();
    s.reach = s.reach.map((_, h) => (hands[h] === "72o" ? 0 : 0.5));
    const kk = hands.indexOf("KK");
    s.strategy[1 * n + kk] = 0.30004;
    s.strategy[2 * n + kk] = 0.70001;
    const f = convertSpot(s, hands, "test");
    expect(f.range!["72o"]).toBe(0);
    expect(f.range!["AA"]).toBe(0.5);
    const kkF = Object.values(f.hands["KK"]!).reduce((a, [x]) => a + x, 0);
    expect(kkF).toBeCloseTo(1, 10);
  });

  it("rejects sizes, actors and pots that don't match the tree", () => {
    const bad = fakeSpot();
    bad.actions[2] = { label: "Raise 8", kind: "raise", to: 8 };
    expect(() => convertSpot(bad, hands, "t")).toThrow(/not in the sizing tree/);
    expect(() => convertSpot(fakeSpot({ actor_pos: "CO" }), hands, "t")).toThrow(/actor/);
    expect(() => convertSpot(fakeSpot({ pot: 5 }), hands, "t")).toThrow(/pot/);
  });

  it("rejects a non-zero fold EV and unknown hand labels", () => {
    const s = fakeSpot();
    s.evs[0]![0] = 0.5;
    expect(() => convertSpot(s, hands, "t")).toThrow(/fold EV/);
    expect(() => convertSpot(fakeSpot(), ["XX", ...hands.slice(1)], "t")).toThrow(/unknown hand/);
  });

  it("requires every spot in the output", () => {
    expect(() => convertOutput({
      iterations: 1, gap_total_bb: 1, stop_reason: "x", multiway_model: "m", hands, spots: [fakeSpot()],
    })).toThrow(/missing spots/);
  });
});
