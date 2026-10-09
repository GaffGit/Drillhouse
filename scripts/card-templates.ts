/**
 * Builds the built-in GGPoker rank templates from labelled screenshots.
 * samples/labels.json: { "<file>.png": { "board": "Qs Ts 3s", "hero": "Ac 3c" } } (board left to right).
 * Usage: npm run card-templates  → writes src/vision/ggTemplates.json
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { readCards, type RankTemplate } from "../src/vision/cardReader";
import { decodePng } from "../src/vision/png";

const dir = path.join(process.cwd(), "samples");
const labels: Record<string, { board?: string; hero?: string }> = JSON.parse(readFileSync(path.join(dir, "labels.json"), "utf8"));
const out: RankTemplate[] = [];
let problems = 0;

for (const [file, l] of Object.entries(labels)) {
  const read = readCards(decodePng(readFileSync(path.join(dir, file))), []);
  for (const [part, want] of [["board", l.board], ["hero", l.hero]] as const) {
    const cards = want ? want.split(/\s+/) : [];
    const got = read[part];
    if (got.length !== cards.length) {
      console.error(`${file}: expected ${cards.length} ${part} cards, found ${got.length}`);
      problems++;
      continue;
    }
    cards.forEach((card, i) => {
      if (got[i]!.suit !== card[1]) {
        console.error(`${file}: ${part} card ${i + 1} is ${card} but its colour reads as ${got[i]!.suit}`);
        problems++;
      }
      out.push({ rank: card[0]!, features: got[i]!.features.map((x) => Math.round(x * 100) / 100) });
    });
  }
}

const target = path.join(process.cwd(), "src", "vision", "ggTemplates.json");
writeFileSync(target, JSON.stringify(out) + "\n");
const ranks = [...new Set(out.map((t) => t.rank))].sort().join(" ");
console.log(`${out.length} templates (ranks: ${ranks}) → ${path.relative(process.cwd(), target)}${problems ? `, ${problems} problems` : ""}`);
