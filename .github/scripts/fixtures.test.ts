import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { sha256 } from "./engine-output.ts";
import {
  checkCommand,
  detectInstall,
  type Exec,
  type Fixture,
  loadFixtures,
  parseFixture,
  runFixture,
  runStarter,
  selectFixtures,
} from "./fixtures.ts";
import { compareSemver } from "./semver.ts";

const fixture = (name: string, stacks: string[]): Fixture => ({
  name,
  dir: `fixtures/${name}`,
  description: name,
  stacks,
  targets: [{ path: ".", part: "root" }],
  install: null,
});

describe("selectFixtures", () => {
  const shared = [
    fixture("ts-single", ["typescript"]),
    fixture("pnpm-monorepo", ["pnpm", "monorepo"]),
    fixture("cargo-workspace", ["rust", "cargo"]),
  ];

  it("takes shared fixtures whose every tag the harness carries, then its own", () => {
    const own = [fixture("mine", [])];
    const picked = selectFixtures(["react", "vite", "typescript"], shared, own);
    assert.deepEqual(
      picked.map((f) => f.name),
      ["ts-single", "mine"],
    );
  });

  it("matches a monorepo fixture only for a harness that claims both tags", () => {
    const picked = selectFixtures(["pnpm", "monorepo"], shared, []);
    assert.deepEqual(
      picked.map((f) => f.name),
      ["pnpm-monorepo"],
    );
  });
});

describe("parseFixture", () => {
  const ok = {
    description: "d",
    stacks: ["typescript"],
    targets: [{ path: "apps/web", part: "package" }],
  };

  it("reads a valid fixture", () => {
    const f = parseFixture(
      "x",
      "fixtures/x",
      JSON.stringify({ ...ok, install: ["pnpm", "install"] }),
    );
    assert.deepEqual(f.install, ["pnpm", "install"]);
    assert.deepEqual(f.targets, [{ path: "apps/web", part: "package" }]);
  });

  it("refuses a target path that leaves the fixture", () => {
    const bad = { ...ok, targets: [{ path: "../x", part: "root" }] };
    assert.throws(() => parseFixture("x", "d", JSON.stringify(bad)), /not a relative path/);
  });

  it("refuses an unknown part and empty targets", () => {
    const part = { ...ok, targets: [{ path: ".", part: "both" }] };
    assert.throws(() => parseFixture("x", "d", JSON.stringify(part)), /"part"/);
    assert.throws(() => parseFixture("x", "d", JSON.stringify({ ...ok, targets: [] })), /targets/);
  });
});

describe("checkCommand", () => {
  it("reads the engine's per-part checks", () => {
    const checks = { root: { lint: "pnpm lint" }, package: { test: "cargo test", build: "" } };
    assert.equal(checkCommand(checks, "root", "lint"), "pnpm lint");
    assert.equal(checkCommand(checks, "package", "test"), "cargo test");
    assert.equal(checkCommand(checks, "package", "lint"), null);
    assert.equal(checkCommand(checks, "package", "build"), null);
    assert.equal(checkCommand(undefined, "root", "lint"), null);
  });
});

describe("detectInstall", () => {
  it("follows packageManager, then the lockfile, then the manager that ran create", async () => {
    const dir = await mkdtemp(join(tmpdir(), "fixtures-test-"));
    try {
      assert.equal(await detectInstall(dir), null, "no package.json: nothing to install");
      await writeFile(join(dir, "package.json"), "{}");
      assert.deepEqual(await detectInstall(dir, ["pnpm", "dlx", "create-vite@9.4.2"]), [
        "pnpm",
        "install",
      ]);
      assert.deepEqual(await detectInstall(dir), ["npm", "install"]);
      await writeFile(join(dir, "yarn.lock"), "");
      assert.deepEqual(await detectInstall(dir, ["pnpm"]), ["yarn", "install", "--immutable"]);
      await writeFile(join(dir, "package.json"), '{ "packageManager": "pnpm@12.30.1" }');
      assert.deepEqual(await detectInstall(dir), ["pnpm", "install"]);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

const SCRIPT = "#!/bin/sh\nexit 0\n";
const SCRIPT_SHA = sha256(SCRIPT);
const PLAN_HASH = `sha256:${"b".repeat(64)}`;

function planDoc(itemSha: string = SCRIPT_SHA, status = "planned") {
  return {
    schema: 1,
    command: "apply",
    status,
    plan: {
      op: "apply",
      planHash: PLAN_HASH,
      ok: true,
      items: [
        {
          id: "file:hook.sh",
          kind: "hook-script",
          harness: "public/demo",
          sha256: itemSha,
          content: SCRIPT,
          source: {
            type: "file",
            path: "hook.sh",
            executable: true,
            encoding: "utf8",
            data: SCRIPT,
          },
          links: [],
        },
      ],
      declined: [],
      writes: [],
      decisions: [],
      conflicts: [],
      stops: [],
      scripts: [],
      warnings: [],
    },
  };
}

const writtenDoc = {
  schema: 1,
  command: "apply",
  status: "written",
  result: {
    written: true,
    here: true,
    files: ["hook.sh"],
    leftOut: [],
    kept: [],
    scripts: [],
    unreviewed: [],
  },
};

/** A fake engine: answers each harnessed call with the document `answer` gives, records all. */
function fakeExec(answer: (argv: string[]) => object) {
  const calls: { argv: string[]; cwd: string }[] = [];
  const exec: Exec = async (argv, { cwd }) => {
    calls.push({ argv, cwd });
    if (argv[0] !== "harnessed") return { code: 0, stdout: "" };
    return { code: 0, stdout: JSON.stringify(answer(argv)) };
  };
  return { calls, exec };
}

const HARNESS = { id: "public/demo", library: "/library" };

async function demoFixture(root: string, targets: object[]) {
  await mkdir(join(root, "demo", "apps", "web"), { recursive: true });
  await writeFile(
    join(root, "demo", "fixture.json"),
    JSON.stringify({ description: "demo", stacks: [], targets, install: ["pnpm", "install"] }),
  );
  await writeFile(join(root, "demo", "apps", "web", "package.json"), "{}");
  await mkdir(join(root, "not-a-fixture"));
  const [demo, ...rest] = await loadFixtures(root);
  assert.equal(rest.length, 0);
  assert.ok(demo);
  return demo;
}

describe("runFixture", () => {
  it("plans, checks each item's hash, accepts it by hash, then runs the checks in order", async () => {
    const root = await mkdtemp(join(tmpdir(), "fixtures-test-"));
    try {
      const demo = await demoFixture(root, [{ path: "apps/web", part: "package" }]);
      const { calls, exec } = fakeExec((argv) =>
        argv.includes("--dry-run") ? planDoc() : writtenDoc,
      );
      const logged: string[] = [];
      const result = await runFixture({
        harness: HARNESS,
        checks: { package: { test: "pnpm test", lint: "pnpm lint" }, root: { build: "no" } },
        fixture: demo,
        exec,
        log: (line) => logged.push(line),
      });
      assert.deepEqual(result, { scenario: "fixture demo", ok: true });
      const lines = calls.map((c) => c.argv.join(" "));
      const plan = lines.indexOf(
        "harnessed apply public/demo --library /library --here --target apps/web --dry-run --json",
      );
      assert.ok(plan > 0, "the plan comes after the repository is prepared");
      assert.equal(
        lines[plan + 1],
        `harnessed apply public/demo --library /library --here --target apps/web --accept file:hook.sh=${SCRIPT_SHA} --plan-hash ${PLAN_HASH} --json`,
      );
      assert.ok(lines.indexOf("pnpm install") > plan + 1);
      assert.ok(lines.indexOf("sh -c pnpm lint") < lines.indexOf("sh -c pnpm test"), "lint first");
      assert.ok(!lines.includes("sh -c no"), "a root check does not run on a package target");
      assert.ok(calls.at(-1)?.cwd.endsWith(join("apps", "web")), "checks run inside the target");
      assert.ok(logged.includes("  file:hook.sh"), "the log names each accepted item");
      assert.ok(logged.includes("      | exit 0"), "the log shows what the item runs");
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("refuses an item whose hash is not its source's, and writes nothing", async () => {
    const root = await mkdtemp(join(tmpdir(), "fixtures-test-"));
    try {
      const demo = await demoFixture(root, [{ path: ".", part: "root" }]);
      const { calls, exec } = fakeExec(() => planDoc(`sha256:${"0".repeat(64)}`));
      const result = await runFixture({
        harness: HARNESS,
        checks: { root: { lint: "a" } },
        fixture: demo,
        exec,
        log: () => {},
      });
      assert.deepEqual(result, { scenario: "fixture demo", ok: false, failedStep: "apply to ." });
      assert.equal(calls.filter((c) => c.argv.includes("--accept")).length, 0);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("stops at the first failing check, and fails a scenario that ran none", async () => {
    const root = await mkdtemp(join(tmpdir(), "fixtures-test-"));
    try {
      const demo = await demoFixture(root, [{ path: ".", part: "root" }]);
      const answer = (argv: string[]) => (argv.includes("--dry-run") ? planDoc() : writtenDoc);
      const { exec } = fakeExec(answer);
      const failing: Exec = async (argv, options) =>
        argv.join(" ") === "sh -c a test" ? { code: 1, stdout: "" } : exec(argv, options);
      const checks = { root: { lint: "a lint", test: "a test", build: "a build" } };
      const result = await runFixture({
        harness: HARNESS,
        checks,
        fixture: demo,
        exec: failing,
        log: () => {},
      });
      assert.deepEqual(result, {
        scenario: "fixture demo",
        ok: false,
        failedStep: "check test in .",
      });
      const none = await runFixture({
        harness: HARNESS,
        checks: { package: { lint: "a lint" } },
        fixture: demo,
        exec,
        log: () => {},
      });
      assert.equal(none.ok, false);
      assert.match(none.failedStep ?? "", /no check ran/);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});

describe("runStarter", () => {
  it("follows the engine's three calls for new, accepting create and each item by hash", async () => {
    const argv = ["pnpm", "dlx", "create-vite@9.4.2", "app"];
    const createSha = sha256(JSON.stringify(argv));
    const create = {
      id: "create",
      kind: "create",
      harness: "public/demo",
      version: "1.2.0",
      sha256: createSha,
      argv,
      content: argv.join(" "),
      network: true,
      expects: ["package.json"],
    };
    const { calls, exec } = fakeExec((a) => {
      if (a.includes("--dry-run")) return { schema: 1, command: "new", status: "planned", create };
      if (a.includes("--resume")) return { ...writtenDoc, command: "new" };
      return { ...planDoc(), command: "new", status: "needs-answers", create };
    });
    const result = await runStarter({
      harness: HARNESS,
      checks: { package: { test: "pnpm test" } },
      exec,
      log: () => {},
    });
    assert.deepEqual(result, { scenario: "starter", ok: true });
    const engine = calls.filter((c) => c.argv[0] === "harnessed").map((c) => c.argv);
    assert.equal(engine.length, 3);
    const [plan, run, resume] = engine;
    const project = plan?.[3] ?? "";
    assert.ok(project.endsWith(`${join("/", "app")}`));
    assert.deepEqual(plan, [
      "harnessed",
      "new",
      "public/demo",
      project,
      "--library",
      "/library",
      "--dry-run",
      "--json",
    ]);
    assert.deepEqual(run, [
      "harnessed",
      "new",
      "public/demo@1.2.0",
      project,
      "--library",
      "/library",
      "--accept",
      `create=${createSha}`,
      "--json",
    ]);
    assert.deepEqual(resume, [
      "harnessed",
      "new",
      "public/demo@1.2.0",
      project,
      "--library",
      "/library",
      "--resume",
      "--accept",
      `file:hook.sh=${SCRIPT_SHA}`,
      "--plan-hash",
      PLAN_HASH,
      "--json",
    ]);
  });

  it("refuses a create whose hash is not its argv's", async () => {
    const { calls, exec } = fakeExec(() => ({
      schema: 1,
      command: "new",
      status: "planned",
      create: {
        id: "create",
        kind: "create",
        harness: "public/demo",
        version: "1.0.0",
        sha256: sha256('["something","else"]'),
        argv: ["go", "mod", "init"],
        content: "go mod init",
        network: false,
        expects: [],
      },
    }));
    const result = await runStarter({ harness: HARNESS, checks: {}, exec, log: () => {} });
    assert.deepEqual(result, { scenario: "starter", ok: false, failedStep: "plan new" });
    assert.equal(calls.length, 1, "create never runs");
  });
});

describe("compareSemver", () => {
  it("orders releases and pre-releases", () => {
    assert.ok(compareSemver("1.10.0", "1.9.0") > 0);
    assert.ok(compareSemver("1.0.0-rc.1", "1.0.0") < 0);
    assert.ok(compareSemver("1.0.0-rc.2", "1.0.0-rc.10") < 0);
    assert.equal(compareSemver("2.0.0", "2.0.0"), 0);
    assert.throws(() => compareSemver("1.0", "1.0.0"));
  });
});
