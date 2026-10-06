import { describe, expect, it } from "vitest";
import {
  DEFAULT_SETTINGS, matchingSpots, settingsFromParams, settingsToParams, type DrillSettings,
} from "./drillSettings";

const params = (q: string) => new URLSearchParams(q);

describe("drill settings", () => {
  it("defaults select all 35 spots", () => {
    expect(matchingSpots(DEFAULT_SETTINGS)).toHaveLength(35);
  });

  it("filters by hero position and spot type", () => {
    const s: DrillSettings = { ...DEFAULT_SETTINGS, positions: ["BTN"], spotTypes: ["vs_3bet"] };
    expect(matchingSpots(s).map((x) => x.id).sort()).toEqual(["vs_3bet__BTN_vs_BB", "vs_3bet__BTN_vs_SB"]);

    const bbVsOpen = matchingSpots({ ...s, positions: ["BB"], spotTypes: ["vs_open"] });
    expect(bbVsOpen).toHaveLength(5);
    expect(bbVsOpen.every((x) => x.hero === "BB")).toBe(true);
  });

  it("can match nothing (BB never opens)", () => {
    expect(matchingSpots({ ...DEFAULT_SETTINGS, positions: ["BB"], spotTypes: ["rfi"] })).toEqual([]);
  });

  it("round-trips through URL params", () => {
    const s: DrillSettings = {
      game: "postflop", positions: ["CO", "BTN"], spotTypes: ["rfi", "vs_open"],
      potTypes: ["srp_SB_vs_BB"], heroSide: "caller", handCount: 10, mode: "uniform",
    };
    expect(settingsFromParams(settingsToParams(s))).toEqual(s);
    expect(settingsToParams(s).toString()).toBe(
      "game=postflop&pos=CO%2CBTN&types=rfi%2Cvs_open&pots=srp_SB_vs_BB&side=caller&n=10&mode=uniform");
  });

  it("missing params give defaults", () => {
    expect(settingsFromParams(params(""))).toEqual(DEFAULT_SETTINGS);
  });

  it("parses postflop settings leniently", () => {
    const s = settingsFromParams(params("game=postflop&pots=srp_SB_vs_BB,nope,srp_BTN_vs_BB&side=raiser"));
    expect(s.game).toBe("postflop");
    expect(s.potTypes).toEqual(["srp_BTN_vs_BB", "srp_SB_vs_BB"]);
    expect(s.heroSide).toBe("raiser");
    const bad = settingsFromParams(params("game=chess&pots=nope&side=both"));
    expect(bad).toMatchObject({ game: "preflop", potTypes: DEFAULT_SETTINGS.potTypes, heroSide: "random" });
  });

  it("drops invalid values, dedupes and keeps canonical order", () => {
    const s = settingsFromParams(params("pos=BTN,XX,UTG,BTN&types=vs_3bet,nope&n=7&mode=fast"));
    expect(s.positions).toEqual(["UTG", "BTN"]);
    expect(s.spotTypes).toEqual(["vs_3bet"]);
    expect(s.handCount).toBe(DEFAULT_SETTINGS.handCount);
    expect(s.mode).toBe("weighted");
  });

  it("an all-invalid list falls back to the default list", () => {
    expect(settingsFromParams(params("pos=XX&types=")).positions).toEqual(DEFAULT_SETTINGS.positions);
    expect(settingsFromParams(params("types=")).spotTypes).toEqual(DEFAULT_SETTINGS.spotTypes);
  });
});
