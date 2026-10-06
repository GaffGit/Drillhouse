"use client";

import { useEffect, useState } from "react";
import type { Card } from "@/poker/cards";
import { POSITIONS, type Position } from "@/poker/positions";
import { ChipStack } from "./ChipStack";
import { DealerButton } from "./DealerButton";
import { fmtBb } from "./format";
import { PlayingCard } from "./PlayingCard";
import { actionSound, playSound } from "./sound";
import { TableSurface } from "./TableSurface";

/**
 * The one table used for the whole hand, preflop to river: six seats, the board dealt into the
 * middle, the hero's cards at the hero's seat (bottom), opponents' cards in front of their seats.
 */

// Seat anchors (% of the table box), clockwise from the hero at the bottom.
const SLOTS: [number, number][] = [
  [50, 94], [7, 74], [7, 24], [50, 6], [93, 24], [93, 74],
];
const BOARD_Y = 44;

export type SeatStatus = "hero" | "active" | "waiting" | "folded";

export interface TableSeat {
  pos: Position;
  status: SeatStatus;
  stackBb: number;
  /** Chips in front of the seat this street. */
  betBb: number;
  /** Opponent's cards: face down, face up, or none (folded / mucked). */
  cards?: { up: false } | { up: true; cards: [Card, Card] };
  /** Small line under the name ("Fold", "Raise", ...). */
  note?: string;
  /** Latest action, popped up as a bubble (the key restarts the animation). */
  bubble?: { label: string; color: string; key: string };
  /** Animate this seat's cards into the muck even when `foldedMuck` is off (it just folded). */
  muck?: boolean;
}

const pct = ([x, y]: [number, number]) => ({ left: `${x}%`, top: `${y}%` });

function toward([x, y]: [number, number], t: number, cy = 50): [number, number] {
  return [x + (50 - x) * t, y + (cy - y) * t];
}

/** Where a seat's bet chips sit: between the seat and the board, clear of the cards. */
function betSpot(slot: [number, number], k: number): [number, number] {
  if (k === 0) return [50, 62]; // hero: between hole cards and board
  if (k === 3) return [50, 19]; // top seat: above the pot
  return toward(slot, 0.36, BOARD_Y);
}

/** Dealer button: in front of the BTN seat, nudged sideways (toward the middle) off the chips. */
function dealerSpot(slot: [number, number], k: number): [number, number] {
  if (k === 0) return [62, 74];
  const [x, y] = toward(slot, 0.3, BOARD_Y);
  const [dx, dy] = [50 - slot[0], BOARD_Y - slot[1]];
  const len = Math.hypot(dx, dy) || 1;
  let [px, py] = [-dy / len, dx / len];
  if (px * dx < 0) [px, py] = [-px, -py];
  return [x + px * 5, y + py * 5];
}

function NamePlate({ seat, hero }: { seat: TableSeat; hero?: boolean }) {
  const style = {
    hero: "border-accent bg-panel-2 ring-2 ring-accent/60",
    active: "border-act-raise/70 bg-panel-2",
    waiting: "border-line bg-panel",
    folded: "border-line bg-panel opacity-40 grayscale",
  }[seat.status];
  return (
    <div className={`min-w-16 rounded-lg border px-3 py-1 text-center text-xs shadow-lg shadow-black/60 transition-all duration-300 sm:text-sm ${style}`}>
      <div className="font-semibold">{hero ? `${seat.pos} (you)` : seat.pos}</div>
      <div className="font-mono text-[10px] sm:text-xs">{fmtBb(seat.stackBb, 2)}bb</div>
      {seat.note && <div className="text-[10px] text-muted sm:text-xs">{seat.note}</div>}
    </div>
  );
}

function Bubble({ b, place, silent }: { b: NonNullable<TableSeat["bubble"]>; place: string; silent?: boolean }) {
  // One sound per new action (the key changes).
  useEffect(() => {
    const sound = actionSound(b.label);
    if (!silent && sound) playSound(sound);
  }, [b.key]);
  return (
    <div key={b.key} className={`dh-pop absolute z-20 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-bold text-white shadow-lg shadow-black/60 ${place} ${b.color}`}>
      {b.label}
    </div>
  );
}

/** Opponent's two cards in front of the seat: backs, or face up at showdown; muck when folded. */
function SeatCards({ at, cards, folded }: { at: [number, number]; cards: TableSeat["cards"]; folded: boolean }) {
  if (!cards && !folded) return null;
  const style = { ...pct(at), "--muck-x": `${(50 - at[0]) * 4}px`, "--muck-y": `${(BOARD_Y - at[1]) * 2}px` } as React.CSSProperties;
  return (
    <div className={`absolute flex -translate-x-1/2 -translate-y-1/2 gap-0.5 ${folded ? "dh-muck" : ""}`} style={style}>
      {cards?.up ? (
        <div className="dh-flip flex gap-0.5">
          <PlayingCard card={cards.cards[0]} size="sm" />
          <PlayingCard card={cards.cards[1]} size="sm" />
        </div>
      ) : (
        [0, 1].map((i) => (
          <div
            key={i}
            className="h-6 w-4 rounded-[3px] border border-white/30 bg-[repeating-linear-gradient(45deg,#1f3a5f_0_3px,#2a4f80_3px_6px)] shadow shadow-black/60 sm:h-8 sm:w-5"
            style={{ rotate: `${i ? 8 : -8}deg` }}
          />
        ))
      )}
    </div>
  );
}

/** Chips that slide from the seat to its bet spot when they appear (or the amount changes). */
function MovingChips({ from, to, bb }: { from: [number, number]; to: [number, number]; bb: number }) {
  const [arrived, setArrived] = useState(false);
  useEffect(() => {
    let inner = 0;
    const outer = requestAnimationFrame(() => {
      inner = requestAnimationFrame(() => setArrived(true));
    });
    return () => {
      cancelAnimationFrame(outer);
      cancelAnimationFrame(inner);
    };
  }, []);
  return (
    <div
      className="absolute z-10 -translate-x-1/2 -translate-y-1/2 transition-[left,top,opacity] duration-500 ease-out"
      style={{ ...pct(arrived ? to : from), opacity: arrived ? 1 : 0.3 }}
    >
      <ChipStack bb={bb} />
    </div>
  );
}

function CardSpot() {
  return <div className="h-20 w-14 rounded-md border border-dashed border-white/15 bg-black/10 sm:h-24 sm:w-16" />;
}

export function SixMaxTable({ seats, hero, heroCards, heroDim, board, potBb, dealKey, foldedMuck = true, silent = false, banner }: {
  /** All six seats, any order. */
  seats: TableSeat[];
  hero: Position;
  heroCards: [Card, Card];
  /** Grey out the hero's cards (after folding). */
  heroDim?: boolean;
  /** 0-5 community cards. */
  board: Card[];
  potBb: number;
  /** Changes every hand: re-deals the hero's cards. */
  dealKey: string | number;
  /** Animate folded seats' cards into the muck (preflop); postflop they are simply gone. */
  foldedMuck?: boolean;
  /** No sounds (a recap of a hand whose sounds already played). */
  silent?: boolean;
  /** Replaces the pot label with a highlighted message, e.g. "BTN folds · You win 7.3bb". */
  banner?: { title: string; detail?: string };
}) {
  const heroIdx = POSITIONS.indexOf(hero);
  const placed = SLOTS.map((slot, k) => ({ slot, k, seat: seats.find((s) => s.pos === POSITIONS[(heroIdx + k) % 6])! }));
  const heroSeat = placed[0]!.seat;

  return (
    <div className="relative mx-auto my-3 aspect-[16/10] w-full max-w-3xl">
      <TableSurface className="absolute inset-x-[5%] inset-y-[9%]" />

      {/* pot above the board */}
      {banner ? (
        <div className="dh-pop absolute left-1/2 top-[25%] z-30 -translate-x-1/2 -translate-y-1/2 whitespace-nowrap rounded-xl bg-black/75 px-4 py-1.5 text-center shadow-lg shadow-black/70 ring-2 ring-grade-correct/70">
          <div className="text-sm font-bold text-text sm:text-base">{banner.title}</div>
          {banner.detail && <div className="text-xs font-semibold text-grade-correct sm:text-sm">{banner.detail}</div>}
        </div>
      ) : (
        <div className="absolute left-1/2 top-[27%] z-10 -translate-x-1/2 -translate-y-1/2 rounded-full bg-black/45 px-3 py-1 text-sm shadow-inner shadow-black/60 ring-1 ring-white/10">
          Pot <span className="font-semibold text-accent">{fmtBb(potBb, 2)}bb</span>
        </div>
      )}

      {/* board in the middle */}
      <div className="absolute left-1/2 flex -translate-x-1/2 -translate-y-1/2 gap-1.5" style={{ top: `${BOARD_Y}%` }}>
        {[0, 1, 2, 3, 4].map((i) =>
          board[i] ? (
            <div key={`${dealKey}-${board[i]}`} className="dh-flip" style={{ animationDelay: i < 3 ? `${i * 120}ms` : "0ms" }}>
              <PlayingCard card={board[i]!} />
            </div>
          ) : (
            <CardSpot key={`spot-${i}`} />
          ),
        )}
      </div>

      {placed.map(({ slot, k, seat }) => {
        if (k === 0) return null; // the hero is drawn below
        const place = slot[1] < 30 ? "left-1/2 top-full mt-1 -translate-x-1/2" : "-top-7 left-1/2 -translate-x-1/2";
        return (
          <div key={seat.pos}>
            {seat.status !== "hero" && (seat.status !== "folded" || foldedMuck || seat.muck) && (
              // Top seat: little room above the pot, so its cards sit beside the nameplate.
              <SeatCards at={k === 3 ? [slot[0] + 10, slot[1] + 4] : toward(slot, 0.17, BOARD_Y)} cards={seat.cards} folded={seat.status === "folded"} />
            )}
            <div className="absolute z-10 -translate-x-1/2 -translate-y-1/2" style={pct(slot)}>
              <NamePlate seat={seat} />
              {seat.bubble && <Bubble b={seat.bubble} place={place} silent={silent} />}
            </div>
          </div>
        );
      })}

      {/* hero: hole cards sitting on the nameplate at the bottom */}
      <div className="absolute bottom-0 left-1/2 z-10 flex -translate-x-1/2 flex-col items-center">
        <div key={dealKey} className={`flex gap-1.5 transition-all duration-500 ${heroDim ? "opacity-40 grayscale" : ""}`}>
          <div className="dh-deal"><PlayingCard card={heroCards[0]} /></div>
          <div className="dh-deal" style={{ animationDelay: "120ms" }}><PlayingCard card={heroCards[1]} /></div>
        </div>
        <div className="relative -mt-3">
          <NamePlate seat={heroSeat} hero />
          {heroSeat.bubble && <Bubble b={heroSeat.bubble} place="left-full top-1/2 ml-2 -translate-y-1/2" silent={silent} />}
        </div>
      </div>

      {placed.map(({ slot, k, seat }) => (
        <div key={`x-${seat.pos}`}>
          {seat.pos === "BTN" && (
            <div className="absolute z-10 -translate-x-1/2 -translate-y-1/2" style={pct(dealerSpot(slot, k))}>
              <DealerButton />
            </div>
          )}
          {seat.betBb > 0 && (
            <MovingChips key={`${seat.pos}-${seat.betBb}`} from={k === 0 ? [50, 80] : toward(slot, 0.08, BOARD_Y)} to={betSpot(slot, k)} bb={seat.betBb} />
          )}
        </div>
      ))}
    </div>
  );
}
