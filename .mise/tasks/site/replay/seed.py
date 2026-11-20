#!/usr/bin/env -S uv run --exact --locked
# MISE description = "Seed a replay's clone from its release's tars alone"
# MISE dir         = "{{ get_env(name='REPLAYED', default='.cache/replay') }}"
# MISE outputs     = ["seeded"]
# MISE quiet       = true
# MISE sources     = ["repo/pyproject.toml"]
"""
Seeds the clone a replay runs in from its release, as the `site:replay:seed`
step, through `Replay.seed`, and marks the clone seeded once every tar moves
in.
"""

from sys import exit

from tidemark.tooling.repo.replays import Replay

replayed = Replay.from_environment()

if status := replayed.seed():
    exit(status)

(replayed.directory / "seeded").touch()
