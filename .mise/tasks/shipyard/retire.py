#!/usr/bin/env -S uv run --exact --locked
# MISE confirm     = "Stop serving, then delete SHIPYARD and every shipyard- runner?"
# MISE description = "Stop serving, then delete SHIPYARD and every shipyard runner"
"""
Turns the pre-push hook off for every checkout of this clone, removes the
login service an earlier install registered, and drains the serve this
machine runs, then deletes the `SHIPYARD` repository variable and asks
GitHub to remove every runner the repository registers under a name opening
on `shipyard-`, as the `shipyard:retire` task, through `Shipyard` in
`tidemark.repo.shipyard`, printing each runner GitHub removed and exiting 1
naming each it refused to remove, such as one still running a job.
"""

from tidemark.repo.shipyard import Shipyard

if __name__ == "__main__":

    removed, refused = Shipyard.retire()
    for name in removed:
        print(f"GitHub removed {name}.")
    if refused:
        raise SystemExit(
            f"GitHub refused to remove {', '.join(refused)}, so run mise run "
            "shipyard:retire again once its job ends."
        )
