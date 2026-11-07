#!/usr/bin/env -S uv run --exact --locked
# MISE alias       = "render"
# MISE description = "Render the tables, footnotes, and marks the declarations describe"
"""
Rewrites each part of a page that a declaration in the repository
already describes, as the `docs:render` task. `Outputs` in
`tidemark.site.docs.inventory` lists every file the task renders, and
the task writes each one that has drifted. Run with `--check`, it writes
nothing, prints the lines that have drifted, and exits nonzero where any
file has. The `🦈 Audit` row checks the same files by reading `Outputs` in
its own process.
"""

from cyclopts import App, Parameter

from tidemark.site.docs.inventory import Outputs

app = App(
    default_parameter = Parameter(negative=()),
    name              = "docs:render",
    version_flags     = ()
)


@app.default
def main(*, check: bool = False) -> int:
    """
    Rewrites each file in `Outputs` that has drifted from the declaration it
    is rendered from, and returns the exit status.

    Args:
        check: Write nothing, and print each drifted page's lines beneath an
               annotation naming it, exiting nonzero where one drifted.
    """
    if not check:
        for output in Outputs.shipped():
            if output.write():
                print(f"🖋️ Rendered {output.page}.")
        return 0

    drifted = [(
        output, drift
    ) for output in Outputs.shipped() if (drift := output.drift)]
    for output, drift in drifted:
        print(*(finding.annotation for finding in output.findings), *drift, sep="\n")
    return 1 if drifted else 0


if __name__ == "__main__":

    app()
