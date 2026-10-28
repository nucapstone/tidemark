#!/usr/bin/env -S uv run --exact --locked
# MISE description = "Drain the machine's shipyard:serve, letting its jobs finish"
"""
Drains the `shipyard:serve` this machine runs, from whichever
checkout it serves, as the `shipyard:stop` task, through `Berth` in
`tidemark.repo.shipyard`, so the serve takes no new job and exits once its
runners finish the jobs they run, and returns once it has exited, printing
which serve it drained or that none serves.
"""

from tidemark.repo.shipyard import Berth

if __name__ == "__main__":

    if drained := Berth().stop():
        print(f"shipyard:serve from {drained.checkout} has drained and exited.")
    else:
        print("No shipyard:serve serves on this machine.")
