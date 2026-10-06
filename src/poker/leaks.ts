import { rankIndex, rankOf, type Card } from "./cards";
import { evaluate } from "./evaluator";
import { bestAction } from "./grading";
import type { HandStrategy } from "./solution";
import type { AnswerRecord } from "./session";
import { SPOT_TYPE_LABELS, getSpot, type SpotType } from "./tree";
import { isPostflopSpotId } from "./postflopHand";
import { DEFAULT_SETTINGS, type DrillSettings } from "./drillSettings";

/**
 * Leak detection: classify each non-correct decision by what you did vs GTO's main play, then
 * group them by situation so patterns ("overfolding vs 3-bets") stand out.
 */

export const LEAK_TYPES = [
  "overfold", "overcall", "too_passive", "missed_value", "missed_bluff",
  "too_loose_raise", "raise_not_call", "overbluff", "thin_value", "sizing",
] as const;
export type LeakType = (typeof LEAK_TYPES)[number];

export const LEAK_LABELS: Record<LeakType, string> = {
  overfold: "Overfolding",
  overcall: "Calling too wide",
  too_passive: "Too passive (GTO raises)",
  missed_value: "Missed value",
  missed_bluff: "Missed bluff",
  too_loose_raise: "Raising too wide",
  raise_not_call: "Raising instead of calling",
  overbluff: "Overbluffing",
  thin_value: "Value-betting too thin",
  sizing: "Wrong bet size",
};

export const LEAK_TIPS: Record<LeakType, string> = {
  overfold: "You fold hands GTO continues with.",
  overcall: "You call with hands GTO folds.",
  too_passive: "You flat hands GTO raises.",
  missed_value: "You check/call made hands GTO bets or raises for value.",
  missed_bluff: "You give up with hands GTO bets as bluffs.",
  too_loose_raise: "You raise hands GTO folds.",
  raise_not_call: "You raise hands GTO prefers to call.",
  overbluff: "You bet/raise without a made hand where GTO checks, calls or folds.",
  thin_value: "You bet/raise made hands GTO plays passively.",
  sizing: "Right idea (aggression), wrong size.",
};

type Move = "fold" | "passive" | "aggressive";

/** Postflop solver tokens: f, x, c, b<n>, r<n>, a<n>; preflop action ids: fold, call, raise_<n>. */
export function moveOf(actionId: string): Move {
  if (actionId === "fold" || actionId === "f") return "fold";
  if (actionId === "call" || actionId === "c" || actionId === "x") return "passive";
  return "aggressive";
}

/**
 * Does the hero have a made hand: a pair or better that uses at least one hole card?
 * (A pair on the board alone, or high card / draws, count as no made hand.)
 */
export function hasMadeHand(cards: readonly [Card, Card], board: readonly Card[]): boolean {
  if (board.length < 3) return false;
  const v = evaluate([...board, ...cards]);
  if (v.category === "High card") return false;
  if (v.category !== "Pair") return true;
  const hole = cards.map((c) => rankIndex(rankOf(c)));
  // The pair counts if it involves one of our cards (pocket pair or pairing the board).
  return hole[0] === hole[1] || hole.includes(v.ranks[0]!);
}

export interface Leak {
  type: LeakType;
  /** Situation group, e.g. "pre|vs_3bet" or "post|turn|caller". */
  context: string;
}

/** Classify a graded decision against the best-EV move. Correct answers (or same move type) have no leak. */
export function classifyLeak(a: AnswerRecord, strategy: HandStrategy): Leak | undefined {
  if (a.grade === "correct") return undefined;
  // "Right" move = the highest-EV action (same rule as grading).
  const main = bestAction(strategy).id;
  const you = moveOf(a.actionId);
  const gto = moveOf(main);
  const post = Boolean(a.detail) || isPostflopSpotId(a.spotId);
  const made = post && a.detail ? hasMadeHand(a.cards, a.detail.board as Card[]) : false;

  let type: LeakType | undefined;
  if (you === "fold" && gto !== "fold") type = "overfold";
  else if (you === "passive" && gto === "fold") type = "overcall";
  else if (you === "passive" && gto === "aggressive") type = post ? (made ? "missed_value" : "missed_bluff") : "too_passive";
  else if (you === "aggressive" && gto === "fold") type = post ? "overbluff" : "too_loose_raise";
  else if (you === "aggressive" && gto === "passive") type = post ? (made ? "thin_value" : "overbluff") : "raise_not_call";
  else if (you === "aggressive" && gto === "aggressive" && a.actionId !== main) type = "sizing";
  if (!type) return undefined;
  return { type, context: contextOf(a) };
}

function contextOf(a: AnswerRecord): string {
  if (a.detail) {
    const raiser = a.detail.potType.split("_")[1];
    return `post|${a.detail.street}|${a.detail.heroPosition === raiser ? "raiser" : "caller"}`;
  }
  return `pre|${getSpot(a.spotId).type}`;
}

export function contextLabel(context: string): string {
  const [game, a, b] = context.split("|");
  if (game === "pre") return `Preflop · ${SPOT_TYPE_LABELS[a as SpotType]}`;
  return `Postflop · ${a} · as ${b === "raiser" ? "preflop raiser" : "caller"}`;
}

// ---- summary ----

export interface LeakStat {
  key: string;
  type: LeakType;
  context: string;
  /** Decisions with this leak. */
  count: number;
  /** All decisions in the same context, for the rate. */
  decisions: number;
  evLoss: number;
  /** Where it happened: preflop hero positions, or postflop pot types. */
  positions: string[];
  potTypes: string[];
}

export function summarizeLeaks(answers: readonly (AnswerRecord & { strategy: HandStrategy })[]): LeakStat[] {
  const perContext = new Map<string, number>();
  const stats = new Map<string, LeakStat>();
  for (const a of answers) {
    let ctx: string;
    try {
      ctx = contextOf(a);
    } catch {
      continue; // answer for a spot that no longer exists
    }
    perContext.set(ctx, (perContext.get(ctx) ?? 0) + 1);
    const leak = classifyLeak(a, a.strategy);
    if (!leak) continue;
    const key = `${leak.type}|${leak.context}`;
    const s = stats.get(key) ?? {
      key, type: leak.type, context: leak.context, count: 0, decisions: 0, evLoss: 0, positions: [], potTypes: [],
    };
    s.count++;
    s.evLoss += a.evLoss;
    const pos = a.detail?.heroPosition ?? (isPostflopSpotId(a.spotId) ? undefined : getSpot(a.spotId).hero);
    if (pos && !s.positions.includes(pos)) s.positions.push(pos);
    if (a.detail && !s.potTypes.includes(a.detail.potType)) s.potTypes.push(a.detail.potType);
    stats.set(key, s);
  }
  for (const s of stats.values()) s.decisions = perContext.get(s.context) ?? s.count;
  return [...stats.values()].sort((x, y) => y.evLoss - x.evLoss || y.count - x.count);
}

/** Which hands to deal more of when practising a preflop leak (see sampling focus). */
export function focusFor(type: LeakType): "continue" | "fold" | "raise" | "call" | undefined {
  switch (type) {
    case "overfold": return "continue";
    case "overcall": case "too_loose_raise": return "fold";
    case "too_passive": return "raise";
    case "raise_not_call": return "call";
    default: return undefined;
  }
}

/** Drill settings for a "Practice this leak" session. */
export function practiceSettings(leak: Pick<LeakStat, "type" | "context" | "positions" | "potTypes">): DrillSettings {
  const [game, a, b] = leak.context.split("|");
  if (game === "post") {
    // Practised in postflop mode: every hand plays to the river, so turn/river leaks come up too.
    return {
      ...DEFAULT_SETTINGS,
      game: "postflop",
      potTypes: leak.potTypes.length ? leak.potTypes : DEFAULT_SETTINGS.potTypes,
      heroSide: b === "raiser" ? "raiser" : "caller",
      handCount: 10,
    };
  }
  const focus = focusFor(leak.type);
  return {
    ...DEFAULT_SETTINGS,
    game: "preflop",
    spotTypes: [a as SpotType],
    positions: leak.positions.length ? (leak.positions as DrillSettings["positions"]) : DEFAULT_SETTINGS.positions,
    handCount: 25,
    mode: "weighted",
    ...(focus ? { focus } : {}),
  };
}
