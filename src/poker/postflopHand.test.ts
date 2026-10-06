import { describe, expect, it } from "vitest";
import type { Card } from "./cards";
import {
  actionLabel, advance, heroToRiver, nodeChart, applyAction, villainToRiver, boardOf, comboStrategy, dealSetup, drawCombo, isPostflopSpotId, newHand,
  outcomeOf, postflopSpotId, postflopSpotTitle, sampleAction, situationOf, streetContributions, streetOf, totalContributions,
  type DecisionNode, type HandState,
} from "./postflopHand";
import { seededRng } from "./rng";

// Hero is IP with AhAd; villain is OOP with 9s9h (flop As7h4d, runout Kd 2c).
// Frequency arrays are [hero, villain]; EVs are synthetic ([i, 2i] for action i).
const HERO = "AhAd";
const VILLAIN = "9s9h";

const node = (actor: 0 | 1, actions: string[], freqs: Record<string, number[]>, extra: Partial<DecisionNode> = {}): DecisionNode => ({
  actor,
  potBb: 5.5,
  betsBb: [0, 0],
  actions,
  combos: [HERO, VILLAIN],
  strategy: actions.map((a) => freqs[a] ?? [0, 0]),
  ev: actions.map((_, i) => [i, 2 * i]),
  ...extra,
});

const TREE: Record<string, DecisionNode> = {
  "": node(0, ["x"], { x: [1, 1] }),
  x: node(1, ["x", "b36"], { x: [0.5, 0.5], b36: [0.5, 0.5] }),
  "x-b36": node(0, ["f", "c", "a1950"], { f: [0, 0], c: [1, 0], a1950: [0, 1] }),
  "x-b36-a1950": node(1, ["f", "c"], { f: [0, 1], c: [1, 0] }),
  "x-x-Kd": node(0, ["x", "b55"], { x: [1, 1], b55: [0, 0] }),
  "x-x-Kd-x": node(1, ["x", "b55"], { x: [1, 1], b55: [0, 0] }),
  "x-x-Kd-x-x-2c": node(0, ["x"], { x: [1, 1] }),
  "x-x-Kd-x-x-2c-x": node(1, ["x"], { x: [1, 1] }),
};
const lookup = (p: string) => TREE[p];

const start = (): HandState => newHand({ flop: "As7h4d", runout: ["Kd", "2c"], heroSide: 1, heroCombo: HERO, villainCombo: VILLAIN });

describe("postflop rules", () => {
  it("knows when a street ends", () => {
    expect(outcomeOf([], "x")).toBe("continue");
    expect(outcomeOf(["x"], "x")).toBe("street_end");
    expect(outcomeOf(["x", "b36"], "c")).toBe("street_end");
    expect(outcomeOf(["x", "b36"], "f")).toBe("fold");
    expect(outcomeOf(["x", "b36", "a1950"], "c")).toBe("allin_called");
    // A check on a new street only looks at that street's tokens.
    expect(outcomeOf(["x", "x", "Kd"], "x")).toBe("continue");
    expect(streetOf(["x", "x", "Kd", "x", "x", "2c"])).toBe(2);
  });

  it("tracks what each player put in on the current street", () => {
    expect(streetContributions([])).toEqual([0, 0]);
    expect(streetContributions(["x", "b36"])).toEqual([0, 1.8]);
    expect(streetContributions(["x", "b36", "r108"])).toEqual([5.4, 1.8]);
    expect(streetContributions(["x", "b36", "r108", "c"])).toEqual([5.4, 5.4]);
    expect(streetContributions(["x", "b36", "c", "Kd", "b55"])).toEqual([2.75, 0]);
  });

  it("sums contributions over the whole hand", () => {
    expect(totalContributions([])).toEqual([0, 0]);
    expect(totalContributions(["x", "b36", "c", "Kd", "b55", "c", "2c", "x", "b110"])).toEqual([1.8 + 2.75, 1.8 + 2.75 + 5.5]);
    expect(totalContributions(["x", "b36", "r108", "f"])).toEqual([5.4, 1.8]);
  });

  it("builds a hand-class chart of a node", () => {
    const n: DecisionNode = {
      actor: 1, potBb: 5.5, betsBb: [0, 0], actions: ["x", "b36"],
      combos: ["AhAd", "AhAc", "KsKh"],
      strategy: [[1, 0.5, 0], [0, 0.5, 1]],
      ev: [[0, 0, 0], [0, 0, 0]],
    };
    const chart = nodeChart(n, ["As", "7h", "4d"]);
    // AA: 3 live combos (As on board), 2 in range, average of 100% and 50% checks.
    expect(chart["AA"]!.range).toBeCloseTo(2 / 3);
    expect(chart["AA"]!.freqs).toEqual([0.75, 0.25]);
    expect(chart["KK"]).toEqual({ range: 1 / 6, freqs: [0, 1] });
    expect(chart["72o"]).toEqual({ range: 0, freqs: [0, 0] });
  });

  it("labels actions in bb and % of pot", () => {
    const n = { potBb: 5.5, betsBb: [0, 0] as [number, number], actor: 1 as const };
    expect(actionLabel("b36", n)).toBe("Bet 1.8bb (33%)");
    expect(actionLabel("r108", n)).toBe("Raise to 5.4bb");
    expect(actionLabel("a1950", n)).toBe("All-in 97.5bb");
    expect(actionLabel("x", n)).toBe("Check");
    expect(actionLabel("c", { potBb: 7.3, betsBb: [0, 1.8], actor: 0 })).toBe("Call 1.8bb");
    expect(actionLabel("c", { potBb: 15, betsBb: [7.25, 1.8], actor: 1 })).toBe("Call 5.45bb");
  });

  it("reads one combo's strategy and samples from it", () => {
    expect(comboStrategy(TREE["x-b36"]!, VILLAIN)).toEqual({ f: { freq: 0, ev: 0 }, c: { freq: 0, ev: 2 }, a1950: { freq: 1, ev: 4 } });
    expect(comboStrategy(TREE["x-b36"]!, "2c2d")).toBeUndefined();
    const rng = seededRng(1);
    for (let i = 0; i < 50; i++) expect(sampleAction(TREE["x-b36"]!, VILLAIN, rng)).toBe("a1950");
  });
});

describe("playing a hand", () => {
  it("auto-plays the villain until the hero must act", () => {
    const { state, node: n } = advance(start(), lookup, seededRng(1));
    expect(state.tokens).toEqual(["x"]);
    expect(n).toBe(TREE["x"]);
    expect(state.log).toEqual([{ actor: 0, action: "x", label: "Check", street: 0 }]);
  });

  it("deals the turn after check-check and goes to showdown after the river", () => {
    let { state } = advance(start(), lookup, seededRng(1));
    state = applyAction(state, TREE["x"]!, "x");
    expect(state.tokens).toEqual(["x", "x", "Kd"]);
    expect(boardOf(state)).toEqual(["As", "7h", "4d", "Kd"]);
    ({ state } = advance(state, lookup, seededRng(1)));
    state = applyAction(state, TREE["x-x-Kd-x"]!, "x");
    // The hero's last river node only allows a check, so it is played automatically.
    ({ state } = advance(state, lookup, seededRng(1)));
    expect(state.end).toEqual({ reason: "showdown", winner: 1, heroHand: "Three of a kind", villainHand: "Pair" });
    expect(boardOf(state)).toEqual(["As", "7h", "4d", "Kd", "2c"]);
  });

  it("a fold ends the hand", () => {
    let { state } = advance(start(), lookup, seededRng(1));
    state = applyAction(state, TREE["x"]!, "b36");
    ({ state } = advance(state, lookup, seededRng(1))); // villain jams (100%)
    state = applyAction(state, TREE["x-b36-a1950"]!, "f");
    expect(state.end).toEqual({ reason: "fold", folder: 1 });
  });

  it("a called all-in runs the board out to showdown", () => {
    let { state, node: n } = advance(start(), lookup, seededRng(1));
    state = applyAction(state, n!, "b36");
    ({ state, node: n } = advance(state, lookup, seededRng(1)));
    expect(state.tokens).toEqual(["x", "b36", "a1950"]);
    state = applyAction(state, n!, "c");
    expect(state.end).toMatchObject({ reason: "showdown", winner: 1 });
  });

  it("plays the hero's one-option nodes automatically", () => {
    // Hero OOP: the root only allows a check, so the first real decision is facing IP's action.
    const tree: Record<string, DecisionNode> = {
      "": node(0, ["x"], { x: [1, 1] }),
      x: node(1, ["x", "b36"], { x: [0, 0], b36: [1, 1] }),
      "x-b36": node(0, ["f", "c"], { f: [0.5, 0.5], c: [0.5, 0.5] }),
    };
    const s = newHand({ flop: "As7h4d", runout: ["Kd", "2c"], heroSide: 0, heroCombo: HERO, villainCombo: VILLAIN });
    const { state, node: n } = advance(s, (p) => tree[p], seededRng(1));
    expect(state.tokens).toEqual(["x", "b36"]);
    expect(n).toBe(tree["x-b36"]);
    expect(state.log.map((l) => l.actor)).toEqual([0, 1]);
    // ...or stop there when asked, so the UI can show it (no skipped flop).
    const forced = advance(s, (p) => tree[p], seededRng(1), { stopAtForced: true });
    expect(forced.state.tokens).toEqual([]);
    expect(forced.node).toBe(tree[""]);
  });

  it("ends as off-tree when the hero's combo has left the range", () => {
    const tree: Record<string, DecisionNode> = { ...TREE, x: { ...TREE["x"]!, combos: [VILLAIN], strategy: [[0.5], [0.5]], ev: [[0], [0]] } };
    const { state, node: n } = advance(start(), (p) => tree[p], seededRng(1));
    expect(n).toBeUndefined();
    expect(state.end).toEqual({ reason: "off_tree" });
  });

  it("deals a runout from the samples and cards that avoid the board and each other", () => {
    const f = {
      flop: "As7h4d", turns: ["Kd", "2c"] as Card[], rivers: { Kd: ["3s"], "2c": ["3s"] } as Record<string, Card[]>,
      hands: [["AhAd", "KsKh", "3s3h"], ["AhAd", "QcQd"]] as [string[], string[]],
      weights: [[1, 1, 1], [1, 0.5]] as [number[], number[]],
    };
    const rng = seededRng(4);
    for (let i = 0; i < 300; i++) {
      const d = dealSetup(f, 0, rng);
      expect(["Kd", "2c"]).toContain(d.runout[0]);
      expect(d.runout[1]).toBe("3s");
      expect(d.heroCombo).not.toBe("3s3h"); // blocked by the river
      expect(d.villainCombo === d.heroCombo).toBe(false); // AhAd can't be dealt twice
    }
    expect(() => drawCombo(["AhAd"], [1], ["Ah"], rng)).toThrow();
  });

  it("labels decisions for stats", () => {
    expect(situationOf([])).toBe("first to act");
    expect(situationOf(["x"])).toBe("after check");
    expect(situationOf(["x", "b36"])).toBe("facing bet");
    expect(situationOf(["x", "b36", "r108"])).toBe("facing raise");
    expect(situationOf(["x", "x", "Kd"])).toBe("first to act");
    const id = postflopSpotId("srp_BTN_vs_BB", "BB", ["x", "b36", "c", "Kd", "x", "b55"]);
    expect(id).toBe("pf|srp_BTN_vs_BB|BB|turn|facing bet");
    expect(isPostflopSpotId(id)).toBe(true);
    expect(isPostflopSpotId("rfi__BTN")).toBe(false);
    expect(postflopSpotTitle(id)).toBe("BTN vs BB · turn · facing bet (as BB)");
  });

  it("refuses actions after the hand is over or not on the menu", () => {
    const { state } = advance(start(), lookup, seededRng(1));
    expect(() => applyAction(state, TREE["x"]!, "b83")).toThrow(/not available/);
    const over = applyAction(applyAction(state, TREE["x"]!, "b36"), TREE["x-b36"]!, "f");
    expect(() => applyAction(over, TREE["x"]!, "x")).toThrow(/over/);
  });
});

describe("to the river (postflop practice)", () => {
  // Villain (OOP) faces the hero's flop bet: 9s9h always folds, QsQh always calls.
  const QQ = "QsQh";
  const v = (actions: string[], strat: number[][], combos = [VILLAIN, QQ]): DecisionNode =>
    ({ actor: 0, potBb: 5.5, betsBb: [0, 0], actions, combos, strategy: strat, ev: actions.map(() => combos.map(() => 0)) });
  const T: Record<string, DecisionNode> = {
    "x-b36": v(["f", "c"], [[1, 0], [0, 1]]),
    "x-b36-c-Kd": v(["x"], [[1, 1]], [QQ]),
  };
  const look = (p: string) => T[p];
  const atBet = (): HandState => ({ ...start(), tokens: ["x", "b36"] });

  it("the opponent never folds: a folding hand is swapped for one that continues", () => {
    const r = villainToRiver(atBet(), T["x-b36"]!, look, seededRng(1))!;
    expect(r.action).toBe("c");
    expect(r.state.villainCombo).toBe(QQ);
    const { state } = advance(atBet(), look, seededRng(1), { toRiver: true });
    expect(state.end?.reason).not.toBe("fold");
    expect(state.villainCombo).toBe(QQ);
    // Without the option the same spot ends with the fold.
    expect(advance(atBet(), look, seededRng(1)).state.end).toEqual({ reason: "fold", folder: 0 });
  });

  it("keeps the opponent's hand when it already continues", () => {
    const r = villainToRiver({ ...atBet(), villainCombo: QQ }, T["x-b36"]!, look, seededRng(2))!;
    expect(r).toMatchObject({ action: "c", state: { villainCombo: QQ } });
  });

  it("no continuing line at all: falls back to normal play", () => {
    const dead: Record<string, DecisionNode> = { "x-b36": v(["f", "c"], [[1, 1], [0, 0]]) };
    expect(villainToRiver(atBet(), dead["x-b36"]!, (p) => dead[p], seededRng(1))).toBeUndefined();
  });

  it("the hero's fold or never-played move is replaced by a continuing one", () => {
    const n: DecisionNode = {
      actor: 1, potBb: 9, betsBb: [1.8, 0], actions: ["f", "c", "r90"], combos: [HERO],
      strategy: [[0.6], [0.4], [0]], ev: [[0], [1], [3]],
    };
    expect(heroToRiver(n, HERO, "c", "c")).toBe("c"); // already continues
    expect(heroToRiver(n, HERO, "f", "c")).toBe("c"); // fold -> the best move
    expect(heroToRiver(n, HERO, "r90", "f")).toBe("c"); // 0% raise, best is fold -> the move it does take
  });
});
