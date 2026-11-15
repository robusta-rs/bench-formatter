# AGENTS.md

Guidance for AI coding agents working in this repository.

## Project Overview

Benchmarking suite that compares execution time and memory usage of Java formatters: google-java-format and Robusta. Uses the external tool hyperfine 2.0 or later, which reports execution time and peak memory.

## Commands

```bash
# Set up and run all benchmarks
node bench-all.mjs

# Explicit setup (downloads google-java-format and the test data)
./init.sh
# Run individual scenarios
node bench-large-single-file/bench.mjs   # javac JavacParser.java (~225KB single file)
node bench-repository/bench.mjs          # Guava repository (3,277 Java files)
```

## Architecture

The scripts are dependency-free ESM (`.mjs`), with no tests and no linter.

### Benchmark Scenarios

Each scenario lives in its own directory with the same structure:

```
bench-*/
├── bench.mjs       # Scenario-specific benchmark script
├── robusta.yaml    # Robusta config
└── data/           # Test data (gitignored, fetched by init.sh)
```

A scenario's `bench.mjs` moves into its directory with `setupCwd()` from `shared/utils.mjs` and times the formatters there with hyperfine.

### shared/utils.mjs

- `createFormatters(projectRoot, configDir)`: command builders for each formatter. `projectRoot` holds `tools/`, `configDir` holds `robusta.yaml`.
- `printVersions(projectRoot)`: prints the version of each formatter being run.
- `runHyperfine(args)`: runs hyperfine and returns a Promise.

### Adding a New Scenario

1. Create a `bench-<name>/` directory with `bench.mjs` and `robusta.yaml`
2. Build the commands with `createFormatters()` and time them with `runHyperfine()`
3. List the directory in `scenarios` in `bench-all.mjs`
4. Fetch its test data in `init.sh`

## External Tool Requirements

- **robusta**: a release build on `PATH`
- **java**: JDK 21 or later on `PATH`, for google-java-format
- **hyperfine**: 2.0 or later, from https://github.com/sharkdp/hyperfine
