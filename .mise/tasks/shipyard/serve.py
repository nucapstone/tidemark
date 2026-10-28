#!/usr/bin/env -S uv run --exact --locked
# MISE description = "Keep just-in-time runners waiting for the CI and Site jobs"
# USAGE flag "--runners <count>" env="SHIPYARD_RUNNERS" {
# USAGE   help "Runners waiting at once, by default one per job a push queues"
# USAGE }
"""
Keeps just-in-time runners waiting on this machine for the `🌊 CI` and
`🌊 Site` jobs, as the `shipyard:serve` task, through `Shipyard` in
`tidemark.repo.shipyard`, as many at once as `--runners` sets, each minting
the next once its job ends until the task is stopped, and exits 1 naming
what the machine or the repository lacks where either is not ready for one,
or why `--runners` names no count of runners.
"""

from pydantic                 import ValidationError

from tidemark.repo.exceptions import Unready
from tidemark.repo.shipyard   import Shipyard

if __name__ == "__main__":

    try:
        Shipyard.read().serve()
    except (Unready, ValidationError) as refused:
        raise SystemExit(str(refused)) from None
