import { describe, expect, it } from "vitest";
import { ALL_SPOTS } from "@/poker/tree";
import { getSolutions } from "./load";

describe("solution files on disk", () => {
  it("has a valid file for every spot in the sizing tree", () => {
    const sols = getSolutions();
    expect([...sols.keys()].sort()).toEqual(ALL_SPOTS.map((s) => s.id).sort());
  });

  it("every spot has at least one hand in range", () => {
    for (const sol of getSolutions().values()) {
      expect(Object.values(sol.range).some((r) => r > 0)).toBe(true);
    }
  });
});
