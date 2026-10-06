"use client";

import { useEffect, useState } from "react";
import type { Card } from "@/poker/cards";
import { POSITIONS } from "@/poker/positions";
import { STACK_BB, actionLabel, seatsAfter, spotLine, type ActionDef, type SeatState, type SpotDef } from "@/poker/tree";
import { ChipStack } from "./ChipStack";
import { DealerButton } from "./DealerButton";
import { fmtBb } from "./format";
import { PlayingCard } from "./PlayingCard";
import { TableSurface } from "./TableSurface";

// Seat anchors (% of table box), clockwise from hero at the bottom.
const SLOTS: [number, number][] = [
  [50, 93], [8, 78], [8, 22], [50, 7], [92, 22], [92, 78],
];

/** Delay between replayed actions, ms. */
const STEP_MS = 420;

/** Point `t` of the way from a seat towards the table centre, for bet chips. */
function towardCentre([x, y]: [number, number], t: number): [number, number] {
  return [x + (50 - x) * t, y + (50 - y) * t];
}

/**
 * Dealer button spot: on the felt in front of the BTN seat, nudged sideways so it never sits on
 * that seat's bet chips (which go straight toward the centre). The nudge always points toward
 * the middle of the table, so on the side seats it can't drift onto the rim.
 */
function dealerSpot(slot: [number, number]): [number, number] {
  const [x, y] = towardCentre(slot, 0.36);
  const [dx, dy] = [50 - slot[0], 50 - slot[1]];
  const len = Math.hypot(dx, dy) || 1;
  let [px, py] = [-dy / len, dx / len];
  if (px * dx < 0) [px, py] = [-px, -py];
  return [x + px * 5, y + py * 5];
}

const pct = ([x, y]: [number, number]) => ({ left: `${x}%`, top: `${y}%` });

function Seat({ seat }: { seat: SeatState }) {
  const base = "rounded-lg border px-3 py-1.5 text-center text-xs sm:text-sm min-w-16 transition-all duration-300 shadow-lg shadow-black/60";
  const style = {
    hero: "border-accent bg-panel-2 ring-2 ring-accent/60",
    raised: "border-act-raise/80 bg-panel-2",
    waiting: "border-line bg-panel",
    folded: "border-line bg-panel opacity-40 grayscale",
  }[seat.status];
  return (
    <div className={`${base} ${style}`}>
      <div className="font-semibold">{seat.pos}</div>
      <div className="font-mono text-[10px] sm:text-xs">{fmtBb(STACK_BB - seat.betBb)}bb</div>
      <div className="text-[10px] text-muted sm:text-xs">
        {seat.status === "hero" ? "You" : seat.status === "folded" ? "Fold" : seat.status === "raised" ? "Raise" : " "}
      </div>
    </div>
  );
}

/** Two face-down cards in front of an opponent; they slide into the muck when it folds. */
function OpponentCards({ slot, folded }: { slot: [number, number]; folded: boolean }) {
  const at = towardCentre(slot, 0.2);
  const style = {
    ...pct(at),
    "--muck-x": `${(50 - at[0]) * 4}px`,
    "--muck-y": `${(50 - at[1]) * 2}px`,
  } as React.CSSProperties;
  return (
    <div className={`absolute flex -translate-x-1/2 -translate-y-1/2 gap-0.5 ${folded ? "dh-muck" : ""}`} style={style}>
      {[0, 1].map((i) => (
        <div
          key={i}
          className="h-6 w-4 rounded-[3px] border border-white/30 bg-[repeating-linear-gradient(45deg,#1f3a5f_0_3px,#2a4f80_3px_6px)] shadow shadow-black/60 sm:h-8 sm:w-5"
          style={{ rotate: `${i ? 8 : -8}deg` }}
        />
      ))}
    </div>
  );
}

/** Chips that slide from the seat to the betting line when they appear (or the amount grows). */
function MovingChips({ from, to, bb }: { from: [number, number]; to: [number, number]; bb: number }) {
  const [arrived, setArrived] = useState(false);
  useEffect(() => {
    // Two frames: paint at the seat first, then transition to the betting line.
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
      className="absolute -translate-x-1/2 -translate-y-1/2 transition-[left,top,opacity] duration-500 ease-out"
      style={{ ...pct(arrived ? to : from), opacity: arrived ? 1 : 0.3 }}
    >
      <ChipStack bb={bb} />
    </div>
  );
}

/**
 * Six-max table. On mount it replays the action before hero's decision: blinds are in, then each
 * player acts in turn with a bubble, folds muck their cards and raises slide chips in. Remount
 * (via `key`) for every new hand.
 */
export function PokerTable({ spot, cards, heroAction }: {
  spot: SpotDef;
  cards: [Card, Card];
  /** The hero's answer: shown as a bubble, chips moved in, pot updated. */
  heroAction?: ActionDef;
}) {
  const line = spotLine(spot);
  const [stepState, setStep] = useState(0);
  // Answering before the replay ends skips straight to the end of it.
  const step = heroAction ? line.length : stepState;

  useEffect(() => {
    if (step >= line.length) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      setStep(line.length);
      return;
    }
    const t = setTimeout(() => setStep((s) => s + 1), step === 0 ? STEP_MS * 1.5 : STEP_MS);
    return () => clearTimeout(t);
  }, [step, line.length]);

  const seats = seatsAfter(spot, step).map((seat) => {
    if (seat.pos !== spot.hero || !heroAction || heroAction.kind === "fold") return seat;
    // Call matches the bet faced; a raise goes to its size.
    const betBb = heroAction.kind === "raise" ? heroAction.toBb! : spot.heroInBb + spot.toCallBb;
    return { ...seat, betBb };
  });
  const heroFolded = heroAction?.kind === "fold";
  const bubble = heroAction
    ? { pos: spot.hero, key: "hero", label: actionLabel(heroAction, spot), color: heroAction.kind === "fold" ? "bg-act-fold" : heroAction.kind === "call" ? "bg-act-call" : "bg-act-raise" }
    : step > 0
      ? (() => {
          const l = line[step - 1]!;
          return { pos: l.pos, key: String(step), label: l.kind === "fold" ? "Fold" : `Raise ${fmtBb(l.to!)}bb`, color: l.kind === "fold" ? "bg-act-fold" : "bg-act-raise" };
        })()
      : undefined;
  const pot = seats.reduce((a, s) => a + s.betBb, 0);
  const heroIdx = POSITIONS.indexOf(spot.hero);
  const placed = SLOTS.map((slot, k) => ({ slot, seat: seats[(heroIdx + k) % seats.length]! }));

  return (
    <div className="relative mx-auto my-3 aspect-[16/10] w-full max-w-3xl sm:aspect-[2/1]">
      <TableSurface className="absolute inset-[9%]" />

      <div className="absolute left-1/2 top-[35%] -translate-x-1/2 -translate-y-1/2 rounded-full bg-black/45 px-3 py-1 text-sm shadow-inner shadow-black/60 ring-1 ring-white/10">
        Pot <span className="font-semibold text-accent">{fmtBb(pot)}bb</span>
      </div>

      <div className={`absolute left-1/2 top-[57%] flex -translate-x-1/2 -translate-y-1/2 gap-2 transition-all duration-500 ${heroFolded ? "opacity-40 grayscale" : ""}`}>
        <div className="dh-deal"><PlayingCard card={cards[0]} /></div>
        <div className="dh-deal" style={{ animationDelay: "120ms" }}><PlayingCard card={cards[1]} /></div>
      </div>

      {placed.map(({ slot, seat }) => (
        <div key={seat.pos}>
          {seat.status !== "hero" && <OpponentCards slot={slot} folded={seat.status === "folded"} />}

          <div className="absolute -translate-x-1/2 -translate-y-1/2" style={pct(slot)}>
            <Seat seat={seat} />
            {bubble?.pos === seat.pos && (
              <div
                key={bubble.key}
                className={`dh-pop absolute z-10 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-bold text-white shadow-lg shadow-black/60 ${
                  // Top seats: below the box (stays on the table). Bottom seat: beside the box (its
                  // chips sit right above it). Side seats: above the box.
                  slot[1] < 30 ? "left-1/2 top-full mt-1 -translate-x-1/2"
                    : slot[1] > 85 ? "left-full top-1/2 ml-2 -translate-y-1/2"
                      : "-top-7 left-1/2 -translate-x-1/2"
                } ${bubble.color}`}
              >
                {bubble.label}
              </div>
            )}
          </div>

          {seat.pos === "BTN" && (
            <div className="absolute -translate-x-1/2 -translate-y-1/2" style={pct(dealerSpot(slot))}>
              <DealerButton />
            </div>
          )}

          {seat.betBb > 0 && (
            <MovingChips
              key={`${seat.pos}-${seat.betBb}`}
              from={towardCentre(slot, 0.08)}
              to={towardCentre(slot, 0.42)}
              bb={seat.betBb}
            />
          )}
        </div>
      ))}
    </div>
  );
}
