/** "2.5", "10", "0.333" -> trimmed bb amounts without trailing zeros. */
export function fmtBb(x: number, digits = 2): string {
  return String(Number(x.toFixed(digits)));
}

export function fmtSignedBb(x: number): string {
  const s = fmtBb(x);
  return x > 0 ? `+${s}` : s;
}

export function fmtPct(freq: number): string {
  return `${Math.round(freq * 100)}%`;
}
