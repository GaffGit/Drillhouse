import type { Card } from "@/poker/cards";
import { POSITIONS } from "@/poker/positions";
import { seatStates, type SeatState, type SpotDef } from "@/poker/tree";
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
              {seat.pos === "BTN" && (
                <span className="absolute -right-2 -top-2 flex h-5 w-5 items-center justify-center rounded-full bg-white text-[10px] font-bold text-ink">
                  D
                </span>
              )}
            </div>
            {seat.betBb > 0 && (
              <div
                className="absolute -translate-x-1/2 -translate-y-1/2 rounded-full bg-black/40 px-2 py-0.5 font-mono text-xs text-accent"
                style={{ left: `${bx}%`, top: `${by}%` }}
              >
                {fmtBb(seat.betBb)}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
