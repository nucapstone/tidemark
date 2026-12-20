#!/usr/bin/env -S uv run --exact --locked
# MISE description = "Compare a replay's rebuild with its release's site file by file"
# MISE dir         = "{{ get_env(name='REPLAYED', default='.cache/replay') }}"
# MISE outputs     = ["repo/docs/.vitepress/dist/replay.json"]
# MISE quiet       = true
# MISE sources     = [
# MISE     "archive.json",
# MISE     "checks.json",
# MISE     "options.json",
# MISE     "repo/docs/.vitepress/dist/index.html"
# MISE ]
"""
Compares a replay's rebuild with its release's site, as the
`site:replay:compare` step, through `Replay.compare`, printing a line for
each file that differs beside the visuals it feeds, leaving each feeding
none to the verdict's count, and writing `replay.json` beside the rebuild.
"""

from tidemark.tooling.repo.replays import Replay

compared = Replay.from_environment().compare()

for differing in [] if compared is None else compared.differ:
    if differing.visuals:
        print(f"{differing.file} differs, feeding {', '.join(differing.visuals)}")
