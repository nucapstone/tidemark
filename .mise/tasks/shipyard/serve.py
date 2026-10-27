#!/usr/bin/env -S uv run --exact --locked
# MISE description = "Keep a just-in-time runner waiting for the CI and Site jobs"
"""
Keeps one just-in-time runner waiting on this machine for the `🌊 CI`
and `🌊 Site` jobs, as the `shipyard:serve` task, through `Shipyard` in
`tidemark.repo.shipyard`, minting the next once each runner's job ends until
the task is stopped, and exits 1 naming what the machine or the repository
lacks where either is not ready for one.
"""

from tidemark.repo.exceptions import Unready
from tidemark.repo.shipyard   import Shipyard

if __name__ == "__main__":

    try:
        Shipyard.read().serve()
    except Unready as unready:
        raise SystemExit(str(unready)) from None
