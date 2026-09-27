#!/bin/sh
payload=$(cat)
named=$(printf '%s' "$payload" | PATH=/usr/bin:$PATH jq --raw-output '.cwd // empty' 2>/dev/null)

[ -n "$named" ] && root=$(
  cd -P "$named" 2>/dev/null || exit
  until [ -e .git ]; do
    [ "$PWD" != / ] || exit
    cd ..
  done
  pwd
) || root=$(cd -P "$(dirname "$0")/../.." && pwd)

script=$root/.claude/hooks/hook.sh
[ "$script" -ef "$0" ] || cmp -s "$script" "$0" || {
  printf '%s' "$payload" | mise -C "$root" run --skip-tools hooks:hook || exit 1
  exit
}

cd "$root" || exit 1

while read -r name value && [ -n "$name" ]; do
  case $value in "{{config_root}}"*) value=$root${value#"{{config_root}}"} ;; esac
  export "$name=$value"
done <<EOF
$(sed -n '/^\[env\]$/,/^\[/s/^\([A-Z_][A-Z0-9_]*\) *= *"\(.*\)"$/\1 \2/p' .mise/config.toml)
EOF

printf '%s' "$payload" | .venv/bin/python -m hooks.route || exit 1
