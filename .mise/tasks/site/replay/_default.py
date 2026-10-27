#!/usr/bin/env -S uv run --exact --locked
# MISE description = "Replay a release's data and site, or the working tree's"
"""
Replays the release a tag names, as the `site:replay` task, through
`Replay` in `tidemark.repo.replays`, in a clone of the tag kept under
`.cache/replay/`, or the working tree's changes in a clone over the
local store where no tag is given. It prepares the clone, runs the
steps `site:replay:seed`, `site:replay:check`, `site:replay:build`, and
`site:replay:compare`, each skipped where its outputs are current, then
serves the rebuild beside the release's site, where a release carries one.
"""

from cyclopts   import App, Parameter
from os         import environ
from subprocess import run
from sys        import exit

from tidemark.repo.replays import Replay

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

    Prints a failure line and exits 1 before cloning anything where the
    tag's code carries no `parts.json`, which a replay seeds and checks
    against, and exits 1 where a step fails.

    Args:
        tag: The release to replay, by its tag, such as `1.1.0`.
    """
    replayed = Replay(tag=tag)

    if tag is not None and run(
        ["git", "cat-file", "-e", f"{tag}:src/tidemark/swot/parts.json"],
        capture_output = True
    ).returncode:
        print(
            f"{tag} predates src/tidemark/swot/parts.json, which a replay seeds "
            "and checks against, so mise run site:replay replays only a release "
            "carrying it."
        )
        return 1

    replayed.prepare()
    stepping = environ | {
        "REPLAYED"     : str(replayed.directory),
        "REPLAYED_TAG" : tag or ""
    }

    for step in ("seed", "check", "build", "compare"):
        if run(["mise", "run", f"site:replay:{step}"], env=stepping).returncode:
            return 1

    replayed.serve()
    return 0


if __name__ == "__main__":
    exit(app())
