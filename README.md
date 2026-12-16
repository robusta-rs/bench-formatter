# Java Formatter Benchmark

How long [Robusta](https://github.com/robusta-rs/robusta) and
[google-java-format](https://github.com/google/google-java-format) take to format real Java code,
and how much memory they use doing it.

## Method

**Files**

- Every scenario takes its files from a public repository at a fixed commit, set in [`config.mjs`](./config.mjs)
- A scenario formats the files it names, or else every tracked `.java` file of at most 512 KiB,
  leaving out those either tool fails on ([`excludes/`](./excludes))

**Runs**

- Before every run, hyperfine copies the repository's files back over what the last run wrote,
  so each run formats the same input; a scenario read from stdin is piped to the tool instead
- The first run of each tool is a warm-up, timed to decide how many runs fit in a round's budget;
  if the budget holds only one, the warm-up counts as the tool's first round
- The tools never run side by side, and the order they take turns in changes with each round
- Between runs, `sync` and then an idle wait as long as the last run (20 s at most)
  let disk writes settle and the processor cool down
- On CI, every scenario has a runner of its own, so compare the tools within a scenario, not one scenario with another

**Tools**

- google-java-format runs from its release jar on the `java` found on `PATH`,
  so its times include starting the JVM, as on the command line
- Robusta runs as its release executable for the machine
- Both format Javadoc and sort imports; google-java-format also removes unused imports and applies its other default cleanups
- Robusta reads only the configuration passed with `--config`, so no `robusta.yaml` near the files applies;
  google-java-format has no configuration
- The outputs differ, and are not compared

**Numbers**

- [hyperfine](https://github.com/sharkdp/hyperfine) 2 measures wall time and peak resident memory (RSS)
- A time is the median of every run over all rounds, with the runs' standard deviation

## Results

<!-- BENCHMARK_RESULTS_START -->

No published run yet. [Run](#run) the benchmark to produce one.

<!-- BENCHMARK_RESULTS_END -->

## Run

Requires Node.js 22.18 or later, [hyperfine](https://github.com/sharkdp/hyperfine) 2, `rsync`, and a JDK 21 or later.

```bash
pnpm run bench                      # setup.mjs, then bench.mjs: times every scenario
pnpm run update-readme              # the same, then report.mjs --write: puts the results above

node setup.mjs [scenario...]        # both tools, repositories and corpora, into $BENCH_WORK_DIR
node bench.mjs [scenario...]        # the scenarios named, or all of them
node report.mjs [results.json...]   # one report from several runs, such as one per scenario
node setup.mjs --refresh-excludes   # after changing a scenario's commit
```

`$BENCH_WORK_DIR` is `bench-formatter` in the system's temporary directory unless set.
