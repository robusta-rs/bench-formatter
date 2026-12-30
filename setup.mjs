// Gets `WORK` ready for `bench.mjs`. Safe to run again: finished steps are skipped.
//
//   node setup.mjs [scenario...]
//   node setup.mjs --refresh-excludes [scenario...]
//
// `--refresh-excludes` rewrites `excludes/<scenario>.txt` with the files a
// compared tool cannot format. Run it after changing a scenario's `sha`. A
// scenario that names its `files` excludes none.
import { execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import {
  closeSync,
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  openSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { availableParallelism } from "node:os";
import { dirname, join } from "node:path";
import {
  CONFIGS,
  MAX_FILE_BYTES,
  PLATFORM,
  ROOT,
  SCENARIOS,
  TOOLS,
  WORK,
  configFile,
  corpusDir,
  fileList,
} from "./config.mjs";

const git = (cwd, ...args) =>
  execFileSync("git", args, { cwd, encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });

function writeConfigs() {
  mkdirSync(WORK, { recursive: true });
  for (const [tool, config] of Object.entries(CONFIGS)) {
    writeFileSync(configFile(tool), `${JSON.stringify(config, null, 2)}\n`);
  }
}

// Saves the file at `url` to `path`, once its sha256 is the one pinned.
async function download({ url, sha256, path, mode = 0o644 }) {
  if (existsSync(path)) return;
  console.log(`Downloading ${url}`);
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  const actual = createHash("sha256").update(bytes).digest("hex");
  if (actual !== sha256) throw new Error(`${url}: expected sha256 ${sha256}, got ${actual}`);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, bytes, { mode });
}

async function downloadTools() {
  for (const { name, downloads, forms } of Object.values(TOOLS)) {
    if (!Object.keys(forms).length) throw new Error(`${name} has no executable for ${PLATFORM}`);
    // One is undefined where a tool has no native executable for this machine.
    for (const file of downloads.filter(Boolean)) await download(file);
  }
}

// A shallow checkout of the scenario's commit. A scenario with `files` checks
// out only those, into a directory of its own.
function checkout(s) {
  const slug = s.repo.replace("/", "-");
  const dir = join(WORK, "repos", `${slug}-${s.sha.slice(0, 10)}${s.files ? `-${s.name}` : ""}`);
  const finished = join(dir, ".complete");
  if (existsSync(finished)) return dir;
  console.log(`Fetching ${s.repo} at ${s.sha}`);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  git(dir, "init", "--quiet");
  if (s.files) git(dir, "sparse-checkout", "set", "--no-cone", ...s.files.map((f) => `/${f}`));
  const partial = s.files ? ["--filter=blob:none"] : [];
  git(dir, "fetch", "--quiet", "--depth=1", ...partial, `https://github.com/${s.repo}.git`, s.sha);
  git(dir, "checkout", "--quiet", "FETCH_HEAD");
  writeFileSync(finished, "");
  return dir;
}

const excludesFile = (s) => join(ROOT, "excludes", `${s.name}.txt`);

// The paths in `excludes/<scenario>.txt`, each before an optional ` # comment`.
function readExcludes(s) {
  if (!existsSync(excludesFile(s))) return new Set();
  const paths = readFileSync(excludesFile(s), "utf8")
    .split("\n")
    .map((line) => line.split(/\s#/)[0].trim());
  return new Set(paths.filter((path) => path !== ""));
}

// The scenario's `files`, or the repository's tracked Java files: regular
// files only, since a symbolic link leads outside the corpus or to a file
// already in it.
function corpusFiles(s, repo, excludes) {
  if (s.files) return s.files;
  return git(repo, "ls-files", "-z", "--", s.dir ? `${s.dir}/*.java` : "*.java")
    .split("\0")
    .filter((path) => {
      if (path === "" || excludes.has(path)) return false;
      const stat = lstatSync(join(repo, path), { throwIfNoEntry: false });
      return stat !== undefined && stat.isFile() && stat.size <= MAX_FILE_BYTES;
    });
}

// Copies the corpus to `pristine/`, which `restore` copies to `run/` before
// each run, and lists it for the tools that take files. Kept while the commit
// and the files stay the same.
function prepareCorpus(s, repo, excludes = readExcludes(s)) {
  const files = corpusFiles(s, repo, excludes);
  const dir = corpusDir(s);
  const key = createHash("sha256")
    .update([s.sha, ...files].join("\n"))
    .digest("hex");
  const keyFile = join(dir, "key");
  if (existsSync(keyFile) && readFileSync(keyFile, "utf8") === key) return files;
  console.log(`Copying ${files.length} files into the ${s.name} corpus`);
  rmSync(dir, { recursive: true, force: true });
  for (const path of files) {
    const target = join(dir, "pristine", path);
    mkdirSync(dirname(target), { recursive: true });
    copyFileSync(join(repo, path), target);
  }
  writeFileSync(fileList(s), `${files.join("\n")}\n`);
  writeFileSync(keyFile, key);
  return files;
}

// Makes `run/` an exact copy of `pristine/`.
export const restoreCommand = (s) => {
  const dir = corpusDir(s);
  return ["rsync", "--archive", "--delete", `${dir}/pristine/`, `${dir}/run/`];
};
export function restore(s) {
  const [command, ...args] = restoreCommand(s);
  execFileSync(command, args);
}

// Formats each file by itself from stdin with each tool's process, and excludes
// the files a tool exits with an error on.
async function refreshExcludes(s, repo) {
  const files = prepareCorpus(s, repo, new Set());
  const cwd = join(corpusDir(s), "pristine");
  const failures = new Map();
  const queue = [...files];
  // A tool that cannot start fails the refresh rather than excluding every file.
  const exitCode = ([command, ...args], path) =>
    new Promise((resolve, reject) => {
      const input = openSync(join(cwd, path));
      spawn(command, args, { cwd, stdio: [input, "ignore", "ignore"] })
        .on("error", reject)
        .on("close", resolve);
      closeSync(input);
    });
  const work = async () => {
    for (let path = queue.shift(); path !== undefined; path = queue.shift()) {
      for (const [id, tool] of Object.entries(TOOLS)) {
        const [command] = Object.values(tool.forms);
        if ((await exitCode([...command, ...tool.stdin(s, path)], path)) !== 0) {
          failures.set(path, [...(failures.get(path) ?? []), id]);
        }
      }
    }
  };
  await Promise.all(Array.from({ length: availableParallelism() }, work));
  const lines = [...failures].map(([path, tools]) => `${path}  # ${tools.join(", ")}\n`).sort();
  mkdirSync(dirname(excludesFile(s)), { recursive: true });
  writeFileSync(excludesFile(s), lines.join(""));
  console.log(`${s.name}: excluded ${lines.length} of ${files.length} files`);
}

async function main() {
  const args = process.argv.slice(2);
  const refresh = args.includes("--refresh-excludes");
  const names = args.filter((arg) => !arg.startsWith("--"));
  const unknown = names.filter((name) => !SCENARIOS.some((s) => s.name === name));
  if (unknown.length) throw new Error(`Unknown scenario: ${unknown.join(", ")}`);

  writeConfigs();
  await downloadTools();
  for (const s of SCENARIOS.filter((s) => !names.length || names.includes(s.name))) {
    const repo = checkout(s);
    if (refresh && !s.files) await refreshExcludes(s, repo);
    prepareCorpus(s, repo);
  }
}

if (import.meta.main) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
