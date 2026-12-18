#!/usr/bin/env -S uv run --exact --locked
# MISE alias       = "lift"
# MISE description = "List the pins behind their newest release, and try or write them"
"""
Prints every pin the repository can lift, as the `lock:lift` task, through
`Lifts` in `tidemark.tooling.repo.lifts`, each row naming the current and
the newest version, whether the lift crosses a major version, the newest
release's age in days, and each advisory the lift clears. A second table
names the releases still waiting and when they become eligible. Under
`--try`, it lifts every pin in a scratch clone and runs `mise verify` there,
and under `--write`, it writes the lift into the checkout, after a passing
trial where both are given.
"""

from cyclopts     import App, Parameter
from pathlib      import Path
from rich.console import Console
from sys          import maxsize
from typing       import Annotated

from tidemark.site.docs.repository import Doctor
from tidemark.tooling.repo.checks  import Check
from tidemark.tooling.repo.lifts   import Lifts

app = App(
    default_parameter = Parameter(negative=()),
    name              = "lock:lift",
    version_flags     = ()
)


@app.default
def main(
    *,
    hold  : Annotated[
        tuple[str, ...],
        Parameter(help="A pin to leave where it stands, named as the table names it.")
    ] = (),
    trial : Annotated[
        bool,
        Parameter(
            help = "Lift every pin in a scratch clone and run mise verify there, "
            "holding back each major lift in turn where the whole lift fails.",
            name = "--try"
        )
    ] = False,
    write : Annotated[
        bool, Parameter(help="Write the lift into the checkout, then run mise relock.")
    ] = False
) -> int:
    """
    Prints the table of every pin behind its newest release, the held pins
    among them, and the table of releases still waiting, then tries the
    lift, writes it, or both, leaving each held pin where it stands, and
    returns the exit status, which is nonzero where the trial fails and 2
    where `--hold` names a pin the table does not.
    """
    found   = Lifts.read()
    console = Console(
        emoji     = False,
        highlight = False,
        markup    = False,
        width     = maxsize
    )
    available = found.lifts
    if available:
        console.print(found.table)
    if waiting := found.waiting:
        if available:
            console.print()
        console.print(waiting)
    elif not available:
        print("Every pin stands at its newest release.")
    if not available:
        return 0

    if unknown := sorted(set(hold) - {lift.name for lift in available}):
        app.error_console.print(
            f"The table names no pin {Check.serial(unknown)} to hold."
        )
        return 2

    lifts = found.holding(hold)
    if trial:
        tried = lifts.tried(Path(".cache/lift"))
        print(tried.verdict)
        if tried.status:
            return tried.status
    if write:
        lifts.write(Path.cwd())
        if lifts.rebuilds:
            print(Doctor.read().declared["venv"]["hint"])

    return 0


if __name__ == "__main__":

    app()
