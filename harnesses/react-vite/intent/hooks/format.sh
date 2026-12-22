#!/bin/sh
# Runs after an agent edits a file of this package. $1 is the file's path relative to the package.
# Formats it and applies Biome's safe fixes, then reports what is left. Exit 2 (set by the engine
# for a blocking hook) hands that report back to the agent so it fixes it in the same turn.
set -eu

biome=node_modules/.bin/biome

# Before the first install there is nothing to run; the checks catch it later.
[ -x "$biome" ] || exit 0

exec "$biome" check --write --no-errors-on-unmatched "$1"
