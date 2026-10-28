#!/usr/bin/env -S uv run --exact --locked
# MISE description = "Mint a just-in-time runner for each job queued for the shipyard"
# USAGE flag "--runners <count>" env="SHIPYARD_RUNNERS" {
# USAGE   help "Runners at once at the most, by default one per job a push queues"
# USAGE }
"""
Serves the jobs every workflow routes to the shipyard from this machine, as
the `shipyard:serve` task, through `Shipyard` in `tidemark.repo.shipyard`,
minting a just-in-time runner for each job it finds queued, as many at once
as `--runners` sets, and removing every runner and container it started once
a `SIGINT`, `SIGTERM`, or `SIGHUP` stops it. It exits 0 once the repository
reads as public, and exits 1 naming what the machine lacks where it is not
ready to serve, another serve already serves on it, or `--runners` names no
count of runners.
"""

from pydantic                 import ValidationError

from tidemark.repo.exceptions import Unready
from tidemark.repo.shipyard   import Shipyard

if __name__ == "__main__":

    try:
        Shipyard.read().serve()
    except (Unready, ValidationError) as refused:
        raise SystemExit(str(refused)) from None
