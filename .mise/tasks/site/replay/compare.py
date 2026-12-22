#!/usr/bin/env -S uv run --exact --locked
# MISE description = "Compare a replay's rebuild with its release's site file by file"
# MISE dir         = "{{ get_env(name='REPLAYED', default='.cache/replay') }}"
# MISE outputs     = ["repo/docs/.vitepress/dist/replay.json"]
# MISE quiet       = true
# MISE sources     = [
# MISE     "archive.json",
# MISE     "checks.json",
# MISE     "commit.json",
# MISE     "options.json",
# MISE     "repo/docs/.vitepress/dist/index.html"
# MISE ]
"""
Compares a replay's rebuild with its release's site, as the
`site:replay:compare` step, through `Replay.compare`. Names the site that
holds each file the other lacks and the visuals each differing file feeds.
Writes `replay.json` beside the rebuild.
"""

from tidemark.tooling.repo.replays import Replay

compared = Replay.from_environment().compare()
STATUS   = {
    "both"     : "differs",
    "rebuilt"  : "appears only in the rebuild",
    "released" : "appears only in the release"
}

for differing in [] if compared is None else compared.differ:
    if differing.visuals:
        visuals = ", ".join(differing.visuals)
        print(f"{differing.file} {STATUS[differing.held]}, feeding {visuals}")
    elif differing.held != "both":
        print(f"{differing.file} {STATUS[differing.held]}")
