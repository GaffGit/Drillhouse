import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { Card } from "@/poker/cards";
import type { Combo } from "@/poker/combos";
import { decodeNode, encodeNode, type PostflopNode } from "./postflopCodec";
import type { FlopData } from "./postflopConvert";

/**
 * Server-only. One SQLite file per pot type holding every imported flop's nodes. These files are
 * large and regenerable from the solver pipeline, so they are gitignored.
 */
export const POSTFLOP_DIR = process.env.DRILLHOUSE_POSTFLOP_DIR || path.join(process.cwd(), "data", "solutions", "postflop");

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS flops (
    flop TEXT PRIMARY KEY,
    share REAL NOT NULL,              -- weight when drawing a flop (sums to 1 over imported flops of the subset)
    starting_pot_bb REAL NOT NULL,
    stack_bb REAL NOT NULL,
    exploitability_pct REAL NOT NULL,
    solve_seconds REAL NOT NULL,
    turns TEXT NOT NULL,              -- JSON ["Kd", ...]
    rivers TEXT NOT NULL,             -- JSON {"Kd": ["Ad", ...], ...}
    hands TEXT NOT NULL,              -- JSON [[OOP combos], [IP combos]]: starting hand lists
    weights TEXT NOT NULL             -- JSON [[OOP weights], [IP weights]]
  );
  -- A rowid table, not WITHOUT ROWID: rows average ~1 KB, which a WITHOUT ROWID b-tree spills
  -- to half-empty overflow pages (measured 2.7x file bloat). Lookups go through the index.
  CREATE TABLE IF NOT EXISTS nodes (
    id INTEGER PRIMARY KEY,
    flop TEXT NOT NULL,
    path TEXT NOT NULL,
    actor INTEGER NOT NULL,
    pot_bb REAL NOT NULL,
    bets TEXT NOT NULL,               -- JSON [oop, ip]
    actions TEXT NOT NULL,            -- JSON ["x", "b36", ...]
    data BLOB NOT NULL                -- postflopCodec: in-range mask + strategy + EVs, deflated
  );
  CREATE UNIQUE INDEX IF NOT EXISTS nodes_key ON nodes (flop, path);
`;

export function postflopDbPath(potType: string, dir = POSTFLOP_DIR): string {
  if (!/^[A-Za-z0-9_]+$/.test(potType)) throw new Error(`Bad pot type "${potType}"`);
  return path.join(dir, `${potType}.sqlite`);
}

export function openPostflopDb(file: string, opts: { readOnly?: boolean } = {}): DatabaseSync {
  if (!opts.readOnly) mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file, { readOnly: opts.readOnly ?? false });
  if (!opts.readOnly) db.exec(SCHEMA);
  return db;
}

/** Replace one flop's data (atomic). */
export function writeFlop(db: DatabaseSync, data: FlopData, share: number): void {
  db.exec("BEGIN");
  try {
    db.prepare("DELETE FROM nodes WHERE flop = ?").run(data.flop);
    db.prepare(
      `INSERT OR REPLACE INTO flops (flop, share, starting_pot_bb, stack_bb, exploitability_pct, solve_seconds,
         turns, rivers, hands, weights) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(data.flop, share, data.startingPotBb, data.stackBb, data.exploitabilityPct, data.solveSeconds,
      JSON.stringify(data.turns), JSON.stringify(data.rivers), JSON.stringify(data.hands), JSON.stringify(data.weights));
    const ins = db.prepare(
      "INSERT INTO nodes (flop, path, actor, pot_bb, bets, actions, data) VALUES (?, ?, ?, ?, ?, ?, ?)",
    );
    for (const n of data.nodes) {
      ins.run(data.flop, n.path, n.actor, n.potBb, JSON.stringify(n.betsBb), JSON.stringify(n.actions),
        encodeNode(n, data.hands[n.actor]));
    }
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}

export function setMeta(db: DatabaseSync, key: string, value: string): void {
  db.prepare("INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)").run(key, value);
}

export interface FlopRow {
  flop: string;
  share: number;
  startingPotBb: number;
  stackBb: number;
  exploitabilityPct: number;
  turns: Card[];
  rivers: Record<string, Card[]>;
  hands: [Combo[], Combo[]];
  weights: [number[], number[]];
}

export function listFlops(db: DatabaseSync): FlopRow[] {
  return db.prepare("SELECT * FROM flops ORDER BY flop").all().map((r) => ({
    flop: String(r.flop),
    share: Number(r.share),
    startingPotBb: Number(r.starting_pot_bb),
    stackBb: Number(r.stack_bb),
    exploitabilityPct: Number(r.exploitability_pct),
    turns: JSON.parse(String(r.turns)) as Card[],
    rivers: JSON.parse(String(r.rivers)) as Record<string, Card[]>,
    hands: JSON.parse(String(r.hands)) as [Combo[], Combo[]],
    weights: JSON.parse(String(r.weights)) as [number[], number[]],
  }));
}

export function getFlop(db: DatabaseSync, flop: string): FlopRow | undefined {
  return listFlops(db).find((f) => f.flop === flop);
}

/** `hands`: the flop's starting hand lists (from `getFlop`), needed to decode the in-range mask. */
export function readNode(
  db: DatabaseSync, flop: string, nodePath: string, hands: [Combo[], Combo[]],
): PostflopNode | undefined {
  const r = db.prepare("SELECT * FROM nodes WHERE flop = ? AND path = ?").get(flop, nodePath);
  if (!r) return undefined;
  const actor = Number(r.actor) as 0 | 1;
  return decodeNode(
    {
      path: String(r.path),
      actor,
      potBb: Number(r.pot_bb),
      betsBb: JSON.parse(String(r.bets)) as [number, number],
      actions: JSON.parse(String(r.actions)) as string[],
    },
    r.data as Uint8Array,
    hands[actor],
  );
}

// ---- cached read-only access for the app ----

const g = globalThis as { __drillhousePostflop?: Map<string, DatabaseSync> };

/**
 * Read-only handle for a pot type, or undefined when it has not been imported yet. Missing files
 * are not cached, so a pot type imported while the server runs shows up without a restart.
 */
export function getPostflopDb(potType: string): DatabaseSync | undefined {
  g.__drillhousePostflop ??= new Map();
  const cache = g.__drillhousePostflop;
  if (!cache.has(potType)) {
    const file = postflopDbPath(potType);
    if (!existsSync(file)) return undefined;
    cache.set(potType, openPostflopDb(file, { readOnly: true }));
  }
  return cache.get(potType);
}
