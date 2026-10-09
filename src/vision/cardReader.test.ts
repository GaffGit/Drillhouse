import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { GRID_H, GRID_W, classifyRank, readCards, type RankTemplate } from "./cardReader";
import BUILT_IN from "./ggTemplates.json";
import type { RgbaImage } from "./image";
import { decodePng } from "./png";

type Rgb = [number, number, number];

function canvas(w: number, h: number, fill: Rgb): RgbaImage & { rect: (x: number, y: number, rw: number, rh: number, c: Rgb) => void } {
  const data = new Uint8ClampedArray(w * h * 4);
  const rect = (x0: number, y0: number, rw: number, rh: number, [r, g, b]: Rgb) => {
    for (let y = y0; y < y0 + rh; y++) {
      for (let x = x0; x < x0 + rw; x++) {
        const i = (y * w + x) * 4;
        data[i] = r; data[i + 1] = g; data[i + 2] = b; data[i + 3] = 255;
      }
    }
  };
  rect(0, 0, w, h, fill);
  return { width: w, height: h, data, rect };
}

const FELT: Rgb = [45, 106, 61];
const WHITE: Rgb = [255, 255, 255];
const COLORS: Record<string, Rgb> = { s: [28, 28, 28], h: [134, 16, 16], d: [16, 76, 140], c: [9, 124, 24] };

/** A card at (x, y): background colour, an "L"-shaped rank glyph and a square suit pip below it. */
function drawCard(img: ReturnType<typeof canvas>, x: number, y: number, suit: string) {
  img.rect(x, y, 60, 85, COLORS[suit]!);
  img.rect(x + 8, y + 6, 4, 18, WHITE); // L: upright
  img.rect(x + 8, y + 20, 12, 4, WHITE); // L: foot
  img.rect(x + 8, y + 28, 12, 12, WHITE); // suit pip
}

describe("readCards (synthetic)", () => {
  it("finds a board row and a hero pair, suits from the card colour", () => {
    const img = canvas(400, 300, FELT);
    ["s", "h", "d"].forEach((s, i) => drawCard(img, 40 + i * 70, 30, s));
    drawCard(img, 150, 190, "c");
    drawCard(img, 185, 186, "s");
    const r = readCards(img, []);
    expect(r.board.map((c) => c.suit)).toEqual(["s", "h", "d"]);
    expect(r.hero.map((c) => c.suit)).toEqual(["c", "s"]);
    // No templates: ranks unknown, but the glyph shape is captured for learning.
    expect(r.board[0]!.rank).toBeNull();
    expect(r.board[0]!.features).toHaveLength(GRID_W * GRID_H);
  });

  it("reads a lone pair as the hero's hand (preflop)", () => {
    const img = canvas(300, 200, FELT);
    drawCard(img, 100, 60, "h");
    drawCard(img, 135, 56, "h");
    const r = readCards(img, []);
    expect(r.board).toEqual([]);
    expect(r.hero).toHaveLength(2);
  });

  it("ignores white glyphs that aren't on a card", () => {
    const img = canvas(200, 200, FELT);
    img.rect(50, 50, 4, 18, WHITE);
    img.rect(50, 72, 12, 12, WHITE);
    expect(readCards(img, []).corners).toEqual([]);
  });

  it("learns a rank from one template", () => {
    const img = canvas(400, 300, FELT);
    ["s", "h", "d"].forEach((s, i) => drawCard(img, 40 + i * 70, 30, s));
    const first = readCards(img, []).board[0]!;
    const r = readCards(img, [{ rank: "J", features: first.features }]);
    expect(r.board.map((c) => c.rank)).toEqual(["J", "J", "J"]);
  });
});

describe("classifyRank", () => {
  const t = (rank: string, v: number): RankTemplate => ({ rank, features: new Array(GRID_W * GRID_H).fill(v) });
  const f = (v: number) => new Array(GRID_W * GRID_H).fill(v);

  it("picks the closest rank", () => {
    expect(classifyRank(f(0.1), [t("A", 0), t("K", 1)]).rank).toBe("A");
  });

  it("is unknown when nothing is close", () => {
    expect(classifyRank(f(0.5), [t("A", 0), t("K", 1)]).rank).toBeNull();
  });

  it("prefers a learned correction over a built-in template for the same glyph", () => {
    expect(classifyRank(f(0), [t("9", 0), { ...t("8", 0), learned: true }]).rank).toBe("8");
    // ...but not when the built-in one is clearly closer.
    expect(classifyRank(f(0), [t("9", 0), { ...t("8", 0.1), learned: true }]).rank).toBe("9");
  });

  it("is unknown when two ranks are about as close", () => {
    expect(classifyRank(f(0.1), [t("A", 0), t("K", 0.21)]).rank).toBeNull();
  });
});

// The user's GGPoker screenshots (gitignored): every card must read correctly with the built-in templates.
const SAMPLES = path.join(process.cwd(), "samples");
const LABELS = path.join(SAMPLES, "labels.json");

describe.runIf(existsSync(LABELS))("readCards (GGPoker samples)", () => {
  const labels: Record<string, { board?: string; hero?: string }> = existsSync(LABELS)
    ? JSON.parse(readFileSync(LABELS, "utf8"))
    : {};
  for (const [file, l] of Object.entries(labels)) {
    it(file, () => {
      const r = readCards(decodePng(readFileSync(path.join(SAMPLES, file))), BUILT_IN);
      const cards = (cs: typeof r.board) => cs.map((c) => `${c.rank}${c.suit}`).join(" ");
      expect(cards(r.board)).toBe(l.board ?? "");
      expect(cards(r.hero)).toBe(l.hero ?? "");
    });
  }
});
