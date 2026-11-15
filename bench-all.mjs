#!/usr/bin/env node

import { execSync, spawn } from "child_process";
import { existsSync } from "fs";
import { dirname } from "path";
import { fileURLToPath } from "url";

const root = dirname(fileURLToPath(import.meta.url));
const scenarios = ["bench-large-single-file", "bench-repository"];

function runScenario(scenario) {
  return new Promise((resolve, reject) => {
    const bench = spawn("node", [`${root}/${scenario}/bench.mjs`], { stdio: "inherit" });
    bench.on("close", (code) => {
      if (code === 0) {
        resolve();
      } else {
        reject(new Error(`${scenario} exited with code ${code}`));
      }
    });
  });
}

async function main() {
  process.chdir(root);
  if (
    !existsSync("tools/google-java-format.jar") ||
    !existsSync("bench-large-single-file/data/JavacParser.java") ||
    !existsSync("bench-repository/data")
  ) {
    console.log("Running setup...");
    execSync("./init.sh", { stdio: "inherit" });
  }

  console.log("=========================================");
  console.log("Java Formatter Benchmark");
  console.log("=========================================");
  console.log("");
  console.log("Formatters: google-java-format, Robusta");

  let failed = false;
  for (const scenario of scenarios) {
    try {
      await runScenario(scenario);
    } catch (error) {
      console.error(`Error running ${scenario}: ${error.message}`);
      failed = true;
    }
    console.log("");
  }

  console.log("=========================================");
  console.log("All benchmarks complete!");
  console.log("=========================================");
  process.exitCode = failed ? 1 : 0;
}

main().catch((error) => {
  console.error("Error:", error);
  process.exit(1);
});
