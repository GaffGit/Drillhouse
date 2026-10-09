import { rankOf, suitOf, type Card, type Suit } from "@/poker/cards";

// Four-colour deck: suits are distinguishable at a glance.
export const SUIT_STYLE: Record<Suit, { symbol: string; color: string }> = {
  s: { symbol: "♠", color: "text-slate-900" },
  h: { symbol: "♥", color: "text-red-600" },
  d: { symbol: "♦", color: "text-blue-600" },
  c: { symbol: "♣", color: "text-green-700" },
};

export function PlayingCard({ card, size = "md" }: { card: Card; size?: "sm" | "md" }) {
  const { symbol, color } = SUIT_STYLE[suitOf(card)];
  const rank = rankOf(card) === "T" ? "10" : rankOf(card);
  const dims = size === "md" ? "h-20 w-14 text-2xl sm:h-24 sm:w-16 sm:text-3xl" : "h-10 w-7 text-sm";
  return (
    <div
      className={`${dims} ${color} flex flex-col items-center justify-center rounded-md bg-white font-bold leading-none shadow-lg shadow-black/40`}
      aria-label={card}
    >
      <span>{rank}</span>
      <span>{symbol}</span>
    </div>
  );
}
