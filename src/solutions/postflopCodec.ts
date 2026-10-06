import { deflateRawSync, inflateRawSync } from "node:zlib";
import type { Combo } from "@/poker/combos";

/**
 * Compact binary encoding of one postflop decision node (server-only: uses node:zlib).
 *
 * Each node stores the actor's combos still in range as a bitmask over that player's starting
 * hand list (kept once per flop), then strategy (1 byte per action per hand, 1/255 precision)
 * and EVs (int16, 0.01bb, ±327.67bb), all deflated together. ~6-7 MB per flop.
 */
export interface PostflopNode {
  /** Action-path key, tokens joined by "-", e.g. "x-b36-c-Kd-x". */
  path: string;
  /** 0 = OOP, 1 = IP. */
  actor: 0 | 1;
  potBb: number;
  /** Total each player has put in postflop so far [OOP, IP], bb. */
  betsBb: [number, number];
  /** Solver action tokens: f, x, c, b<chips>, r<chips>, a<chips>. */
  actions: string[];
  /** Actor's combos still in range here (reach > 0). */
  combos: Combo[];
  /** strategy[action][i] for combos[i]. */
  strategy: number[][];
  /** ev[action][i], bb relative to folding here. */
  ev: number[][];
}

export type NodeMeta = Omit<PostflopNode, "combos" | "strategy" | "ev">;

const EV_SCALE = 100;
const EV_LIMIT = 32767 / EV_SCALE;
const VERSION = 1;

/** `actorHands`: the actor's starting hand list for this flop; `n.combos` must be a subset of it. */
export function encodeNode(n: PostflopNode, actorHands: readonly Combo[]): Uint8Array {
  const pos = new Map(actorHands.map((c, i) => [c, i]));
  const na = n.actions.length;
  const nh = n.combos.length;
  const maskBytes = Math.ceil(actorHands.length / 8);
  const buf = new ArrayBuffer(1 + maskBytes + na * nh + 2 * na * nh);
  const bytes = new Uint8Array(buf);
  bytes[0] = VERSION;
  // Combos must follow starting-list order so the mask alone recovers their order.
  let last = -1;
  for (const c of n.combos) {
    const i = pos.get(c);
    if (i === undefined) throw new Error(`${n.path}: ${c} is not in the actor's hand list`);
    if (i <= last) throw new Error(`${n.path}: combos are not in hand-list order`);
    last = i;
    bytes[1 + (i >> 3)]! |= 1 << (i & 7);
  }
  const strat = 1 + maskBytes;
  n.strategy.forEach((row, a) => row.forEach((f, i) => {
    bytes[strat + a * nh + i] = Math.round(Math.min(1, Math.max(0, f)) * 255);
  }));
  const ev = new DataView(buf, strat + na * nh);
  n.ev.forEach((row, a) => row.forEach((v, i) => {
    if (!(Math.abs(v) <= EV_LIMIT)) throw new Error(`${n.path}: EV ${v} out of range`);
    ev.setInt16(2 * (a * nh + i), Math.round(v * EV_SCALE), true);
  }));
  return new Uint8Array(deflateRawSync(bytes, { level: 9 }));
}

export function decodeNode(meta: NodeMeta, blob: Uint8Array, actorHands: readonly Combo[]): PostflopNode {
  const bytes = new Uint8Array(inflateRawSync(blob));
  if (bytes[0] !== VERSION) throw new Error(`${meta.path}: unknown node format ${bytes[0]}`);
  const maskBytes = Math.ceil(actorHands.length / 8);
  const combos: Combo[] = [];
  actorHands.forEach((c, i) => {
    if (bytes[1 + (i >> 3)]! & (1 << (i & 7))) combos.push(c);
  });
  const na = meta.actions.length;
  const nh = combos.length;
  const strat = 1 + maskBytes;
  if (bytes.length !== strat + 3 * na * nh) throw new Error(`${meta.path}: size does not match ${na} actions x ${nh} hands`);
  const strategy = Array.from({ length: na }, (_, a) => Array.from(bytes.subarray(strat + a * nh, strat + (a + 1) * nh), (x) => x / 255));
  // Renormalise per hand: 1/255 steps can leave sums slightly off 1.
  for (let i = 0; i < nh; i++) {
    const s = strategy.reduce((acc, row) => acc + row[i]!, 0);
    if (s > 0) strategy.forEach((row) => (row[i] = row[i]! / s));
  }
  const ev = new DataView(bytes.buffer, bytes.byteOffset + strat + na * nh);
  return {
    ...meta,
    combos,
    strategy,
    ev: Array.from({ length: na }, (_, a) => Array.from({ length: nh }, (_, i) => ev.getInt16(2 * (a * nh + i), true) / EV_SCALE)),
  };
}
