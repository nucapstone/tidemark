#!/usr/bin/env -S uv run --exact --locked
# MISE description = "Seed a replay's clone from its release's snapshot alone"
# MISE dir         = "{{ get_env(name='REPLAYED', default='.cache/replay') }}"
# MISE outputs     = ["seed/seeded.json"]
# MISE quiet       = true
# MISE sources     = ["options.json", "repo/pyproject.toml"]
"""
Seeds the clone a replay runs in from its release snapshot (or local staging
directory), as the `site:replay:seed` step, through `Replay.seed`, which
records the seeded digest and packs in `seeded.json`.
"""

from sys import exit

from tidemark.tooling.repo.replays import Replay

if status := Replay.from_environment().seed():
    exit(status)
