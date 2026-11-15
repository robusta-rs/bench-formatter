# Java Formatter Benchmark

Comparing execution time and memory usage of **google-java-format** and **Robusta**.

## Formatters

- [google-java-format](https://github.com/google/google-java-format)
- [Robusta](https://github.com/robusta-rs/robusta)

## Run

```bash
# Run all benchmarks
# Sets up the tools and test data first if they are missing
node bench-all.mjs

# Or set up explicitly and run one scenario
./init.sh
node ./bench-large-single-file/bench.mjs
node ./bench-repository/bench.mjs
```

`robusta` must be on `PATH`, built with `cargo build --release --bin robusta`.
google-java-format runs on the `java` from `PATH`, which must be JDK 21 or later.

## Notes

- Each formatter starts from the same files: a fresh copy of the single file, or a `git reset` of the repository, before every run
- Times include parsing and formatting every Java file, and writing the changed ones
- google-java-format times include JVM startup, as in a command-line run
- Both format Javadoc and sort imports; google-java-format also removes unused imports and applies its other default cleanups
- hyperfine reports peak resident set size (RSS) beside wall time

## Benchmark Details

- **Test Data**:
  - javac's [JavacParser.java](https://github.com/openjdk/jdk/blob/jdk-25-ga/src/jdk.compiler/share/classes/com/sun/tools/javac/parser/JavacParser.java) (~5.7K lines, single large file)
  - [Guava](https://github.com/google/guava) repository at v33.8.0 (3,277 Java files)
- **Methodology**:
  - Warmup runs before measurement
  - Several benchmark runs, measured with [hyperfine](https://github.com/sharkdp/hyperfine) 2.0 or later
  - google-java-format runs with its defaults; Robusta runs with the `robusta.yaml` beside each scenario, which turns on Javadoc formatting as google-java-format does

## Versions

- **google-java-format**: 2.0.0
- **Robusta**: the build on `PATH`, printed by each scenario
