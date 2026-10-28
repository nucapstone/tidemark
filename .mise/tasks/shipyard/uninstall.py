#!/usr/bin/env -S uv run --exact --locked
# MISE description = "Stop starting shipyard:serve with each push from this clone"
"""
Turns the pre-push hook off for every checkout of this clone, as the
`shipyard:uninstall` task, through `Shipyard` in `tidemark.repo.shipyard`,
and removes the login service an earlier install registered, printing what
it removed.
"""

from tidemark.repo.shipyard import Shipyard

if __name__ == "__main__":

    service = Shipyard.uninstall()
    print("Turned the pre-push hook off, so a push starts no shipyard:serve.")
    if service:
        print(f"Removed {service.path}, the login service an earlier install wrote.")
