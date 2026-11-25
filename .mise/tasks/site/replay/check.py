#!/usr/bin/env -S uv run --exact --locked
# MISE description = "Run a replay's checks inside its clone"
# MISE dir         = "{{ get_env(name='REPLAYED', default='.cache/replay') }}"
# MISE outputs     = ["checks.json"]
# MISE quiet       = true
# MISE sources     = [
# MISE     "repo/.claude/CLAUDE.md",
# MISE     "repo/.github/**/*",
# MISE     "repo/.mise/**/*",
# MISE     "repo/data/**/manifest.json",
# MISE     "repo/docs/**/*.md",
# MISE     "repo/docs/.vitepress/lib/**/*",
# MISE     "repo/docs/.vitepress/tests/**/*",
# MISE     "repo/docs/pages/figures/*.svg",
# MISE     "repo/pyproject.toml",
# MISE     "repo/src/**/*",
# MISE     "seeded"
# MISE ]
"""
Brings the samples table up to date inside a replay's clone and runs each
check the replay takes there, as the `site:replay:check` step, through
`Replay.check`, which writes what each found into `checks.json` beside the
clone whether or not it passed.
"""

from tidemark.tooling.repo.replays import Replay

Replay.from_environment().check()
