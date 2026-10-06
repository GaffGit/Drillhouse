import { mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

/**
 * Server-only. Node's built-in SQLite: no extra dependency, one file on disk.
 * DRILLHOUSE_DB overrides the location (e.g. a throwaway DB for manual testing).
 */
export const DB_PATH = process.env.DRILLHOUSE_DB || path.join(process.cwd(), "data", "app.db");

/**
 * Schema migrations, applied in order. PRAGMA user_version records how many have run.
 * Never edit an applied migration; append a new one.
 */
const MIGRATIONS: string[] = [
  `
  CREATE TABLE sessions (
    id          INTEGER PRIMARY KEY,
    started_at  TEXT NOT NULL,
    ended_at    TEXT,
    settings    TEXT NOT NULL,          -- drill settings query string
    hand_count  INTEGER NOT NULL,       -- target number of hands
    review_queue TEXT                   -- JSON [{spotId, handClass, cards}] for replay sessions
  );
  CREATE TABLE answers (
    id             INTEGER PRIMARY KEY,
    session_id     INTEGER NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    spot_id        TEXT NOT NULL,
    hand_class     TEXT NOT NULL,
    cards          TEXT NOT NULL,       -- e.g. "AhKd"
    action_id      TEXT NOT NULL,
    best_action_id TEXT NOT NULL,
    grade          TEXT NOT NULL,
    ev_loss        REAL NOT NULL,
    gto_json       TEXT NOT NULL,       -- strategy for this hand at answer time
    answered_at    TEXT NOT NULL
  );
  CREATE INDEX answers_session ON answers(session_id);
  CREATE INDEX answers_spot ON answers(spot_id);
  `,
  // v2: postflop. A postflop hand has several graded decisions, so its sessions count finished
  // hands; answers keep the hand context (board, line, labels) as JSON.
  `
  ALTER TABLE sessions ADD COLUMN hands_done INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE answers ADD COLUMN detail TEXT;
  `,
  // v3: which hand of the session an answer belongs to (a full hand has several decisions).
  `
  ALTER TABLE answers ADD COLUMN hand_no INTEGER;
  `,
];

export function migrate(db: DatabaseSync): void {
  const { user_version } = db.prepare("PRAGMA user_version").get() as { user_version: number };
  for (let v = user_version; v < MIGRATIONS.length; v++) {
    db.exec("BEGIN");
    try {
      db.exec(MIGRATIONS[v]!);
      db.exec(`PRAGMA user_version = ${v + 1}`);
      db.exec("COMMIT");
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
  }
}

export function openDb(file: string): DatabaseSync {
  if (file !== ":memory:") mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec("PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;");
  migrate(db);
  return db;
}

// Survive Next dev hot reloads without opening a second connection.
const g = globalThis as { __drillhouseDb?: DatabaseSync };

export function getDb(): DatabaseSync {
  g.__drillhouseDb ??= openDb(DB_PATH);
  return g.__drillhouseDb;
}
