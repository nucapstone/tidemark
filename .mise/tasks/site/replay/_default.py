#!/usr/bin/env -S uv run --exact --locked --quiet
# MISE alias       = "replay"
# MISE description = "Replay a release's data and site, or the working tree's"
# MISE quiet       = true
# MISE raw         = true
"""
Replays the release a tag names, as the `site:replay` task, through
`Replay` in `tidemark.tooling.repo.replays`, in a clone of the tag
kept under `.cache/replay/`, or the working tree's changes in a clone
over the local store where no tag is given. It prepares the clone, runs
the step `site:replay:seed` while the clone installs its toolchain and
packages, then the steps `site:replay:check`, `site:replay:build`, and
`site:replay:compare`, each skipped where its outputs are current, prints
whether every check passed beside how many differing files feed no visual,
then serves the rebuild beside the release's site, where a release carries
one, unless `--no-serve` is given.
"""

from cyclopts   import App, Parameter
from os         import EX_TEMPFAIL, environ
from subprocess import Popen, run
from sys        import exit
from typing     import Annotated

from tidemark.tooling.repo.replays import Replay

app = App(
    default_parameter = Parameter(negative=()),
    name              = "site:replay",
    version_flags     = ()
)


@app.default
def replay(
    tag   : Annotated[str | None, Parameter(
        help = "The release to replay, by its tag."
    )] = None,
    *,
    serve : Annotated[
        bool,
        Parameter(
            help = "Serve the rebuild once the verdict prints, until it is stopped.",
            negative = "--no-serve"
        )
    ] = True
) -> int:
    """
    Replays the release `tag` names, or the working tree's changes where it
    names none, prints whether every check passed, naming each that failed,
    and then serves the rebuild beside the release's site, where a release
    carries one, or under `--no-serve` checks only that no other process
    holds a port the replay serves on.

    Exits 1 where a step fails or a check failed, and 75, the `EX_TEMPFAIL`
    of `sysexits.h`, where another process holds a port the replay serves
    on.
    """
    replayed = Replay(tag=tag)
    replayed.prepare()
    stepping = environ | {
        "REPLAYED"     : str(replayed.directory),
        "REPLAYED_TAG" : tag or ""
    }

    with Popen(["mise", "run", "site:replay:seed"], env=stepping) as seeding:
        replayed.install()

    if seeding.returncode:
        return 1

    for step in ("check", "build", "compare"):
        if run(["mise", "run", f"site:replay:{step}"], env=stepping).returncode:
            return 1

    named   = tag or "the working tree"
    failed  = replayed.failed
    unfed   = replayed.unfed
    verdict = (
        f"Replay of {named} failed: {', '.join(failed)}" if failed
        else f"Replay of {named} passed every check"
    )
    print(
        f"{verdict}, and {unfed:,} files that differ feed no visual" if unfed
        else verdict,
        flush = True
    )
    if not (replayed.serve() if serve else replayed.vacant()):
        return EX_TEMPFAIL

    return int(bool(failed))


if __name__ == "__main__":
    exit(app())
