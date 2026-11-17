#!/usr/bin/env bash

branch_point() {
  if git rev-parse --verify --quiet origin/main > /dev/null; then
    git merge-base HEAD origin/main || return
  else
    git rev-parse HEAD^1 || return
  fi
}

staged_from_disk() {
  cp -p "$(git rev-parse --git-path index)" "$1" || return
  GIT_INDEX_FILE=$1 git add --all || return
}
