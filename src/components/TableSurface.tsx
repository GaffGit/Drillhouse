// Fine grain for the felt, as an inline SVG (no network requests).
const NOISE =
  "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='180' height='180'>" +
  "<filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='2' stitchTiles='stitch'/></filter>" +
  "<rect width='100%' height='100%' filter='url(%23n)'/></svg>\")";

/**
 * The table itself: glow underneath, padded leather rail, textured felt with a spotlight from
 * above and a betting line. Purely decorative; positions content nothing.
 * `round` is the corner radius class pair for the rail and the felt.
 */
export function TableSurface({ className = "", round = "rounded-[999px]" }: { className?: string; round?: string }) {
  return (
    <div className={`pointer-events-none ${className}`} aria-hidden="true">
      {/* light under the table */}
      <div className={`dh-glow absolute -inset-[5%] ${round} bg-[radial-gradient(ellipse_at_center,rgba(45,212,191,0.32),rgba(245,187,61,0.10)_45%,transparent_72%)] blur-2xl`} />
      {/* rail */}
      <div className={`absolute inset-0 ${round} bg-[linear-gradient(180deg,#4a3422_0%,#2a1c11_45%,#120c07_100%)] shadow-[0_30px_70px_rgba(0,0,0,0.85),inset_0_2px_1px_rgba(255,255,255,0.18),inset_0_-4px_10px_rgba(0,0,0,0.9)]`} />
      {/* stitched seam on the rail */}
      <div className={`absolute inset-[6px] ${round} border border-dashed border-amber-100/10`} />
      {/* felt */}
      <div className={`absolute inset-[16px] ${round} bg-[radial-gradient(ellipse_at_50%_42%,#1f7a69_0%,#125246_48%,#0a352e_82%,#072822_100%)] shadow-[inset_0_0_45px_rgba(0,0,0,0.85),0_0_0_2px_rgba(0,0,0,0.6)]`} />
      <div className={`absolute inset-[16px] ${round} opacity-[0.09] mix-blend-overlay`} style={{ backgroundImage: NOISE }} />
      {/* spotlight from above */}
      <div className={`absolute inset-[16px] ${round} bg-[radial-gradient(ellipse_70%_60%_at_50%_15%,rgba(255,255,255,0.16),transparent_70%)]`} />
      {/* betting line */}
      <div className={`absolute inset-[13%] ${round} border border-amber-200/15`} />
    </div>
  );
}
