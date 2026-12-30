# Java Formatter Benchmark

How long [Robusta](https://github.com/robusta-rs/robusta) and five other Java formatters take to format real Java code,
and how much memory they use doing it. What sets the others' numbers apart:

- [google-java-format](https://github.com/google/google-java-format): parses with the JDK's own compiler, javac,
  as every tool here but Prince of Space and Robusta does
- [palantir-java-format](https://github.com/palantir/palantir-java-format): a fork of google-java-format for lines of 120 columns
- [open-java-format](https://github.com/openjavaformat/open-java-format): a fork of palantir-java-format
- [Prince of Space](https://github.com/space-format/prince-of-space): parses with JavaParser,
  and formats a file again until the result no longer changes
- [jfmt](https://github.com/Netflix/jfmt): Netflix's fork of google-java-format. It also formats a file until the result no longer changes,
  and has javac resolve the imports of all files together first

## Method

**Files**

- Every scenario takes its files from a public repository at a fixed commit, set in [`config.mjs`](./config.mjs)
- A scenario formats the files it names, or else every tracked `.java` file of at most 512 KiB
  in the repository or in one directory of it. Of the latter, a file that any of the tools cannot format by itself
  is left out for all of them ([`excludes/`](./excludes))

**Runs**

- Before every run, hyperfine copies the repository's files back over what the last run wrote,
  so each run formats the same input; a scenario read from stdin is piped to the tool instead
- The first run of a tool's process is a warm-up, timed to decide how many runs, up to 10, fit in a round's budget;
  if the budget holds only one, the warm-up counts as its first round
- The tools never run side by side, and the order they take turns in changes with each round
- Between runs, `sync` and then an idle wait as long as the last run (20 s at most)
  let disk writes settle and the processor cool down
- A warm JVM starts anew in each round. Its first passes are left out: at least 10, and at least 90 seconds of formatting.
  Then as many passes count as fit in the round's budget, again up to 10, each with the same restore before it and wait after it
- On CI, every scenario has a runner of its own, so compare the tools within a scenario, not one scenario with another

**Tools**

- Each tool runs as the native executable of its release, in a new process for each run, as on the command line.
  Prince of Space and jfmt publish none, and others none for some machines: there a jar starts a new, cold JVM for each run
- Every tool but Robusta also runs in a warm JVM, as in a Gradle daemon or an IDE:
  the command line in its published jar is called again and again in one process of the `java` found on `PATH`,
  with the same arguments on the same files.
  A pass reads and writes the files as a process does, but does not include starting the JVM or warming it up
- palantir-java-format is published as a library, without a runnable jar, so its JVM gets the library and its dependencies
- Robusta is timed only as a process, so its times always include starting it
- Every tool runs in its own default style; for palantir-java-format's command line that takes `--palantir`.
  Prince of Space is told to read Java 25, since it reads Java 17 by default
- Robusta reads only the configuration passed with `--config`, so no `robusta.yaml` near the files applies.
  It turns on Javadoc formatting, which gives Robusta more to do
- jfmt fails on the whole of a repository in which two files declare the same class, as Guava's do,
  or which needs other libraries, as Guava's tests do. The `module` scenario is there to time it too:
  one module, which it formats without those libraries, leaving wildcard imports and qualified names as they are
- The outputs differ, and are not compared. What each tool does in these runs, besides laying out the code:

| Tool                 | Javadoc                                                            | Sorts imports | Removes unused imports | Other rewrites                                                                                                                                                                                                                                                                                               |
| -------------------- | ------------------------------------------------------------------ | ------------- | ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| google-java-format   | Formats it                                                         | Yes           | Yes                    | Orders modifiers, wraps line comments, splits long strings, removes stray semicolons, empty annotation parentheses and the parentheses around a lambda's only parameter                                                                                                                                      |
| palantir-java-format | Only indents it                                                    | Yes           | Yes                    | Orders modifiers, wraps line comments, splits long strings                                                                                                                                                                                                                                                   |
| open-java-format     | Only indents it                                                    | Yes           | Yes                    | Orders modifiers, wraps line comments, splits long strings and joins short ones                                                                                                                                                                                                                              |
| Prince of Space      | Only indents it, and spreads one line over three                   | No            | No                     | Adds braces around single statements, splits long strings, removes stray semicolons between members, trailing commas and empty annotation parentheses, moves an array's brackets to its type and the annotations of fields and types before their modifiers, writes most Unicode escapes as their characters |
| jfmt                 | Formats a comment with a line past 80 columns, only indents others | Yes           | Yes                    | Orders modifiers, adds braces around single statements                                                                                                                                                                                                                                                       |
| Robusta              | Formats it                                                         | Yes           | No                     | Adds trailing commas to the array initializers and enums it breaks, removes them from others                                                                                                                                                                                                                 |

**Numbers**

- [hyperfine](https://github.com/sharkdp/hyperfine) 2 measures each process's wall time and peak resident memory (RSS);
  [`WarmJvm.java`](./WarmJvm.java) measures the wall time of each pass in a warm JVM, which has no peak memory of its own
- A time is the median of every run over all rounds, with the runs' standard deviation
- "Robusta speedup" compares Robusta with the other tool's best time, warm JVM included, and stands in that time's row.
  It is never taken from a cold JVM
- A tool that exits with an error has no time in that scenario. Its error stands below the table

## Results

<!-- BENCHMARK_RESULTS_START -->

- **Run**: 2026-12-30 18:47 UTC, 2 rounds
- **Machine**: Neoverse-N2, 2 threads · Linux 7.0.0-1020-azure · Node.js v26.15.1
- **Versions**: google-java-format 2.0.0 · palantir-java-format 2.103.0 · open-java-format 21.2.0 · Prince of Space 2.4.2 · jfmt 0.9.0 · Robusta 0.3.0 · Java 25.0.5.1
- **Times**: the median wall time of all runs, then the standard deviation as a share of it.

### Scenarios

| Scenario   | Situation                                                                                                                                                                                                                                                | Java files |
| ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------: |
| large-file | Editor save: one large file (javac's JavacParser.java, 220 KB). Read from stdin and printed to stdout, the way an editor plugin calls a formatter<br>[openjdk/jdk@6c48f4e](https://github.com/openjdk/jdk/tree/6c48f4ed707bf0b15f9b6098de30db8aae6fa40f) |          1 |
| module     | Module: Guava's main source tree. One module of a build, as a build tool's plugin formats it<br>[google/guava@309d377](https://github.com/google/guava/tree/309d377f8178f54af3e2cf893c3c4d2014e537c5)                                                    |        608 |
| library    | Library: Guava. Every Java file of a large, Javadoc-heavy codebase<br>[google/guava@309d377](https://github.com/google/guava/tree/309d377f8178f54af3e2cf893c3c4d2014e537c5)                                                                              |      3,263 |

### Time and peak memory (RSS)

#### large-file

| Tool                 | Runs as           |        Time | Peak memory | Robusta speedup |
| -------------------- | ----------------- | ----------: | ----------: | --------------: |
| google-java-format   | Native executable |  472 ms ±1% |      152 MB |               - |
| google-java-format   | Jar, warm JVM     |  141 ms ±5% |           - |           13.0x |
| palantir-java-format | Native executable |  1.53 s ±3% |      301 MB |               - |
| palantir-java-format | Jar, warm JVM     |  619 ms ±7% |           - |           57.2x |
| open-java-format     | Native executable |  405 ms ±2% |      180 MB |               - |
| open-java-format     | Jar, warm JVM     | 148 ms ±19% |           - |           13.7x |
| Prince of Space      | Jar, cold JVM     |  2.66 s ±3% |      278 MB |               - |
| Prince of Space      | Jar, warm JVM     |  644 ms ±6% |           - |           59.5x |
| jfmt                 | Jar, cold JVM     |      failed |           - |               - |
| jfmt                 | Jar, warm JVM     |      failed |           - |               - |
| Robusta              | Native executable |  11 ms ±12% |       22 MB |               - |

- jfmt (Jar, cold JVM; Jar, warm JVM) failed: `<stdin>: error: Formatting did not converge`

#### module

| Tool                 | Runs as           |        Time | Peak memory | Robusta speedup |
| -------------------- | ----------------- | ----------: | ----------: | --------------: |
| google-java-format   | Native executable |  7.90 s ±3% |      291 MB |               - |
| google-java-format   | Jar, warm JVM     |  2.48 s ±3% |           - |            9.0x |
| palantir-java-format | Native executable | 12.69 s ±2% |      806 MB |               - |
| palantir-java-format | Jar, warm JVM     |  4.76 s ±6% |           - |           17.3x |
| open-java-format     | Native executable |  6.52 s ±3% |      347 MB |               - |
| open-java-format     | Jar, warm JVM     |  2.03 s ±4% |           - |            7.4x |
| Prince of Space      | Jar, cold JVM     | 13.75 s ±3% |      589 MB |               - |
| Prince of Space      | Jar, warm JVM     |  3.97 s ±2% |           - |           14.5x |
| jfmt                 | Jar, cold JVM     | 13.45 s ±2% |      646 MB |               - |
| jfmt                 | Jar, warm JVM     |  3.89 s ±1% |           - |           14.2x |
| Robusta              | Native executable |  275 ms ±8% |       60 MB |               - |

#### library

| Tool                 | Runs as           |          Time | Peak memory | Robusta speedup |
| -------------------- | ----------------- | ------------: | ----------: | --------------: |
| google-java-format   | Native executable |   54.11 s ±5% |      398 MB |               - |
| google-java-format   | Jar, warm JVM     |   11.70 s ±3% |           - |           13.6x |
| palantir-java-format | Native executable |   61.97 s ±3% |    1,282 MB |               - |
| palantir-java-format | Jar, warm JVM     | 21.70 s ±0.9% |           - |           25.3x |
| open-java-format     | Native executable |  41.05 s ±16% |      490 MB |               - |
| open-java-format     | Jar, warm JVM     |   10.76 s ±5% |           - |           12.5x |
| Prince of Space      | Jar, cold JVM     |   59.61 s ±1% |    1,132 MB |               - |
| Prince of Space      | Jar, warm JVM     |   33.90 s ±2% |           - |           39.5x |
| jfmt                 | Jar, cold JVM     |        failed |           - |               - |
| jfmt                 | Jar, warm JVM     |        failed |           - |               - |
| Robusta              | Native executable |    859 ms ±3% |       64 MB |               - |

- jfmt (Jar, cold JVM; Jar, warm JVM) failed: `futures/listenablefuture1/src/com/google/common/util/concurrent/ListenableFuture.java:126: error: duplicate class: com.google.common.util.concurrent.ListenableFuture`

<!-- BENCHMARK_RESULTS_END -->

## Run

Requires Node.js 22.18 or later, [hyperfine](https://github.com/sharkdp/hyperfine) 2, `rsync`, and a JDK 25 on `PATH`:
jfmt needs 25 or later, and palantir-java-format's library does not run on 27.

```bash
pnpm run bench                      # setup.mjs, then bench.mjs: times every scenario
pnpm run update-readme              # the same, then report.mjs --write: puts the results above

node setup.mjs [scenario...]        # the tools, repositories and corpora, into $BENCH_WORK_DIR
node bench.mjs [scenario...]        # the scenarios named, or all of them
node report.mjs [results.json...]   # one report from several runs, such as one per scenario
node setup.mjs --refresh-excludes   # after changing a scenario's commit
node setup.mjs --refresh-checksums  # after changing a tool's version
```

`$BENCH_WORK_DIR` is `bench-formatter` in the system's temporary directory unless set.
