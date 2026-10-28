#!/usr/bin/env -S uv run --exact --locked
# MISE description = "Stop shipyard:serve starting with each session on this machine"
"""
Removes the login service `shipyard:install` registered from this
checkout, as the `shipyard:uninstall` task, through `Shipyard` in
`tidemark.repo.shipyard`, which stops the serve it started, printing the
file it removed.
"""

from tidemark.repo.shipyard import Shipyard

if __name__ == "__main__":

    print(f"Removed {Shipyard.uninstall().path}, which stops shipyard:serve.")
