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

const GJF_VERSION = "2.0.0";
export const GOOGLE_JAVA_FORMAT = {
  version: GJF_VERSION,
  url:
    "https://github.com/google/google-java-format/releases/download/" +
    `v${GJF_VERSION}/google-java-format-${GJF_VERSION}-all-deps.jar`,
  sha256: "c78feb48c549fa7114b7ea11db3b456808f7b371ffe84e6643a44dd2f9588639",
  jar: join(WORK, "tools", `google-java-format-${GJF_VERSION}.jar`),
};

// Robusta's release executable for this machine, by Node.js's platform and
// architecture: the release's target and the executable's sha256.
const ROBUSTA_VERSION = "0.2.0";
const ROBUSTA_TARGETS = {
  "darwin-arm64": [
    "aarch64-apple-darwin",
    "61dcdb237d5a75b893624e2958e826f9914c4be0c42b47b16465cb62a927fe38",
  ],
  "darwin-x64": [
    "x86_64-apple-darwin",
    "ebdf62637c7561faad6cb8e204333922b443f5475f5ede34e599a6a44b1fab59",
  ],
  "linux-arm64": [
    "aarch64-unknown-linux-musl",
    "7e738d2c8efc1d0c90e7b5f51c4dff6a92c36e7f9dd47770c96585543f3c6f32",
  ],
  "linux-x64": [
    "x86_64-unknown-linux-musl",
    "bc5ee840c1e86c42473b0341e5c6cbafa28681ce44418481307a760c17290e7d",
  ],
};
const PLATFORM = `${process.platform}-${process.arch}`;
const [ROBUSTA_TARGET, ROBUSTA_SHA256] = ROBUSTA_TARGETS[PLATFORM] ?? [];
export const ROBUSTA = {
  version: ROBUSTA_VERSION,
  platform: PLATFORM,
  // Unset where no executable is pinned, which `setup.mjs` reports.
  url:
    ROBUSTA_TARGET &&
    "https://github.com/robusta-rs/robusta/releases/download/" +
      `v${ROBUSTA_VERSION}/robusta-${ROBUSTA_TARGET}`,
  sha256: ROBUSTA_SHA256,
  bin: join(WORK, "tools", `robusta-${ROBUSTA_VERSION}`, "robusta"),
};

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

const gjf = ["java", "-jar", GOOGLE_JAVA_FORMAT.jar];
const robustaFormat = [ROBUSTA.bin, "format", "--fix", `--config=${configFile("robusta")}`];

// Per tool, its display name and the argv that:
//
// - `write(s, path?)` formats `path`, or the whole corpus, in place, run from
//   the corpus's `run/` directory
// - `stdin(s, path)` formats stdin as if it were `path`, and prints the result
export const TOOLS = {
  "google-java-format": {
    name: "google-java-format",
    write: (s, path = `@${fileList(s)}`) => [...gjf, "--replace", path],
    stdin: (s, path) => [...gjf, `--assume-filename=${path}`, "-"],
  },
  robusta: {
    name: "Robusta",
    write: (s, path = ".") => [...robustaFormat, path],
    stdin: (s, path) => [...robustaFormat, `--stdin-filepath=${path}`],
  },
};
