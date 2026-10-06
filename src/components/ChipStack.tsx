import { fmtBb } from "./format";

// Chip colours bottom-up; a taller stack for a bigger amount.
const CHIP_COLORS = ["#d9534f", "#3f8fd9", "#2e9e6b", "#f2b53a"];

function chipsFor(bb: number): number {
  if (bb <= 1) return 1;
  if (bb <= 3) return 2;
  if (bb <= 10) return 3;
  return 4;
}

/** A small stack of poker chips (count grows with `bb`). */
export function ChipIcon({ bb }: { bb: number }) {
  const n = chipsFor(bb);
  const h = 6 + n * 3;
  return (
    <svg width="16" height={h} viewBox={`0 0 16 ${h}`} aria-hidden="true" className="shrink-0">
      {Array.from({ length: n }, (_, i) => {
        const cy = h - 4 - i * 3; // bottom chip first, each one 3px higher
        const color = CHIP_COLORS[i % CHIP_COLORS.length]!;
        return (
          <g key={i}>
            <ellipse cx="8" cy={cy + 1} rx="7" ry="3" fill="#000" opacity="0.35" />
            <ellipse cx="8" cy={cy} rx="7" ry="3" fill={color} />
            {/* edge stripes */}
            <ellipse cx="8" cy={cy} rx="7" ry="3" fill="none" stroke="#fff" strokeWidth="1.2" strokeDasharray="2 2.5" opacity="0.8" />
            <ellipse cx="8" cy={cy} rx="3.5" ry="1.4" fill="none" stroke="#fff" strokeWidth="0.6" opacity="0.6" />
          </g>
        );
      })}
    </svg>
  );
}

/** Chip stack plus amount, e.g. [chips] 2.5bb, for bets in front of a seat. */
export function ChipStack({ bb, className = "" }: { bb: number; className?: string }) {
  return (
    <div className={`flex items-end gap-1 rounded-full bg-black/40 px-2 py-0.5 font-mono text-xs text-accent ${className}`}>
      <ChipIcon bb={bb} />
      <span>{fmtBb(bb, 2)}bb</span>
    </div>
  );
}
