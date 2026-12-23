## This crate

It takes its lints from the workspace root (`[lints]` `workspace = true`): keep that line. To check
only this crate, run `cargo clippy --all-targets -- -D warnings` and `cargo test` in this directory.
