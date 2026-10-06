import { describe, expect, it } from "vitest";
import { ALL_FLOPS, canonicalFlop, describeTexture, flopCards, pickFlopSubset, texture } from "./flops";

describe("canonical flops", () => {
  it("collapses 22,100 flops into 1,755", () => {
    expect(ALL_FLOPS).toHaveLength(1755);
    expect(ALL_FLOPS.reduce((a, f) => a + f.weight, 0)).toBe(22100);
  });

  it("is invariant to card order and suit relabelling", () => {
    expect(canonicalFlop(["Ad", "7c", "2d"])).toBe("As7h2s");
    expect(canonicalFlop(["2h", "Ah", "7s"])).toBe("As7h2s");
    expect(canonicalFlop(["Kc", "Qc", "5c"])).toBe("KsQs5s");
    expect(canonicalFlop(["Kc", "Qd", "5h"])).toBe("KsQh5d");
    expect(canonicalFlop(["7d", "7c", "Kd"])).toBe("Ks7s7h");
    expect(() => canonicalFlop(["Ad", "Ad", "2c"])).toThrow();
  });

  it("weights match combinatorics", () => {
    const w = (f: string) => ALL_FLOPS.find((x) => x.flop === f)!.weight;
    expect(w("KsQs5s")).toBe(4); // monotone: one per suit
    expect(w("KsQh5d")).toBe(24); // rainbow: 4*3*2
    expect(w("AsAhAd")).toBe(4); // trips
  });

  it("texture counts match the known frequencies", () => {
    const share = (pred: (t: ReturnType<typeof texture>) => boolean) =>
      ALL_FLOPS.filter((f) => pred(texture(f.flop))).reduce((a, f) => a + f.weight, 0);
    expect(share((t) => t.suits === "monotone")).toBe(1144); // 4 * C(13,3)
    expect(share((t) => t.pairing === "trips")).toBe(52); // 13 * 4
    expect(share((t) => t.pairing === "paired")).toBe(3744); // 13 * 6 * 12 * 4
  });

  it("classifies textures", () => {
    expect(texture("As7h2s")).toEqual({ high: "A", suits: "twotone", pairing: "unpaired", connected: false });
    expect(texture("9s8h7d").connected).toBe(true);
    expect(texture("As4h3d").connected).toBe(true); // wheel draws
    expect(texture("Ks7s7h").pairing).toBe("paired");
    expect(describeTexture(texture("9s8s7s"))).toBe("9-high, monotone, connected");
    expect(flopCards("As7h2s")).toEqual(["As", "7h", "2s"]);
  });
});

describe("pickFlopSubset", () => {
  const subset = pickFlopSubset(25);

  it("picks 25 distinct canonical flops deterministically", () => {
    expect(subset).toHaveLength(25);
    expect(new Set(subset.map((f) => f.flop)).size).toBe(25);
    expect(pickFlopSubset(25)).toEqual(subset);
    const all = new Set(ALL_FLOPS.map((f) => f.flop));
    expect(subset.every((f) => all.has(f.flop))).toBe(true);
  });

  it("covers the textures", () => {
    const ts = subset.map((f) => texture(f.flop));
    expect(ts.filter((t) => t.suits === "monotone").length).toBeGreaterThanOrEqual(2);
    expect(ts.filter((t) => t.pairing !== "unpaired").length).toBeGreaterThanOrEqual(4);
    expect(ts.some((t) => t.suits === "rainbow")).toBe(true);
    expect(ts.some((t) => t.connected)).toBe(true);
    expect(ts.some((t) => t.high === "A")).toBe(true);
    expect(ts.some((t) => "2345678".includes(t.high))).toBe(true);
  });

  it("shares sum to 1 and follow real frequencies per bucket", () => {
    expect(subset.reduce((a, f) => a + f.share, 0)).toBeCloseTo(1, 10);
    const mono = subset.filter((f) => texture(f.flop).suits === "monotone").reduce((a, f) => a + f.share, 0);
    expect(mono).toBeCloseTo(1144 / 22100, 10);
  });
});
