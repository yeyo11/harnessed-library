import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { checkScope } from "./scope.ts";

const manifest = (id: string, version: string) => JSON.stringify({ id, version });

function run(
  changedPaths: string[],
  files: { base?: Record<string, string>; head?: Record<string, string> },
) {
  return checkScope({
    changedPaths,
    readBase: (p) => files.base?.[p] ?? null,
    readHead: (p) => files.head?.[p] ?? null,
  });
}

describe("checkScope", () => {
  it("accepts a new harness", () => {
    const r = run(["harnesses/react-vite/harness.json", "harnesses/react-vite/README.md"], {
      head: { "harnesses/react-vite/harness.json": manifest("public/react-vite", "1.0.0") },
    });
    assert.deepEqual(r, { ok: true, harness: "react-vite", errors: [] });
  });

  it("accepts a changed harness with a bumped version", () => {
    const path = "harnesses/go/harness.json";
    const r = run([path], {
      base: { [path]: manifest("public/go", "1.0.0") },
      head: { [path]: manifest("public/go", "1.0.1") },
    });
    assert.equal(r.ok, true);
  });

  it("refuses a change that keeps the version", () => {
    const path = "harnesses/go/harness.json";
    const r = run([path, "harnesses/go/files/root/x"], {
      base: { [path]: manifest("public/go", "1.0.0") },
      head: { [path]: manifest("public/go", "1.0.0") },
    });
    assert.equal(r.ok, false);
    assert.match(r.errors.join("\n"), /does not go past the published 1\.0\.0/);
  });

  it("refuses a version that goes down", () => {
    const path = "harnesses/go/harness.json";
    const r = run([path], {
      base: { [path]: manifest("public/go", "1.2.0") },
      head: { [path]: manifest("public/go", "1.1.9") },
    });
    assert.equal(r.ok, false);
  });

  it("refuses two harnesses in one pull request", () => {
    const r = run(["harnesses/go/harness.json", "harnesses/rust/harness.json"], {
      head: {
        "harnesses/go/harness.json": manifest("public/go", "1.0.0"),
        "harnesses/rust/harness.json": manifest("public/rust", "1.0.0"),
      },
    });
    assert.equal(r.ok, false);
    assert.equal(r.harness, null);
    assert.match(r.errors[0] ?? "", /changes 2 harnesses \(go, rust\)/);
  });

  it("refuses a harness mixed with other files", () => {
    const r = run(["harnesses/go/harness.json", "fixtures/ts-single/package.json"], {
      head: { "harnesses/go/harness.json": manifest("public/go", "1.0.0") },
    });
    assert.equal(r.ok, false);
    assert.match(r.errors.join("\n"), /fixtures\/ts-single\/package\.json/);
  });

  it("refuses a hand edit of index.json beyond the revoked list", () => {
    const r = run(["index.json"], {
      base: { "index.json": JSON.stringify({ harnesses: [], revoked: [] }) },
      head: { "index.json": JSON.stringify({ harnesses: [{ id: "x" }], revoked: [] }) },
    });
    assert.equal(r.ok, false);
    assert.match(r.errors[0] ?? "", /only its "revoked" list/);
  });

  it("accepts an edit of the revoked list alone", () => {
    const r = run(["index.json"], {
      base: { "index.json": JSON.stringify({ harnesses: [], revoked: [] }) },
      head: {
        "index.json": JSON.stringify({ harnesses: [], revoked: [{ id: "public/go" }] }),
      },
    });
    assert.equal(r.ok, true);
    assert.equal(r.harness, null);
  });

  it("refuses to delete a harness and points to revocation", () => {
    const r = run(["harnesses/go/harness.json"], {
      base: { "harnesses/go/harness.json": manifest("public/go", "1.0.0") },
    });
    assert.equal(r.ok, false);
    assert.match(r.errors[0] ?? "", /revoke it in index\.json/);
  });

  it("refuses an id that does not match the directory", () => {
    const r = run(["harnesses/go/harness.json"], {
      head: { "harnesses/go/harness.json": manifest("acme/go", "1.0.0") },
    });
    assert.equal(r.ok, false);
    assert.match(r.errors[0] ?? "", /must be "public\/go"/);
  });

  it("refuses a manifest without a valid version", () => {
    const r = run(["harnesses/go/harness.json"], {
      head: { "harnesses/go/harness.json": manifest("public/go", "v1") },
    });
    assert.equal(r.ok, false);
    assert.match(r.errors[0] ?? "", /no valid semver/);
  });

  it("accepts a pull request that changes no harness", () => {
    const r = run([".github/workflows/pr.yml", "README.md"], {});
    assert.deepEqual(r, { ok: true, harness: null, errors: [] });
  });
});
