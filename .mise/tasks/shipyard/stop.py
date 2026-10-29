#!/usr/bin/env -S uv run --exact --locked
# MISE description = "Drain shipyard:serve, holding its lock through any command given"
"""
Drains the `shipyard:serve` this machine runs, from whichever
checkout it serves, as the `shipyard:stop` task, through `Shipyard` in
`tidemark.repo.shipyard`, so the serve takes no new job and exits once its
runners finish the jobs they run, and returns once it has exited, printing
which serve it drained or that none serves. It then runs the command given
after `--` while it holds the machine's lock, so no serve takes the lock
until that command ends, starts the drained serve again from its checkout
where git still reads that checkout, and exits with that command's status.
"""

from sys import argv

from tidemark.repo.shipyard import Shipyard

if __name__ == "__main__":

    raise SystemExit(Shipyard.stop(argv[1:]))
