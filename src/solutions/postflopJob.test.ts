import { describe, expect, it } from "vitest";
import { getPotType } from "@/poker/postflop";
import { validateSolution } from "@/poker/solution";
import { makeSolutionFile } from "@/poker/testFixtures";
import { buildPostflopJob, flopSizes } from "./postflopJob";

// Raiser opens AA only; BB calls with KK only.
const fake = (spotId: string) =>
  validateSolution(makeSolutionFile(spotId, (cls) => {
    if (spotId.startsWith("rfi__")) {
      const raise = spotId === "rfi__SB" ? "raise_3" : "raise_2.5";
      return { fold: [cls === "AA" ? 0 : 1, 0], [raise]: [cls === "AA" ? 1 : 0, 1] };
    }
    const raise = spotId === "vs_open__BB_vs_SB" ? "raise_12" : "raise_10";
    return { fold: [cls === "KK" ? 0 : 1, 0], call: [cls === "KK" ? 1 : 0, 1], [raise]: [0, 0] };
  }));

describe("postflop job", () => {
  it("BTN vs BB: BB is OOP and may not lead the flop", () => {
    const j = buildPostflopJob("srp_BTN_vs_BB", ["As7h2s"], fake);
    expect(j.starting_pot).toBe(110);
    expect(j.effective_stack).toBe(1950);
    expect(j.oop_range).toBe("KK");
    expect(j.ip_range).toBe("AA");
    expect(j.flop.oop).toEqual(["", "3x"]);
    expect(j.flop.ip).toEqual(["33%, 75%", "3x"]);
    expect(j.river.oop).toEqual(["50%, 100%, a", "a"]);
    expect(j.flops).toEqual(["As7h2s"]);
  });

  it("SB vs BB: the raiser is OOP and both may bet the flop", () => {
    const j = buildPostflopJob("srp_SB_vs_BB", ["As7h2s"], fake);
    expect(j.starting_pot).toBe(120);
    expect(j.effective_stack).toBe(1940);
    expect(j.oop_range).toBe("AA");
    expect(j.ip_range).toBe("KK");
    expect(flopSizes(getPotType("srp_SB_vs_BB")).oop).toEqual(["33%, 75%", "3x"]);
  });
});
