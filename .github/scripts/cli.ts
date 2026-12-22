// Entry point the workflows call: `node .github/scripts/cli.ts <command> [options]`.
// Output is plain English; a non-zero exit means the pull request or merge must stop.

import { execFileSync, spawn } from "node:child_process";
import { appendFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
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

const exec: Exec = (argv, { cwd }) =>
  new Promise((resolve) => {
    const [cmd, ...rest] = argv;
    if (!cmd) return resolve(1);
    const child = spawn(cmd, rest, { cwd, stdio: "inherit" });
    child.on("error", (err) => {
      console.error(`Could not start "${cmd}": ${err.message}`);
      resolve(127);
    });
    child.on("close", (code) => resolve(code ?? 1));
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
  // The engine reads the tree; this script adds the history only the committed index holds.
  const scratch = mkdtempSync(join(tmpdir(), "harnessed-index-"));
  const raw = join(scratch, "next.json");
  const built = await exec(indexArgv(".", raw), { cwd: "." });
  if (built !== 0) {
    rmSync(scratch, { recursive: true, force: true });
    console.error("The engine could not build the index from the tree.");
    return 1;
  }
  const read = (file: string): LibraryIndex => JSON.parse(readFileSync(file, "utf8"));
  let previous: LibraryIndex | null = null;
  if (values.previous) {
    try {
      previous = read(values.previous);
    } catch {
      previous = null; // the very first index has no predecessor
    }
  }
  const next = read(raw);
  rmSync(scratch, { recursive: true, force: true });
  const { index: stamped, published } = stampIndex({ previous, next, now: values.now });
  writeFileSync(values.out, `${JSON.stringify(stamped, null, 2)}\n`);
  if (values["tags-out"]) {
    writeFileSync(values["tags-out"], published.map((p) => `${p.tag} ${p.commit}\n`).join(""));
  }
  for (const p of published) console.log(`Published ${p.tag} at ${p.commit}.`);
  if (published.length === 0) console.log("No new harness version in this merge.");
  return 0;
}

async function validate(argv: string[]): Promise<number> {
  const { values } = parseArgs({ args: argv, options: { harness: { type: "string" } } });
  if (!values.harness) {
    console.error("Usage: validate --harness harnesses/<name>");
    return 2;
  }
  return exec(validateArgv(values.harness), { cwd: "." });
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
  const stacks = Array.isArray(manifest.stacks) ? (manifest.stacks as string[]) : [];
  const checks = (manifest.checks ?? {}) as Record<string, unknown>;

  const chosen = selectFixtures(
    stacks,
    await loadFixtures("fixtures"),
    await loadFixtures(join(harnessDir, "fixtures")),
  );
  const results: RunResult[] = [];
  const log = (line: string) => console.log(line);
  for (const fixture of chosen) {
    results.push(await runFixture({ harnessDir, checks, fixture, exec, log }));
  }
  if (manifest.create !== undefined) {
    results.push(await runStarter({ harnessDir, checks, exec, log }));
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
    case "validate":
      return validate(rest);
    case "fixtures":
      return fixtures(rest);
    default:
      console.error("Usage: cli.ts <scope|validate|fixtures|index> [options]");
      return 2;
  }
}

process.exitCode = await main();
