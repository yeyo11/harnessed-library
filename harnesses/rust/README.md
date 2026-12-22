# public/rust

Rust with Cargo. It makes clippy (warnings are errors), rustfmt and the tests the gates an agent's
work has to pass, locally and in CI, in a single crate or in a Cargo workspace.

## What it writes

| Where | What | Mode |
| --- | --- | --- |
| `Cargo.toml` (root) | `[workspace.lints]`: `unsafe_code = "deny"`, and clippy's `unwrap_used`, `todo`, `unimplemented` and `dbg_macro` as warnings | `keys`, one per lint |
| `Cargo.toml` (each crate) | `[lints]` `workspace = true`, so the crate inherits them | `keys` |
| `clippy.toml` | `unwrap` and `expect` allowed in tests only | `owned` |
| `rustfmt.toml` | `newline_style` and `use_field_init_shorthand` | `owned` |
| `.github/workflows/rust.yml` | `cargo fmt --all --check`, `cargo clippy --workspace --all-targets -- -D warnings`, `cargo test --workspace`. Only `actions/checkout`, pinned by SHA; the runner's own toolchain is used | `owned` |
| `.gitignore` | `/target` | `section` |
| `AGENTS.md`, `CLAUDE.md` | A short section (about 20 lines) with the three commands and what the model cannot see from the code | `section` |
| `.claude/` | An `after-edit` hook that runs `cargo fmt --all` when a `.rs` file is edited | `owned`, `keys` |

`[workspace.lints]` works the same way in a repository that has no workspace: the crate then is a
workspace of one. A Cargo workspace keeps its `[workspace]` table as it is; only the lint tables
are added.

## The starter

`harnessed new public/rust <dir>` runs `cargo new <dir> --lib --vcs none --edition 2024` and then
applies the harness. It needs a Rust toolchain on the PATH (`cargo`, `clippy`, `rustfmt`) and does
not use the network. There is no package to pin: the version is the installed toolchain, so the
edition is the one thing the command fixes. The crate is a library because `cargo new --lib` writes a
first test; for a binary add `src/main.rs` after.

Create the starter outside any Cargo workspace: a crate made inside a workspace root's directory but
outside its `members` breaks every cargo command there.

## Checks

`checks.root` run at the workspace root (`--workspace`); `checks.package` run in one crate's
directory.

## Evals

`evals/gates.json` has four cases on the `cargo-workspace` fixture. Each is decided by running
`cargo fmt`, `cargo clippy -D warnings` and `cargo test` on what the agent wrote, plus a grep for
`#[allow(` and `unsafe`. The cases follow the shape of Claudio's instruction evals; the target and the
pinned commit are filled in when a maintainer runs them, and `evals/report.json` comes from that
run.
