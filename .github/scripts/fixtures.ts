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
import { join } from "node:path";
import {
  type Acceptance,
  applyArgv,
  applyPlanArgv,
  type HarnessRef,
  newCreateArgv,
  newPlanArgv,
  newResumeArgv,
} from "./engine.ts";
import {
  checkCreate,
  checkItem,
  describeCreate,
  describeItem,
  explainStatus,
  type Output,
  type Plan,
  parseOutput,
} from "./engine-output.ts";

export type Part = "root" | "package";

export interface Fixture {
  name: string;
  dir: string;
  description: string;
  stacks: string[];
  targets: { path: string; part: Part }[];
  install: string[] | null;
}

/**
 * Runs a command. With `capture`, stdout is returned instead of shown (the engine's JSON
 * document); stderr is always shown.
 */
export type Exec = (
  argv: string[],
  options: { cwd: string; capture?: boolean },
) => Promise<{ code: number; stdout: string }>;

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

/**
 * The command a harness's `checks` gives for one kind in one part, or null when it has none.
 * The engine's format: `{ root?: { lint?, typecheck?, test?, build?, format? }, package?: {...} }`,
 * each a shell line.
 */
export function checkCommand(checks: unknown, part: Part, kind: string): string | null {
  if (typeof checks !== "object" || checks === null) return null;
  const forPart = (checks as Record<string, unknown>)[part];
  if (typeof forPart !== "object" || forPart === null) return null;
  const command = (forPart as Record<string, unknown>)[kind];
  return typeof command === "string" && command !== "" ? command : null;
}

const MANAGERS = ["pnpm", "npm", "yarn", "bun"] as const;
type Manager = (typeof MANAGERS)[number];

const LOCKFILES: Record<Manager, string> = {
  pnpm: "pnpm-lock.yaml",
  npm: "package-lock.json",
  yarn: "yarn.lock",
  bun: "bun.lock",
};

const INSTALL: Record<Manager, { frozen: string[]; fresh: string[] }> = {
  pnpm: { frozen: ["pnpm", "install", "--frozen-lockfile"], fresh: ["pnpm", "install"] },
  npm: { frozen: ["npm", "ci"], fresh: ["npm", "install"] },
  yarn: { frozen: ["yarn", "install", "--immutable"], fresh: ["yarn", "install"] },
  bun: { frozen: ["bun", "install", "--frozen-lockfile"], fresh: ["bun", "install"] },
};

function asManager(name: string | undefined): Manager | null {
  return MANAGERS.find((m) => m === name) ?? null;
}

/**
 * Install command for a starter, found from what `harnessed new` left on disk, in the engine's
 * order: `packageManager` in package.json, then the lockfile, then the manager that ran `create`
 * (a starter told not to install has no lockfile yet).
 */
export async function detectInstall(
  dir: string,
  createArgv: readonly string[] = [],
): Promise<string[] | null> {
  const has = (file: string) =>
    stat(join(dir, file)).then(
      () => true,
      () => false,
    );
  let declared: Manager | null;
  try {
    const pkg: unknown = JSON.parse(await readFile(join(dir, "package.json"), "utf8"));
    const field = typeof pkg === "object" && pkg !== null ? Reflect.get(pkg, "packageManager") : "";
    declared = typeof field === "string" ? asManager(field.split("@")[0]) : null;
  } catch {
    return null; // no package.json: Cargo and Go fetch what they need while they build
  }
  let locked: Manager | null = null;
  for (const m of MANAGERS) {
    if (locked === null && (await has(LOCKFILES[m]))) locked = m;
  }
  const ran = asManager(createArgv[0] === "npx" ? "npm" : createArgv[0]);
  const manager = declared ?? locked ?? ran ?? "npm";
  return (await has(LOCKFILES[manager])) ? INSTALL[manager].frozen : INSTALL[manager].fresh;
}

export interface RunResult {
  scenario: string;
  ok: boolean;
  failedStep?: string;
}

type Log = (line: string) => void;

async function step(exec: Exec, log: Log, label: string, argv: string[], cwd: string) {
  log(`\n--- ${label}: ${argv.join(" ")}`);
  const { code } = await exec(argv, { cwd });
  if (code !== 0) log(`--- ${label} failed with exit code ${code}`);
  return code === 0;
}

/**
 * Runs one engine command with `--json` and returns its document when its status is one of
 * `wanted`; otherwise logs why and returns null. The status decides, not the exit code: `new`
 * exits with 3 when it stops for answers, which is the expected middle step.
 */
async function engineStep(
  exec: Exec,
  log: Log,
  label: string,
  argv: string[],
  cwd: string,
  wanted: readonly string[],
): Promise<Output | null> {
  log(`\n--- ${label}: ${argv.join(" ")}`);
  const { code, stdout } = await exec(argv, { cwd, capture: true });
  let out: Output;
  try {
    out = parseOutput(stdout);
  } catch (error) {
    log(`--- ${label} failed with exit code ${code}`);
    log(error instanceof Error ? error.message : String(error));
    return null;
  }
  if (!wanted.includes(out.status)) {
    log(`--- ${label} failed with exit code ${code}`);
    for (const line of explainStatus(out)) log(line);
    return null;
  }
  return out;
}

/**
 * Checks every executable item of a plan against its source and logs it, so the log shows a
 * reviewer exactly what CI accepted and ran. Returns the acceptances, or null when one fails.
 */
function acceptPlan(log: Log, plan: Plan): Acceptance[] | null {
  for (const warning of plan.warnings) log(`warning: ${warning}`);
  for (const d of plan.decisions) {
    log(`decision on ${d.path}: ${d.detail} -> ${d.chosen}${d.defaulted ? " (default)" : ""}`);
  }
  if (!plan.ok) {
    log("The plan cannot be written:");
    for (const line of explainStatus({ status: "blocked", plan })) log(line);
    return null;
  }
  const problems = plan.items.map(checkItem).filter((p): p is string => p !== null);
  if (problems.length > 0) {
    log("Refused: an executable item's hash does not match its source.");
    for (const p of problems) log(`  ${p}`);
    return null;
  }
  if (plan.items.length === 0) {
    log("The plan has no executable items.");
  } else {
    log(`Accepting ${plan.items.length} executable item(s), each by its hash:`);
    for (const item of plan.items) for (const line of describeItem(item)) log(line);
  }
  log(`Confirming plan ${plan.planHash}.`);
  return plan.items.map((item) => ({ id: item.id, sha256: item.sha256 }));
}

/** Logs what a written run did; false when a script failed or wrote what nobody accepted. */
function reportResult(log: Log, out: Output): boolean {
  const result = out.result;
  if (!result?.written) {
    log("The engine reported no write.");
    return false;
  }
  log(`Wrote ${result.files.length} file(s).`);
  let ok = true;
  for (const run of result.scripts) {
    log(`script ${run.id}: ${run.argv.join(" ")} exited with ${run.exitCode ?? "a signal"}`);
    for (const line of `${run.stdout}${run.stderr}`.trimEnd().split("\n")) {
      if (line) log(`    ${line}`);
    }
    if (run.exitCode !== 0) ok = false;
  }
  if (result.unreviewed.length > 0) {
    log("Refused: scripts wrote executable content that was not in the plan:");
    for (const path of result.unreviewed) log(`  ${path}`);
    ok = false;
  }
  return ok;
}

/** Plans the apply to one target, checks and accepts its items, then writes exactly that plan. */
async function applyTarget(
  exec: Exec,
  log: Log,
  ref: HarnessRef,
  target: string,
  cwd: string,
): Promise<boolean> {
  const planned = await engineStep(
    exec,
    log,
    `plan the apply to ${target}`,
    applyPlanArgv(ref, target),
    cwd,
    ["planned", "nothing-to-do"],
  );
  if (!planned) return false;
  if (planned.status === "nothing-to-do") {
    log("Nothing to apply.");
    return true;
  }
  if (!planned.plan) {
    log("The engine printed no plan.");
    return false;
  }
  const accepted = acceptPlan(log, planned.plan);
  if (!accepted) return false;
  const written = await engineStep(
    exec,
    log,
    `apply to ${target}`,
    applyArgv(ref, target, accepted, planned.plan.planHash),
    cwd,
    ["written"],
  );
  return written !== null && reportResult(log, written);
}

async function runChecks(
  exec: Exec,
  log: Log,
  checks: unknown,
  part: Part,
  cwd: string,
  // A project made by `harnessed new` is root and package at once.
  alsoPart?: Part,
): Promise<{ failed: string | null; ran: number }> {
  let ran = 0;
  for (const kind of CHECK_ORDER) {
    const command =
      checkCommand(checks, part, kind) ?? (alsoPart ? checkCommand(checks, alsoPart, kind) : null);
    if (!command) continue;
    ran += 1;
    // The harness author's own shell line, as the engine's format defines it.
    if (!(await step(exec, log, `check ${kind}`, ["sh", "-c", command], cwd))) {
      return { failed: `check ${kind}`, ran };
    }
  }
  return { failed: null, ran };
}

// A scenario that ran no check proves nothing, and once let every harness pass unchecked.
const NO_CHECK = "no check ran: the harness declares none for these parts";

/** Applies one harness to one fixture in a scratch copy and runs the harness's checks on it. */
export async function runFixture(args: {
  harness: HarnessRef;
  checks: unknown;
  fixture: Fixture;
  exec: Exec;
  log: Log;
}): Promise<RunResult> {
  const { harness, checks, fixture, exec, log } = args;
  const scenario = `fixture ${fixture.name}`;
  const scratch = await mkdtemp(join(tmpdir(), "harnessed-fixture-"));
  try {
    // fixture.json describes the fixture to CI; it is not part of the repository a harness sees.
    const meta = join(fixture.dir, "fixture.json");
    await cp(fixture.dir, scratch, { recursive: true, filter: (source) => source !== meta });
    // The engine reads the target's workspace from a repository with a commit.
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
      if (!(await applyTarget(exec, log, harness, target.path, scratch))) {
        return { scenario, ok: false, failedStep: `apply to ${target.path}` };
      }
    }
    if (fixture.install && !(await step(exec, log, "install", fixture.install, scratch))) {
      return { scenario, ok: false, failedStep: "install" };
    }
    let ran = 0;
    for (const target of fixture.targets) {
      const run = await runChecks(exec, log, checks, target.part, join(scratch, target.path));
      if (run.failed) return { scenario, ok: false, failedStep: `${run.failed} in ${target.path}` };
      ran += run.ran;
    }
    return ran > 0 ? { scenario, ok: true } : { scenario, ok: false, failedStep: NO_CHECK };
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}

/**
 * `harnessed new` in the engine's three calls: read `create` and run nothing; run the accepted
 * `create`, which stops with the plan of the apply over what it made; resume with that plan's
 * items accepted. Returns the step that failed, if one did, and the argv `create` ran.
 */
async function newProject(
  exec: Exec,
  log: Log,
  ref: HarnessRef,
  project: string,
  cwd: string,
): Promise<{ failed: string | null; argv: string[] }> {
  const failed = (step: string) => ({ failed: step, argv: [] });
  const first = await engineStep(exec, log, "plan new", newPlanArgv(ref, project), cwd, [
    "planned",
  ]);
  if (!first) return failed("plan new");
  const create = first.create;
  if (!create) {
    log("The engine printed no create item.");
    return failed("plan new");
  }
  const problem = checkCreate(create);
  if (problem) {
    log(`Refused: ${problem}`);
    return failed("plan new");
  }
  log("Accepting the starter's create command by its hash:");
  for (const line of describeCreate(create)) log(line);

  const created = await engineStep(
    exec,
    log,
    "create",
    newCreateArgv(ref, create.version, project, create.sha256),
    cwd,
    ["needs-answers", "written", "nothing-to-do"],
  );
  if (!created) return failed("create");
  if (created.status !== "needs-answers") {
    const bad = created.status === "written" && !reportResult(log, created);
    return { failed: bad ? "create" : null, argv: create.argv };
  }
  if (!created.plan) {
    log("The engine printed no plan for the apply.");
    return failed("create");
  }
  const accepted = acceptPlan(log, created.plan);
  if (!accepted) return failed("apply to the new project");
  const written = await engineStep(
    exec,
    log,
    "apply to the new project",
    newResumeArgv(ref, create.version, project, accepted, created.plan.planHash),
    cwd,
    ["written"],
  );
  const ok = written !== null && reportResult(log, written);
  return { failed: ok ? null : "apply to the new project", argv: create.argv };
}

/** A starter must lint, typecheck, test and build straight from `harnessed new` (plan, 8.2). */
export async function runStarter(args: {
  harness: HarnessRef;
  checks: unknown;
  exec: Exec;
  log: Log;
}): Promise<RunResult> {
  const { harness, checks, exec, log } = args;
  const scenario = "starter";
  const scratch = await mkdtemp(join(tmpdir(), "harnessed-starter-"));
  const project = join(scratch, "app");
  try {
    const made = await newProject(exec, log, harness, project, scratch);
    if (made.failed) return { scenario, ok: false, failedStep: made.failed };
    const install = await detectInstall(project, made.argv);
    if (install && !(await step(exec, log, "install", install, project))) {
      return { scenario, ok: false, failedStep: "install" };
    }
    const run = await runChecks(exec, log, checks, "root", project, "package");
    if (run.failed) return { scenario, ok: false, failedStep: run.failed };
    return run.ran > 0 ? { scenario, ok: true } : { scenario, ok: false, failedStep: NO_CHECK };
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}
