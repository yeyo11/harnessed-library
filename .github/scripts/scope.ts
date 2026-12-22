// Pull request scope: one harness per pull request, and a changed harness must bump its version.
// Pure on purpose: the caller supplies the changed paths and a way to read files at both ends.

import { isDeepStrictEqual } from "node:util";
import { compareSemver, parseSemver } from "./semver.ts";

export interface ScopeInput {
  /** Repository-relative paths the pull request adds, changes or deletes. */
  changedPaths: string[];
  /** File content at the merge base, or null when the file does not exist there. */
  readBase: (path: string) => string | null;
  /** File content at the pull request head, or null when the file does not exist there. */
  readHead: (path: string) => string | null;
}

export interface ScopeResult {
  ok: boolean;
  /** The one harness directory name the pull request changes, if any. */
  harness: string | null;
  errors: string[];
}

const HARNESS_PATH = /^harnesses\/([^/]+)\//;
const HARNESS_NAME = /^[a-z0-9-]+$/;
const INDEX = "index.json";

function readVersion(raw: string | null): { version: string; id: string } | string {
  if (raw === null) return "does not exist";
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return "is not valid JSON";
  }
  if (typeof data !== "object" || data === null) return "is not a JSON object";
  const { version, id } = data as Record<string, unknown>;
  if (typeof version !== "string" || parseSemver(version) === null) {
    return 'has no valid semver "version"';
  }
  if (typeof id !== "string") return 'has no "id"';
  return { version, id };
}

/** Only the `revoked` list of index.json may be edited by hand (plan, section 8.2, step 5). */
function indexEditIsRevokedOnly(base: string | null, head: string | null): boolean {
  if (base === null || head === null) return false;
  try {
    const a = JSON.parse(base) as Record<string, unknown>;
    const b = JSON.parse(head) as Record<string, unknown>;
    delete a.revoked;
    delete b.revoked;
    return isDeepStrictEqual(a, b);
  } catch {
    return false;
  }
}

export function checkScope(input: ScopeInput): ScopeResult {
  const errors: string[] = [];
  const names = new Set<string>();
  const others: string[] = [];

  for (const path of input.changedPaths) {
    const m = HARNESS_PATH.exec(path);
    if (m?.[1]) names.add(m[1]);
    else others.push(path);
  }

  const touchesIndex = others.includes(INDEX);

  if (names.size > 1) {
    errors.push(
      `This pull request changes ${names.size} harnesses (${[...names].sort().join(", ")}). Open one pull request per harness.`,
    );
  }

  if (names.size > 0 && others.length > 0) {
    errors.push(
      `A harness pull request may change only its own directory, but it also changes: ${others.join(", ")}. Move those changes to a separate pull request.`,
    );
  }

  if (touchesIndex && !indexEditIsRevokedOnly(input.readBase(INDEX), input.readHead(INDEX))) {
    errors.push(
      'index.json is generated when a pull request is merged. By hand, only its "revoked" list may be edited.',
    );
  }

  const [name] = [...names];
  if (names.size === 1 && name !== undefined) {
    if (!HARNESS_NAME.test(name)) {
      errors.push(
        `The directory name "${name}" must use only lower-case letters, digits and hyphens.`,
      );
    }
    const manifest = `harnesses/${name}/harness.json`;
    const head = readVersion(input.readHead(manifest));
    if (typeof head === "string") {
      errors.push(
        head === "does not exist"
          ? `${manifest} is missing. To withdraw a published harness, revoke it in index.json instead of deleting it.`
          : `${manifest} ${head}.`,
      );
    } else {
      if (head.id !== `public/${name}`) {
        errors.push(`${manifest}: the id must be "public/${name}", not "${head.id}".`);
      }
      const base = readVersion(input.readBase(manifest));
      if (typeof base !== "string" && compareSemver(head.version, base.version) <= 0) {
        errors.push(
          `${manifest}: the version is ${head.version}, which does not go past the published ${base.version}. Bump it: every change to a harness is a new version.`,
        );
      }
    }
  }

  return { ok: errors.length === 0, harness: names.size === 1 ? (name ?? null) : null, errors };
}
