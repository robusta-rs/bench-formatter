// What the benchmark compares, and on which files. `setup.mjs`, `bench.mjs` and
// `report.mjs` take everything they share from here.
import { tmpdir } from "node:os";
import { basename, delimiter, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = dirname(fileURLToPath(import.meta.url));

// All generated files go here. Keeping it out of any git checkout means no
// tool leaves a corpus file out because of an ignore file around it.
export const WORK = process.env.BENCH_WORK_DIR ?? join(tmpdir(), "bench-formatter");

// Each scenario is one situation a formatter runs in:
//
// - `name` labels it in results; `title` and `note` describe it in the README
// - `repo` and `sha` pin where its files come from
// - `files` lists the paths to format; without it, every tracked `.java` file,
//   or with `dir`, every one in that directory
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
    name: "module",
    title: "Module: Guava's main source tree",
    note: "One module of a build, as a build tool's plugin formats it",
    repo: "google/guava",
    // v33.8.0
    sha: "309d377f8178f54af3e2cf893c3c4d2014e537c5",
    dir: "guava/src",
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
// and spent `WARM_UP_SEC` in them. On CI, google-java-format still gets
// faster after 40 s on one module, and 10 passes over Guava take over 90 s.
export const WARM_UP_PASSES = 10;
export const WARM_UP_SEC = 90;

// The executables are pinned by Node.js's platform and architecture.
export const PLATFORM = `${process.platform}-${process.arch}`;

// A release file at `url`, saved under its own name in the tools' directory.
const releaseFile = (url, sha256) => ({
  url,
  sha256,
  path: join(WORK, "tools", basename(url)),
});
const mavenCentral = (path, sha256) =>
  releaseFile(`https://repo1.maven.org/maven2/${path}`, sha256);

// The download of a tool's native executable for this machine, or undefined
// where its release has none. `executables` has each platform's release asset
// and its sha256.
function executable(tool, version, release, executables) {
  if (!executables[PLATFORM]) return undefined;
  const [asset, sha256] = executables[PLATFORM];
  const path = join(WORK, "tools", `${tool}-${version}`, tool);
  return { url: `${release}/${asset}`, sha256, path, mode: 0o755 };
}

const GJF_VERSION = "2.0.0";
const GJF_RELEASE = `https://github.com/google/google-java-format/releases/download/v${GJF_VERSION}`;
const GJF_JAR = releaseFile(
  `${GJF_RELEASE}/google-java-format-${GJF_VERSION}-all-deps.jar`,
  "c78feb48c549fa7114b7ea11db3b456808f7b371ffe84e6643a44dd2f9588639",
);
const GJF_EXECUTABLE = executable("google-java-format", GJF_VERSION, GJF_RELEASE, {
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
});

const PJF_VERSION = "2.103.0";
// Published as a library: its jar, and those of its dependencies that it loads.
const PJF_JARS = [
  mavenCentral(
    `com/palantir/javaformat/palantir-java-format/${PJF_VERSION}/palantir-java-format-${PJF_VERSION}.jar`,
    "19efbe85c7c51676f5b9b939762baacb3752eb9c39af1a2b38243acc41d1f552",
  ),
  mavenCentral(
    `com/palantir/javaformat/palantir-java-format-spi/${PJF_VERSION}/palantir-java-format-spi-${PJF_VERSION}.jar`,
    "16f8d1c4b9d9d4a9faf93c27254249d65899b30a311493d2469f65ea784636ca",
  ),
  mavenCentral(
    "com/google/guava/guava/33.7.2-jre/guava-33.7.2-jre.jar",
    "b530942257fb935f8b2cfaa5f8eb5bd59c555fd8e8d01b8ce98912e077ea606c",
  ),
  mavenCentral(
    "org/functionaljava/functionaljava/5.0/functionaljava-5.0.jar",
    "377ad140e7d26ba04fadf219b09d7e1c74bc0232fa4010b20c1c79db11f9670e",
  ),
  mavenCentral(
    "com/fasterxml/jackson/core/jackson-annotations/2.22/jackson-annotations-2.22.jar",
    "21ddb598807d3a51a876704eb979d9296e1c6a6f47ab1826ff88c6d6a127a2d0",
  ),
  mavenCentral(
    "com/fasterxml/jackson/core/jackson-core/2.22.4/jackson-core-2.22.4.jar",
    "2d30c375cddea9657a1e1ef97547a2694b663b355facb4de53a097782b312d1a",
  ),
  mavenCentral(
    "com/fasterxml/jackson/core/jackson-databind/2.22.4/jackson-databind-2.22.4.jar",
    "d4cbf8947087f305869826801913abdc50735a1fab2074a1993e7bc67ca974a3",
  ),
  mavenCentral(
    "com/fasterxml/jackson/datatype/jackson-datatype-guava/2.22.4/jackson-datatype-guava-2.22.4.jar",
    "844d10482f84dc5a423124a766512a5dfe2ba20672343b64e884daf1afa9ee5a",
  ),
];
const PJF_EXECUTABLE = executable(
  "palantir-java-format",
  PJF_VERSION,
  `https://repo1.maven.org/maven2/com/palantir/javaformat/palantir-java-format-native/${PJF_VERSION}`,
  {
    "darwin-arm64": [
      `palantir-java-format-native-${PJF_VERSION}-nativeImage-macos_aarch64.bin`,
      "5a5d70926135145348eef135817e5185d4e8d3d192b9518de24e33cfdd0c82e6",
    ],
    "linux-arm64": [
      `palantir-java-format-native-${PJF_VERSION}-nativeImage-linux-glibc_aarch64.bin`,
      "2b1022d3e5a062c565755e6968007e373d6b87dae4ada2068b88cd8ae43af116",
    ],
    "linux-x64": [
      `palantir-java-format-native-${PJF_VERSION}-nativeImage-linux-glibc_x86-64.bin`,
      "a121c1a7c0e1608b5d6ed3d7f4a3fbb01eb9d2f3f58f2d497f1284f801ae1896",
    ],
  },
);

const OJF_VERSION = "21.2.0";
const OJF_RELEASE = `https://github.com/openjavaformat/open-java-format/releases/download/${OJF_VERSION}`;
const OJF_JAR = releaseFile(
  `${OJF_RELEASE}/open-java-format-${OJF_VERSION}-all.jar`,
  "7500783c75fb374fc50d65a14a6f696c58264bebae3eb0ff3f3b2d3d0684f1cf",
);
const OJF_EXECUTABLE = executable("open-java-format", OJF_VERSION, OJF_RELEASE, {
  "darwin-arm64": [
    "open-java-format-macos_aarch64",
    "3e392e260aa7b5b2ab94f2402cc4c4b6c7cc88df2df7551911c06b336706ebab",
  ],
  "darwin-x64": [
    "open-java-format-macos_x86-64",
    "93937e73ed0bbe02454ffa266e585b3339dcd4001b812b32ef6abf820d97b64f",
  ],
  "linux-arm64": [
    "open-java-format-linux-glibc_aarch64",
    "963308ee2d85bf0a313ae6e4fe6da11cb6f092b01f2771361825cfcdf8ed5604",
  ],
  "linux-x64": [
    "open-java-format-linux-glibc_x86-64",
    "19a1a342ed3e7ba723803ed548a3cddd231169f3079f6f3adbc45bcc4f9c9106",
  ],
});

// Published as jars only.
const POS_VERSION = "2.4.2";
const POS_JAR = releaseFile(
  `https://github.com/space-format/prince-of-space/releases/download/v${POS_VERSION}/prince-of-space-cli-${POS_VERSION}.jar`,
  "8152457aa71b22eafa7892e17ff1ea4cff8fb436ae5bf262f5ebad3bc3a41255",
);
const JFMT_VERSION = "0.9.0";
const JFMT_JAR = mavenCentral(
  `com/netflix/com.netflix.tools.jfmt/${JFMT_VERSION}/com.netflix.tools.jfmt-${JFMT_VERSION}.jar`,
  "0b4e41a2c8a579ddabda070b7c9e4c4138301be8d5e6501cfa1bcd2a4c6874e1",
);

const ROBUSTA_VERSION = "0.3.0";
const ROBUSTA_RELEASE = `https://github.com/robusta-rs/robusta/releases/download/robusta_v${ROBUSTA_VERSION}`;
const ROBUSTA_EXECUTABLE = executable("robusta", ROBUSTA_VERSION, ROBUSTA_RELEASE, {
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
});
// google-java-format and jfmt format Javadoc by default, so Robusta's configuration
// turns on its Javadoc formatting too. The other tools run in their default
// style, which each takes without a configuration file.
export const CONFIGS = {
  robusta: { format: { javadoc: true } },
};
// Written by `setup.mjs` under a name Robusta never discovers, so the flag is
// the only way it reaches the tool.
export const configFile = (tool) => join(WORK, `bench.${tool}.json`);

export const corpusDir = (s) => join(WORK, "corpus", s.name);
// The corpus files, one per line and relative to `run/`, for the tools that
// take files but not directories.
export const fileList = (s) => join(corpusDir(s), "files.txt");

// The ways a tool runs, as the report names them. Every one but `warm` starts
// a new process for each run.
export const FORMS = {
  native: "Native executable",
  jar: "Jar, cold JVM",
  warm: "Jar, warm JVM",
};

// The packages of `jdk.compiler` that the tools built on javac use. A jar's
// manifest exports them only to `java -jar`.
const JAVAC_PACKAGES = ["api", "code", "file", "parser", "tree", "util"];

// The forms of a tool that runs on the JVM, from its `jars`. `main` is its main
// class, and `entry` the class `WarmJvm.java` runs it by, where that is another.
function jvmForms({ executable, jars, packages = [], main, entry = main }) {
  const java = [
    "java",
    `--class-path=${jars.map(({ path }) => path).join(delimiter)}`,
    ...packages.map((name) => `--add-exports=jdk.compiler/com.sun.tools.javac.${name}=ALL-UNNAMED`),
  ];
  return {
    ...(executable ? { native: [executable.path] } : { jar: [...java, main] }),
    warm: [...java, join(ROOT, "WarmJvm.java"), entry],
  };
}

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
// - `write(s)` formats the whole corpus in place, run from its `run/` directory
// - `stdin(s, path)` formats stdin as if it were `path`, and prints the result
export const TOOLS = {
  "google-java-format": {
    name: "google-java-format",
    version: GJF_VERSION,
    downloads: [GJF_JAR, GJF_EXECUTABLE],
    forms: jvmForms({
      executable: GJF_EXECUTABLE,
      jars: [GJF_JAR],
      packages: JAVAC_PACKAGES,
      main: "com.google.googlejavaformat.java.Main",
    }),
    write: (s) => ["--replace", `@${fileList(s)}`],
    stdin: (s, path) => [`--assume-filename=${path}`, "-"],
  },
  "palantir-java-format": {
    name: "palantir-java-format",
    version: PJF_VERSION,
    downloads: [...PJF_JARS, PJF_EXECUTABLE],
    forms: jvmForms({
      executable: PJF_EXECUTABLE,
      jars: PJF_JARS,
      packages: JAVAC_PACKAGES,
      main: "com.palantir.javaformat.java.Main",
    }),
    // Without `--palantir` it formats in Google style.
    write: (s) => ["--palantir", "--replace", `@${fileList(s)}`],
    stdin: (s, path) => ["--palantir", `--assume-filename=${path}`, "-"],
  },
  "open-java-format": {
    name: "open-java-format",
    version: OJF_VERSION,
    downloads: [OJF_JAR, OJF_EXECUTABLE],
    forms: jvmForms({
      executable: OJF_EXECUTABLE,
      jars: [OJF_JAR],
      packages: JAVAC_PACKAGES,
      main: "com.palantir.javaformat.java.Main",
    }),
    write: (s) => ["--replace", `@${fileList(s)}`],
    stdin: (s, path) => [`--assume-filename=${path}`, "-"],
  },
  "prince-of-space": {
    name: "Prince of Space",
    version: POS_VERSION,
    downloads: [POS_JAR],
    forms: jvmForms({ jars: [POS_JAR], main: "io.princeofspace.cli.Main" }),
    // It reads Java 17 unless told otherwise.
    write: () => ["--java-version=25", "-r", "."],
    stdin: () => ["--java-version=25", "--stdin"],
  },
  jfmt: {
    name: "jfmt",
    version: JFMT_VERSION,
    downloads: [JFMT_JAR],
    forms: jvmForms({
      jars: [JFMT_JAR],
      packages: JAVAC_PACKAGES,
      main: "com.netflix.tools.jfmt.Jfmt",
      entry: "com.netflix.tools.jfmt.JfmtToolProvider",
    }),
    write: (s) => [`--source-path=${s.dir ?? "."}`],
    stdin: () => ["-"],
  },
  robusta: {
    name: "Robusta",
    version: ROBUSTA_VERSION,
    downloads: [ROBUSTA_EXECUTABLE],
    forms: ROBUSTA_EXECUTABLE
      ? {
          native: [ROBUSTA_EXECUTABLE.path, "format", "--fix", `--config=${configFile("robusta")}`],
        }
      : {},
    write: () => ["."],
    stdin: (s, path) => [`--stdin-filepath=${path}`],
  },
};
