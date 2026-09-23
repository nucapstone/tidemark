#!/bin/sh
payload=$(cat)
named=$(printf '%s' "$payload" | jq --raw-output '.cwd // empty' 2>/dev/null)

[ -n "$named" ] && root=$(git -C "$named" rev-parse --show-toplevel 2>/dev/null) \
  || root=$(cd -P "$(dirname "$0")/../.." && pwd)

printf '%s' "$payload" | mise -C "$root" run --skip-tools hooks:hook || exit 1
