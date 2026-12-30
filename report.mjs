// Turns measurements into the README's results section: `WORK/results.json`,
// or the files given, such as one per scenario from separate machines.
//
//   node report.mjs [results.json...]           # prints the section
//   node report.mjs --write [results.json...]   # puts it in README.md
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { FORMS, ROOT, SCENARIOS, TOOLS, WORK } from "./config.mjs";

const START = "<!-- BENCHMARK_RESULTS_START -->";
const END = "<!-- BENCHMARK_RESULTS_END -->";

const count = (n) => n.toLocaleString("en-US");

function duration(seconds) {
  if (seconds >= 1) return `${seconds.toFixed(2)} s`;
  const ms = seconds * 1000;
  return `${ms < 10 ? ms.toFixed(1) : ms.toFixed(0)} ms`;
}

// The median, then the standard deviation as a share of it.
function time({ median, stddev }) {
  if (stddev === null) return duration(median);
  const percent = (stddev / median) * 100;
  return `${duration(median)} ±${percent < 1 ? percent.toFixed(1) : percent.toFixed(0)}%`;
}

const memory = (bytes) => `${count(Math.round(bytes / 2 ** 20))} MB`;

function table(header, rows, textColumns = 1) {
  const line = (cells) => `| ${cells.join(" | ")} |`;
  const rule = header.map((_, i) => (i < textColumns ? "---" : "---:"));
  return [line(header), line(rule), ...rows.map(line)].join("\n");
}

// The form a tool did best in. A cold JVM never counts, nor a form that failed.
function bestForm(forms) {
  const [best] = Object.keys(forms)
    .filter((form) => form !== "jar" && !forms[form].error)
    .toSorted((a, b) => forms[a].wall.median - forms[b].wall.median);
  return best;
}

// A row per form of each tool. How many times faster Robusta finished stands in
// the row of the tool's best form.
function timeRows({ results }) {
  const robusta = results.robusta?.[bestForm(results.robusta)];
  return Object.entries(results).flatMap(([id, forms]) => {
    const best = robusta && id !== "robusta" ? bestForm(forms) : undefined;
    return Object.entries(forms).map(([form, r]) => [
      TOOLS[id].name,
      FORMS[form],
      r.error ? "failed" : time(r.wall),
      r.rss ? memory(r.rss) : "-",
      form === best ? `${(r.wall.median / robusta.wall.median).toFixed(1)}x` : "-",
    ]);
  });
}

// Why a tool failed, once for the forms that failed alike.
function failureNotes({ results }) {
  return Object.entries(results).flatMap(([id, forms]) => {
    const failed = Object.keys(forms).filter((form) => forms[form].error);
    const errors = [...new Set(failed.map((form) => forms[form].error))];
    return errors.map((error) => {
      const runs = failed.filter((form) => forms[form].error === error).map((form) => FORMS[form]);
      return `- ${TOOLS[id].name} (${runs.join("; ")}) failed: \`${error}\``;
    });
  });
}

const scenarioIndex = (name) => SCENARIOS.findIndex((s) => s.name === name);

// One set of results, the scenarios in `SCENARIOS` order. Titles and notes
// come from `config.mjs` rather than the results, so rewording one needs no
// new run.
export function merge(runs) {
  const scenarios = runs
    .flatMap(({ meta, scenarios }) =>
      scenarios.map((s) => {
        const { title, note } = SCENARIOS[scenarioIndex(s.name)];
        return { ...s, title, note, cpu: meta.cpu };
      }),
    )
    .toSorted((a, b) => scenarioIndex(a.name) - scenarioIndex(b.name));
  // Separate runs can land on different processors; then say which ran where.
  const cpus = [...new Set(scenarios.map((s) => s.cpu))];
  const ranOn = (cpu) => scenarios.filter((s) => s.cpu === cpu).map((s) => s.name);
  const cpu =
    cpus.length === 1 ? cpus[0] : cpus.map((c) => `${c} (${ranOn(c).join(", ")})`).join(" / ");
  // The last to finish.
  const date = runs.reduce((last, { meta }) => (meta.date > last ? meta.date : last), "");
  return { meta: { ...runs[0].meta, cpu, date }, scenarios };
}

export function render({ meta, scenarios }) {
  const { versions } = meta;
  const ids = Object.keys(TOOLS);
  const out = [
    `- **Run**: ${meta.date}, ${meta.rounds === 1 ? "1 round" : `${meta.rounds} rounds`}`,
    `- **Machine**: ${[meta.cpu, meta.os, `Node.js ${meta.node}`].join(" · ")}`,
    `- **Versions**: ${ids.map((id) => `${TOOLS[id].name} ${versions[id]}`).join(" · ")} · Java ${versions.java}`,
    "- **Times**: the median wall time of all runs, then the standard deviation as a share of it.",
    "",
    "### Scenarios",
    "",
  ];
  out.push(
    table(
      ["Scenario", "Situation", "Java files"],
      scenarios.map((s) => {
        const source = `[${s.repo}@${s.sha.slice(0, 7)}](https://github.com/${s.repo}/tree/${s.sha})`;
        return [s.name, `${s.title}. ${s.note}<br>${source}`, count(s.files)];
      }),
      2,
    ),
  );

  out.push("", "### Time and peak memory (RSS)");
  for (const s of scenarios) {
    out.push(
      "",
      `#### ${s.name}`,
      "",
      table(["Tool", "Runs as", "Time", "Peak memory", "Robusta speedup"], timeRows(s), 2),
    );
    const notes = failureNotes(s);
    if (notes.length) out.push("", ...notes);
  }
  return out.join("\n");
}

function writeReadme(section) {
  const file = join(ROOT, "README.md");
  const readme = readFileSync(file, "utf8");
  const start = readme.indexOf(START);
  const end = readme.indexOf(END);
  if (start < 0 || end < start) throw new Error(`README.md needs ${START} before ${END}`);
  const before = readme.slice(0, start + START.length);
  writeFileSync(file, `${before}\n\n${section}\n\n${readme.slice(end)}`);
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const paths = args.filter((arg) => arg !== "--write");
  const runs = (paths.length ? paths : [join(WORK, "results.json")]).map((path) =>
    JSON.parse(readFileSync(path, "utf8")),
  );
  const section = render(merge(runs));
  if (args.includes("--write")) {
    writeReadme(section);
    console.log("Wrote the results to README.md");
  } else {
    console.log(section);
  }
}
