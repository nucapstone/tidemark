#!/usr/bin/env -S uv run --exact --locked
# MISE description = "Build a replay's site inside its clone"
# MISE dir         = "{{ get_env(name='REPLAYED', default='.cache/replay') }}"
# MISE outputs     = ["repo/.cache/built", "repo/docs/.vitepress/dist/index.html"]
# MISE quiet       = true
# MISE sources     = [
# MISE     "archive.json",
# MISE     "options.json",
# MISE     "repo/bun.lock",
# MISE     "repo/docs/.vitepress/config.ts",
# MISE     "repo/docs/.vitepress/lib/**/*",
# MISE     "repo/docs/.vitepress/theme/**/*",
# MISE     "repo/docs/.vitepress/tsconfig.json",
# MISE     "repo/docs/assets/**/*",
# MISE     "repo/docs/bun.lock",
# MISE     "repo/docs/classroom/presentations/**/*",
# MISE     "repo/docs/kit/**/*",
# MISE     "repo/docs/package.json",
# MISE     "repo/docs/pages/**/*",
# MISE     "repo/docs/public/**/*",
# MISE     "repo/package.json",
# MISE     "repo/pyproject.toml",
# MISE     "repo/src/tidemark/**/fonts/**/*"
# MISE ]
"""
Builds the site a replay's clone holds, as the `site:replay:build` step,
through `Replay.build`, whose `site:install` the replay already ran as it
prepared the clone. Writes `built` in the clone's `.cache/` only once the
build succeeds.
"""

from pathlib import Path
from sys     import exit

from tidemark.tooling.repo.replays import Replay

built = Path("repo/.cache/built")
built.unlink(missing_ok=True)

if status := Replay.from_environment().build():
    exit(status)

built.touch()
