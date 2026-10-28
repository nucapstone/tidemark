#!/usr/bin/env -S uv run --exact --locked
# MISE description = "Start shipyard:serve with each push from this clone"
"""
Turns on the pre-push hook at `.githooks/pre-push`, which starts
`shipyard:serve` with each push, for every checkout of this clone, as the
`shipyard:install` task, through `Shipyard` in `tidemark.repo.shipyard`,
once the shipyard's own tools are installed on macOS and the machine passes
the shipyard's doctor checks. It removes the login service an earlier
install registered, prints what it set and what it removed, and exits 1
naming what the machine lacks or the folder the clone already sends its
hooks to.
"""

from tidemark.repo.exceptions import Unready
from tidemark.repo.shipyard   import Shipyard

if __name__ == "__main__":

    try:
        service = Shipyard.install()
    except Unready as refused:
        raise SystemExit(str(refused)) from None
    print(
        f"Set core.hooksPath to {Shipyard.hooks}, so each push from this clone "
        "starts shipyard:serve."
    )
    if service:
        print(f"Removed {service.path}, the login service an earlier install wrote.")
