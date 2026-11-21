"""
Brings the data and the tables the package ships up to date through `Update`
in `tidemark.tooling.repo.updates`, and offers the roll once nothing is left
to change. The `data:update` task runs this command.

The help for each parameter sits in its annotation rather than in an `Args`
block, for the reason `tidemark.tooling.cli.logs` sets out.
"""

from cyclopts import Parameter
from pathlib  import Path
from typing   import Annotated

from tidemark.tooling.cli.screen   import screen
from tidemark.tooling.repo.updates import Shell, Update


def update(
    *,
    closing : Annotated[
        Path | None,
        Parameter(
            help = "The file holding the released milestone's closing description, "
            "which the roll the command offers reads in place of the one it drafts "
            "from the milestone's merged pull requests."
        )
    ] = None,
    opening : Annotated[
        Path | None,
        Parameter(
            help = "The file holding the next milestone's opening description, which "
            "the roll the command offers reads in place of the one it drafts from "
            "the open issues."
        )
    ] = None,
    refresh : Annotated[
        bool,
        Parameter(
            help = "Ask every source for every file again without asking, through "
            "the `--refresh` each fetch takes."
        )
    ] = False,
    yes     : Annotated[
        bool,
        Parameter(
            help = "Take every question's default without asking, and offer no "
            "roll, so a session or a script runs the command without stopping."
        )
    ] = False
) -> int:
    """
    Updates the data and the tables the package ships, running each step
    below once the one before it succeeds.

    1. Confirms the Earthdata, AVISO+, and USGS logins, the last two
       optional, and that the checkout holds nothing uncommitted
    2. Runs every fetch, every one at once but the two SWOT fetches, which
       run after them one at a time, leaving the rest to finish where one
       fails
    3. Checks each record of shipped tables against the store in turn, the
       station catalog first, as `mise run data:catalog -- --check` and the
       same check of `data:schedule`, `data:compare`, and `data:measure`
       check them, and rebuilds each record whose check fails, leaving as
       shipped each record reading a tar a failed fetch fills
    4. Packs again each tar whose files changed and pins every file a
       release spans in `packs.json` through `mise run data:pack`, keeping
       the pin the checkout held for each tar a failed fetch fills, pointed
       at the published release carrying it
    5. Where a record was rebuilt, renders the page regions through `mise
       run docs:render` and runs the tests the changed tables reach through
       `mise run py:affected` and `mise run site:affected`, recording again
       the values the tests marked `data` pin where any test fails
    6. Commits the files that changed and pushes them to a draft pull
       request in the open milestone, on a new branch, `update/` and the
       day's date, or onto the branch of the pull request an earlier update
       left open, where no CI runs until the pull request is marked ready

    It asks before fetching whether to ask every source for every file
    again, defaulting to no, below the lines each check that fails prints,
    which name how many rows a table holds in the package and in a rebuild
    and how many the two share, whether to rebuild that record, defaulting
    to yes, once the tests fail whether to record the values again,
    defaulting to yes, and once a file has changed whether to carry them
    to the pull request, defaulting to yes. Once nothing has changed, every
    fetch passed, and the checkout is `main`'s head, it asks whether to
    roll the release, below the checks and the plan `mise run gha:roll --
    --dry-run` prints, defaulting to no.

    A run that stops partway records each step it finished under
    `.cache/update/`, and a rerun from the same commit carries on past them,
    over the files the stopped run left uncommitted. A run in which a fetch
    failed records no step finished, so a rerun fetches every source again.

    It ends on one report, exiting 0 where nothing changed, 3 where it lists
    the files that changed, and 1 where it names a fetch that failed, beside
    each record it left as shipped, or the step that stopped it, each beside
    the command that runs it again, such as `mise run data:login:earthdata`
    for a missing Earthdata login. A question with no terminal to answer it
    stops the run as well, and a test that still fails once the values are
    recorded again stops it before the commit.

    Examples:
        Update the data and the tables, answering each question:

        ```bash
        mise run data:update
        ```

        Update them unattended, taking every default:

        ```bash
        mise run data:update -- --yes
        ```
    """
    shown = screen()

    return Update(
        closing = closing,
        opening = opening,
        refresh = refresh,
        screen  = shown,
        shell   = Shell(),
        yes     = yes
    ).report().shown(shown)
