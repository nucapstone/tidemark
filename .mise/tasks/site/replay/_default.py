#!/usr/bin/env -S uv run --exact --locked
# MISE description = "Replay a release's data and site, or the working tree's"
"""
Replays the release a tag names, as the `site:replay` task, through
`Replay` in `tidemark.tooling.repo.replays`, in a clone of the tag kept
under `.cache/replay/`, or the working tree's changes in a clone over
the local store where no tag is given. It prepares the clone, runs the
steps `site:replay:seed`, `site:replay:check`, `site:replay:build`, and
`site:replay:compare`, each skipped where its outputs are current, then
serves the rebuild beside the release's site, where a release carries one.
"""

from cyclopts   import App, Parameter
from os         import environ
from subprocess import run
from sys        import exit

from tidemark.tooling.repo.replays import Replay

app = App(
    default_parameter = Parameter(negative=()),
    name              = "site:replay",
    version_flags     = ()
)


@app.default
def replay(tag: str | None = None) -> int:
    """
    Replays the release `tag` names, or the working tree's changes where it
    names none, and serves the rebuild beside the release's site, where a
    release carries one.

    Exits 1 where a step fails or another process holds a port the replay
    serves on.

    Args:
        tag: The release to replay, by its tag.
    """
    replayed = Replay(tag=tag)
    replayed.prepare()
    stepping = environ | {
        "REPLAYED"     : str(replayed.directory),
        "REPLAYED_TAG" : tag or ""
    }

    for step in ("seed", "check", "build", "compare"):
        if run(["mise", "run", f"site:replay:{step}"], env=stepping).returncode:
            return 1

    return 0 if replayed.serve() else 1


if __name__ == "__main__":
    exit(app())
