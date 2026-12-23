# Fixtures

Sample repositories the library's CI applies a harness to. Each directory holds a `fixture.json`
next to the files of a small, working repository. CI copies it (without `fixture.json`, which is
CI's, not the repository's) to a scratch directory, makes it a git repository, applies the
harness to every target, installs, and runs the harness's `checks`.

```json
{
  "description": "What this repository stands for.",
  "stacks": ["pnpm", "monorepo"],
  "targets": [{ "path": ".", "part": "root" }, { "path": "apps/web", "part": "package" }],
  "install": ["pnpm", "install"]
}
```

- `stacks`: a harness runs against this fixture when it lists **every** one of these tags in its own
  `stacks`. A harness never edits this directory; it only claims the tags.
- `targets`: where the harness is applied, and which part (`root` or `package`) each one is.
- `install`: optional; run once after applying, before the checks.

A harness can also keep fixtures of its own in `harnesses/<name>/fixtures/<fixture>/`, same format,
for cases no shared fixture covers. A harness with a `create` entry is also run as a starter
(`harnessed new`), with no fixture.

| Fixture | Stands for | Stacks |
| --- | --- | --- |
| `ts-single` | One TypeScript package, no workspace | `typescript` |
| `pnpm-monorepo` | A pnpm workspace with an app and a shared package | `pnpm`, `monorepo` |
| `cargo-workspace` | A Cargo workspace with one crate | `rust`, `cargo` |
| `go-work` | A `go.work` with a service and a library | `go` |
