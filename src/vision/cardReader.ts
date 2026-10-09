import type { RgbaImage } from "./image";

/**
 * Reads cards from a GGPoker table screenshot (four-colour deck: black spades, red hearts, blue
 * diamonds, green clubs; white indices). Pure: no DOM or Node, works on any RGBA buffer.
 *
 * 1. White pixels are grouped into blobs (glyphs). Blobs side by side ("1" + "0") are merged.
 * 2. A card corner is a rank glyph with a suit glyph right under it, both on one card colour.
 *    The colour gives the suit; the rank glyph is shrunk to a small grid ("features") and
 *    compared with known templates.
 * 3. Corners in a row of 3-5 are the board; a pair below (or alone) is the hero's hand.
 */

export type SuitColor = "s" | "h" | "d" | "c";

/** Grid the rank glyph is resampled to before comparing. */
export const GRID_W = 10;
export const GRID_H = 14;

export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface CornerRead {
  box: Box;
  suit: SuitColor;
  /** Glyph shape, GRID_W x GRID_H coverage values 0..1. */
  features: number[];
  /** Best template's rank, or null if nothing is close enough. */
  rank: string | null;
  /** Distance to the best template (0 = identical). */
  distance: number;
}

export interface ReadResult {
  hero: CornerRead[];
  board: CornerRead[];
  /** Every corner found, for debugging. */
  corners: CornerRead[];
}

export interface RankTemplate {
  rank: string;
  features: number[];
  /** Learned from the user's correction: beats a built-in template that is about as close. */
  learned?: boolean;
}

/** Above this mean distance the rank is reported as unknown. */
export const MAX_DISTANCE = 0.18;
/** ...and also when the best rank isn't clearly closer than the runner-up rank. */
export const MIN_MARGIN = 0.75;
/** A learned template wins if it is at most this much further than the closest built-in one. */
export const LEARNED_SLACK = 0.02;

const WHITE = 1;

/** Card background colour of a pixel, or null for anything else (felt, white, UI). */
function suitColor(r: number, g: number, b: number): SuitColor | null {
  const mx = Math.max(r, g, b);
  const mn = Math.min(r, g, b);
  if (mx < 70 && mx - mn < 16) return "s";
  if (r > g + 60 && r > b + 50) return "h";
  if (b > r + 50 && b > g + 25) return "d";
  if (g > r + 50 && g > b + 55) return "c";
  return null;
}

function isWhite(r: number, g: number, b: number): boolean {
  return Math.min(r, g, b) > 165 && Math.max(r, g, b) - Math.min(r, g, b) < 50;
}

interface Blob extends Box {
  area: number;
}

/** 8-connected components of the white mask. */
function whiteBlobs(img: RgbaImage, mask: Uint8Array): Blob[] {
  const { width: w, height: h } = img;
  const seen = new Uint8Array(w * h);
  const blobs: Blob[] = [];
  const stack: number[] = [];
  for (let start = 0; start < w * h; start++) {
    if (mask[start] !== WHITE || seen[start]) continue;
    const blob: Blob = { x0: w, y0: h, x1: 0, y1: 0, area: 0 };
    seen[start] = 1;
    stack.push(start);
    while (stack.length) {
      const p = stack.pop()!;
      const x = p % w;
      const y = (p - x) / w;
      blob.area++;
      if (x < blob.x0) blob.x0 = x;
      if (x > blob.x1) blob.x1 = x;
      if (y < blob.y0) blob.y0 = y;
      if (y > blob.y1) blob.y1 = y;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const q = ny * w + nx;
          if (mask[q] === WHITE && !seen[q]) {
            seen[q] = 1;
            stack.push(q);
          }
        }
      }
    }
    blobs.push(blob);
  }
  return blobs;
}

const bw = (b: Box) => b.x1 - b.x0 + 1;
const bh = (b: Box) => b.y1 - b.y0 + 1;

/** Merge glyph pieces that sit side by side on one line ("1" and "0" of a ten). */
function mergeSideBySide(blobs: Blob[]): Blob[] {
  const out = [...blobs].sort((a, b) => a.x0 - b.x0);
  let merged = true;
  while (merged) {
    merged = false;
    for (let i = 0; i < out.length && !merged; i++) {
      for (let j = i + 1; j < out.length && !merged; j++) {
        const a = out[i]!;
        const b = out[j]!;
        const overlap = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) + 1;
        const h = Math.max(bh(a), bh(b));
        const gap = Math.max(a.x0, b.x0) - Math.min(a.x1, b.x1) - 1;
        const similar = Math.min(bh(a), bh(b)) > 0.75 * h;
        if (similar && overlap > 0.8 * h && gap >= 0 && gap <= 0.25 * h) {
          out[i] = { x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1),
            y1: Math.max(a.y1, b.y1), area: a.area + b.area };
          out.splice(j, 1);
          merged = true;
        }
      }
    }
  }
  return out;
}

/** Most common card colour on a thin ring around a box, and its share of the ring. */
function ringColor(img: RgbaImage, box: Box, margin: number): { suit: SuitColor | null; share: number } {
  const counts: Record<SuitColor, number> = { s: 0, h: 0, d: 0, c: 0 };
  let total = 0;
  const { width: w, height: h, data } = img;
  const add = (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= w || y >= h) return;
    const i = (y * w + x) * 4;
    total++;
    const s = suitColor(data[i]!, data[i + 1]!, data[i + 2]!);
    if (s) counts[s]++;
  };
  for (let x = box.x0 - margin; x <= box.x1 + margin; x++) {
    add(x, box.y0 - margin);
    add(x, box.y1 + margin);
  }
  for (let y = box.y0 - margin + 1; y < box.y1 + margin; y++) {
    add(box.x0 - margin, y);
    add(box.x1 + margin, y);
  }
  let best: SuitColor | null = null;
  for (const s of ["s", "h", "d", "c"] as const) if (!best || counts[s] > counts[best]) best = s;
  return total && best && counts[best] ? { suit: best, share: counts[best] / total } : { suit: null, share: 0 };
}

/** Coverage of the white mask in a GRID_W x GRID_H grid over the box. */
export function glyphFeatures(img: RgbaImage, mask: Uint8Array, box: Box): number[] {
  const out: number[] = [];
  const w = bw(box);
  const h = bh(box);
  for (let gy = 0; gy < GRID_H; gy++) {
    for (let gx = 0; gx < GRID_W; gx++) {
      // Supersample each cell 3x3 so small glyphs still get smooth values.
      let on = 0;
      for (let sy = 0; sy < 3; sy++) {
        for (let sx = 0; sx < 3; sx++) {
          const x = box.x0 + Math.min(w - 1, Math.floor(((gx + (sx + 0.5) / 3) / GRID_W) * w));
          const y = box.y0 + Math.min(h - 1, Math.floor(((gy + (sy + 0.5) / 3) / GRID_H) * h));
          if (mask[y * img.width + x] === WHITE) on++;
        }
      }
      out.push(on / 9);
    }
  }
  return out;
}

export function featureDistance(a: readonly number[], b: readonly number[]): number {
  let d = 0;
  for (let i = 0; i < a.length; i++) d += Math.abs(a[i]! - b[i]!);
  return d / a.length;
}

export function classifyRank(features: readonly number[], templates: readonly RankTemplate[]): { rank: string | null; distance: number } {
  // Closest template per rank.
  const byRank = new Map<string, number>();
  for (const t of templates) {
    const d = featureDistance(features, t.features);
    if (d < (byRank.get(t.rank) ?? Infinity)) byRank.set(t.rank, d);
  }
  const ranked = [...byRank].sort((a, b) => a[1] - b[1]);
  const [best, second] = ranked;
  if (!best) return { rank: null, distance: Infinity };
  // The user's correction wins over the built-in reading of (nearly) the same glyph.
  let learned: RankTemplate | null = null;
  let learnedD = Infinity;
  for (const t of templates) {
    if (!t.learned) continue;
    const d = featureDistance(features, t.features);
    // `<=`: on a tie the newest correction (stored last) wins.
    if (d <= learnedD) {
      learnedD = d;
      learned = t;
    }
  }
  if (learned && learnedD <= MAX_DISTANCE && learnedD <= best[1] + LEARNED_SLACK) return { rank: learned.rank, distance: learnedD };
  const clear = best[1] <= MAX_DISTANCE && (!second || best[1] <= MIN_MARGIN * second[1]);
  return { rank: clear ? best[0] : null, distance: best[1] };
}

/** Find card corners (rank over suit, on a card colour). */
export function findCorners(img: RgbaImage, templates: readonly RankTemplate[]): CornerRead[] {
  const { width: w, height: h, data } = img;
  const mask = new Uint8Array(w * h);
  for (let p = 0; p < w * h; p++) {
    if (isWhite(data[p * 4]!, data[p * 4 + 1]!, data[p * 4 + 2]!)) mask[p] = WHITE;
  }
  const blobs = mergeSideBySide(whiteBlobs(img, mask).filter((b) => b.area >= 6 && bh(b) >= 6));

  const corners: CornerRead[] = [];
  for (const rank of blobs) {
    const rh = bh(rank);
    const rw = bw(rank);
    if (rw > rh * 1.6 || rh > rw * 4) continue;
    // The suit symbol: just below, horizontally centred under the rank, a bit smaller.
    const cx = (rank.x0 + rank.x1) / 2;
    const suit = blobs.find((s) => s !== rank
      && s.y0 > rank.y1 && s.y0 - rank.y1 <= Math.max(2, 0.45 * rh)
      && Math.abs((s.x0 + s.x1) / 2 - cx) <= 0.35 * Math.max(rw, bw(s))
      && bh(s) >= 0.45 * rh && bh(s) <= 1.35 * rh
      && bw(s) >= 0.5 * bh(s) && bw(s) <= 1.6 * bh(s));
    if (!suit) continue;

    const margin = Math.max(2, Math.round(rh * 0.15));
    const around = ringColor(img, rank, margin);
    const aroundSuit = ringColor(img, suit, margin);
    if (!around.suit || around.share < 0.6 || aroundSuit.suit !== around.suit || aroundSuit.share < 0.5) continue;

    const features = glyphFeatures(img, mask, rank);
    const { rank: r, distance } = classifyRank(features, templates);
    corners.push({ box: { x0: rank.x0, y0: rank.y0, x1: rank.x1, y1: rank.y1 }, suit: around.suit, features, rank: r, distance });
  }
  return corners;
}

/** Split corners into board (a row of 3-5) and hero (a pair below it, or alone). */
export function readCards(img: RgbaImage, templates: readonly RankTemplate[]): ReadResult {
  const corners = findCorners(img, templates);
  // Rows: corners whose tops are within half a glyph height of each other.
  const sorted = [...corners].sort((a, b) => a.box.y0 - b.box.y0);
  const rows: CornerRead[][] = [];
  for (const c of sorted) {
    const row = rows.find((r) => Math.abs(r[0]!.box.y0 - c.box.y0) <= 0.5 * bh(c.box));
    if (row) row.push(c);
    else rows.push([c]);
  }
  for (const r of rows) r.sort((a, b) => a.box.x0 - b.box.x0);

  const board = rows.find((r) => r.length >= 3 && r.length <= 5) ?? [];
  const boardY = board[0]?.box.y0 ?? -Infinity;
  // Hero: the lowest pair below the board. The two cards overlap, so they sit close together.
  const hero = [...rows].reverse().find((r) => {
    if (r.length !== 2 || r[0]!.box.y0 <= boardY) return false;
    const h = bh(r[0]!.box);
    return r[1]!.box.x0 - r[0]!.box.x0 < 6 * h;
  }) ?? [];
  return { hero, board, corners };
}
