#!/bin/sh
payload=$(cat)
cwd=$(printf '%s' "$payload" \
  | tr ',{}' '\n\n\n' \
  | sed -n 's/^[[:space:]]*"cwd"[[:space:]]*:[[:space:]]*"\([^"]*\)"$/\1/p' \
  | head -1)

root=$(git -C "${cwd:-.}" rev-parse --show-toplevel 2>/dev/null) \
  || root=$(cd -P "$(dirname "$0")/../.." && pwd)

printf '%s' "$payload" | mise -C "$root" run --skip-tools hooks:hook || exit 1
