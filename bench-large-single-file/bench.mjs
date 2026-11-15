#!/usr/bin/env node

import {
  FORMATTER_NAMES,
  createFormatters,
  printHeader,
  printVersions,
  runHyperfine,
  setupCwd,
} from "../shared/utils.mjs";

const WARMUP_RUNS = 2;
const BENCHMARK_RUNS = 5;

async function main() {
  setupCwd(import.meta.url);

  const dataFile = "./data/JavacParser.java";
  const prepareCmd = `cp ${dataFile}.bak ${dataFile}`;
  const formatters = createFormatters("..", ".");

  printHeader("Benchmarking Large Single File");

  console.log("");
  console.log("Target: javac JavacParser.java (~225KB)");
  console.log(`- ${WARMUP_RUNS} warmup runs, ${BENCHMARK_RUNS} benchmark runs`);
  console.log("- Copy original before each run");
  printVersions("..");
  console.log("");

  await runHyperfine([
    "--ignore-failure",
    `--warmup=${WARMUP_RUNS}`,
    `--runs=${BENCHMARK_RUNS}`,
    `--prepare=${prepareCmd}`,
    ...FORMATTER_NAMES.map((name) => `--command-name=${name}`),
    ...FORMATTER_NAMES.map((name) => formatters[name](dataFile)),
  ]);

  console.log("");
  console.log("Large single file benchmark complete!");
}

main().catch((error) => {
  console.error("Large single file benchmark failed:", error.message);
  process.exit(1);
});
