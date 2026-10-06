import type { Card } from "@/poker/cards";
import { POSITIONS } from "@/poker/positions";
import { STACK_BB, seatStates, type SeatState, type SpotDef } from "@/poker/tree";
import { ChipStack } from "./ChipStack";
import { DealerButton } from "./DealerButton";
import { fmtBb } from "./format";
import { PlayingCard } from "./PlayingCard";

// Seat anchors (% of table box), clockwise from hero at the bottom.
const SLOTS: [number, number][] = [
  [50, 93], [8, 78], [8, 22], [50, 7], [92, 22], [92, 78],
];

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

function Seat({ seat }: { seat: SeatState }) {
  const base = "rounded-lg border px-3 py-1.5 text-center text-xs sm:text-sm min-w-16";
  const style = {
    hero: "border-accent bg-panel-2 ring-2 ring-accent/60",
    raised: "border-act-raise/70 bg-panel-2",
    waiting: "border-line bg-panel",
    folded: "border-line bg-panel opacity-40",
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

export function PokerTable({ spot, cards }: { spot: SpotDef; cards: [Card, Card] }) {
  const seats = seatStates(spot);
  const heroIdx = POSITIONS.indexOf(spot.hero);
  const placed = SLOTS.map((slot, k) => ({ slot, seat: seats[(heroIdx + k) % seats.length]! }));

  return (
    <div className="relative mx-auto my-4 aspect-[16/10] w-full max-w-3xl sm:aspect-[2/1]">
      <div className="absolute inset-[10%] rounded-[999px] border-[10px] border-felt-rim bg-felt shadow-inner shadow-black/50" />

      <div className="absolute left-1/2 top-[35%] -translate-x-1/2 -translate-y-1/2 rounded-full bg-black/30 px-3 py-1 text-sm">
        Pot <span className="font-semibold">{fmtBb(spot.potBb)}bb</span>
      </div>

      <div className="absolute left-1/2 top-[55%] flex -translate-x-1/2 -translate-y-1/2 gap-2">
        <PlayingCard card={cards[0]} />
        <PlayingCard card={cards[1]} />
      </div>

      {placed.map(({ slot, seat }) => {
        const [bx, by] = towardCentre(slot, 0.42);
        return (
          <div key={seat.pos}>
            <div
              className="absolute -translate-x-1/2 -translate-y-1/2"
              style={{ left: `${slot[0]}%`, top: `${slot[1]}%` }}
            >
              <Seat seat={seat} />
            </div>
            {seat.pos === "BTN" && (() => {
              const [dx, dy] = dealerSpot(slot);
              return (
                <div className="absolute -translate-x-1/2 -translate-y-1/2" style={{ left: `${dx}%`, top: `${dy}%` }}>
                  <DealerButton />
                </div>
              );
            })()}
            {seat.betBb > 0 && (
              <div className="absolute -translate-x-1/2 -translate-y-1/2" style={{ left: `${bx}%`, top: `${by}%` }}>
                <ChipStack bb={seat.betBb} />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
