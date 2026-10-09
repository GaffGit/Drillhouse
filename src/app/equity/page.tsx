import { connection } from "next/server";
import { preflopRanges } from "@/poker/equity";
import { getSolutions } from "@/solutions/load";
import { EquityCalculator } from "@/components/EquityCalculator";

export const metadata = { title: "Equity · Drillhouse" };

export default async function EquityPage() {
  await connection();
  // Rounded and without zero weights: keeps the page payload small.
  const ranges = preflopRanges(getSolutions().values()).map((r) => ({
    ...r,
    weights: Object.fromEntries(Object.entries(r.weights)
      .map(([cls, w]) => [cls, Math.round(w * 1000) / 1000] as const)
      .filter(([, w]) => w > 0)),
  }));
  return (
    <div className="space-y-6 py-4">
      <div>
        <h1 className="text-2xl font-bold">Equity</h1>
        <p className="text-sm text-muted">
          Your equity against a hand or range, and how much you need to call (with an optional bounty).
        </p>
      </div>
      <EquityCalculator ranges={ranges} />
    </div>
  );
}
