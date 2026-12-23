import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import {
  commandWords,
  describeToolchains,
  neededTools,
  parsePins,
  toolchainsFor,
} from "./toolchains.ts";

const pins = { go: "1.27.3", golangciLint: "v2.15.0", rust: "1.100.1" };

describe("commandWords", () => {
  it("finds the commands of a line, in substitutions too", () => {
    assert.deepEqual(commandWords('test -z "$(gofmt -l .)"'), ["test", "gofmt"]);
    assert.deepEqual(
      commandWords("golangci-lint run $(go list -m -f '{{.Dir}}/...')").slice(0, 2),
      ["golangci-lint", "go"],
    );
  });

  it("skips variable assignments and does not take arguments for commands", () => {
    assert.deepEqual(commandWords("CGO_ENABLED=0 go test ./... && echo go"), ["go", "echo"]);
  });
});

describe("neededTools", () => {
  it("needs nothing for a Node harness", () => {
    const manifest = {
      stacks: ["react", "typescript"],
      checks: { package: { lint: "pnpm lint", test: "pnpm test" } },
      create: { command: ["pnpm", "create", "vite@1.2.3"] },
    };
    assert.deepEqual(neededTools(manifest), { go: false, golangciLint: false, rust: false });
  });

  it("needs Go and golangci-lint, and no Rust, for the Go harness", () => {
    const manifest = {
      stacks: ["go"],
      checks: {
        root: { lint: "golangci-lint run ./...", format: 'test -z "$(gofmt -l .)"' },
        package: { test: "go test -race ./..." },
      },
      create: { command: ["go", "mod", "init", "x"] },
    };
    assert.deepEqual(neededTools(manifest), { go: true, golangciLint: true, rust: false });
  });

  it("needs Rust and no Go for the Rust harness", () => {
    const manifest = {
      stacks: ["rust", "cargo"],
      checks: { root: { lint: "cargo clippy --workspace -- -D warnings" } },
    };
    assert.deepEqual(neededTools(manifest), { go: false, golangciLint: false, rust: true });
  });

  it("does not install golangci-lint for a Go harness whose checks do not run it", () => {
    const manifest = { stacks: ["go"], checks: { root: { test: "go test ./..." } } };
    assert.deepEqual(neededTools(manifest), { go: true, golangciLint: false, rust: false });
  });

  it("finds a tool from the checks when the stacks do not say so", () => {
    const manifest = { stacks: ["wasm"], checks: { root: { build: "cd crate && cargo build" } } };
    assert.equal(neededTools(manifest).rust, true);
  });

  it("finds a tool from the create command alone", () => {
    assert.equal(neededTools({ create: { command: ["cargo", "new", "x"] } }).rust, true);
  });

  it("copes with a manifest that is not shaped as expected", () => {
    for (const manifest of [null, "text", 3, [], { stacks: 1, checks: 1, create: "go" }]) {
      assert.deepEqual(neededTools(manifest), { go: false, golangciLint: false, rust: false });
    }
  });
});

describe("toolchainsFor", () => {
  it("gives the pinned version of what is needed and null for the rest", () => {
    assert.deepEqual(toolchainsFor({ stacks: ["go"] }, pins), {
      go: "1.27.3",
      golangciLint: null,
      rust: null,
    });
  });
});

describe("describeToolchains", () => {
  it("says what the runner gets", () => {
    assert.equal(
      describeToolchains({ go: "1.27.3", golangciLint: "v2.15.0", rust: null }),
      "This harness needs Go 1.27.3, golangci-lint v2.15.0, besides Node and pnpm.",
    );
    assert.equal(
      describeToolchains({ go: null, golangciLint: null, rust: null }),
      "This harness needs nothing beyond Node and pnpm.",
    );
  });
});

describe("parsePins", () => {
  it("reads the file the workflows use", () => {
    const pinned = parsePins(readFileSync(".github/toolchains.json", "utf8"));
    assert.match(pinned.go, /^\d+\.\d+\.\d+$/);
    assert.match(pinned.golangciLint, /^v2\.\d+\.\d+$/);
    assert.match(pinned.rust, /^\d+\.\d+\.\d+$/);
  });

  it("refuses a file with a missing or empty version", () => {
    assert.throws(() => parsePins("{}"), /"go"/);
    assert.throws(() => parsePins('{"go":"1.27.3","golangci-lint":"","rust":"1.0.0"}'), /golangci/);
    assert.throws(() => parsePins("nope"), /not valid JSON/);
  });
});
