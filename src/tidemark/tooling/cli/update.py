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
       run after them one at a time
    3. Checks each record of shipped tables against the store, as `mise run
       data:schedule -- --check`, `mise run data:compare -- --check`, and
       `mise run data:measure -- --check` check them
    4. Rebuilds each record whose check fails, then packs again each tar
       whose files changed and pins every file a release carries in
       `packs.json` through `mise run data:pack`
    5. Where a record was rebuilt, renders the page regions through `mise
       run docs:render` and runs the tests the changed tables reach through
       `mise run py:affected` and `mise run site:affected`

    It asks before fetching whether to ask every source for every file
    again, defaulting to no, once the checks name the records that differ
    whether to rebuild them, below each line naming how many rows a table
    holds in the package and in a rebuild and how many the two share,
    defaulting to yes, and once the tests name pins that moved whether to
    carry on, defaulting to no. Once a file has changed, it asks whether to
    commit them to a new branch, `update/` and the day's date, defaulting
    to no, and once nothing has and the checkout is `main`'s head, whether
    to roll the release, below the checks and the plan `mise run gha:roll --
    --dry-run` prints, defaulting to no.

    It ends on one report, exiting 0 where nothing changed, 3 where it
    lists the files that changed, and 1 where it names the step that stopped
    it beside the command that runs that step again, such as `mise run
    data:login:earthdata` for a missing Earthdata login. A question with no
    terminal to answer it stops the run as well.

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
