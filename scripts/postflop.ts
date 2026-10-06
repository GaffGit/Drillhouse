/**
 * Postflop pipeline (see tools/postflop/Dockerfile):
 *   npm run postflop -- build                                  build the solver image (one-time download)
 *   npm run postflop -- solve <potType> [--flops N|A,B,C]      solve flops (default: the 25-flop subset)
 *        [--iterations N] [--target-pct P] [--turns N] [--rivers N]
 * Output: tools/postflop/work/out/<potType>/<flop>.json (existing files are skipped, so it resumes).
 */
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pickFlopSubset } from "../src/poker/flops";
import { POT_TYPES } from "../src/poker/postflop";
import { getSolution } from "../src/solutions/load";
import { DEFAULT_SOLVE, buildPostflopJob } from "../src/solutions/postflopJob";

const ROOT = path.resolve(import.meta.dirname, "..");
const TOOL_DIR = path.join(ROOT, "tools", "postflop");
const WORK_DIR = path.join(TOOL_DIR, "work");
const IMAGE = "drillhouse-postflop";

function run(cmd: string, args: string[]) {
  console.log(`> ${cmd} ${args.join(" ")}`);
  const r = spawnSync(cmd, args, { stdio: "inherit" });
  if (r.status !== 0) throw new Error(`${cmd} exited with ${r.status ?? r.error}`);
}

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

function solve(potType: string | undefined) {
  if (!potType || !POT_TYPES.some((p) => p.id === potType)) {
    throw new Error(`pot type required: ${POT_TYPES.map((p) => p.id).join(" | ")}`);
  }
  const subset = pickFlopSubset(25).map((f) => f.flop);
  const flopsArg = arg("--flops");
  const flops = !flopsArg ? subset : /^\d+$/.test(flopsArg) ? subset.slice(0, Number(flopsArg)) : flopsArg.split(",");
  const job = buildPostflopJob(potType, flops, getSolution, {
    ...DEFAULT_SOLVE,
    maxIterations: Number(arg("--iterations") ?? DEFAULT_SOLVE.maxIterations),
    targetPct: Number(arg("--target-pct") ?? DEFAULT_SOLVE.targetPct),
    turnSamples: Number(arg("--turns") ?? DEFAULT_SOLVE.turnSamples),
    riverSamples: Number(arg("--rivers") ?? DEFAULT_SOLVE.riverSamples),
  });
  mkdirSync(WORK_DIR, { recursive: true });
  const jobFile = `job-${potType}.json`;
  writeFileSync(path.join(WORK_DIR, jobFile), JSON.stringify(job, null, 2));
  console.log(`Job: ${potType}, ${flops.length} flops, target ${job.target_pct}% pot, ${job.turn_samples} turns x ${job.river_samples} rivers`);
  run("docker", ["run", "--rm", "--network", "none", "-v", `${WORK_DIR}:/work`, IMAGE, `/work/${jobFile}`, "/work/out"]);
}

const cmd = process.argv[2];
if (cmd === "build") run("docker", ["build", "-t", IMAGE, TOOL_DIR]);
else if (cmd === "solve") solve(process.argv[3]);
else {
  console.error("usage: npm run postflop -- <build|solve <potType>>");
  process.exit(1);
}
