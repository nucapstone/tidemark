#!/usr/bin/env -S uv run --exact --locked
# MISE description = "Mint a just-in-time runner for each job queued for the shipyard"
# USAGE flag "--runners <count>" env="SHIPYARD_RUNNERS" {
# USAGE   help "Runners at once at the most, by default one per job a push queues"
# USAGE }
# USAGE flag "--wait" {
# USAGE   help "Wait for another serve here to exit, as the pre-push hook's serve does"
# USAGE }
"""
Serves the jobs every workflow routes to the shipyard from this machine, as
the `shipyard:serve` task, through `Shipyard` in `tidemark.repo.shipyard`,
minting a just-in-time runner for each job it takes, as many at once as
`--runners` sets, and removing every runner and container it started once
a `SIGINT`, `SIGTERM`, or `SIGHUP` stops it. It exits 0 once the repository
reads as public, once `shipyard:stop` has drained it, or once it has had
nothing of its own to serve for 30 minutes, and exits 1 naming what the
machine lacks where it is not ready to serve, another serve still serves on
it, after the wait `--wait` sets where it is given, git no longer reads the
checkout it serves from, or `--runners` names no count of runners, whether
the refusal arrives alone or inside the group the serve's task group raises.
"""

from os       import environ
from pydantic import ValidationError

from tidemark.repo.exceptions import Unready
from tidemark.repo.shipyard   import Shipyard

if __name__ == "__main__":

    try:
        Shipyard.read().serve(wait="usage_wait" in environ)
    except* (Unready, ValidationError) as refused:
        raise SystemExit("\n".join(map(str, refused.exceptions))) from None
