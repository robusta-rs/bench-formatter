// Times the tools on each scenario `setup.mjs` prepared, prints the report, and
// writes the measurements to `WORK/results.json`.
//
//   node bench.mjs [scenario...]
//
// For each scenario and each form of a tool:
//
// - A warm-up run fills caches, and its time sets how many runs fit in a
//   round. When only one fits, the warm-up run counts as the first round.
// - Every round starts a new hyperfine for each form, and the forms take turns
//   going first.
// - hyperfine restores the corpus before each run and, after it, flushes
//   writes and pauses as long as the run took (up to `COOLDOWN_CAP_SEC`), so
//   one run's writes and heat do not slow the next.
// - A warm JVM has `warmJvm` in hyperfine's place. Every round starts a new
//   JVM and warms it up first (`WARM_UP_PASSES`, `WARM_UP_SEC`).
// - A form's first failed run is its last on the scenario. Its results are then
//   the error, without a time.
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { mkdirSync, readFileSync, readdirSync, realpathSync, writeFileSync } from "node:fs";
import { availableParallelism, cpus, release, type } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import {
  COOLDOWN_CAP_SEC,
  ROUND_BUDGET_SEC,
  ROUNDS,
  SCENARIOS,
  TOOLS,
  WARM_UP_PASSES,
  WARM_UP_SEC,
  WORK,
  corpusDir,
} from "./config.mjs";
import { merge, render } from "./report.mjs";
import { restore, restoreCommand } from "./setup.mjs";

const MEASUREMENTS_DIR = join(WORK, "measurements");

// hyperfine splits a command into arguments as a POSIX shell would.
const shellWord = (arg) =>
  /^[\w./:=@%+,-]+$/.test(arg) ? arg : `'${arg.replaceAll("'", "'\\''")}'`;
const commandLine = (argv) => argv.map(shellWord).join(" ");

const pauseAfter = (seconds) => [
  "sh",
  "-c",
  `sync; sleep ${Math.min(seconds, COOLDOWN_CAP_SEC).toFixed(2)}`,
];
const execute = ([command, ...args]) => execFileSync(command, args);

// How many runs of `seconds` fit in a round, between 1 and 10.
const runsPerRound = (seconds) => Math.min(10, Math.max(1, Math.floor(ROUND_BUDGET_SEC / seconds)));

// Runs `argv` `runs` times under hyperfine, which writes the measurements to
// `json`. Returns the error when a run failed.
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
  if (measurementsOf(json).every((m) => m.exit_code === 0)) return undefined;
  // hyperfine keeps no output, so one more run shows why it failed.
  if (prepare) execute(prepare);
  const [command, ...rest] = argv;
  const { stderr } = spawnSync(command, rest, {
    cwd,
    encoding: "utf8",
    input: input && readFileSync(input),
    stdio: ["pipe", "ignore", "pipe"],
  });
  return firstError(stderr, cwd);
}

// The first line a failed tool printed to stderr, with paths relative to the corpus.
function firstError(stderr, cwd) {
  const line = stderr.split("\n").find((text) => text.trim());
  return (line ?? "no error message").trim().replaceAll(`${realpathSync(cwd)}/`, "");
}

// Runs `argv`, a `warm` form, in one JVM: first the warm-up passes, then as many
// as fit in a round, which it writes to `json` as hyperfine writes its runs.
// Only formatting is timed, not the restores and pauses. Ends at the first
// failed pass, and returns its error.
async function warmJvm(label, { argv: [command, ...args] }, json, { cwd, prepare, input }) {
  const started = performance.now();
  process.stdout.write(label);
  const jvm = spawn(command, args, { cwd, stdio: ["pipe", "pipe", "pipe"] });
  let stderr = "";
  jvm.stderr.setEncoding("utf8").on("data", (text) => (stderr += text));
  let failed = false;
  const lines = createInterface({ input: jvm.stdout })[Symbol.asyncIterator]();
  const pass = async () => {
    if (prepare) execute(prepare);
    jvm.stdin.write(`${input ?? "/dev/null"}\n`);
    const { value, done } = await lines.next();
    if (done) throw new Error(`The JVM exited during a pass:\n${stderr}`);
    const [exitCode, nanoseconds] = value.split(" ").map(Number);
    failed ||= exitCode !== 0;
    return { time_wall_clock: { value: nanoseconds / 1e9 }, exit_code: exitCode };
  };
  const seconds = (measurement) => measurement.time_wall_clock.value;

  const warmUp = [];
  const measurements = [];
  let spent = 0;
  while (!failed && (warmUp.length < WARM_UP_PASSES || spent < WARM_UP_SEC)) {
    warmUp.push(await pass());
    spent += seconds(warmUp.at(-1));
  }
  execute(pauseAfter(seconds(warmUp.at(-1))));
  const runs = runsPerRound(seconds(warmUp.at(-1)));
  while (!failed && measurements.length < runs) {
    measurements.push(await pass());
    execute(pauseAfter(seconds(measurements.at(-1))));
  }
  jvm.stdin.end();
  await once(jvm, "close");
  writeFileSync(json, JSON.stringify({ warmUp, results: [{ measurements }] }));
  const counts = `${measurements.length} runs after ${warmUp.length} to warm up`;
  console.log(`, ${counts}, in ${((performance.now() - started) / 1000).toFixed(1)} s`);
  return failed ? firstError(stderr, cwd) : undefined;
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

function summarize({ jsons, error }) {
  if (error) return { error };
  const measurements = jsons.flatMap(measurementsOf);
  const wall = measurements.map((m) => m.time_wall_clock.value);
  return {
    runs: measurements.length,
    wall: { median: median(wall), stddev: deviation(wall) },
    // A warm JVM's passes share one process, so they have no peak of their own.
    rss: measurements[0].memory_peak_resident
      ? median(measurements.map((m) => m.memory_peak_resident.value))
      : null,
  };
}

// One run of each form that starts a process, after which it pauses as a
// measured run does.
function warmUp(s, commands, options) {
  for (const c of commands.filter((c) => c.form !== "warm")) {
    const json = join(MEASUREMENTS_DIR, `${s.name}.${c.id}.warm-up.json`);
    c.error = hyperfine(`  ${s.name}, ${c.id}: warm-up`, { ...c, runs: 1 }, json, options);
    if (c.error) {
      console.warn(`  ${c.id} failed: ${c.error}`);
      continue;
    }
    const seconds = measurementsOf(json)[0].time_wall_clock.value;
    execute(pauseAfter(seconds));
    c.runs = runsPerRound(seconds);
    c.pause = seconds;
    c.jsons = c.runs === 1 ? [json] : [];
  }
}

// The results by tool, then by form.
async function measure(s, commands, options) {
  for (let round = 0; round < ROUNDS; round++) {
    for (let turn = 0; turn < commands.length; turn++) {
      const c = commands[(round + turn) % commands.length];
      if (c.error || c.jsons.length > round) continue;
      const json = join(MEASUREMENTS_DIR, `${s.name}.${c.id}.${round}.json`);
      const label = `  ${s.name}, ${c.id}: round ${round + 1} of ${ROUNDS}`;
      c.error =
        c.form === "warm"
          ? await warmJvm(label, c, json, options)
          : hyperfine(`${label}, ${c.runs} runs`, c, json, options);
      if (c.error) console.warn(`  ${c.id} failed: ${c.error}`);
      c.jsons.push(json);
    }
  }
  const results = {};
  for (const c of commands) (results[c.tool] ??= {})[c.form] = summarize(c);
  return results;
}

async function benchScenario(s) {
  console.log(`${s.name}: ${s.title}`);
  const cwd = join(corpusDir(s), "run");
  // A `stdin` scenario reads its file from `pristine/` and writes nothing, so
  // `run/` is restored once, to be where the file lives as in an editor.
  restore(s);
  const source = s.stdin ? join(corpusDir(s), "pristine", s.files[0]) : null;
  const options = source ? { cwd, input: source } : { cwd, prepare: restoreCommand(s) };
  const commands = Object.entries(TOOLS).flatMap(([id, tool]) =>
    Object.entries(tool.forms).map(([form, command]) => ({
      id: `${id}.${form}`,
      tool: id,
      form,
      argv: [...command, ...(source ? tool.stdin(s, s.files[0]) : tool.write(s))],
      jsons: [],
    })),
  );
  warmUp(s, commands, options);
  const results = await measure(s, commands, options);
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
  // `java -version` prints to stderr.
  const java = spawnSync("java", ["-version"], { encoding: "utf8" }).stderr;
  return {
    ...Object.fromEntries(Object.entries(TOOLS).map(([id, tool]) => [id, tool.version])),
    java: /version "([^"]+)"/.exec(java)?.[1] ?? "unknown",
  };
}

async function main() {
  const names = process.argv.slice(2);
  const unknown = names.filter((name) => !SCENARIOS.some((s) => s.name === name));
  if (unknown.length) throw new Error(`Unknown scenario: ${unknown.join(", ")}`);
  mkdirSync(MEASUREMENTS_DIR, { recursive: true });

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
  const scenarios = [];
  for (const s of selected) scenarios.push(await benchScenario(s));
  const results = { meta, scenarios };
  writeFileSync(join(WORK, "results.json"), `${JSON.stringify(results, null, 2)}\n`);
  console.log(`\n${render(merge([results]))}`);
}

await main();
