#!/usr/bin/env -S uv run --exact --locked
# MISE description = "Start shipyard:serve with each session on this machine"
"""
Registers `shipyard:serve` from this checkout as the machine's
login service, as the `shipyard:install` task, through `Shipyard` in
`tidemark.repo.shipyard`, a launchd agent on macOS and a systemd user unit
on Linux and WSL 2, which starts it now and with each session, printing the
file it wrote, and exits 1 naming what the machine lacks where it is not
ready to serve.
"""

from tidemark.repo.exceptions import Unready
from tidemark.repo.shipyard   import Shipyard

if __name__ == "__main__":

    try:
        service = Shipyard.install()
    except Unready as refused:
        raise SystemExit(str(refused)) from None
    print(f"Wrote {service.path}, which starts shipyard:serve with each session.")
