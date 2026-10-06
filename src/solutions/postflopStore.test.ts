import { describe, expect, it } from "vitest";
import { decodeNode, encodeNode, type PostflopNode } from "./postflopCodec";
import { convertFlopOutput, type RawFlopOutput } from "./postflopConvert";
import { getFlop, listFlops, openPostflopDb, readNode, writeFlop } from "./postflopStore";

const handList = ["AhKh", "QdJd", "7s7c", "5h4h"];
const node: PostflopNode = {
  path: "x",
  actor: 1,
  potBb: 5.5,
  betsBb: [0, 0],
  actions: ["x", "b36", "b83"],
  combos: ["AhKh", "7s7c", "5h4h"], // QdJd out of range here
  strategy: [[0.2, 1, 0], [0.3, 0, 0.5], [0.5, 0, 0.5]],
  ev: [[3.21, 1.5, -0.4], [3.25, 0.9, -0.2], [3.1, 0.2, -12.345]],
};
const { combos: _c, strategy: _s, ev: _e, ...meta } = node;

describe("postflop codec", () => {
  it("round-trips within quantisation precision", () => {
    const back = decodeNode(meta, encodeNode(node, handList), handList);
    expect(back.combos).toEqual(node.combos);
    back.strategy.forEach((row, a) => row.forEach((f, i) => expect(Math.abs(f - node.strategy[a]![i]!)).toBeLessThan(0.004)));
    // EVs are stored in 0.01bb steps: at most half a step off.
    back.ev.forEach((row, a) => row.forEach((v, i) => expect(Math.abs(v - node.ev[a]![i]!)).toBeLessThanOrEqual(0.005 + 1e-9)));
    for (let i = 0; i < 3; i++) expect(back.strategy.reduce((s, r) => s + r[i]!, 0)).toBeCloseTo(1, 12);
  });

  it("rejects combos outside or out of order of the hand list, and out-of-range EVs", () => {
    expect(() => encodeNode({ ...node, combos: ["AhKh", "7s7c", "2c2d"] }, handList)).toThrow(/not in the actor's hand list/);
    expect(() => encodeNode({ ...node, combos: ["7s7c", "AhKh", "5h4h"] }, handList)).toThrow(/order/);
    expect(() => encodeNode({ ...node, ev: [[400, 0, 0], [0, 0, 0], [0, 0, 0]] }, handList)).toThrow(/out of range/);
    expect(() => decodeNode({ ...meta, actions: ["x", "b36"] }, encodeNode(node, handList), handList)).toThrow(/size/);
  });

  it("compresses", () => {
    const big = Array.from({ length: 600 }, (_, i) => `h${i}`);
    const n = { ...node, combos: big.slice(0, 400), strategy: [Array(400).fill(1), Array(400).fill(0), Array(400).fill(0)],
      ev: [Array(400).fill(1), Array(400).fill(0.5), Array(400).fill(0.25)] };
    expect(encodeNode(n, big).length).toBeLessThan(400 * 9 / 4);
  });
});

/** Minimal valid solver output: OOP checks at the root, IP decides at "x". */
function raw(over: Partial<RawFlopOutput> = {}): RawFlopOutput {
  return {
    pot_type: "srp_BTN_vs_BB", flop: "As7h4d", chips_per_bb: 20, starting_pot_bb: 5.5, effective_stack_bb: 97.5,
    exploitability_pct: 0.27, solve_seconds: 300,
    hands: [["KhQh", "9c9d"], ["5c5s", "KcKd"]],
    turns: ["Kd"], rivers: { Kd: ["2c"] },
    nodes: [
      { path: [], actor: 0, pot: 5.5, bets: [0, 0], actions: ["x"], hands: [0, 1], reach: [1, 0.6], strategy: [[1, 1]], ev: [[2, 3]] },
      { path: ["x"], actor: 1, pot: 5.5, bets: [0, 0], actions: ["x", "b36"], hands: [0, 1], reach: [1, 0.5],
        strategy: [[0.25, 1], [0.75, 0]], ev: [[2.5, 4], [2.6, 3.9]] },
      { path: ["x", "b36"], actor: 0, pot: 7.3, bets: [0, 1.8], actions: ["f", "c"], hands: [1], reach: [0.6],
        strategy: [[0.1], [0.9]], ev: [[0], [1.2]] },
    ],
    ...over,
  };
}

describe("postflop conversion", () => {
  it("canonicalises combos, keys nodes by path, and records starting ranges", () => {
    const d = convertFlopOutput(raw());
    expect(d.nodes.map((n) => n.path)).toEqual(["", "x", "x-b36"]);
    expect(d.hands).toEqual([["KhQh", "9d9c"], ["5s5c", "KdKc"]]);
    expect(d.weights).toEqual([[1, 0.6], [1, 0.5]]);
    expect(d.nodes[2]!.combos).toEqual(["9d9c"]);
  });

  it("rejects bad data", () => {
    expect(() => convertFlopOutput(raw({ flop: "4dAs7h" }))).toThrow(/not canonical/);
    expect(() => convertFlopOutput(raw({ hands: [["AsQh", "9c9d"], ["5c5s", "KcKd"]] }))).toThrow(/overlaps the flop/);
    const r = raw();
    r.nodes[1]!.strategy = [[0.5, 1], [0.2, 0]];
    expect(() => convertFlopOutput(r)).toThrow(/frequencies sum/);
    const r2 = raw();
    r2.nodes[1]!.actions = ["x", "bet"];
    expect(() => convertFlopOutput(r2)).toThrow(/bad action/);
    const r3 = raw();
    r3.nodes[2]!.ev = [[0.3], [1.2]];
    expect(() => convertFlopOutput(r3)).toThrow(/fold EV/);
    expect(() => convertFlopOutput(raw({ nodes: raw().nodes.slice(1) }))).toThrow(/missing root/);
    expect(() => convertFlopOutput(raw({ rivers: {} }))).toThrow(/no river sample/);
  });
});

describe("postflop store", () => {
  it("writes and reads flops and nodes", () => {
    const db = openPostflopDb(":memory:");
    writeFlop(db, convertFlopOutput(raw()), 0.04);
    const f = getFlop(db, "As7h4d")!;
    expect(f).toMatchObject({ share: 0.04, startingPotBb: 5.5, stackBb: 97.5, turns: ["Kd"], rivers: { Kd: ["2c"] } });
    const n = readNode(db, "As7h4d", "x", f.hands)!;
    expect(n.actions).toEqual(["x", "b36"]);
    expect(n.combos).toEqual(["5s5c", "KdKc"]);
    expect(n.strategy[1]![0]).toBeCloseTo(0.75, 2);
    expect(n.ev[1]![1]).toBeCloseTo(3.9, 2);
    expect(readNode(db, "As7h4d", "x-b36", f.hands)!.combos).toEqual(["9d9c"]);
    expect(readNode(db, "As7h4d", "x-x", f.hands)).toBeUndefined();
  });

  it("re-importing a flop replaces its nodes", () => {
    const db = openPostflopDb(":memory:");
    writeFlop(db, convertFlopOutput(raw()), 0.04);
    writeFlop(db, convertFlopOutput(raw({ nodes: raw().nodes.slice(0, 2) })), 0.05);
    const f = listFlops(db)[0]!;
    expect(readNode(db, "As7h4d", "x-b36", f.hands)).toBeUndefined();
    expect(f.share).toBe(0.05);
  });
});
