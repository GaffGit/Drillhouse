"use client";

import { useEffect, useMemo, useState } from "react";
import { RANKS, SUITS, rankOf, type Card, type Suit } from "@/poker/cards";
import {
  classRange, handEquity, randomHandRange, type EquityResult, type NamedRange, type WeightedCombo,
} from "@/poker/equity";
import { defaultRng } from "@/poker/rng";
import type { CornerRead, ReadResult } from "@/vision/cardReader";
import { learnTemplate } from "./cardTemplates";
import { PlayingCard, SUIT_STYLE } from "./PlayingCard";
import { ScreenshotReader } from "./ScreenshotReader";

type Opponent = "random" | "range" | "hand";

const HERO = ["h0", "h1"] as const;
const BOARD = ["b0", "b1", "b2", "b3", "b4"] as const;
const VILLAIN = ["v0", "v1"] as const;
type SlotId = (typeof HERO)[number] | (typeof BOARD)[number] | (typeof VILLAIN)[number];
type Slots = Partial<Record<SlotId, Card>>;
/** What the screenshot reader saw in a slot: kept so a correction can teach it the rank. */
type ReadInfo = Partial<Record<SlotId, { features: number[]; rank: string | null; suit: Suit }>>;

const pct = (x: number) => `${(x * 100).toFixed(1)}%`;

function Slot({ card, active, onClick, label, unknownSuit }: {
  card?: Card; active: boolean; onClick: () => void; label: string;
  /** The reader saw a card of this suit here but couldn't read its rank. */
  unknownSuit?: Suit;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={card ? `${label}: ${card} (click to remove)` : `${label}: empty`}
      className={`rounded-md ${active ? "ring-2 ring-accent ring-offset-2 ring-offset-panel" : ""}`}
    >
      {card ? (
        <PlayingCard card={card} size="sm" />
      ) : unknownSuit ? (
        <div
          title="Couldn't read this rank: pick the card"
          className={`flex h-10 w-7 flex-col items-center justify-center rounded-md border-2 border-dashed border-grade-mistake bg-white text-sm font-bold leading-none ${SUIT_STYLE[unknownSuit].color}`}
        >
          ?<span className="text-xs">{SUIT_STYLE[unknownSuit].symbol}</span>
        </div>
      ) : (
        <div className="h-10 w-7 rounded-md border border-dashed border-line bg-panel-2" />
      )}
    </button>
  );
}

function SlotGroup({ title, ids, slots, active, onSlot, readInfo }: {
  title: string; ids: readonly SlotId[]; slots: Slots; active: SlotId | null; onSlot: (id: SlotId) => void;
  readInfo: ReadInfo;
}) {
  return (
    <div>
      <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">{title}</div>
      <div className="flex gap-1.5">
        {ids.map((id) => (
          <Slot
            key={id}
            card={slots[id]}
            active={active === id}
            onClick={() => onSlot(id)}
            label={title}
            unknownSuit={readInfo[id] && !readInfo[id].rank ? readInfo[id].suit : undefined}
          />
        ))}
      </div>
    </div>
  );
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      className={`rounded-md border px-3 py-1.5 text-sm transition-colors ${
        on ? "border-accent bg-accent/15 text-text" : "border-line bg-panel text-muted hover:text-text"
      }`}
    >
      {children}
    </button>
  );
}

/** Pick your hand, the board and the opponent's range; shows your equity. */
export function HandEquity({ ranges, onUse }: { ranges: NamedRange[]; onUse: (equity: number) => void }) {
  const [slots, setSlots] = useState<Slots>({});
  const [active, setActive] = useState<SlotId | null>("h0");
  const [opponent, setOpponent] = useState<Opponent>("random");
  const [rangeId, setRangeId] = useState(ranges[0]?.id ?? "");
  const [readInfo, setReadInfo] = useState<ReadInfo>({});
  const [readMessage, setReadMessage] = useState<string | null>(null);
  const [computed, setComputed] = useState<{ key: string; result: EquityResult | null } | null>(null);

  const order: SlotId[] = [...HERO, ...BOARD, ...(opponent === "hand" ? VILLAIN : [])];
  const used = new Set(Object.values(slots));
  const hero = HERO.map((id) => slots[id]).filter((c): c is Card => !!c);
  const board = BOARD.map((id) => slots[id]).filter((c): c is Card => !!c);
  const villainCards = VILLAIN.map((id) => slots[id]).filter((c): c is Card => !!c);

  const { v0, v1 } = slots;
  const villain: WeightedCombo[] | null = useMemo(() => {
    if (opponent === "random") return randomHandRange();
    if (opponent === "range") {
      const r = ranges.find((x) => x.id === rangeId);
      return r ? classRange(r.weights) : null;
    }
    return v0 && v1 ? [{ cards: [v0, v1], weight: 1 }] : null;
  }, [opponent, rangeId, ranges, v0, v1]);

  let problem: string | null = null;
  if (hero.length < 2) problem = "Pick your two cards.";
  else if (board.length === 1 || board.length === 2) problem = "The board needs 3, 4 or 5 cards (or none for preflop).";
  else if (opponent === "hand" && villainCards.length < 2) problem = "Pick the opponent's two cards.";
  else if (!villain) problem = "Pick a range.";

  // Everything the result depends on; the calculation runs whenever it changes.
  const key = problem ? null : `${hero.join("")}|${board.join("")}|${opponent}|${rangeId}|${villainCards.join("")}`;
  useEffect(() => {
    if (!key || !villain) return;
    // Let the "Calculating" state paint before the (up to ~0.5s) calculation.
    const t = setTimeout(() => {
      const [h, b] = key.split("|");
      const cards = (s: string) => (s.match(/../g) ?? []) as Card[];
      setComputed({ key, result: handEquity(cards(h!), cards(b!), villain, { rng: defaultRng }) });
    }, 20);
    return () => clearTimeout(t);
  }, [key, villain]);
  const done = key !== null && computed?.key === key;
  const result = done ? computed.result : null;

  function pick(card: Card) {
    if (used.has(card)) return;
    const target = active ?? order.find((id) => !slots[id]);
    if (!target) return;
    const seen = readInfo[target];
    if (seen) {
      // A correction (or an unreadable rank filled in): remember this glyph as the picked rank.
      if (seen.rank !== rankOf(card)) learnTemplate({ rank: rankOf(card), features: seen.features });
      const info = { ...readInfo };
      delete info[target];
      setReadInfo(info);
    }
    const next = { ...slots, [target]: card };
    setSlots(next);
    setActive(order.find((id) => !next[id]) ?? null);
  }

  function onSlot(id: SlotId) {
    if (slots[id]) {
      const next = { ...slots };
      delete next[id];
      setSlots(next);
    }
    setActive(id);
  }

  function clear(ids: readonly SlotId[]) {
    const next = { ...slots };
    const info = { ...readInfo };
    for (const id of ids) {
      delete next[id];
      delete info[id];
    }
    setSlots(next);
    setReadInfo(info);
    setActive(order.find((id) => !next[id]) ?? null);
  }

  function onRead(r: ReadResult) {
    const next: Slots = {};
    const info: ReadInfo = {};
    const place = (ids: readonly SlotId[], corners: CornerRead[]) => corners.slice(0, ids.length).forEach((c, i) => {
      const id = ids[i]!;
      const card = c.rank ? (`${c.rank}${c.suit}` as Card) : null;
      // A duplicate means one of them is misread: leave it for the user.
      const ok = card && !Object.values(next).includes(card);
      info[id] = { features: c.features, rank: ok ? c.rank : null, suit: c.suit };
      if (ok) next[id] = card;
    });
    place(HERO, r.hero);
    place(BOARD, r.board);
    for (const id of VILLAIN) {
      const c = slots[id];
      if (c && !Object.values(next).includes(c)) next[id] = c;
    }
    setSlots(next);
    setReadInfo(info);
    const unknown = (Object.keys(info) as SlotId[]).filter((id) => !next[id]);
    setActive(unknown[0] ?? order.find((id) => !next[id]) ?? null);

    const found = Object.keys(info).length;
    if (!found) {
      setReadMessage("No cards found. Use a GGPoker screenshot that shows your cards (and the board).");
    } else {
      const parts = [`Found ${found} card${found === 1 ? "" : "s"}${r.hero.length ? "" : " (not your hand)"}.`];
      if (unknown.length) parts.push(`${unknown.length} couldn't be read: pick ${unknown.length === 1 ? "it" : "them"} (marked ?).`);
      parts.push("Check them: click a wrong card to fix it and the reader learns it.");
      setReadMessage(parts.join(" "));
    }
  }

  const groups = [...new Set(ranges.map((r) => r.group))];

  return (
    <section className="space-y-5 rounded-xl border border-line bg-panel/50 p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-semibold">Your equity</h2>
        <div className="flex gap-3 text-xs text-muted">
          <button type="button" onClick={() => clear(BOARD)} className="hover:text-text">Clear board</button>
          <button type="button" onClick={() => clear([...HERO, ...BOARD, ...VILLAIN])} className="hover:text-text">Clear all</button>
        </div>
      </div>

      <ScreenshotReader onRead={onRead} message={readMessage} />

      <div className="flex flex-wrap gap-6">
        <SlotGroup title="Your hand" ids={HERO} slots={slots} active={active} onSlot={onSlot} readInfo={readInfo} />
        <SlotGroup title="Board" ids={BOARD} slots={slots} active={active} onSlot={onSlot} readInfo={readInfo} />
        {opponent === "hand" && (
          <SlotGroup title="Their hand" ids={VILLAIN} slots={slots} active={active} onSlot={onSlot} readInfo={readInfo} />
        )}
      </div>

      {/* Card grid: one row per suit, aces first. */}
      <div className="space-y-1 overflow-x-auto">
        {[...SUITS].reverse().map((s) => (
          <div key={s} className="grid min-w-[22rem] grid-cols-13 gap-1">
            {[...RANKS].reverse().map((r) => {
              const card = `${r}${s}` as Card;
              const taken = used.has(card);
              return (
                <button
                  key={card}
                  type="button"
                  disabled={taken}
                  onClick={() => pick(card)}
                  aria-label={card}
                  className={`flex h-9 items-center justify-center rounded bg-white text-sm font-bold leading-none ${
                    SUIT_STYLE[s].color
                  } ${taken ? "opacity-15" : "hover:-translate-y-0.5 hover:shadow-md"} transition`}
                >
                  {r === "T" ? "10" : r}
                  <span className="text-xs">{SUIT_STYLE[s].symbol}</span>
                </button>
              );
            })}
          </div>
        ))}
      </div>

      <div className="space-y-2">
        <div className="text-xs font-semibold uppercase tracking-wide text-muted">Opponent has</div>
        <div className="flex flex-wrap gap-2">
          <Chip on={opponent === "random"} onClick={() => setOpponent("random")}>Any hand</Chip>
          <Chip on={opponent === "range"} onClick={() => setOpponent("range")}>A preflop range</Chip>
          <Chip
            on={opponent === "hand"}
            onClick={() => {
              setOpponent("hand");
              if (!slots.v0) setActive("v0");
            }}
          >
            A specific hand
          </Chip>
        </div>
        {opponent === "range" && (
          <select
            value={rangeId}
            onChange={(e) => setRangeId(e.target.value)}
            className="w-full rounded-md border border-line bg-panel px-3 py-2 text-sm sm:w-auto"
          >
            {groups.map((g) => (
              <optgroup key={g} label={g}>
                {ranges.filter((r) => r.group === g).map((r) => (
                  <option key={r.id} value={r.id}>{r.label}</option>
                ))}
              </optgroup>
            ))}
          </select>
        )}
      </div>

      <div className="rounded-lg border border-line bg-panel-2 p-4">
        {problem ? (
          <p className="text-sm text-muted">{problem}</p>
        ) : !done ? (
          <p className="text-sm text-muted">Calculating…</p>
        ) : !result ? (
          <p className="text-sm text-muted">No hands left in that range with these cards out.</p>
        ) : result && (
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <div className="font-mono text-4xl font-bold text-accent">{pct(result.equity)}</div>
              <div className="mt-1 text-sm text-muted">
                Win {pct(result.win)} · tie {pct(result.tie)} · lose {pct(result.lose)}
              </div>
              <div className="text-xs text-muted">
                {result.exact
                  ? `Exact (every runout${result.liveCombos > 1 ? `, ${result.liveCombos} opponent combos` : ""})`
                  : `Simulated, ${result.samples.toLocaleString()} runouts (±${(
                    100 * 1.96 * Math.sqrt(result.equity * (1 - result.equity) / result.samples)
                  ).toFixed(1)}%)${result.liveCombos > 1 ? ` · ${result.liveCombos} opponent combos` : ""}`}
              </div>
            </div>
            <button
              type="button"
              onClick={() => onUse(result.equity)}
              className="rounded-md bg-accent px-4 py-2 text-sm font-semibold text-ink hover:brightness-110"
            >
              Use in pot odds ↓
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
