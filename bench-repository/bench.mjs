#!/usr/bin/env node

import { execSync } from "child_process";
import { writeFileSync } from "fs";

import {
  FORMATTER_NAMES,
  createFormatters,
  printHeader,
  printVersions,
  runHyperfine,
  setupCwd,
} from "../shared/utils.mjs";

const WARMUP_RUNS = 3;
const BENCHMARK_RUNS = 10;

async function main() {
  setupCwd(import.meta.url);

  const dataDir = "./data";
  const prepareCmd = `git -C ${dataDir} reset --hard --quiet`;
  const formatters = createFormatters("..", ".");

  // The tracked Java files: those robusta selects from the directory.
  const files = execSync(`git -C ${dataDir} ls-files -- '*.java'`, { encoding: "utf8" })
    .trim()
    .split("\n")
    .map((file) => `${dataDir}/${file}`);
  writeFileSync("files.txt", `${files.join("\n")}\n`);
  const targets = { "google-java-format": "@files.txt", robusta: dataDir };

  printHeader("Benchmarking Repository");

  console.log("");
  console.log(`Target: Guava repository (${files.length} Java files)`);
  console.log(`- ${WARMUP_RUNS} warmup runs, ${BENCHMARK_RUNS} benchmark runs`);
  console.log("- Git reset before each run");
  printVersions("..");
  console.log("");

  await runHyperfine([
    "--ignore-failure",
    `--warmup=${WARMUP_RUNS}`,
    `--runs=${BENCHMARK_RUNS}`,
    `--prepare=${prepareCmd}`,
    ...FORMATTER_NAMES.map((name) => `--command-name=${name}`),
    ...FORMATTER_NAMES.map((name) => formatters[name](targets[name])),
  ]);

  console.log("");
  console.log("Repository benchmark complete!");
}

main().catch((error) => {
  console.error("Repository benchmark failed:", error.message);
  process.exit(1);
});
