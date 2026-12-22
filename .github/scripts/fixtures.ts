// Fixtures: sample repositories a harness is applied to in CI, and the checks run on the result.
//
// A fixture is a directory with a `fixture.json` next to its files:
//   { "description": "...", "stacks": ["pnpm", "monorepo"],
//     "targets": [{ "path": ".", "part": "root" }, { "path": "apps/web", "part": "package" }],
//     "install": ["pnpm", "install"] }          (install is optional)
// Shared fixtures live in `fixtures/`; a harness may add its own under `harnesses/<name>/fixtures/`.
// A shared fixture applies to a harness when every tag in the fixture's `stacks` is among the
// harness's own `stacks`, so adding a harness never means editing a shared file.

import { cp, mkdtemp, readdir, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { applyArgv, newArgv } from "./engine.ts";

export type Part = "root" | "package";

export interface Fixture {
  name: string;
  dir: string;
  description: string;
  stacks: string[];
  targets: { path: string; part: Part }[];
  install: string[] | null;
}

export type Exec = (argv: string[], options: { cwd: string }) => Promise<number>;

const CHECK_ORDER = ["lint", "typecheck", "test", "build", "format"] as const;

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((x) => typeof x === "string");
}

export function parseFixture(name: string, dir: string, raw: string): Fixture {
  const fail = (why: string): never => {
    throw new Error(`Fixture "${name}": fixture.json ${why}.`);
  };
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return fail("is not valid JSON");
  }
  if (typeof data !== "object" || data === null) return fail("must be a JSON object");
  const o = data as Record<string, unknown>;
  if (typeof o.description !== "string" || o.description === "") {
    return fail('needs a "description"');
  }
  if (!isStringArray(o.stacks)) return fail('needs "stacks", a list of strings');
  if (!Array.isArray(o.targets) || o.targets.length === 0) {
    return fail('needs at least one entry in "targets"');
  }
  const targets = o.targets.map((t: unknown) => {
    const x = (t ?? {}) as Record<string, unknown>;
    if (typeof x.path !== "string" || x.path.startsWith("/") || x.path.split("/").includes("..")) {
      return fail('has a target whose "path" is not a relative path inside the fixture');
    }
    if (x.part !== "root" && x.part !== "package") {
      return fail('has a target whose "part" is not "root" or "package"');
    }
    return { path: x.path, part: x.part as Part };
  });
  if (o.install !== undefined && (!isStringArray(o.install) || o.install.length === 0)) {
    return fail('"install" must be a command as a list of strings');
  }
  return {
    name,
    dir,
    description: o.description,
    stacks: o.stacks,
    targets,
    install: (o.install as string[] | undefined) ?? null,
  };
}

export async function loadFixtures(root: string): Promise<Fixture[]> {
  let entries: string[];
  try {
    entries = await readdir(root);
  } catch {
    return [];
  }
  const found: Fixture[] = [];
  for (const name of entries.sort()) {
    const dir = join(root, name);
    if (!(await stat(dir)).isDirectory()) continue;
    let raw: string;
    try {
      raw = await readFile(join(dir, "fixture.json"), "utf8");
    } catch {
      continue; // a directory without fixture.json is not a fixture
    }
    found.push(parseFixture(name, dir, raw));
  }
  return found;
}

/** Shared fixtures whose every stack tag the harness also carries, then the harness's own. */
export function selectFixtures(
  harnessStacks: string[],
  shared: Fixture[],
  own: Fixture[],
): Fixture[] {
  const mine = new Set(harnessStacks);
  const matching = shared.filter((f) => f.stacks.every((s) => mine.has(s)));
  return [...matching, ...own];
}

type Command = string[] | string;

/** The command a harness's `checks` entry gives for one part, or null when it has none. */
export function checkCommand(entry: unknown, part: Part): Command | null {
  if (typeof entry === "string" || isStringArray(entry)) return entry;
  if (typeof entry === "object" && entry !== null) {
    const forPart = (entry as Record<string, unknown>)[part];
    if (typeof forPart === "string" || isStringArray(forPart)) return forPart;
  }
  return null;
}

function toArgv(command: Command): string[] {
  // A string is the harness author's own shell line; an array is run as given, with no shell.
  return typeof command === "string" ? ["sh", "-c", command] : command;
}

/** Install command for a starter, found from what `harnessed new` left on disk. */
export async function detectInstall(dir: string): Promise<string[] | null> {
  const has = (file: string) =>
    stat(join(dir, file)).then(
      () => true,
      () => false,
    );
  if (await has("pnpm-lock.yaml")) return ["pnpm", "install", "--frozen-lockfile"];
  if (await has("package-lock.json")) return ["npm", "ci"];
  if (await has("yarn.lock")) return ["yarn", "install", "--immutable"];
  if (await has("bun.lock")) return ["bun", "install", "--frozen-lockfile"];
  if (await has("package.json")) return ["npm", "install"];
  return null; // Cargo and Go fetch what they need while they build
}

export interface RunResult {
  scenario: string;
  ok: boolean;
  failedStep?: string;
}

async function step(
  exec: Exec,
  log: (line: string) => void,
  label: string,
  argv: string[],
  cwd: string,
): Promise<boolean> {
  log(`\n--- ${label}: ${argv.join(" ")}`);
  const code = await exec(argv, { cwd });
  if (code !== 0) log(`--- ${label} failed with exit code ${code}`);
  return code === 0;
}

async function runChecks(
  exec: Exec,
  log: (line: string) => void,
  checks: Record<string, unknown>,
  part: Part,
  cwd: string,
  // A project made by `harnessed new` is root and package at once.
  alsoPart?: Part,
): Promise<string | null> {
  for (const kind of CHECK_ORDER) {
    const command =
      checkCommand(checks[kind], part) ?? (alsoPart ? checkCommand(checks[kind], alsoPart) : null);
    if (!command) continue;
    if (!(await step(exec, log, `check ${kind}`, toArgv(command), cwd))) return `check ${kind}`;
  }
  return null;
}

/** Applies one harness to one fixture in a scratch copy and runs the harness's checks on it. */
export async function runFixture(args: {
  harnessDir: string;
  checks: Record<string, unknown>;
  fixture: Fixture;
  exec: Exec;
  log: (line: string) => void;
}): Promise<RunResult> {
  const { checks, fixture, exec, log } = args;
  // The engine runs inside the scratch copy, so the harness path must not depend on the cwd.
  const harnessDir = resolve(args.harnessDir);
  const scenario = `fixture ${fixture.name}`;
  const scratch = await mkdtemp(join(tmpdir(), "harnessed-fixture-"));
  try {
    await cp(fixture.dir, scratch, { recursive: true });
    // The engine builds its branch from HEAD, so the copy must be a repository with one commit.
    const git = ["git", "-c", "core.hooksPath=/dev/null"];
    const identity = ["-c", "user.name=fixtures", "-c", "user.email=fixtures@invalid"];
    const setup: string[][] = [
      [...git, "init", "-q", "-b", "main"],
      [...git, "add", "-A"],
      [...git, ...identity, "commit", "-q", "-m", "fixture"],
    ];
    for (const argv of setup) {
      if (!(await step(exec, log, "prepare", argv, scratch))) {
        return { scenario, ok: false, failedStep: "prepare" };
      }
    }
    for (const target of fixture.targets) {
      const label = `apply to ${target.path}`;
      if (!(await step(exec, log, label, applyArgv(harnessDir, target.path), scratch))) {
        return { scenario, ok: false, failedStep: label };
      }
    }
    if (fixture.install && !(await step(exec, log, "install", fixture.install, scratch))) {
      return { scenario, ok: false, failedStep: "install" };
    }
    for (const target of fixture.targets) {
      const failed = await runChecks(exec, log, checks, target.part, join(scratch, target.path));
      if (failed) return { scenario, ok: false, failedStep: `${failed} in ${target.path}` };
    }
    return { scenario, ok: true };
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}

/** A starter must lint, typecheck, test and build straight from `harnessed new` (plan, 8.2). */
export async function runStarter(args: {
  harnessDir: string;
  checks: Record<string, unknown>;
  exec: Exec;
  log: (line: string) => void;
}): Promise<RunResult> {
  const { checks, exec, log } = args;
  const harnessDir = resolve(args.harnessDir);
  const scenario = "starter";
  const scratch = await mkdtemp(join(tmpdir(), "harnessed-starter-"));
  const project = join(scratch, "app");
  try {
    if (!(await step(exec, log, "new", newArgv(harnessDir, project), scratch))) {
      return { scenario, ok: false, failedStep: "new" };
    }
    const install = await detectInstall(project);
    if (install && !(await step(exec, log, "install", install, project))) {
      return { scenario, ok: false, failedStep: "install" };
    }
    const failed = await runChecks(exec, log, checks, "root", project, "package");
    return failed ? { scenario, ok: false, failedStep: failed } : { scenario, ok: true };
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}
