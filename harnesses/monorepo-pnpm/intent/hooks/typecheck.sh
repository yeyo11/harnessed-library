#!/bin/sh
# Stop hook: keeps a turn from ending while the workspace does not typecheck. Its exit code is made
# 2 (block) by the command the engine writes into settings.json; the output below is what the model
# reads next.
input=$(cat)

# The model is already continuing because of this hook: let it stop, or a type error it cannot
# fix would keep the session going for ever.
case $input in
  *'"stop_hook_active":true'* | *'"stop_hook_active": true'*) exit 0 ;;
esac

# A turn that changed no TypeScript has nothing to typecheck, and a question should not wait for it.
git status --porcelain -uall 2>/dev/null | grep -Eq '\.(ts|tsx|mts|cts)$' || exit 0

if output=$(pnpm typecheck 2>&1); then
  exit 0
fi
printf 'pnpm typecheck fails, fix it before finishing:\n' >&2
printf '%s\n' "$output" | tail -n 40 >&2
exit 1
