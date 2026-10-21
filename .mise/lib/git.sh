merge_base() {
  if git rev-parse --verify --quiet origin/main > /dev/null; then
    git merge-base HEAD origin/main || return
  else
    echo HEAD^1
  fi
}
