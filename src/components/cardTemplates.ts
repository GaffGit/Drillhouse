import type { RankTemplate } from "@/vision/cardReader";
import BUILT_IN from "@/vision/ggTemplates.json";

// Ranks learned from your corrections, kept in this browser on top of the built-in ones.
const STORAGE_KEY = "drillhouse.cardTemplates";
const MAX_LEARNED = 300;
/** Fired on window when the learned set changes. */
export const LEARNED_EVENT = "drillhouse:card-templates";

export function learnedTemplates(): RankTemplate[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as RankTemplate[]).map((t) => ({ ...t, learned: true })) : [];
  } catch {
    return [];
  }
}

export function allTemplates(): RankTemplate[] {
  return [...BUILT_IN, ...learnedTemplates()];
}

export function learnTemplate(t: RankTemplate) {
  try {
    const next = [...learnedTemplates(), { rank: t.rank, features: t.features.map((x) => Math.round(x * 100) / 100) }];
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next.slice(-MAX_LEARNED)));
    window.dispatchEvent(new Event(LEARNED_EVENT));
  } catch {
    // storage unavailable: the correction still applies to this hand
  }
}

export function forgetLearned() {
  try {
    localStorage.removeItem(STORAGE_KEY);
    window.dispatchEvent(new Event(LEARNED_EVENT));
  } catch {
    // nothing to forget
  }
}
