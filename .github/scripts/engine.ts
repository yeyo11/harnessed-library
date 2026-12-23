// The only place that knows how the harnessed engine's command line looks.
//
// Written against github.com/yeyo11/harnessed at the commit the workflows pin (HARNESSED_REF).
// Everything else in this repository goes through these functions.
//
// The engine has no "accept all", on purpose. CI plans with `--dry-run --json`, checks each
// executable item's hash against the source the plan prints (engine-output.ts), logs it, and
// accepts it by id and hash, bound to the plan's hash. The harness is read with `--library`, which
// reads the library's git objects at HEAD (the pull request's merge commit in CI), with no index,
// wait or revocation: those are for people applying published versions, not for review.

export const ENGINE = "harnessed";

/** Where a harness is read from: its id, and the library repository whose HEAD holds it. */
export interface HarnessRef {
  /** `public/<name>`, as in its harness.json. */
  id: string;
  /** Absolute path of the library repository. */
  library: string;
}

/** An executable item accepted by hash: `--accept <id>=<sha256>`. */
export interface Acceptance {
  id: string;
  sha256: string;
}

function accepts(items: readonly Acceptance[]): string[] {
  return items.flatMap((item) => ["--accept", `${item.id}=${item.sha256}`]);
}

export function validateArgv(harnessDir: string): string[] {
  return [ENGINE, "validate", harnessDir];
}

/** Plans the apply to one target of the repository in the cwd; writes nothing. */
export function applyPlanArgv(ref: HarnessRef, target: string): string[] {
  return [
    ENGINE,
    "apply",
    ref.id,
    "--library",
    ref.library,
    "--here",
    "--target",
    target,
    "--dry-run",
    "--json",
  ];
}

/** Writes exactly the plan with `planHash` into the working tree, with these items accepted. */
export function applyArgv(
  ref: HarnessRef,
  target: string,
  accepted: readonly Acceptance[],
  planHash: string,
): string[] {
  return [
    ENGINE,
    "apply",
    ref.id,
    "--library",
    ref.library,
    "--here",
    "--target",
    target,
    ...accepts(accepted),
    "--plan-hash",
    planHash,
    "--json",
  ];
}

/** `new`, call 1: prints the `create` item and runs nothing. */
export function newPlanArgv(ref: HarnessRef, projectDir: string): string[] {
  return [ENGINE, "new", ref.id, projectDir, "--library", ref.library, "--dry-run", "--json"];
}

/** `new`, call 2: runs the accepted `create`, then plans the apply over what it made. */
export function newCreateArgv(
  ref: HarnessRef,
  version: string,
  projectDir: string,
  createSha256: string,
): string[] {
  return [
    ENGINE,
    "new",
    `${ref.id}@${version}`,
    projectDir,
    "--library",
    ref.library,
    "--accept",
    `create=${createSha256}`,
    "--json",
  ];
}

/** `new`, call 3: `create` already ran; applies exactly the plan with `planHash`. */
export function newResumeArgv(
  ref: HarnessRef,
  version: string,
  projectDir: string,
  accepted: readonly Acceptance[],
  planHash: string,
): string[] {
  return [
    ENGINE,
    "new",
    `${ref.id}@${version}`,
    projectDir,
    "--library",
    ref.library,
    "--resume",
    ...accepts(accepted),
    "--plan-hash",
    planHash,
    "--json",
  ];
}

/**
 * Writes `<libraryDir>/index.json` from the library's HEAD and tags. The engine has no `--out`;
 * the caller reads the file it wrote. The namespace and name only matter the first time: after
 * that the engine takes them from the index already there.
 */
export function indexArgv(libraryDir: string, namespace: string, name: string): string[] {
  return [ENGINE, "library", "index", libraryDir, "--namespace", namespace, "--name", name];
}
