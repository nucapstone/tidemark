"""
Builds a talk of the package under `docs/classroom/presentations/` where
its build is out of date, then serves it on this machine and opens it in the
browser. The `site:present` task runs this command.
"""

from cyclopts import Parameter
from typing   import Annotated

from tidemark.site.docs.talks        import Talk
from tidemark.site.identity.terminal import Failure, relative
from tidemark.tooling.cli.screen     import screen


def present(
    name    : Annotated[str, Parameter(
        help = "The talk to play, by its folder under `docs/classroom/presentations/`."
    )],
    *,
    rebuild : Annotated[bool, Parameter(
        help = "Build the talk even where its build is current."
    )] = False,
    slide   : Annotated[str | None, Parameter(
        help = (
            "The place to open the talk at, as `<slide>.<beat>` counted from one, "
            "or a slide alone at its first beat."
        )
    )] = None
) -> int:
    """
    Builds a talk with the site's own toolchain, Vite under the
    package's configuration with the site's Tailwind sheets, into
    `.cache/presentations/` where no build stands or a file the last build
    read has changed since, then serves the build on 127.0.0.1 and opens it
    in the browser until the command is stopped. The arrow keys, a click,
    or the space bar step through each slide's beats, F fills the screen,
    D turns the dark scheme off and on, and `--slide 7.2` opens the talk at
    the second beat of its seventh slide, as `#7.2` after the address does.

    Closes on `Built` or `Kept` beside the build's folder, over a ledger
    naming how many files the build read. Exits 1 where the package holds no
    such talk, where the site's packages are not installed, where the build
    fails, printing Vite's output above the failure line, or where `--slide`
    names a slide or a beat the talk does not hold.

    Examples:
        Play the 1.0 talk, building it first where it is out of date:

        ```bash
        mise run site:present -- 1.0
        ```

        Build the talk again before playing it:

        ```bash
        tidemark present 1.0 --rebuild
        ```

        Open the talk at the second beat of its seventh slide:

        ```bash
        tidemark present 1.0 --slide 7.2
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

    stop = None if slide is None else talk.stop(slide)

    if isinstance(stop, Failure):
        shown.errors.print(stop)
        return 1

    shown.closed(
        sheet = talk.ledger,
        where = talk.built,
        word  = "Built" if building else "Kept"
    )

    try:
        return talk.serve(stop)
    except KeyboardInterrupt:
        return 0
