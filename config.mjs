// What the benchmark compares, and on which files. `setup.mjs`, `bench.mjs` and
// `report.mjs` take everything they share from here.
import { readFileSync } from "node:fs";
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

// The sha256 of every release file by its URL. `setup.mjs --refresh-checksums` writes it.
export const CHECKSUMS_FILE = join(ROOT, "checksums.json");
export const CHECKSUMS = JSON.parse(readFileSync(CHECKSUMS_FILE, "utf8"));

// A release file at `url`, saved under its own name in the tools' directory.
const releaseFile = (url) => ({ url, path: join(WORK, "tools", basename(url)) });

// The URL of a file on Maven Central, from its `<group>:<artifact>`.
export function mavenCentral(id, version, suffix = ".jar") {
  const [group, artifact] = id.split(":");
  const directory = `${group.replaceAll(".", "/")}/${artifact}/${version}`;
  return `https://repo1.maven.org/maven2/${directory}/${artifact}-${version}${suffix}`;
}

// The downloads of a tool's native executable by platform, from each one's URL.
const executables = (tool, version, urls) =>
  Object.fromEntries(
    Object.entries(urls).map(([platform, url]) => [
      platform,
      { url, path: join(WORK, "tools", `${tool}-${version}`, tool), mode: 0o755, platform },
    ]),
  );

// Renovate raises each version by the comment above it.

// renovate: datasource=github-releases depName=google/google-java-format
const GJF_VERSION = "2.0.0";
const GJF_RELEASE = `https://github.com/google/google-java-format/releases/download/v${GJF_VERSION}`;
const GJF_JAR = releaseFile(`${GJF_RELEASE}/google-java-format-${GJF_VERSION}-all-deps.jar`);
const GJF_EXECUTABLES = executables("google-java-format", GJF_VERSION, {
  "darwin-arm64": `${GJF_RELEASE}/google-java-format_darwin-arm64`,
  "linux-arm64": `${GJF_RELEASE}/google-java-format_linux-arm64`,
  "linux-x64": `${GJF_RELEASE}/google-java-format_linux-x86-64`,
});

// renovate: datasource=maven depName=com.palantir.javaformat:palantir-java-format
export const PJF_VERSION = "2.103.0";
export const PJF = "com.palantir.javaformat:palantir-java-format";
// Published as a library, which loads these others. `setup.mjs --refresh-checksums`
// sets their versions to the ones its pom declares.
export const PJF_LIBRARIES = {
  "com.google.guava:guava": "33.7.2-jre",
  "org.functionaljava:functionaljava": "5.0",
  "com.fasterxml.jackson.core:jackson-annotations": "2.22",
  "com.fasterxml.jackson.core:jackson-core": "2.22.4",
  "com.fasterxml.jackson.core:jackson-databind": "2.22.4",
  "com.fasterxml.jackson.datatype:jackson-datatype-guava": "2.22.4",
};
const PJF_JARS = [
  mavenCentral(PJF, PJF_VERSION),
  mavenCentral(`${PJF}-spi`, PJF_VERSION),
  ...Object.entries(PJF_LIBRARIES).map(([id, version]) => mavenCentral(id, version)),
].map(releaseFile);
const pjfExecutable = (platform) =>
  mavenCentral(`${PJF}-native`, PJF_VERSION, `-nativeImage-${platform}.bin`);
const PJF_EXECUTABLES = executables("palantir-java-format", PJF_VERSION, {
  "darwin-arm64": pjfExecutable("macos_aarch64"),
  "linux-arm64": pjfExecutable("linux-glibc_aarch64"),
  "linux-x64": pjfExecutable("linux-glibc_x86-64"),
});

// renovate: datasource=github-releases depName=openjavaformat/open-java-format
const OJF_VERSION = "21.2.0";
const OJF_RELEASE = `https://github.com/openjavaformat/open-java-format/releases/download/${OJF_VERSION}`;
const OJF_JAR = releaseFile(`${OJF_RELEASE}/open-java-format-${OJF_VERSION}-all.jar`);
const OJF_EXECUTABLES = executables("open-java-format", OJF_VERSION, {
  "darwin-arm64": `${OJF_RELEASE}/open-java-format-macos_aarch64`,
  "darwin-x64": `${OJF_RELEASE}/open-java-format-macos_x86-64`,
  "linux-arm64": `${OJF_RELEASE}/open-java-format-linux-glibc_aarch64`,
  "linux-x64": `${OJF_RELEASE}/open-java-format-linux-glibc_x86-64`,
});

// Prince of Space and jfmt are published as jars only.

// renovate: datasource=github-releases depName=space-format/prince-of-space
const POS_VERSION = "2.4.2";
const POS_JAR = releaseFile(
  `https://github.com/space-format/prince-of-space/releases/download/v${POS_VERSION}/prince-of-space-cli-${POS_VERSION}.jar`,
);

// renovate: datasource=maven depName=com.netflix:com.netflix.tools.jfmt
const JFMT_VERSION = "0.9.0";
const JFMT_JAR = releaseFile(mavenCentral("com.netflix:com.netflix.tools.jfmt", JFMT_VERSION));

// renovate: datasource=github-releases depName=robusta-rs/robusta
const ROBUSTA_VERSION = "0.3.0";
const ROBUSTA_RELEASE = `https://github.com/robusta-rs/robusta/releases/download/robusta_v${ROBUSTA_VERSION}`;
const ROBUSTA_EXECUTABLES = executables("robusta", ROBUSTA_VERSION, {
  "darwin-arm64": `${ROBUSTA_RELEASE}/robusta-aarch64-apple-darwin`,
  "darwin-x64": `${ROBUSTA_RELEASE}/robusta-x86_64-apple-darwin`,
  "linux-arm64": `${ROBUSTA_RELEASE}/robusta-aarch64-unknown-linux-musl`,
  "linux-x64": `${ROBUSTA_RELEASE}/robusta-x86_64-unknown-linux-musl`,
});
const ROBUSTA_EXECUTABLE = ROBUSTA_EXECUTABLES[PLATFORM];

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
// - `downloads`: its release files, for `setup.mjs`. An executable has the `platform` it is for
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
    downloads: [GJF_JAR, ...Object.values(GJF_EXECUTABLES)],
    forms: jvmForms({
      executable: GJF_EXECUTABLES[PLATFORM],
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
    downloads: [...PJF_JARS, ...Object.values(PJF_EXECUTABLES)],
    forms: jvmForms({
      executable: PJF_EXECUTABLES[PLATFORM],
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
    downloads: [OJF_JAR, ...Object.values(OJF_EXECUTABLES)],
    forms: jvmForms({
      executable: OJF_EXECUTABLES[PLATFORM],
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
    downloads: Object.values(ROBUSTA_EXECUTABLES),
    forms: ROBUSTA_EXECUTABLE
      ? {
          native: [ROBUSTA_EXECUTABLE.path, "format", "--fix", `--config=${configFile("robusta")}`],
        }
      : {},
    write: () => ["."],
    stdin: (s, path) => [`--stdin-filepath=${path}`],
  },
};
