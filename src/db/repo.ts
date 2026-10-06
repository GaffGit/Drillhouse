import type { DatabaseSync } from "node:sqlite";
import type { Card } from "@/poker/cards";
import type { Grade } from "@/poker/grading";
import type { HandClass } from "@/poker/handClass";
import type { AnswerRecord, PostflopAnswerDetail } from "@/poker/session";
import type { HandStrategy } from "@/poker/solution";

/** A pre-chosen hand for replay sessions. */
export interface QueuedHand {
  spotId: string;
  handClass: HandClass;
  cards: [Card, Card];
}

export interface SessionRow {
  id: number;
  startedAt: string;
  endedAt: string | null;
  settings: string;
  handCount: number;
  /** Postflop sessions: hands finished so far (preflop sessions count answers instead). */
  handsDone: number;
  reviewQueue: QueuedHand[] | null;
}

export interface SessionListItem extends SessionRow {
  answered: number;
  correct: number;
  evLoss: number;
}

export interface StoredAnswer extends AnswerRecord {
  id: number;
  sessionId: number;
  strategy: HandStrategy;
  answeredAt: string;
}

const now = () => new Date().toISOString();

const splitCards = (s: string): [Card, Card] => [s.slice(0, 2) as Card, s.slice(2, 4) as Card];

function toSession(r: Record<string, unknown>): SessionRow {
  return {
    id: Number(r.id),
    startedAt: String(r.started_at),
    endedAt: r.ended_at == null ? null : String(r.ended_at),
    settings: String(r.settings),
    handCount: Number(r.hand_count),
    handsDone: Number(r.hands_done ?? 0),
    reviewQueue: r.review_queue == null ? null : (JSON.parse(String(r.review_queue)) as QueuedHand[]),
  };
}

function toAnswer(r: Record<string, unknown>): StoredAnswer {
  return {
    id: Number(r.id),
    sessionId: Number(r.session_id),
    spotId: String(r.spot_id),
    handClass: String(r.hand_class),
    cards: splitCards(String(r.cards)),
    actionId: String(r.action_id),
    bestActionId: String(r.best_action_id),
    grade: String(r.grade) as Grade,
    evLoss: Number(r.ev_loss),
    strategy: JSON.parse(String(r.gto_json)) as HandStrategy,
    answeredAt: String(r.answered_at),
    ...(r.detail == null ? {} : { detail: JSON.parse(String(r.detail)) as PostflopAnswerDetail }),
    ...(r.hand_no == null ? {} : { handNo: Number(r.hand_no) }),
  };
}

export function createSession(
  db: DatabaseSync,
  settings: string,
  handCount: number,
  reviewQueue?: QueuedHand[],
): number {
  if (reviewQueue && reviewQueue.length !== handCount) throw new Error("Review queue length must equal hand count");
  const r = db
    .prepare("INSERT INTO sessions (started_at, settings, hand_count, review_queue) VALUES (?, ?, ?, ?)")
    .run(now(), settings, handCount, reviewQueue ? JSON.stringify(reviewQueue) : null);
  return Number(r.lastInsertRowid);
}

export function getSession(db: DatabaseSync, id: number): SessionRow | undefined {
  const r = db.prepare("SELECT * FROM sessions WHERE id = ?").get(id);
  return r ? toSession(r) : undefined;
}

export function getAnswers(db: DatabaseSync, sessionId: number): StoredAnswer[] {
  return db.prepare("SELECT * FROM answers WHERE session_id = ? ORDER BY id").all(sessionId).map(toAnswer);
}

export function countAnswers(db: DatabaseSync, sessionId: number): number {
  const r = db.prepare("SELECT COUNT(*) AS n FROM answers WHERE session_id = ?").get(sessionId) as { n: number };
  return Number(r.n);
}

/**
 * Store one answer. Preflop (one answer per hand): refuses answers past the session's hand
 * count and closes the session on its last hand. Postflop (`perHand: false`): hands are
 * counted by `completeHand` instead. Returns the number of answers so far.
 */
export function recordAnswer(
  db: DatabaseSync,
  sessionId: number,
  a: AnswerRecord,
  strategy: HandStrategy,
  opts: { perHand?: boolean } = {},
): number {
  const perHand = opts.perHand ?? true;
  db.exec("BEGIN IMMEDIATE");
  try {
    const session = getSession(db, sessionId);
    if (!session) throw new Error(`No session ${sessionId}`);
    const before = countAnswers(db, sessionId);
    if (session.endedAt || (perHand && before >= session.handCount)) {
      throw new Error(`Session ${sessionId} is already complete`);
    }
    const ts = now();
    db.prepare(
      `INSERT INTO answers (session_id, spot_id, hand_class, cards, action_id, best_action_id,
         grade, ev_loss, gto_json, answered_at, detail, hand_no) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(sessionId, a.spotId, a.handClass, a.cards.join(""), a.actionId, a.bestActionId,
      a.grade, a.evLoss, JSON.stringify(strategy), ts, a.detail ? JSON.stringify(a.detail) : null,
      // Preflop drills: one decision per hand, so the hand number is the answer number.
      a.handNo ?? (perHand ? before + 1 : null));
    const after = before + 1;
    if (perHand && after === session.handCount) {
      db.prepare("UPDATE sessions SET ended_at = ? WHERE id = ?").run(ts, sessionId);
    }
    db.exec("COMMIT");
    return after;
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}

/** Postflop: count a finished hand; closes the session after its last hand. */
export function completeHand(db: DatabaseSync, sessionId: number): { handsDone: number; done: boolean } {
  const session = getSession(db, sessionId);
  if (!session) throw new Error(`No session ${sessionId}`);
  if (session.endedAt) return { handsDone: session.handsDone, done: true };
  const handsDone = session.handsDone + 1;
  const done = handsDone >= session.handCount;
  db.prepare("UPDATE sessions SET hands_done = ?, ended_at = ? WHERE id = ?").run(handsDone, done ? now() : null, sessionId);
  return { handsDone, done };
}

/** Sessions newest first, with answer aggregates. Sessions with no answers are left out. */
export function listSessions(db: DatabaseSync, limit = 50): SessionListItem[] {
  return db
    .prepare(
      `SELECT s.*, COUNT(a.id) AS answered,
              COALESCE(SUM(a.grade = 'correct'), 0) AS correct,
              COALESCE(SUM(a.ev_loss), 0) AS ev_loss
         FROM sessions s JOIN answers a ON a.session_id = s.id
        GROUP BY s.id ORDER BY s.id DESC LIMIT ?`,
    )
    .all(limit)
    .map((r) => ({
      ...toSession(r),
      answered: Number(r.answered),
      correct: Number(r.correct),
      evLoss: Number(r.ev_loss),
    }));
}

/** Every answer ever, oldest first (for all-time stats). */
export function allAnswers(db: DatabaseSync): StoredAnswer[] {
  return db.prepare("SELECT * FROM answers ORDER BY id").all().map(toAnswer);
}

/** Most recent non-correct answers across all sessions, newest first. */
export function recentMistakes(db: DatabaseSync, limit = 20): StoredAnswer[] {
  return db
    .prepare("SELECT * FROM answers WHERE grade <> 'correct' ORDER BY id DESC LIMIT ?")
    .all(limit)
    .map(toAnswer);
}
