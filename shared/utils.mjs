import { execSync, spawn, spawnSync } from "child_process";
import { dirname } from "path";
import { fileURLToPath } from "url";

export const FORMATTER_NAMES = ["google-java-format", "robusta"];

// Run from the scenario's directory, so its commands use short relative paths.
export function setupCwd(importMetaUrl) {
  process.chdir(dirname(fileURLToPath(importMetaUrl)));
}

// The google-java-format jar init.sh downloads.
function gjfJar(projectRoot) {
  return `${projectRoot}/tools/google-java-format.jar`;
}

// Command lines for each formatter, with `robusta` from PATH.
export function createFormatters(projectRoot, configDir) {
  return {
    // google-java-format takes files, not directories, so a repository passes
    // its file list as an `@` argument file.
    "google-java-format": (files) => `java -jar ${gjfJar(projectRoot)} --replace ${files}`,

    robusta: (files) => `robusta format --fix --config ${configDir}/robusta.yaml ${files}`,
  };
}

// Print the versions being compared, since `robusta` is whichever build is on PATH.
export function printVersions(projectRoot) {
  const robusta = execSync("robusta --version", { encoding: "utf8" });
  console.log(`- robusta: ${robusta.trim().replace(/^Version: /, "Version ")}`);
  const gjf = spawnSync("java", ["-jar", gjfJar(projectRoot), "--version"], { encoding: "utf8" });
  // google-java-format prints its version to stderr.
  console.log(`- ${(gjf.stdout || gjf.stderr).trim()}`);
}

export function printHeader(title) {
  console.log("");
  console.log("=========================================");
  console.log(title);
  console.log("=========================================");
}

// hyperfine 2 reports peak memory beside wall time.
export function runHyperfine(args) {
  return new Promise((resolve, reject) => {
    const hyperfine = spawn("hyperfine", args, { stdio: "inherit" });
    hyperfine.on("close", (code) => {
      if (code === 0) {
        resolve();
      } else {
        reject(new Error(`hyperfine exited with code ${code}`));
      }
    });
  });
}
