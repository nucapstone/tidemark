#!/usr/bin/env -S uv run --exact --locked
# MISE description = "Run a replay's checks inside its clone"
# MISE dir         = "{{ get_env(name='REPLAYED', default='.cache/replay') }}"
# MISE outputs     = ["checks.json", "repo/.cache/checked"]
# MISE quiet       = true
# MISE sources     = [
# MISE     "commit.json",
# MISE     "options.json",
# MISE     "repo/.github/**/*",
# MISE     "repo/.mise/**/*",
# MISE     "repo/data/**/manifest.json",
# MISE     "repo/docs/**/*.md",
# MISE     "repo/docs/.vitepress/lib/**/*",
# MISE     "repo/tests/site/**/*",
# MISE     "repo/docs/pages/figures/*.svg",
# MISE     "repo/pyproject.toml",
# MISE     "repo/src/**/*",
# MISE     "seed/seeded.json"
# MISE ]
"""
Brings the samples table up to date inside a replay's clone and runs each
check the replay takes there, as the `site:replay:check` step, through
`Replay.check`, which writes what each found into `checks.json` beside the
clone whether or not it passed. Writes `checked` in the clone's `.cache/`
only once the step ends without an error.
"""

from pathlib import Path

from tidemark.tooling.repo.replays import Replay

checked = Path("repo/.cache/checked")
checked.unlink(missing_ok=True)

Replay.from_environment().check()

checked.touch()
