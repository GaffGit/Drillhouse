import { settingsFromParams } from "@/poker/drillSettings";
import type { SessionRow } from "@/db/repo";
import { describeSettings } from "./spotText";

/** "Mistake review · 6 hands" or the drill settings description. */
export function sessionLabel(s: SessionRow): string {
  if (s.reviewQueue) return `Mistake review · ${s.handCount} hands`;
  return describeSettings(settingsFromParams(new URLSearchParams(s.settings)));
}

export function fmtDateTime(iso: string): string {
  return new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}
