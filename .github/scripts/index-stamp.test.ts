import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { type LibraryIndex, stampIndex, tagFor } from "./index-stamp.ts";

const NOW = "2026-12-22T12:00:00Z";
const LATER = "2027-01-05T09:30:00Z";

function index(
  versions: Record<
    string,
    { version: string; commit: string; tree: string; publishedAt?: string }[]
  >,
  revoked: unknown[] = [],
): LibraryIndex {
  return {
    schema: 1,
    library: { name: "harnessed-library", namespace: "public" },
    harnesses: Object.entries(versions).map(([id, v]) => ({ id, summary: id, versions: v })),
    revoked,
  };
}

describe("stampIndex", () => {
  it("stamps every version of the first index and names the tags", () => {
    const next = index({ "public/go": [{ version: "1.0.0", commit: "c1", tree: "t1" }] });
    const { index: out, published } = stampIndex({ previous: null, next, now: NOW });
    assert.equal(out.harnesses[0]?.versions[0]?.publishedAt, NOW);
    assert.deepEqual(published, [
      { id: "public/go", version: "1.0.0", commit: "c1", tag: "go@1.0.0" },
    ]);
  });

  it("keeps the history and stamps only the new version", () => {
    const previous = index({
      "public/go": [{ version: "1.0.0", commit: "c1", tree: "t1", publishedAt: NOW }],
    });
    const next = index({
      "public/go": [{ version: "1.1.0", commit: "c2", tree: "t2" }],
    });
    const { index: out, published } = stampIndex({ previous, next, now: LATER });
    const versions = out.harnesses[0]?.versions ?? [];
    assert.deepEqual(
      versions.map((v) => [v.version, v.publishedAt]),
      [
        ["1.0.0", NOW],
        ["1.1.0", LATER],
      ],
    );
    assert.deepEqual(
      published.map((p) => p.tag),
      ["go@1.1.0"],
    );
  });

  it("leaves a published version untouched when the merge does not change it", () => {
    const previous = index({
      "public/go": [{ version: "1.0.0", commit: "c1", tree: "t1", publishedAt: NOW }],
    });
    const next = index({ "public/go": [{ version: "1.0.0", commit: "c9", tree: "t1" }] });
    const { index: out, published } = stampIndex({ previous, next, now: LATER });
    assert.deepEqual(out.harnesses[0]?.versions, previous.harnesses[0]?.versions);
    assert.deepEqual(published, []);
  });

  it("refuses to change the content of a published version", () => {
    const previous = index({
      "public/go": [{ version: "1.0.0", commit: "c1", tree: "t1", publishedAt: NOW }],
    });
    const next = index({ "public/go": [{ version: "1.0.0", commit: "c2", tree: "other" }] });
    assert.throws(() => stampIndex({ previous, next, now: LATER }), /bump the version/);
  });

  it("keeps the revoked list and harnesses that left the tree", () => {
    const revoked = [{ id: "public/old", versions: ["1.0.0"], reason: "bad hook" }];
    const previous = index(
      {
        "public/old": [{ version: "1.0.0", commit: "c0", tree: "t0", publishedAt: NOW }],
        "public/go": [{ version: "1.0.0", commit: "c1", tree: "t1", publishedAt: NOW }],
      },
      revoked,
    );
    const next = index({ "public/go": [{ version: "1.0.0", commit: "c1", tree: "t1" }] });
    const { index: out } = stampIndex({ previous, next, now: LATER });
    assert.deepEqual(
      out.harnesses.map((h) => h.id),
      ["public/go", "public/old"],
    );
    assert.deepEqual(out.revoked, revoked);
  });

  it("orders versions by semver, not by text", () => {
    const previous = index({
      "public/go": [{ version: "1.9.0", commit: "c1", tree: "t1", publishedAt: NOW }],
    });
    const next = index({ "public/go": [{ version: "1.10.0", commit: "c2", tree: "t2" }] });
    const { index: out } = stampIndex({ previous, next, now: LATER });
    assert.deepEqual(
      out.harnesses[0]?.versions.map((v) => v.version),
      ["1.9.0", "1.10.0"],
    );
  });
});

describe("tagFor", () => {
  it("drops the namespace", () => {
    assert.equal(tagFor("public/react-vite", "1.2.0"), "react-vite@1.2.0");
  });
});
