import { EquityCalculator } from "@/components/EquityCalculator";

export const metadata = { title: "Equity to call · Drillhouse" };

export default function EquityPage() {
  return (
    <div className="space-y-6 py-4">
      <div>
        <h1 className="text-2xl font-bold">Equity to call</h1>
        <p className="text-sm text-muted">How often you need to win to call, with an optional knockout bounty.</p>
      </div>
      <EquityCalculator />
    </div>
  );
}
