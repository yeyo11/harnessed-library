import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  canonicalJson,
  checkCreate,
  checkItem,
  describeItem,
  type Item,
  parseOutput,
  sourceHash,
} from "./engine-output.ts";

// Hashes printed by the real engine (yeyo11/harnessed at the pinned commit) for public/go and
// public/monorepo-pnpm, so these tests fail if CI ever hashes differently from the engine.
const GOFMT = `#!/bin/sh
# $1 is the edited file, relative to the directory the hook runs from. Only that file is formatted:
# gofmt needs no module, so this works in any module of a go.work workspace.
[ -f "$1" ] || exit 0
command -v gofmt >/dev/null 2>&1 || {
  echo "gofmt is not on the PATH, so $1 was not formatted." >&2
  exit 1
}
exec gofmt -s -w -- "$1"
`;
const GOFMT_SHA = "sha256:6568707b66b2dffa816d295a40e743d2c2357bb0b33879cb9de88a213e8c847b";
const TYPESCRIPT_SHA = "sha256:745b17d2efc8cac493689a10db4d923ace742b7e48c8e70b718b53dfa46cec54";
const CREATE_ARGV = ["go", "mod", "init", "example.com/app"];
const CREATE_SHA = "sha256:ba8105d91d8fb54a0be26c80e704c5b4c8f954b0bda4e0292a98f9665affd4eb";

const fileItem = (sha256: string): Item => ({
  id: "file:.claude/hooks/harnessed/public/go/root/gofmt.sh",
  kind: "hook-script",
  harness: "public/go",
  sha256,
  content: GOFMT,
  source: {
    type: "file",
    path: ".claude/hooks/harnessed/public/go/root/gofmt.sh",
    executable: true,
    encoding: "utf8",
    data: GOFMT,
  },
});

describe("sourceHash", () => {
  it("hashes a file's bytes, a value's canonical JSON and an argv as the engine does", () => {
    assert.equal(sourceHash(fileItem("x").source as NonNullable<Item["source"]>), GOFMT_SHA);
    assert.equal(
      sourceHash({
        type: "value",
        file: "package.json",
        pointer: "/devDependencies/typescript",
        value: "7.1.2",
      }),
      TYPESCRIPT_SHA,
    );
    assert.equal(sourceHash({ type: "command", argv: CREATE_ARGV }), CREATE_SHA);
  });

  it("decodes base64 before hashing", () => {
    const data = Buffer.from(GOFMT, "utf8").toString("base64");
    const hash = sourceHash({
      type: "file",
      path: "x",
      executable: false,
      encoding: "base64",
      data,
    });
    assert.equal(hash, GOFMT_SHA);
  });

  it("ignores key order in a value", () => {
    assert.equal(
      canonicalJson({ b: [1, { d: null, c: true }], a: "x" }),
      '{"a":"x","b":[1,{"c":true,"d":null}]}',
    );
  });
});

describe("checkItem and checkCreate", () => {
  it("accepts an item whose hash is its source's", () => {
    assert.equal(checkItem(fileItem(GOFMT_SHA)), null);
    assert.equal(
      checkCreate({
        harness: "public/go",
        version: "1.0.0",
        sha256: CREATE_SHA,
        argv: CREATE_ARGV,
        content: CREATE_ARGV.join(" "),
        network: false,
        expects: ["go.mod"],
      }),
      null,
    );
  });

  it("refuses a hash that does not match, and an item with no source", () => {
    const wrong = `sha256:${"0".repeat(64)}`;
    assert.match(checkItem(fileItem(wrong)) ?? "", /hashes to sha256:6568707b/);
    const { source: _, ...bare } = fileItem(GOFMT_SHA);
    assert.match(checkItem(bare) ?? "", /no source/);
    assert.match(
      checkCreate({
        harness: "public/go",
        version: "1.0.0",
        sha256: wrong,
        argv: [...CREATE_ARGV, "--extra"],
        content: "",
        network: false,
        expects: [],
      }) ?? "",
      /argv hashes to/,
    );
  });
});

describe("describeItem", () => {
  it("shows the id, kind, where it goes, the hash and every line it runs", () => {
    const lines = describeItem({ ...fileItem(GOFMT_SHA), why: "Format Go files" });
    assert.equal(lines[0], "  file:.claude/hooks/harnessed/public/go/root/gofmt.sh");
    assert.match(
      lines[1] ?? "",
      /kind hook-script, from public\/go \(file .*gofmt\.sh, executable\)/,
    );
    assert.ok(lines.includes("    why: Format Go files"));
    assert.ok(lines.includes('      | exec gofmt -s -w -- "$1"'));
  });
});

describe("parseOutput", () => {
  const plan = {
    op: "apply",
    planHash: `sha256:${"a".repeat(64)}`,
    ok: true,
    items: [{ ...fileItem(GOFMT_SHA), links: [], declining: { possible: true } }],
    declined: [],
    writes: [],
    decisions: [],
    conflicts: [],
    stops: [],
    scripts: [],
    warnings: ["w"],
  };

  it("reads a planned document and keeps the fields CI acts on", () => {
    const out = parseOutput(
      JSON.stringify({ schema: 1, command: "apply", status: "planned", plan }),
    );
    assert.equal(out.status, "planned");
    assert.equal(out.plan?.items[0]?.source?.type, "file");
    assert.deepEqual(out.plan?.warnings, ["w"]);
  });

  it("reads an error document", () => {
    const out = parseOutput(
      JSON.stringify({
        schema: 1,
        command: "apply",
        status: "error",
        error: { code: "consent", message: "m" },
      }),
    );
    assert.deepEqual(out.error, { code: "consent", message: "m" });
  });

  it("refuses a higher format, text that is not JSON, and a malformed plan", () => {
    assert.throws(() => parseOutput(JSON.stringify({ schema: 2, status: "planned" })), /format 2/);
    assert.throws(() => parseOutput("harnessed: oops\n"), /did not print a JSON document.*oops/s);
    const broken = { ...plan, items: [{ id: "x" }] };
    assert.throws(
      () => parseOutput(JSON.stringify({ schema: 1, status: "planned", plan: broken })),
      /"kind" in item x/,
    );
  });
});
