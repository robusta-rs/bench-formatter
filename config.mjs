// What the benchmark compares, and on which files. `setup.mjs`, `bench.mjs` and
// `report.mjs` take everything they share from here.
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = dirname(fileURLToPath(import.meta.url));

// All generated files go here. Keeping it out of any git checkout means no
// tool leaves a corpus file out because of an ignore file around it.
export const WORK = process.env.BENCH_WORK_DIR ?? join(tmpdir(), "bench-formatter");

// Each scenario is one situation a formatter runs in:
//
// - `name` labels it in results; `title` and `note` describe it in the README
// - `repo` and `sha` pin where its files come from
// - `files` lists the paths to format; without it, every tracked `.java` file
// - `stdin` formats the single file in `files` from stdin to stdout
export const SCENARIOS = [
  {
    name: "large-file",
    title: "Editor save: one large file (javac's JavacParser.java, 220 KB)",
    note: "Read from stdin and printed to stdout, the way an editor plugin calls a formatter",
    repo: "openjdk/jdk",
    // jdk-25-ga
    sha: "6c48f4ed707bf0b15f9b6098de30db8aae6fa40f",
    files: ["src/jdk.compiler/share/classes/com/sun/tools/javac/parser/JavacParser.java"],
    stdin: true,
  },
  {
    name: "library",
    title: "Library: Guava",
    note: "Every Java file of a large, Javadoc-heavy codebase",
    repo: "google/guava",
    // v33.8.0
    sha: "309d377f8178f54af3e2cf893c3c4d2014e537c5",
  },
];

// A larger file is generated code or a stress test, which nobody formats by hand.
export const MAX_FILE_BYTES = 512 * 1024;

// Each tool gets `ROUNDS` turns, and each turn as many runs as fit in
// `ROUND_BUDGET_SEC`, between 1 and 10.
export const ROUNDS = Number(process.env.ROUNDS ?? 2);
export const ROUND_BUDGET_SEC = Number(process.env.ROUND_BUDGET_SEC ?? 30);
// The longest pause after a run (see `bench.mjs`).
export const COOLDOWN_CAP_SEC = 20;

// A warm JVM's first passes are left out until it has made `WARM_UP_PASSES`
// and spent `WARM_UP_SEC` in them. A large corpus settles by passes, and a
// single file by time.
export const WARM_UP_PASSES = 10;
export const WARM_UP_SEC = 10;

// The executables are pinned by Node.js's platform and architecture.
export const PLATFORM = `${process.platform}-${process.arch}`;

const GJF_VERSION = "2.0.0";
const GJF_RELEASE = `https://github.com/google/google-java-format/releases/download/v${GJF_VERSION}`;
const GJF_JAR = {
  url: `${GJF_RELEASE}/google-java-format-${GJF_VERSION}-all-deps.jar`,
  sha256: "c78feb48c549fa7114b7ea11db3b456808f7b371ffe84e6643a44dd2f9588639",
  path: join(WORK, "tools", `google-java-format-${GJF_VERSION}.jar`),
};
// Each platform's release asset and its sha256. There is none for darwin-x64.
const GJF_EXECUTABLES = {
  "darwin-arm64": [
    "google-java-format_darwin-arm64",
    "04b13ad486bcc29ef64f7168c2d3eb330e73ae458610ba5bcf44f6018b655dc4",
  ],
  "linux-arm64": [
    "google-java-format_linux-arm64",
    "3193ae2e3a32634a45effc9f575005e7adf202699ab4d9d6488ff1a715588d10",
  ],
  "linux-x64": [
    "google-java-format_linux-x86-64",
    "c351f587e6dd1f11836be7296894ea2ab3bd91847dbd14101f4f04d390380fe9",
  ],
};
const GJF_EXECUTABLE = executable("google-java-format", GJF_VERSION, GJF_RELEASE, GJF_EXECUTABLES);

const ROBUSTA_VERSION = "0.3.0";
const ROBUSTA_RELEASE = `https://github.com/robusta-rs/robusta/releases/download/robusta_v${ROBUSTA_VERSION}`;
const ROBUSTA_EXECUTABLES = {
  "darwin-arm64": [
    "robusta-aarch64-apple-darwin",
    "38d9b70b1284383a82c551f4a5567c439e5646dad090fb81cc5dbcf7ea08b42a",
  ],
  "darwin-x64": [
    "robusta-x86_64-apple-darwin",
    "3a44323a06f305b422a5f684bc37fe0d2f2d22685f62cd0e5d28bf5c028155f9",
  ],
  "linux-arm64": [
    "robusta-aarch64-unknown-linux-musl",
    "7254b4870fd7db9fbeb7c79b0b90aff89f78d572bedaed6e441a209a4ea59940",
  ],
  "linux-x64": [
    "robusta-x86_64-unknown-linux-musl",
    "0b43f5b193995d1fc29493340a78fbd9362bb98be0bbd5c9996c4a3fa75aefb7",
  ],
};
const ROBUSTA_EXECUTABLE = executable(
  "robusta",
  ROBUSTA_VERSION,
  ROBUSTA_RELEASE,
  ROBUSTA_EXECUTABLES,
);

// The download of a tool's native executable for this machine, or undefined
// where its release has none.
function executable(tool, version, release, executables) {
  if (!executables[PLATFORM]) return undefined;
  const [asset, sha256] = executables[PLATFORM];
  const path = join(WORK, "tools", `${tool}-${version}`, tool);
  return { url: `${release}/${asset}`, sha256, path, mode: 0o755 };
}

// google-java-format has no configuration and always formats Javadoc, so
// Robusta's configuration turns on its Javadoc formatting too.
export const CONFIGS = {
  robusta: { format: { javadoc: true } },
};
// Written by `setup.mjs` under a name Robusta never discovers, so the flag is
// the only way it reaches the tool.
export const configFile = (tool) => join(WORK, `bench.${tool}.json`);

export const corpusDir = (s) => join(WORK, "corpus", s.name);
// The corpus files, one per line and relative to `run/`, for google-java-format,
// which takes files but not directories.
export const fileList = (s) => join(corpusDir(s), "files.txt");

// Runs a tool's `java.util.spi.ToolProvider` in one JVM, pass after pass.
// `packages` are the ones of `jdk.compiler` that the tool uses, which its
// jar's manifest exports only to `java -jar`.
const warmJvm = (tool, jar, packages) => [
  "java",
  `--class-path=${jar.path}`,
  ...packages.map((name) => `--add-exports=jdk.compiler/com.sun.tools.javac.${name}=ALL-UNNAMED`),
  join(ROOT, "WarmJvm.java"),
  tool,
];

// The ways a tool runs, as the report names them. Every one but `warm` starts
// a new process for each run.
export const FORMS = {
  native: "Native executable",
  jar: "Jar, cold JVM",
  warm: "Jar, warm JVM",
};

// Per tool:
//
// - `name` and `version`, as the report shows them
// - `downloads`: its release files, for `setup.mjs`
// - `forms`: the start of its command line in each form it is timed in. First
//   the one that starts a process: `native`, or `jar` where there is no native
//   executable for this machine
//
// and the arguments that follow, the same in every form:
//
// - `write(s, path?)` formats `path`, or the whole corpus, in place, run from
//   the corpus's `run/` directory
// - `stdin(s, path)` formats stdin as if it were `path`, and prints the result
export const TOOLS = {
  "google-java-format": {
    name: "google-java-format",
    version: GJF_VERSION,
    downloads: [GJF_JAR, ...(GJF_EXECUTABLE ? [GJF_EXECUTABLE] : [])],
    forms: {
      ...(GJF_EXECUTABLE
        ? { native: [GJF_EXECUTABLE.path] }
        : { jar: ["java", "-jar", GJF_JAR.path] }),
      warm: warmJvm("google-java-format", GJF_JAR, [
        "api",
        "code",
        "file",
        "parser",
        "tree",
        "util",
      ]),
    },
    write: (s, path = `@${fileList(s)}`) => ["--replace", path],
    stdin: (s, path) => [`--assume-filename=${path}`, "-"],
  },
  robusta: {
    name: "Robusta",
    version: ROBUSTA_VERSION,
    downloads: ROBUSTA_EXECUTABLE ? [ROBUSTA_EXECUTABLE] : [],
    forms: ROBUSTA_EXECUTABLE
      ? {
          native: [ROBUSTA_EXECUTABLE.path, "format", "--fix", `--config=${configFile("robusta")}`],
        }
      : {},
    write: (s, path = ".") => [path],
    stdin: (s, path) => [`--stdin-filepath=${path}`],
  },
};
