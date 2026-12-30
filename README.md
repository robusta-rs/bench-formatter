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
- The first run of a tool's process is a warm-up, timed to decide how many runs, up to 10, fit in a round's budget;
  if the budget holds only one, the warm-up counts as its first round
- The tools never run side by side, and the order they take turns in changes with each round
- Between runs, `sync` and then an idle wait as long as the last run (20 s at most)
  let disk writes settle and the processor cool down
- A warm JVM starts anew in each round. Its first passes are left out: at least 10, and at least 20 seconds of formatting.
  Then as many passes count as fit in the round's budget, again up to 10, each with the same restore before it and wait after it
- On CI, every scenario has a runner of its own, so compare the tools within a scenario, not one scenario with another

**Tools**

- Each tool runs as the native executable of its release, in a new process for each run, as on the command line
- google-java-format also runs in a warm JVM, as in a Gradle daemon or an IDE:
  its release jar's command line ([`ToolProvider`](https://docs.oracle.com/en/java/javase/25/docs/api/java.base/java/util/spi/ToolProvider.html))
  is called again and again in one process of the `java` found on `PATH`, with the same arguments on the same files.
  A pass reads and writes the files as a process does, but does not include starting the JVM or warming it up
- Where a release has no native executable for the machine, its jar starts a new, cold JVM for each run instead
- Robusta is timed only as a process, so its times always include starting it
- Both format Javadoc and sort imports; google-java-format also removes unused imports and applies its other default cleanups
- Robusta reads only the configuration passed with `--config`, so no `robusta.yaml` near the files applies;
  google-java-format has no configuration
- The outputs differ, and are not compared

**Numbers**

- [hyperfine](https://github.com/sharkdp/hyperfine) 2 measures each process's wall time and peak resident memory (RSS);
  [`WarmJvm.java`](./WarmJvm.java) measures the wall time of each pass in a warm JVM, which has no peak memory of its own
- A time is the median of every run over all rounds, with the runs' standard deviation
- "Robusta speedup" compares Robusta with the other tool's best time, warm JVM included, and stands in that time's row.
  It is never taken from a cold JVM, nor from a form in which a run failed

## Results

<!-- BENCHMARK_RESULTS_START -->

- **Run**: 2026-12-21 11:14 UTC, 2 rounds
- **Machine**: Neoverse-N2, 2 threads · Linux 7.0.0-1020-azure · Node.js v26.15.1
- **Versions**: google-java-format 2.0.0 · Robusta 0.2.0 · Java 25.0.5.1
- **Times**: the median wall time of all runs, then the standard deviation as a share of it. ⚠️: at least one run failed

### Scenarios

| Scenario   | Situation                                                                                                                                                                                                                                                | Java files |
| ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------: |
| large-file | Editor save: one large file (javac's JavacParser.java, 220 KB). Read from stdin and printed to stdout, the way an editor plugin calls a formatter<br>[openjdk/jdk@6c48f4e](https://github.com/openjdk/jdk/tree/6c48f4ed707bf0b15f9b6098de30db8aae6fa40f) |          1 |
| library    | Library: Guava. Every Java file of a large, Javadoc-heavy codebase<br>[google/guava@309d377](https://github.com/google/guava/tree/309d377f8178f54af3e2cf893c3c4d2014e537c5)                                                                              |      3,277 |

### Time and peak memory (RSS)

| Scenario   |        google-java-format |             Robusta | Robusta speedup |
| ---------- | ------------------------: | ------------------: | --------------: |
| large-file |      1.63 s ±4%<br>197 MB | 11 ms ±15%<br>24 MB |          151.5x |
| library    | 42.74 s ±0.3%<br>1,202 MB | 1.26 s ±3%<br>58 MB |           34.1x |

<!-- BENCHMARK_RESULTS_END -->

## Run

Requires Node.js 22.18 or later, [hyperfine](https://github.com/sharkdp/hyperfine) 2, `rsync`, and a JDK 21 or later.

```bash
pnpm run bench                      # setup.mjs, then bench.mjs: times every scenario
pnpm run update-readme              # the same, then report.mjs --write: puts the results above

node setup.mjs [scenario...]        # the tools, repositories and corpora, into $BENCH_WORK_DIR
node bench.mjs [scenario...]        # the scenarios named, or all of them
node report.mjs [results.json...]   # one report from several runs, such as one per scenario
node setup.mjs --refresh-excludes   # after changing a scenario's commit
```

`$BENCH_WORK_DIR` is `bench-formatter` in the system's temporary directory unless set.
