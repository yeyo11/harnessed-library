// Which toolchains a harness's checks need on the runner, so a Go pull request installs Go and
// golangci-lint and no Rust, and a TypeScript one installs neither (Node and pnpm are always there).
//
// The answer comes from what the harness declares: its `stacks`, the commands in its `checks` and
// the command of its `create` entry. The versions do not: a harness's manifest has no field for
// them (the engine's format is closed), and a pull request must not choose what runs its own
// checks. They live in `.github/toolchains.json`, which a harness pull request cannot touch
// (scope.ts allows one harness directory and nothing else).

export interface Pins {
  go: string;
  golangciLint: string;
  rust: string;
}

/** The version of each toolchain to install, or null when the harness does not need it. */
export interface Toolchains {
  go: string | null;
  golangciLint: string | null;
  rust: string | null;
}

export function parsePins(raw: string): Pins {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    throw new Error("toolchains.json is not valid JSON.");
  }
  const pick = (key: string): string => {
    const value = field(data, key);
    if (typeof value !== "string" || value === "") {
      throw new Error(`toolchains.json needs a version string for "${key}".`);
    }
    return value;
  };
  return { go: pick("go"), golangciLint: pick("golangci-lint"), rust: pick("rust") };
}

// Commands that mean a toolchain, by the word that starts a command. gofmt ships with Go and
// rustfmt with the Rust toolchain, so they need nothing of their own.
const GO_COMMANDS = new Set(["go", "gofmt"]);
const RUST_COMMANDS = new Set(["cargo", "rustc", "rustfmt", "rustup"]);

// A shell line is cut where a new command starts: after `;`, `&&`, `||`, `|`, a newline, a
// subshell or a command substitution. A word that is only an argument (`echo go`) is not a command.
const COMMAND_BREAKS = /&&|\|\||\$\(|[;|&\n(){}`]/;

/** The first word of every command in a shell line, without leading variable assignments. */
export function commandWords(line: string): string[] {
  const words: string[] = [];
  for (const segment of line.split(COMMAND_BREAKS)) {
    const tokens = segment.trim().split(/\s+/);
    let i = 0;
    while (tokens[i] !== undefined && /^[A-Za-z_][A-Za-z0-9_]*=/.test(tokens[i] ?? "")) i += 1;
    const word = (tokens[i] ?? "").replace(/^["'!]+/, "");
    if (word !== "") words.push(word);
  }
  return words;
}

function field(value: unknown, key: string): unknown {
  return typeof value === "object" && value !== null ? Reflect.get(value, key) : undefined;
}

function strings(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) return value.flatMap(strings);
  if (typeof value === "object" && value !== null) return Object.values(value).flatMap(strings);
  return [];
}

/** What a parsed harness.json needs, from its stacks, its checks and its `create` command. */
export function neededTools(manifest: unknown): {
  go: boolean;
  golangciLint: boolean;
  rust: boolean;
} {
  const stacks = new Set(strings(field(manifest, "stacks")));
  const words = strings(field(manifest, "checks")).flatMap(commandWords);
  const create = field(field(manifest, "create"), "command");
  if (Array.isArray(create) && typeof create[0] === "string") words.push(create[0]);
  const uses = (commands: Set<string>) => words.some((w) => commands.has(w));
  const lints = words.includes("golangci-lint");
  return {
    go: stacks.has("go") || uses(GO_COMMANDS) || lints,
    golangciLint: lints,
    rust: stacks.has("rust") || stacks.has("cargo") || uses(RUST_COMMANDS),
  };
}

export function toolchainsFor(manifest: unknown, pins: Pins): Toolchains {
  const needed = neededTools(manifest);
  return {
    go: needed.go ? pins.go : null,
    golangciLint: needed.golangciLint ? pins.golangciLint : null,
    rust: needed.rust ? pins.rust : null,
  };
}

/** One plain line for the log: what the runner is about to get, and why nothing else. */
export function describeToolchains(t: Toolchains): string {
  const parts = [
    t.go && `Go ${t.go}`,
    t.golangciLint && `golangci-lint ${t.golangciLint}`,
    t.rust && `Rust ${t.rust} with clippy and rustfmt`,
  ].filter((p): p is string => typeof p === "string");
  return parts.length > 0
    ? `This harness needs ${parts.join(", ")}, besides Node and pnpm.`
    : "This harness needs nothing beyond Node and pnpm.";
}
