/**
 * Postflop pipeline (see tools/postflop/Dockerfile):
 *   npm run postflop -- build                                  build the solver image (one-time download)
 *   npm run postflop -- solve <potType> [--flops N|A,B,C]      solve flops (default: the 25-flop subset)
 *        [--iterations N] [--target-pct P] [--turns N] [--rivers N]
 * Output: tools/postflop/work/out/<potType>/<flop>.json (existing files are skipped, so it resumes).
 *   npm run postflop -- import <potType> [--keep]             load finished flops into SQLite
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pickFlopSubset } from "../src/poker/flops";
import { POT_TYPES } from "../src/poker/postflop";
import { getSolution } from "../src/solutions/load";
import { convertFlopOutput, type RawFlopOutput } from "../src/solutions/postflopConvert";
import { DEFAULT_SOLVE, POSTFLOP_SOLVER_COMMIT, POSTFLOP_TREE, buildPostflopJob } from "../src/solutions/postflopJob";
import { listFlops, openPostflopDb, postflopDbPath, setMeta, writeFlop } from "../src/solutions/postflopStore";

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

/**
 * Import finished solver outputs into data/solutions/postflop/<potType>.sqlite. Each raw file is
 * validated, written, then replaced by a tiny marker (raw files are ~50 MB each; the marker
 * keeps the resumable solver from redoing that flop). --keep leaves the raw files alone.
 */
function importOutputs(potType: string | undefined) {
  if (!potType || !POT_TYPES.some((p) => p.id === potType)) {
    throw new Error(`pot type required: ${POT_TYPES.map((p) => p.id).join(" | ")}`);
  }
  const dir = path.join(WORK_DIR, "out", potType);
  if (!existsSync(dir)) throw new Error(`nothing solved yet in ${dir}`);
  const shares = new Map(pickFlopSubset(25).map((f) => [f.flop, f.share]));
  const db = openPostflopDb(postflopDbPath(potType));
  setMeta(db, "solver", `b-inary/postflop-solver ${POSTFLOP_SOLVER_COMMIT}`);
  setMeta(db, "tree", JSON.stringify(POSTFLOP_TREE));
  let imported = 0;
  for (const name of readdirSync(dir).filter((f) => f.endsWith(".json")).sort()) {
    const file = path.join(dir, name);
    if (statSync(file).size < 1000) continue; // marker of an earlier import
    const data = convertFlopOutput(JSON.parse(readFileSync(file, "utf8")) as RawFlopOutput);
    writeFlop(db, data, shares.get(data.flop) ?? 0);
    if (!process.argv.includes("--keep")) {
      writeFileSync(file, JSON.stringify({ imported: new Date().toISOString(), nodes: data.nodes.length }));
    }
    imported++;
    console.log(`${potType}/${data.flop}: ${data.nodes.length} nodes, ${data.exploitabilityPct}% exploitability`);
  }
  const flops = listFlops(db);
  db.close();
  console.log(`Imported ${imported} flop(s); ${potType} now has ${flops.length} flop(s).`);
}

const cmd = process.argv[2];
if (cmd === "build") run("docker", ["build", "-t", IMAGE, TOOL_DIR]);
else if (cmd === "solve") solve(process.argv[3]);
else if (cmd === "import") importOutputs(process.argv[3]);
else {
  console.error("usage: npm run postflop -- <build | solve <potType> | import <potType> [--keep]>");
  process.exit(1);
}
