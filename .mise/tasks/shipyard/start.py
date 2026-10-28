#!/usr/bin/env -S uv run --exact --locked
# MISE description = "Start shipyard:serve in the background, as the pre-push hook does"
# MISE hide        = true
"""
Starts `shipyard:serve` from this checkout in the background, as the
`shipyard:start` task the pre-push hook at `.githooks/pre-push` runs,
through `Shipyard` in `tidemark.repo.shipyard`, where the `SHIPYARD`
repository variable reads `true` and the repository is private, printing one
line saying whether it started a serve or which checkout already serves.
"""

from tidemark.repo.shipyard import Shipyard

if __name__ == "__main__":

    print(Shipyard.start())
