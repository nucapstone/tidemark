"""
Replays a release's data and site from a clone of its tag, or the working
tree's changes. The `site:replay` task runs this command.
"""

from cyclopts   import Parameter
from os         import EX_TEMPFAIL, environ
from subprocess import Popen, run
from typing     import Annotated

from tidemark.tooling.repo.replays import Replay


def replay(
    tag    : Annotated[str | None, Parameter(
        help = "The release to replay, by its tag."
    )] = None,
    *,
    check  : Annotated[bool, Parameter(
        help = (
            "Print the verdict and serve nothing, checking only that no other "
            "process holds a port the replay serves on."
        )
    )] = False
) -> int:
    """
    Replays the release `tag` names, or the working tree's changes where it
    names none, in a clone of the tag kept under `.cache/replay/`, or in a
    clone over the local store where no tag is given. Prepares the clone,
    runs the step `site:replay:seed` while the clone installs its toolchain
    and packages, then the steps `site:replay:check`, `site:replay:build`,
    and `site:replay:compare`, each skipped where its outputs are current,
    prints whether every check passed, naming each that failed, beside how
    many differing files feed no visual, and then serves the rebuild beside
    the release's site, where a release carries one.

    Exits 1 where a step fails or a check failed, and 75, the `EX_TEMPFAIL`
    of `sysexits.h`, where another process holds a port the replay serves
    on.

    Examples:
        Replay a release, then serve its rebuild beside its site:

        ```bash
        tidemark replay 1.2.0
        ```

        Replay the working tree's changes and print the verdict, serving
        nothing:

        ```bash
        tidemark replay --check
        ```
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
    if not (replayed.vacant() if check else replayed.serve()):
        return EX_TEMPFAIL

    return int(bool(failed))
