## Rust

Before you call a change done, run these three. CI runs the same ones and fails on any:

- `cargo fmt --all --check`
- `cargo clippy --workspace --all-targets -- -D warnings`
- `cargo test --workspace`

- Lints are set once, in the root `Cargo.toml` under `[workspace.lints]`. A crate only gets them
  with `[lints]` `workspace = true` in its own `Cargo.toml`: put that in every new crate.
- Make a crate with `cargo new crates/<name> --lib`; Cargo adds it to `members` itself.
- Do not silence a warning with `#[allow(...)]`: fix its cause. When a lint is wrong for one item,
  use `#[expect(lint, reason = "...")]`, which fails once it is no longer needed.
- `unsafe` is denied. `unwrap()`, `todo!()`, `unimplemented!()` and `dbg!` warn, so CI fails on
  them; return a `Result`. Tests may `unwrap()` (see `clippy.toml`).
- In Claude Code, a hook runs `cargo fmt --all` after each edit of a `.rs` file, so files on disk
  may differ from what you wrote. Do not hand-format.
- `Cargo.lock` is committed.
