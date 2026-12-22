#!/usr/bin/env -S uv run --exact --locked
# MISE description = "Seed a replay's clone from its release's snapshot alone"
# MISE dir         = "{{ get_env(name='REPLAYED', default='.cache/replay') }}"
# MISE outputs     = ["repo/.cache/seeded", "seed/seeded.json"]
# MISE quiet       = true
# MISE sources     = ["options.json", "repo/pyproject.toml"]
"""
Seeds the clone a replay runs in from its release snapshot (or local staging
directory), as the `site:replay:seed` step, through `Replay.seed`, which
records the seeded digest and packs in `seeded.json`. Writes `seeded` in the
clone's `.cache/` only once the seed succeeds, so the next replay seeds a
clone that was made again or whose last seed stopped partway.
"""

from pathlib import Path
from sys     import exit

from tidemark.tooling.repo.replays import Replay

seeded = Path("repo/.cache/seeded")
seeded.unlink(missing_ok=True)

if status := Replay.from_environment().seed():
    exit(status)

seeded.touch()
