// Reads the engine's `--json` output (schema/output.schema.json in yeyo11/harnessed, format 1) and
// checks every executable item against the source the plan prints, before CI accepts it.
//
// Only the fields CI acts on are read; the format may add fields within a version, and a higher
// version is refused rather than misread.

import { createHash } from "node:crypto";

export const OUTPUT_SCHEMA = 1;

export type ItemSource =
  | { type: "file"; path: string; executable: boolean; encoding: "utf8" | "base64"; data: string }
  | { type: "value"; file: string; pointer: string; value: unknown }
  | { type: "command"; argv: string[] };

export interface Item {
  id: string;
  kind: string;
  harness: string;
  sha256: string;
  why?: string;
  /** The item as a person reads it. */
  content: string;
  source?: ItemSource;
}

export interface Plan {
  planHash: string;
  ok: boolean;
  items: Item[];
  conflicts: { path: string; detail: string }[];
  stops: { target: string; reason: string; detail: string }[];
  decisions: { path: string; detail: string; chosen: string; defaulted: boolean }[];
  warnings: string[];
}

export interface ScriptRun {
  id: string;
  argv: string[];
  exitCode: number | null;
  stdout: string;
  stderr: string;
}

export interface Result {
  written: boolean;
  files: string[];
  scripts: ScriptRun[];
  /** Executable content scripts wrote beyond the plan, which nobody accepted. */
  unreviewed: string[];
}

export interface Create {
  harness: string;
  version: string;
  sha256: string;
  argv: string[];
  content: string;
  why?: string;
  network: boolean;
  expects: string[];
}

export interface Output {
  status: string;
  plan?: Plan;
  result?: Result;
  create?: Create;
  needs?: { answers: { id: string; sha256: string }[]; confirmation: boolean };
  error?: { code: string; message: string };
}

type Json = Record<string, unknown>;

class OutputError extends Error {}

function fail(why: string): never {
  throw new OutputError(`The engine's JSON output ${why}.`);
}

function obj(value: unknown, what: string): Json {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return fail(`has no object for ${what}`);
  }
  return value as Json;
}

function str(o: Json, key: string, what: string): string {
  const v = o[key];
  return typeof v === "string" ? v : fail(`has no string "${key}" in ${what}`);
}

function optStr(o: Json, key: string, what: string): string | undefined {
  return o[key] === undefined ? undefined : str(o, key, what);
}

function bool(o: Json, key: string, what: string): boolean {
  const v = o[key];
  return typeof v === "boolean" ? v : fail(`has no boolean "${key}" in ${what}`);
}

function list(o: Json, key: string, what: string): unknown[] {
  const v = o[key];
  return Array.isArray(v) ? v : fail(`has no list "${key}" in ${what}`);
}

function strings(o: Json, key: string, what: string): string[] {
  return list(o, key, what).map((x) =>
    typeof x === "string" ? x : fail(`has a non-string in "${key}" of ${what}`),
  );
}

function parseSource(raw: unknown, what: string): ItemSource {
  const o = obj(raw, what);
  switch (o.type) {
    case "file": {
      const encoding = str(o, "encoding", what);
      if (encoding !== "utf8" && encoding !== "base64") return fail(`has an unknown encoding`);
      return {
        type: "file",
        path: str(o, "path", what),
        executable: bool(o, "executable", what),
        encoding,
        data: str(o, "data", what),
      };
    }
    case "value":
      if (!("value" in o)) return fail(`has no "value" in ${what}`);
      return {
        type: "value",
        file: str(o, "file", what),
        pointer: str(o, "pointer", what),
        value: o.value,
      };
    case "command":
      return { type: "command", argv: strings(o, "argv", what) };
    default:
      return fail(`has a source of unknown type in ${what}`);
  }
}

function parseItem(raw: unknown): Item {
  const o = obj(raw, "an item");
  const id = str(o, "id", "an item");
  const what = `item ${id}`;
  const item: Item = {
    id,
    kind: str(o, "kind", what),
    harness: str(o, "harness", what),
    sha256: str(o, "sha256", what),
    content: str(o, "content", what),
  };
  const why = optStr(o, "why", what);
  if (why !== undefined) item.why = why;
  if (o.source !== undefined) item.source = parseSource(o.source, what);
  return item;
}

function parsePlan(raw: unknown): Plan {
  const o = obj(raw, "the plan");
  return {
    planHash: str(o, "planHash", "the plan"),
    ok: bool(o, "ok", "the plan"),
    items: list(o, "items", "the plan").map(parseItem),
    conflicts: list(o, "conflicts", "the plan").map((c) => {
      const x = obj(c, "a conflict");
      return { path: str(x, "path", "a conflict"), detail: str(x, "detail", "a conflict") };
    }),
    stops: list(o, "stops", "the plan").map((s) => {
      const x = obj(s, "a stop");
      return {
        target: str(x, "target", "a stop"),
        reason: str(x, "reason", "a stop"),
        detail: str(x, "detail", "a stop"),
      };
    }),
    decisions: list(o, "decisions", "the plan").map((d) => {
      const x = obj(d, "a decision");
      return {
        path: str(x, "path", "a decision"),
        detail: str(x, "detail", "a decision"),
        chosen: str(x, "chosen", "a decision"),
        defaulted: bool(x, "defaulted", "a decision"),
      };
    }),
    warnings: strings(o, "warnings", "the plan"),
  };
}

function parseResult(raw: unknown): Result {
  const o = obj(raw, "the result");
  return {
    written: bool(o, "written", "the result"),
    files: strings(o, "files", "the result"),
    scripts: list(o, "scripts", "the result").map((s) => {
      const x = obj(s, "a script run");
      const code = x.exitCode;
      return {
        id: str(x, "id", "a script run"),
        argv: strings(x, "argv", "a script run"),
        exitCode: typeof code === "number" ? code : null,
        stdout: str(x, "stdout", "a script run"),
        stderr: str(x, "stderr", "a script run"),
      };
    }),
    unreviewed: strings(o, "unreviewed", "the result"),
  };
}

function parseCreate(raw: unknown): Create {
  const o = obj(raw, "create");
  const create: Create = {
    harness: str(o, "harness", "create"),
    version: str(o, "version", "create"),
    sha256: str(o, "sha256", "create"),
    argv: strings(o, "argv", "create"),
    content: str(o, "content", "create"),
    network: bool(o, "network", "create"),
    expects: strings(o, "expects", "create"),
  };
  const why = optStr(o, "why", "create");
  if (why !== undefined) create.why = why;
  return create;
}

/** Parses one `--json` document; throws an Error in plain English when it cannot be read. */
export function parseOutput(stdout: string): Output {
  let data: unknown;
  try {
    data = JSON.parse(stdout);
  } catch {
    const head = stdout.trim().split("\n").slice(0, 5).join("\n");
    throw new OutputError(
      `The engine did not print a JSON document${head ? `; it printed:\n${head}` : "."}`,
    );
  }
  const o = obj(data, "the document");
  if (o.schema !== OUTPUT_SCHEMA) {
    return fail(
      `is format ${String(o.schema)}, and this CI reads format ${OUTPUT_SCHEMA}: update .github/scripts to the engine the workflows pin`,
    );
  }
  const out: Output = { status: str(o, "status", "the document") };
  if (o.plan !== undefined) out.plan = parsePlan(o.plan);
  if (o.result !== undefined) out.result = parseResult(o.result);
  if (o.create !== undefined) out.create = parseCreate(o.create);
  if (o.needs !== undefined) {
    const n = obj(o.needs, "needs");
    out.needs = {
      answers: list(n, "answers", "needs").map((a) => {
        const x = obj(a, "an answer");
        return { id: str(x, "id", "an answer"), sha256: str(x, "sha256", "an answer") };
      }),
      confirmation: bool(n, "confirmation", "needs"),
    };
  }
  if (o.error !== undefined) {
    const e = obj(o.error, "the error");
    out.error = { code: str(e, "code", "the error"), message: str(e, "message", "the error") };
  }
  return out;
}

/** JSON with keys sorted at every level and no whitespace: what the engine hashes a value as. */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value === "boolean" || typeof value === "string") {
    return JSON.stringify(value);
  }
  if (typeof value === "number") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (typeof value === "object") {
    const o = value as Json;
    const keys = Object.keys(o).sort();
    return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(o[k])}`).join(",")}}`;
  }
  throw new TypeError(`cannot hash a value of type ${typeof value}`);
}

export function sha256(data: string | Uint8Array): string {
  return `sha256:${createHash("sha256").update(data).digest("hex")}`;
}

/** The hash of a source as the engine computes it: bytes, canonical JSON of the value, argv JSON. */
export function sourceHash(source: ItemSource): string {
  switch (source.type) {
    case "file":
      return sha256(Buffer.from(source.data, source.encoding === "utf8" ? "utf8" : "base64"));
    case "value":
      return sha256(canonicalJson(source.value));
    case "command":
      return sha256(canonicalJson(source.argv));
  }
}

/** Why CI cannot accept this item, or null when its hash is the hash of its source. */
export function checkItem(item: Item): string | null {
  if (item.source === undefined) {
    return `${item.id} has no source in the plan, so its hash cannot be checked.`;
  }
  const computed = sourceHash(item.source);
  if (computed !== item.sha256) {
    return `${item.id}: the plan gives ${item.sha256}, but its source hashes to ${computed}.`;
  }
  return null;
}

/** Why CI cannot run this `create`, or null when its hash is the hash of its argv. */
export function checkCreate(create: Create): string | null {
  const computed = sha256(canonicalJson(create.argv));
  return computed === create.sha256
    ? null
    : `create: the plan gives ${create.sha256}, but its argv hashes to ${computed}.`;
}

function indent(text: string): string[] {
  const lines = text.replace(/\n$/, "").split("\n");
  return lines.map((line) => `      | ${line}`);
}

function where(source: ItemSource | undefined): string {
  if (source === undefined) return "";
  switch (source.type) {
    case "file":
      return ` (file ${source.path}${source.executable ? ", executable" : ""})`;
    case "value":
      return ` (${source.file}#${source.pointer})`;
    case "command":
      return " (command)";
  }
}

/** Log lines for one item a reviewer reads: what it is, where it goes, and what it runs. */
export function describeItem(item: Item): string[] {
  return [
    `  ${item.id}`,
    `    kind ${item.kind}, from ${item.harness}${where(item.source)}`,
    `    ${item.sha256} (checked against its source)`,
    ...(item.why ? [`    why: ${item.why}`] : []),
    "    content:",
    ...indent(item.content),
  ];
}

export function describeCreate(create: Create): string[] {
  return [
    "  create",
    `    kind create, from ${create.harness}@${create.version}${create.network ? ", uses the network" : ""}`,
    `    ${create.sha256} (checked against its argv)`,
    ...(create.why ? [`    why: ${create.why}`] : []),
    `    argv: ${JSON.stringify(create.argv)}`,
    `    expects: ${create.expects.join(", ") || "nothing"}`,
  ];
}

/** Why a document is not the status a step needs, in lines a log can show. */
export function explainStatus(out: Output): string[] {
  const lines = [`The engine answered "${out.status}".`];
  if (out.error) lines.push(`  ${out.error.code}: ${out.error.message}`);
  for (const c of out.plan?.conflicts ?? []) lines.push(`  conflict in ${c.path}: ${c.detail}`);
  for (const s of out.plan?.stops ?? []) {
    lines.push(`  stopped at ${s.target}: ${s.reason}: ${s.detail}`);
  }
  for (const a of out.needs?.answers ?? []) lines.push(`  no answer for ${a.id} (${a.sha256})`);
  if (out.needs?.confirmation) lines.push("  the plan was not confirmed");
  return lines;
}
