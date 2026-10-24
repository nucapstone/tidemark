"""
Builds a talk of the package under `docs/classroom/presentations/` where
its build is out of date, then serves it on this machine and opens it in the
browser. The `site:present` task runs this command.
"""

from cyclopts import Parameter
from typing   import Annotated

from tidemark.cli.screen        import screen
from tidemark.docs.talks        import Talk
from tidemark.identity.terminal import Failure, relative


def present(
    name    : Annotated[str, Parameter(
        help = "The talk to play, by its folder under `docs/classroom/presentations/`."
    )],
    *,
    rebuild : Annotated[bool, Parameter(
        help = "Build the talk even where its build is current."
    )] = False
) -> int:
    """
    Builds a talk with the site's own toolchain, Vite under the
    package's configuration with the site's Tailwind sheets, into
    `.cache/presentations/` where no build stands or a file the last build
    read has changed since, then serves the build on 127.0.0.1 and opens it
    in the browser until the command is stopped. The arrow keys, a click, or
    the space bar step through each slide's beats, F fills the screen, and D
    turns the dark scheme off and on.

    Closes on `Built` or `Kept` beside the build's folder, over a ledger
    naming how many files the build read. Exits 1 where the package holds
    no such talk, where the site's packages are not installed, or where the
    build fails, printing Vite's output above the failure line.

    Examples:
        Play the 1.0 talk, building it first where it is out of date:

        ```bash
        mise run site:present -- 1.0
        ```

        Build the talk again before playing it:

        ```bash
        tidemark present 1.0 --rebuild
        ```
    """
    shown = screen()
    talks = {talk.name: talk for talk in Talk.named()}
    talk  = talks.get(name)

    if talk is None:
        shown.errors.print(
            Failure(
                item    = name,
                problem = f"is no talk under {Talk.package}",
                remedy  = f"name one of {', '.join(talks) or 'none'}"
            )
        )
        return 1

    if not talk.vite.is_file():
        shown.errors.print(
            Failure(
                item    = relative(talk.vite),
                problem = "is not installed",
                remedy  = "mise run site:install"
            )
        )
        return 1

    building = rebuild or talk.stale

    if building:
        with shown.waiting("Building"):
            built = talk.build()

        if built.returncode:
            shown.errors.print(
                built.stdout + built.stderr,
                markup    = False,
                soft_wrap = True
            )
            shown.errors.print(
                Failure(
                    item    = relative(talk.folder),
                    problem = "did not build",
                    remedy  = "read Vite's output above"
                )
            )
            return 1

    shown.closed(
        sheet = talk.ledger,
        where = talk.built,
        word  = "Built" if building else "Kept"
    )

    try:
        return talk.serve()
    except KeyboardInterrupt:
        return 0
