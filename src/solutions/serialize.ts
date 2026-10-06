import type { SolutionFile } from "@/poker/solution";

/** JSON with one hand per line: readable diffs without a 3000-line file. */
export function serializeSolution(file: SolutionFile): string {
  const { hands, range, ...head } = file;
  const lines = Object.entries(hands).map(([cls, s]) => `    ${JSON.stringify(cls)}: ${JSON.stringify(s)}`);
  const headJson = JSON.stringify(head, null, 2).slice(0, -2);
  const rangeJson = range ? `,\n  "range": ${JSON.stringify(range)}` : "";
  return `${headJson}${rangeJson},\n  "hands": {\n${lines.join(",\n")}\n  }\n}\n`;
}
