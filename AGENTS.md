# AGENTS.md

Guidance for AI coding agents working in this repository.

## Project Overview

Times Robusta, google-java-format, palantir-java-format, open-java-format, Prince of Space and Netflix's jfmt
formatting Java files from real repositories, and records their peak memory, with hyperfine 2.
Every tool but Robusta is timed in a warm JVM too.

## Commands

```bash
pnpm run bench                      # setup.mjs, then bench.mjs: every scenario
pnpm run update-readme              # the same, then report.mjs --write: the results into README.md

node bench.mjs library              # only the scenarios named, once set up
node setup.mjs --refresh-excludes   # after changing a scenario's sha
node setup.mjs --refresh-checksums  # after changing a tool's version
```

## Architecture

The scripts are ESM (`.mjs`) with no dependencies and no tests; `vp check` lints and formats them.

- `config.mjs`: the scenarios (repository, pinned sha, files), each tool's version and release files, the forms it runs in
  and its arguments, Robusta's configuration, the run budget, and the paths under `$BENCH_WORK_DIR`
- `setup.mjs`: writes Robusta's configuration, downloads the tools and checks their sha256s,
  fetches each scenario's commit, and copies its files to `corpus/<scenario>/pristine/` with a list of them in `files.txt`
- `bench.mjs`: times each form of each tool on each scenario, copying `pristine/` to `run/` before every run,
  and writes `results.json`
- `WarmJvm.java`: runs a tool's command line pass after pass in one JVM, and prints each pass's time for `bench.mjs`
- `report.mjs`: renders one or more `results.json` files as Markdown,
  and with `--write` puts it in README.md between the `BENCHMARK_RESULTS` markers
- `excludes/<scenario>.txt`: the files a tool fails to format by themselves, written by `--refresh-excludes`
- `checksums.json`: the sha256 of every tool's release files for every platform, written by `--refresh-checksums`.
  The command fails if a file pinned there has changed

Everything generated goes to `$BENCH_WORK_DIR`, by default `bench-formatter` in the system's temporary directory.
It is outside any git repository, so no ignore file hides a corpus file from a tool.

### Keeping the comparison fair

- A tool runs in its fastest published form: the native executable of its release, or its jar where there is none for the machine
- A tool runs in its own default style: `--palantir` for palantir-java-format, whose command line has Google's by default
- A tool that runs on the JVM is also timed in a warm one: its own command-line entry point, with the same arguments,
  so that it reads and writes the files and starts its threads in the timed part
- A warm JVM's passes count only after `WARM_UP_PASSES` and `WARM_UP_SEC`;
  each JVM's warm-up passes stay in `measurements/` under `$BENCH_WORK_DIR` and in CI's artifacts, to check that it has settled
- A speedup compares Robusta's whole process with the other tool's best time, warm JVM included,
  never with a cold JVM
- A tool that fails a scenario stays in its table as failed, with its error in a note and no time.
  It stops there at its first failed run
- A corpus holds only Java files, so no configuration comes with them from their repository
- Robusta reads its configuration, `bench.robusta.json` in `$BENCH_WORK_DIR`, only through `--config`;
  with that flag, a `robusta.yaml` among the files would not apply
- Robusta's configuration turns on Javadoc formatting, which google-java-format and jfmt do by default
- google-java-format and its two forks take files, not directories, so they read `files.txt` as an `@` argument file;
  the other tools take a directory and select the same files
- jfmt enters all files of a run into one javac, so it cannot format Guava whole: classes stand there twice, and libraries are missing.
  Given one module without its libraries, it skips resolving imports and formats
- `--refresh-excludes` formats each file by itself from stdin, where jfmt resolves no imports, so it finds the files a tool cannot lay out.
  A scenario that names its `files` keeps them all
- README.md says what each tool does to Javadoc and imports, and what else it rewrites. Check it by running a tool after raising its version

### Adding a scenario

1. Add it to `SCENARIOS` in `config.mjs`, with the fields described above it
2. Run `node setup.mjs --refresh-excludes <name>`, and commit `excludes/<name>.txt` if there is one

## External Tool Requirements

- Node.js 22.18 or later: before it, `import.meta.main` is missing, and `setup.mjs` and `report.mjs` do nothing
- hyperfine 2: `brew install hyperfine`, or a release from https://github.com/sharkdp/hyperfine
- `rsync`
- `java`: JDK 25 on `PATH`. jfmt needs 25 or later, and palantir-java-format's library does not run on 27

## CI

- `ci.yml`: on pull requests, and on pushes to main through `main.yml`, runs `vp check`, checks `checksums.json`,
  and runs one job per scenario in `SCENARIOS`, then merges their results into the run's summary
- `refresh-checksums.yml`: when Renovate raises a tool's version, commits its checksums to Renovate's branch.
  Renovate finds the versions by the `renovate:` comments in `config.mjs`, but cannot look up checksums on Maven Central
- `main.yml`: on pushes to main, calls `ci.yml`; when the push changes `config.mjs`, or on a manual run,
  writes the results into README.md and opens a pull request that a maintainer merges
