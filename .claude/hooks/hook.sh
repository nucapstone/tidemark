#!/bin/sh
payload=$(cat)
root=$(printf '%s' "$payload" \
  | tr ',{}' '\n\n\n' \
  | sed -n 's/^[[:space:]]*"cwd"[[:space:]]*:[[:space:]]*"\([^"]*\)"$/\1/p' \
  | while read -r named; do
      git -C "$named" rev-parse --show-toplevel 2>/dev/null && break
    done)

[ -n "$root" ] || root=$(cd -P "$(dirname "$0")/../.." && pwd)

printf '%s' "$payload" | mise -C "$root" run --skip-tools hooks:hook || exit 1
