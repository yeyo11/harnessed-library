// Merges the index the engine builds from the tree with the one already published.
//
// The engine only sees the tree as it is now, so it knows each harness's current version and
// nothing older. History, publishedAt and the revoked list live in the committed index.json; this
// module keeps them and stamps only the versions that are new on this merge.

import { compareSemver } from "./semver.ts";

export interface IndexVersion {
  version: string;
  commit: string;
  tree: string;
  publishedAt?: string;
  [key: string]: unknown;
}

export interface IndexHarness {
  id: string;
  versions: IndexVersion[];
  [key: string]: unknown;
}

export interface LibraryIndex {
  harnesses: IndexHarness[];
  revoked?: unknown[];
  [key: string]: unknown;
}

export interface NewVersion {
  id: string;
  version: string;
  commit: string;
  /** The git tag for this release: `<name>@<version>`. */
  tag: string;
}

export interface StampResult {
  index: LibraryIndex;
  published: NewVersion[];
}

export function tagFor(id: string, version: string): string {
  const name = id.includes("/") ? id.slice(id.indexOf("/") + 1) : id;
  return `${name}@${version}`;
}

export function stampIndex(input: {
  previous: LibraryIndex | null;
  next: LibraryIndex;
  /** ISO 8601 time of the merge. */
  now: string;
}): StampResult {
  const { previous, next, now } = input;
  const published: NewVersion[] = [];
  const known = new Map<string, IndexHarness>();
  for (const h of previous?.harnesses ?? []) known.set(h.id, h);

  const merged = new Map<string, IndexHarness>();
  // Harnesses that left the tree stay listed: their versions may already be applied somewhere.
  for (const [id, h] of known) merged.set(id, structuredClone(h));

  for (const harness of next.harnesses) {
    const old = known.get(harness.id);
    const oldVersions = new Map((old?.versions ?? []).map((v) => [v.version, v]));
    const versions = new Map(oldVersions);

    for (const v of harness.versions) {
      const before = oldVersions.get(v.version);
      if (before) {
        if (before.tree !== v.tree) {
          throw new Error(
            `${harness.id}@${v.version} is already published with a different content (tree ${before.tree}, now ${v.tree}). A published version never changes: bump the version.`,
          );
        }
        continue; // keep the published entry untouched: its commit and publishedAt are history
      }
      versions.set(v.version, { ...v, publishedAt: now });
      published.push({
        id: harness.id,
        version: v.version,
        commit: v.commit,
        tag: tagFor(harness.id, v.version),
      });
    }

    merged.set(harness.id, {
      ...harness,
      versions: [...versions.values()].sort((a, b) => compareSemver(a.version, b.version)),
    });
  }

  const index: LibraryIndex = {
    ...next,
    harnesses: [...merged.values()].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)),
    revoked: previous?.revoked ?? next.revoked ?? [],
  };
  return { index, published };
}
