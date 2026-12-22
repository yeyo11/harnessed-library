import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, it } from "node:test";
import {
  checkCommand,
  type Exec,
  type Fixture,
  loadFixtures,
  parseFixture,
  runFixture,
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
  it("accepts a plain command and a per-part object", () => {
    assert.equal(checkCommand("pnpm lint", "root"), "pnpm lint");
    assert.deepEqual(checkCommand(["cargo", "test"], "package"), ["cargo", "test"]);
    assert.equal(checkCommand({ root: "a", package: "b" }, "package"), "b");
    assert.equal(checkCommand({ root: "a" }, "package"), null);
    assert.equal(checkCommand(undefined, "root"), null);
  });
});

describe("loadFixtures and runFixture", () => {
  it("applies the harness to a scratch copy and runs the checks in order", async () => {
    const root = await mkdtemp(join(tmpdir(), "fixtures-test-"));
    try {
      await mkdir(join(root, "demo", "apps", "web"), { recursive: true });
      await writeFile(
        join(root, "demo", "fixture.json"),
        JSON.stringify({
          description: "demo",
          stacks: ["typescript"],
          targets: [{ path: "apps/web", part: "package" }],
          install: ["pnpm", "install"],
        }),
      );
      await writeFile(join(root, "demo", "apps", "web", "package.json"), "{}");
      await mkdir(join(root, "not-a-fixture"));

      const [demo, ...rest] = await loadFixtures(root);
      assert.equal(rest.length, 0);
      assert.ok(demo);

      const calls: { argv: string[]; cwd: string }[] = [];
      const exec: Exec = async (argv, { cwd }) => {
        calls.push({ argv, cwd });
        return 0;
      };
      const result = await runFixture({
        harnessDir: "harnesses/demo",
        checks: { test: ["pnpm", "test"], lint: { package: "pnpm lint" }, build: null },
        fixture: demo,
        exec,
        log: () => {},
      });
      assert.deepEqual(result, { scenario: "fixture demo", ok: true });
      const lines = calls.map((c) => c.argv.join(" "));
      const apply = lines.findIndex((l) =>
        l.startsWith(`harnessed apply ${resolve("harnesses/demo")} --here --target apps/web`),
      );
      assert.ok(apply > 0, "apply runs after the repository is prepared");
      assert.ok(lines.indexOf("pnpm install") > apply);
      assert.ok(lines.indexOf("sh -c pnpm lint") < lines.indexOf("pnpm test"), "lint before test");
      assert.ok(calls.at(-1)?.cwd.endsWith(join("apps", "web")), "checks run inside the target");
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("stops at the first failing step and says which", async () => {
    const root = await mkdtemp(join(tmpdir(), "fixtures-test-"));
    try {
      await mkdir(join(root, "demo"));
      await writeFile(
        join(root, "demo", "fixture.json"),
        JSON.stringify({
          description: "demo",
          stacks: [],
          targets: [{ path: ".", part: "root" }],
        }),
      );
      const [demo] = await loadFixtures(root);
      assert.ok(demo);
      const exec: Exec = async (argv) => (argv.includes("test") ? 1 : 0);
      const result = await runFixture({
        harnessDir: "h",
        checks: { lint: ["a", "lint"], test: ["a", "test"], build: ["a", "build"] },
        fixture: demo,
        exec,
        log: () => {},
      });
      assert.deepEqual(result, {
        scenario: "fixture demo",
        ok: false,
        failedStep: "check test in .",
      });
    } finally {
      await rm(root, { recursive: true, force: true });
    }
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
