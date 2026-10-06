/**
 * GTOpen pipeline (see tools/gtopen/Dockerfile):
 *   npm run gtopen -- build    build the solver image (one-time download + compile)
 *   npm run gtopen -- solve    write the job, solve every spot in the container (CPU, can take a while)
 *   npm run gtopen -- import   convert the solver output into data/solutions/preflop/*.json
 *
 * `solve` accepts overrides: --iterations N --target-gap BB (defaults 3000 / 0.005).
 */
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { buildJob, convertOutput, sourceLabel, type GtopenOutput } from "../src/solutions/gtopen";
import { serializeSolution } from "../src/solutions/serialize";

const ROOT = path.resolve(import.meta.dirname, "..");
const TOOL_DIR = path.join(ROOT, "tools", "gtopen");
const WORK_DIR = path.join(TOOL_DIR, "work");
const OUT_DIR = path.join(ROOT, "data", "solutions", "preflop");
const IMAGE = "drillhouse-gtopen";

function run(cmd: string, args: string[]) {
  console.log(`> ${cmd} ${args.join(" ")}`);
  const r = spawnSync(cmd, args, { stdio: "inherit" });
  if (r.status !== 0) throw new Error(`${cmd} exited with ${r.status ?? r.error}`);
}

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

function solve() {
  mkdirSync(WORK_DIR, { recursive: true });
  const defaults = buildJob().solve;
  const job = buildJob({
    ...defaults,
    max_iterations: Number(arg("--iterations") ?? defaults.max_iterations),
    target_gap: Number(arg("--target-gap") ?? defaults.target_gap),
  });
  writeFileSync(path.join(WORK_DIR, "job.json"), JSON.stringify(job, null, 2));
  console.log(`Wrote job for ${job.spots.length} spots (max ${job.solve.max_iterations} iterations, target gap ${job.solve.target_gap}bb)`);
  // --network none: the solver never needs the internet once the image is built.
  run("docker", ["run", "--rm", "--network", "none", "-v", `${WORK_DIR}:/work`, IMAGE, "/work/job.json", "/work/out.json"]);
}

function importOutput() {
  const out = JSON.parse(readFileSync(path.join(WORK_DIR, "out.json"), "utf8")) as GtopenOutput;
  const files = convertOutput(out); // validates every file before anything is written
  for (const f of readdirSync(OUT_DIR)) if (f.endsWith(".json")) rmSync(path.join(OUT_DIR, f));
  for (const file of files) writeFileSync(path.join(OUT_DIR, `${file.spot.id}.json`), serializeSolution(file));
  console.log(`Imported ${files.length} spots: ${sourceLabel(out)}`);
}

const cmd = process.argv[2];
if (cmd === "build") run("docker", ["build", "-t", IMAGE, TOOL_DIR]);
else if (cmd === "solve") solve();
else if (cmd === "import") importOutput();
else {
  console.error("usage: npm run gtopen -- <build|solve|import>");
  process.exit(1);
}
