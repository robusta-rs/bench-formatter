// Times the tools on each scenario `setup.mjs` prepared, prints the report, and
// writes the measurements to `WORK/results.json`.
//
//   node bench.mjs [scenario...]
//
// For each scenario and tool:
//
// - A warm-up run fills caches, and its time sets how many runs fit in a
//   round. When only one fits, the warm-up run counts as the first round.
// - Every round starts a new hyperfine for each tool, and the tools take turns
//   going first.
// - hyperfine restores the corpus before each run and, after it, flushes
//   writes and pauses as long as the run took (up to `COOLDOWN_CAP_SEC`), so
//   one run's writes and heat do not slow the next.
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { availableParallelism, cpus, release, type } from "node:os";
import { join } from "node:path";
import {
  COOLDOWN_CAP_SEC,
  GOOGLE_JAVA_FORMAT,
  ROUND_BUDGET_SEC,
  ROUNDS,
  SCENARIOS,
  TOOLS,
  WORK,
  corpusDir,
} from "./config.mjs";
import { merge, render } from "./report.mjs";
import { restore, restoreCommand } from "./setup.mjs";

const HYPERFINE_DIR = join(WORK, "hyperfine");

// hyperfine splits a command into arguments as a POSIX shell would.
const shellWord = (arg) =>
  /^[\w./:=@%+,-]+$/.test(arg) ? arg : `'${arg.replaceAll("'", "'\\''")}'`;
const commandLine = (argv) => argv.map(shellWord).join(" ");

const pauseAfter = (seconds) => [
  "sh",
  "-c",
  `sync; sleep ${Math.min(seconds, COOLDOWN_CAP_SEC).toFixed(2)}`,
];

// Runs `argv` `runs` times under hyperfine, which writes the measurements to `json`.
function hyperfine(label, { argv, runs, pause }, json, { cwd, prepare, input }) {
  const started = performance.now();
  process.stdout.write(label);
  const args = [
    "--shell=none",
    "--style=none",
    "--ignore-failure",
    `--runs=${runs}`,
    `--export-json=${json}`,
  ];
  if (prepare) args.push(`--prepare=${commandLine(prepare)}`);
  if (input) args.push(`--input=${input}`);
  if (pause) args.push(`--conclude=${commandLine(pauseAfter(pause))}`);
  const result = spawnSync("hyperfine", [...args, commandLine(argv)], {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "ignore", "pipe"],
  });
  console.log(` in ${((performance.now() - started) / 1000).toFixed(1)} s`);
  // Printed after the line above, which hyperfine's warnings would otherwise split.
  process.stderr.write(result.stderr ?? "");
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`hyperfine exited with ${result.status}`);
}

const measurementsOf = (json) => JSON.parse(readFileSync(json, "utf8")).results[0].measurements;

function median(values) {
  const sorted = values.toSorted((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

// The sample standard deviation, which hyperfine also reports.
function deviation(values) {
  if (values.length < 2) return null;
  const mean = values.reduce((sum, v) => sum + v, 0) / values.length;
  const squares = values.reduce((sum, v) => sum + (v - mean) ** 2, 0);
  return Math.sqrt(squares / (values.length - 1));
}

function summarize(jsons) {
  const measurements = jsons.flatMap(measurementsOf);
  const wall = measurements.map((m) => m.time_wall_clock.value);
  return {
    runs: measurements.length,
    failures: measurements.filter((m) => m.exit_code !== 0).length,
    wall: { median: median(wall), stddev: deviation(wall) },
    rss: median(measurements.map((m) => m.memory_peak_resident.value)),
  };
}

// One run of each tool, after which it pauses as a measured run does.
function warmUp(s, commands, options) {
  for (const c of commands) {
    const json = join(HYPERFINE_DIR, `${s.name}.${c.id}.warm-up.json`);
    hyperfine(`  ${s.name}, ${c.id}: warm-up`, { ...c, runs: 1 }, json, options);
    const [m] = measurementsOf(json);
    if (m.exit_code !== 0) {
      console.warn(`  ${c.id} exited with ${m.exit_code}; refresh excludes/${s.name}.txt?`);
    }
    const seconds = m.time_wall_clock.value;
    const [command, ...args] = pauseAfter(seconds);
    execFileSync(command, args);
    c.runs = Math.min(10, Math.max(1, Math.floor(ROUND_BUDGET_SEC / seconds)));
    c.pause = seconds;
    c.jsons = c.runs === 1 ? [json] : [];
  }
}

function measure(s, commands, options) {
  for (let round = 0; round < ROUNDS; round++) {
    for (let turn = 0; turn < commands.length; turn++) {
      const c = commands[(round + turn) % commands.length];
      if (c.jsons.length > round) continue;
      const json = join(HYPERFINE_DIR, `${s.name}.${c.id}.${round}.json`);
      const label = `  ${s.name}, ${c.id}: round ${round + 1} of ${ROUNDS}, ${c.runs} runs`;
      hyperfine(label, c, json, options);
      c.jsons.push(json);
    }
  }
  return Object.fromEntries(commands.map((c) => [c.id, summarize(c.jsons)]));
}

function benchScenario(s) {
  console.log(`${s.name}: ${s.title}`);
  const cwd = join(corpusDir(s), "run");
  // A `stdin` scenario reads its file from `pristine/` and writes nothing, so
  // `run/` is restored once, to be where the file lives as in an editor.
  restore(s);
  const source = s.stdin ? join(corpusDir(s), "pristine", s.files[0]) : null;
  const options = source ? { cwd, input: source } : { cwd, prepare: restoreCommand(s) };
  const commands = Object.entries(TOOLS).map(([id, tool]) => ({
    id,
    argv: source ? tool.stdin(s, s.files[0]) : tool.write(s),
  }));
  warmUp(s, commands, options);
  const results = measure(s, commands, options);
  const files = readdirSync(join(corpusDir(s), "pristine"), {
    recursive: true,
    withFileTypes: true,
  }).filter((entry) => entry.isFile()).length;
  return { name: s.name, repo: s.repo, sha: s.sha, files, results };
}

// Node.js reports no model on Arm Linux, where lscpu has it.
function cpuName() {
  const model = cpus()[0]?.model.trim() ?? "unknown";
  if (process.platform !== "linux" || model !== "unknown") return model;
  const lscpu = execFileSync("lscpu", { encoding: "utf8" });
  return /^Model name:\s*(.+)$/m.exec(lscpu)?.[1] ?? model;
}

function versions() {
  const robusta = execFileSync("robusta", ["--version"], { encoding: "utf8" });
  // `java -version` prints to stderr.
  const java = spawnSync("java", ["-version"], { encoding: "utf8" }).stderr;
  return {
    "google-java-format": GOOGLE_JAVA_FORMAT.version,
    robusta: robusta.replace(/^Version:\s*/, "").trim(),
    java: /version "([^"]+)"/.exec(java)?.[1] ?? "unknown",
  };
}

function main() {
  const names = process.argv.slice(2);
  const unknown = names.filter((name) => !SCENARIOS.some((s) => s.name === name));
  if (unknown.length) throw new Error(`Unknown scenario: ${unknown.join(", ")}`);
  mkdirSync(HYPERFINE_DIR, { recursive: true });

  const now = new Date().toISOString();
  const meta = {
    date: `${now.slice(0, 10)} ${now.slice(11, 16)} UTC`,
    os: `${type()} ${release()}`,
    cpu: `${cpuName()}, ${availableParallelism()} threads`,
    node: process.version,
    rounds: ROUNDS,
    versions: versions(),
  };
  const selected = SCENARIOS.filter((s) => !names.length || names.includes(s.name));
  const results = { meta, scenarios: selected.map(benchScenario) };
  writeFileSync(join(WORK, "results.json"), `${JSON.stringify(results, null, 2)}\n`);
  console.log(`\n${render(merge([results]))}`);
}

main();
