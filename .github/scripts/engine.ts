// The only place that knows how the harnessed engine's command line looks.
//
// The engine (yeyo11/harnessed) is built in parallel with this repository, so these argument lists
// follow plan section 4 and may need a one-line change when the engine's CLI settles. Everything
// else in this repository goes through these functions.
//
// `--accept-all` is correct here and only here: CI applies a harness to a throwaway copy of a
// fixture, and `validate` has already refused anything executable that the harness did not declare.

export const ENGINE = "harnessed";

export function validateArgv(harnessDir: string): string[] {
  return [ENGINE, "validate", harnessDir];
}

export function applyArgv(harnessDir: string, target: string): string[] {
  return [ENGINE, "apply", harnessDir, "--here", "--target", target, "--accept-all"];
}

export function newArgv(harnessDir: string, projectDir: string): string[] {
  return [ENGINE, "new", harnessDir, projectDir, "--accept-all"];
}

export function indexArgv(libraryDir: string, outFile: string): string[] {
  return [ENGINE, "library", "index", libraryDir, "--out", outFile];
}
