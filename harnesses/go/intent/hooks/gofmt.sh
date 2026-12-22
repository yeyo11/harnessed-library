#!/bin/sh
# $1 is the edited file, relative to the directory the hook runs from. Only that file is formatted:
# gofmt needs no module, so this works in any module of a go.work workspace.
[ -f "$1" ] || exit 0
command -v gofmt >/dev/null 2>&1 || {
  echo "gofmt is not on the PATH, so $1 was not formatted." >&2
  exit 1
}
exec gofmt -s -w -- "$1"
