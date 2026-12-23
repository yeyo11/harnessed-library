#!/bin/sh
# Formats the whole workspace, not the one file: rustfmt on a single file would need the edition
# from Cargo.toml, and cargo fmt is quick and leaves files that are already formatted alone.
exec cargo fmt --all
