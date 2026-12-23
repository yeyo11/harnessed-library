// Entry point the workflows call: `node .github/scripts/cli.ts <command> [options]`.
// Output is plain English; a non-zero exit means the pull request or merge must stop.

import { execFileSync, spawn } from "node:child_process";
import { appendFileSync, existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { indexArgv, validateArgv } from "./engine.ts";
import {
  type Exec,
  loadFixtures,
  type RunResult,
  runFixture,
  runStarter,
  selectFixtures,
} from "./fixtures.ts";
import { type LibraryIndex, stampIndex } from "./index-stamp.ts";
import { checkScope } from "./scope.ts";
import { describeToolchains, type Pins, parsePins, toolchainsFor } from "./toolchains.ts";

const INDEX_FILE = "index.json";
const PINS_FILE = ".github/toolchains.json";
// The public library's namespace (plan, 8.1); the engine needs it only for the very first index.
const NAMESPACE = "public";
const LIBRARY_NAME = "harnessed-library";

const exec: Exec = (argv, { cwd, capture }) =>
  new Promise((resolve) => {
    const [cmd, ...rest] = argv;
    if (!cmd) return resolve({ code: 1, stdout: "" });
    const child = spawn(cmd, rest, {
      cwd,
      stdio: ["inherit", capture ? "pipe" : "inherit", "inherit"],
    });
    const out: Buffer[] = [];
    child.stdout?.on("data", (chunk: Buffer) => out.push(chunk));
    child.on("error", (err) => {
      console.error(`Could not start "${cmd}": ${err.message}`);
      resolve({ code: 127, stdout: "" });
    });
    child.on("close", (code) =>
      resolve({ code: code ?? 1, stdout: Buffer.concat(out).toString("utf8") }),
    );
  });

function git(...args: string[]): string {
  return execFileSync("git", args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
}

function gitShow(ref: string, path: string): string | null {
  try {
    return execFileSync("git", ["show", `${ref}:${path}`], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });
  } catch {
    return null;
  }
}

function setOutput(name: string, value: string): void {
  const file = process.env.GITHUB_OUTPUT;
  if (file) appendFileSync(file, `${name}=${value}\n`);
}

function scope(argv: string[]): number {
  const { values } = parseArgs({
    args: argv,
    options: { base: { type: "string" }, head: { type: "string", default: "HEAD" } },
  });
  if (!values.base) {
    console.error("Usage: scope --base <ref> [--head <ref>]");
    return 2;
  }
  const head = values.head ?? "HEAD";
  // Three dots: what the pull request changes since it left the base, not what the base gained.
  const changedPaths = git("diff", "--name-only", "--no-renames", `${values.base}...${head}`)
    .split("\n")
    .filter(Boolean);
  const mergeBase = git("merge-base", values.base, head).trim();
  const result = checkScope({
    changedPaths,
    readBase: (p) => gitShow(mergeBase, p),
    readHead: (p) => gitShow(head, p),
  });
  setOutput("harness", result.harness ?? "");
  if (!result.ok) {
    for (const e of result.errors) console.error(`Error: ${e}`);
    return 1;
  }
  console.log(
    result.harness
      ? `This pull request changes one harness: ${result.harness}.`
      : "This pull request changes no harness.",
  );
  return 0;
}

async function index(argv: string[]): Promise<number> {
  const { values } = parseArgs({
    args: argv,
    options: {
      previous: { type: "string" },
      out: { type: "string" },
      now: { type: "string" },
      "tags-out": { type: "string" },
    },
  });
  if (!values.out || !values.now) {
    console.error(
      "Usage: index --out <file> --now <iso time> [--previous <file>] [--tags-out <file>]",
    );
    return 2;
  }
  const read = (text: string): LibraryIndex => JSON.parse(text);
  let previous: LibraryIndex | null = null;
  if (values.previous) {
    try {
      previous = read(readFileSync(values.previous, "utf8"));
    } catch {
      previous = null; // the very first index has no predecessor
    }
  }
  // The engine reads the tree and writes ./index.json in place (it has no --out); this script
  // adds the history only the committed index holds, so the file is put back as it was before
  // the stamped index is written to --out.
  const committed = existsSync(INDEX_FILE) ? readFileSync(INDEX_FILE) : null;
  const built = await exec(indexArgv(".", NAMESPACE, LIBRARY_NAME), { cwd: "." });
  const raw = built.code === 0 ? readFileSync(INDEX_FILE, "utf8") : null;
  if (committed === null) rmSync(INDEX_FILE, { force: true });
  else writeFileSync(INDEX_FILE, committed);
  if (raw === null) {
    console.error("The engine could not build the index from the tree.");
    return 1;
  }
  const next = read(raw);
  const { index: stamped, published } = stampIndex({ previous, next, now: values.now });
  writeFileSync(values.out, `${JSON.stringify(stamped, null, 2)}\n`);
  if (values["tags-out"]) {
    writeFileSync(values["tags-out"], published.map((p) => `${p.tag} ${p.commit}\n`).join(""));
  }
  for (const p of published) console.log(`Published ${p.tag} at ${p.commit}.`);
  if (published.length === 0) console.log("No new harness version in this merge.");
  return 0;
}

/** Prints which toolchains the harness's checks need, and sets them as outputs for the workflow. */
function toolchains(argv: string[]): number {
  const { values } = parseArgs({
    args: argv,
    options: { harness: { type: "string" }, pins: { type: "string", default: PINS_FILE } },
  });
  if (!values.harness) {
    console.error("Usage: toolchains --harness harnesses/<name> [--pins <file>]");
    return 2;
  }
  let manifest: unknown;
  let pins: Pins;
  try {
    manifest = JSON.parse(readFileSync(join(values.harness, "harness.json"), "utf8"));
    pins = parsePins(readFileSync(values.pins ?? PINS_FILE, "utf8"));
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    return 1;
  }
  const needed = toolchainsFor(manifest, pins);
  setOutput("go-version", needed.go ?? "");
  setOutput("golangci-lint-version", needed.golangciLint ?? "");
  setOutput("rust-toolchain", needed.rust ?? "");
  console.log(describeToolchains(needed));
  return 0;
}

async function validate(argv: string[]): Promise<number> {
  const { values } = parseArgs({ args: argv, options: { harness: { type: "string" } } });
  if (!values.harness) {
    console.error("Usage: validate --harness harnesses/<name>");
    return 2;
  }
  return (await exec(validateArgv(values.harness), { cwd: "." })).code;
}

async function fixtures(argv: string[]): Promise<number> {
  const { values } = parseArgs({ args: argv, options: { harness: { type: "string" } } });
  if (!values.harness) {
    console.error("Usage: fixtures --harness harnesses/<name>");
    return 2;
  }
  const harnessDir = values.harness;
  const manifest = JSON.parse(readFileSync(join(harnessDir, "harness.json"), "utf8")) as Record<
    string,
    unknown
  >;
  if (typeof manifest.id !== "string") {
    console.error(`${harnessDir}/harness.json has no "id".`);
    return 1;
  }
  // The engine reads the harness from the library's HEAD, not from the working tree: in CI the
  // two are the same commit, but locally an uncommitted edit would not be what runs.
  const dirty = git("status", "--porcelain", "--", harnessDir).trim();
  if (dirty !== "") {
    console.error(
      `${harnessDir} has changes that are not committed, and the engine reads the harness as committed at HEAD. Commit them first:\n${dirty}`,
    );
    return 1;
  }
  const harness = { id: manifest.id, library: resolve(".") };
  const stacks = Array.isArray(manifest.stacks) ? (manifest.stacks as string[]) : [];
  const checks = manifest.checks;
  // `harnessed new` makes the project's first commit; a CI runner has no git identity of its own.
  process.env.GIT_AUTHOR_NAME ??= "harnessed-library CI";
  process.env.GIT_AUTHOR_EMAIL ??= "ci@invalid";
  process.env.GIT_COMMITTER_NAME ??= process.env.GIT_AUTHOR_NAME;
  process.env.GIT_COMMITTER_EMAIL ??= process.env.GIT_AUTHOR_EMAIL;

  const chosen = selectFixtures(
    stacks,
    await loadFixtures("fixtures"),
    await loadFixtures(join(harnessDir, "fixtures")),
  );
  const results: RunResult[] = [];
  const log = (line: string) => console.log(line);
  for (const fixture of chosen) {
    results.push(await runFixture({ harness, checks, fixture, exec, log }));
  }
  if (manifest.create !== undefined) {
    results.push(await runStarter({ harness, checks, exec, log }));
  }

  if (results.length === 0) {
    console.error(
      `No fixture applies to ${harnessDir}: no shared fixture matches its stacks and it has no fixtures of its own. Add fixtures/ to the harness.`,
    );
    return 1;
  }
  console.log("\nResults:");
  for (const r of results) {
    console.log(
      `  ${r.ok ? "passed" : "FAILED"}  ${r.scenario}${r.failedStep ? ` (${r.failedStep})` : ""}`,
    );
  }
  return results.every((r) => r.ok) ? 0 : 1;
}

async function main(): Promise<number> {
  const [command, ...rest] = process.argv.slice(2);
  switch (command) {
    case "scope":
      return scope(rest);
    case "index":
      return index(rest);
    case "toolchains":
      return toolchains(rest);
    case "validate":
      return validate(rest);
    case "fixtures":
      return fixtures(rest);
    default:
      console.error("Usage: cli.ts <scope|toolchains|validate|fixtures|index> [options]");
      return 2;
  }
}

process.exitCode = await main();
