# AGENTS.md

Guidance for AI coding agents working in this repository.

## Project Overview

Times Robusta and google-java-format formatting Java files from real repositories, and records their peak memory,
with hyperfine 2, and google-java-format in a warm JVM too.

## Commands

```bash
pnpm run bench                      # setup.mjs, then bench.mjs: every scenario
pnpm run update-readme              # the same, then report.mjs --write: the results into README.md

node bench.mjs library              # only the scenarios named, once set up
node setup.mjs --refresh-excludes   # after changing a scenario's sha
```

## Architecture

The scripts are ESM (`.mjs`) with no dependencies and no tests; `vp check` lints and formats them.

- `config.mjs`: the scenarios (repository, pinned sha, files), each tool's release with its sha256s, the forms it runs in
  and its arguments, Robusta's configuration, the run budget, and the paths under `$BENCH_WORK_DIR`
- `setup.mjs`: writes Robusta's configuration, downloads the tools and checks their sha256s,
  fetches each scenario's commit, and copies its files to `corpus/<scenario>/pristine/` with a list of them in `files.txt`
- `bench.mjs`: times each form of each tool on each scenario, copying `pristine/` to `run/` before every run,
  and writes `results.json`
- `WarmJvm.java`: runs a tool's `ToolProvider` pass after pass in one JVM, and prints each pass's time for `bench.mjs`
- `report.mjs`: renders one or more `results.json` files as Markdown,
  and with `--write` puts it in README.md between the `BENCHMARK_RESULTS` markers
- `excludes/<scenario>.txt`: the files a tool fails to format, written by `--refresh-excludes`

Everything generated goes to `$BENCH_WORK_DIR`, by default `bench-formatter` in the system's temporary directory.
It is outside any git repository, so no ignore file hides a corpus file from a tool.

### Keeping the comparison fair

- A tool runs in its fastest published form: the native executable of its release, or its jar where there is none for the machine
- A tool that runs on the JVM is also timed in a warm one: its own command-line entry point, with the same arguments,
  so that it reads and writes the files and starts its threads in the timed part
- A warm JVM's passes count only after `WARM_UP_PASSES` and `WARM_UP_SEC`;
  each JVM's warm-up passes stay in `measurements/` under `$BENCH_WORK_DIR` and in CI's artifacts, to check that it has settled
- A speedup compares Robusta's whole process with the other tool's best time, warm JVM included,
  never with a cold JVM or a form in which a run failed
- A corpus holds only Java files, so no configuration comes with them from their repository
- Robusta reads its configuration, `bench.robusta.json` in `$BENCH_WORK_DIR`, only through `--config`;
  with that flag, a `robusta.yaml` among the files would not apply
- Robusta's configuration turns on Javadoc formatting, which google-java-format always does
- google-java-format takes files, not directories, so it reads `files.txt` as an `@` argument file;
  Robusta formats `.` and selects the same files
- `--refresh-excludes` formats each file in place with each tool's process, as the benchmark does, a `stdin` scenario's file included

### Adding a scenario

1. Add it to `SCENARIOS` in `config.mjs`, with the fields described above it
2. Run `node setup.mjs --refresh-excludes <name>`, and commit `excludes/<name>.txt`

## External Tool Requirements

- Node.js 22.18 or later: before it, `import.meta.main` is missing, and `setup.mjs` and `report.mjs` do nothing
- hyperfine 2: `brew install hyperfine`, or a release from https://github.com/sharkdp/hyperfine
- `rsync`
- `java`: JDK 21 or later on `PATH`, for google-java-format

## CI

- `ci.yml`: on pull requests, and on pushes to main through `main.yml`, runs one job per scenario in `SCENARIOS`,
  then merges their results into the run's summary
- `main.yml`: on pushes to main, calls `ci.yml`; when the push changes `config.mjs`, or on a manual run,
  writes the results into README.md and opens a pull request that a maintainer merges
