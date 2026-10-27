#!/usr/bin/env -S uv run --exact --locked
# MISE description = "Run a replay's checks inside its clone"
# MISE dir         = "{{ get_env(name='REPLAYED', default='.cache/replay') }}"
# MISE outputs     = ["checks.json"]
# MISE sources     = [
# MISE     "repo/data/**/manifest.json",
# MISE     "repo/docs/**/*.md",
# MISE     "repo/src/**/*",
# MISE     "seeded"
# MISE ]
"""
Runs each check a replay takes inside its clone, as the `site:replay:check`
step, through `Replay.check`, which writes what each found into
`checks.json` beside the clone whether or not it passed.
"""

from tidemark.repo.replays import Replay

Replay.from_environment().check()
