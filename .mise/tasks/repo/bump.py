#!/usr/bin/env -S uv run --exact --locked
# MISE alias       = "bump"
# MISE description = "Move the version to the next minor release wherever it is written"
"""
Moves `[project].version` in `pyproject.toml` to the next minor release,
as the `repo:bump` task, and writes the same version into `uv.lock` and
`CITATION.cff`.

The citation records the new version and the date its release ships, which
is the due date of the open milestone named for that release, such as `0.3`
for `0.3.0`. `uv version` then writes the version into `pyproject.toml`,
updates `uv.lock` to match, and reinstalls the package, so the command
`tidemark --version` reports the new version. The milestone is read from the
repository `gh` resolves, from `GH_REPO` when it is set and from the working
tree otherwise, before any file is written, so a missing milestone or a
failed read leaves every file as it was.
"""

from datetime   import date, datetime
from json       import dumps, loads as from_json
from pathlib    import Path
from re         import subn
from subprocess import check_output, run


def bump():
    """
    Moves the version to the next minor release, writing it and the date
    that release ships into `CITATION.cff` before `uv version` writes it
    into `pyproject.toml`. The manifest is written last because the next
    release is read from it, so rerunning the task after a failed write
    arrives at the same version rather than skipping one.
    """
    version = from_json(
        check_output(
            (
                "uv", "version", "--bump", "minor",
                "--dry-run", "--output-format", "json"
            ),
            text = True
        )
    )["version"]
    cite(due(version), version)

    # `.mise/config.toml` sets `UV_LOCKED`, under which `uv` exits with an error
    # wherever `uv.lock` would change, so this one write lifts it.
    run(("uv", "version", version, "--no-locked"), check=True)


def cite(released: date, version: str):
    """
    Writes `released` and `version` over the `date-released` and `version`
    lines of `CITATION.cff`, leaving every other line unchanged.

    Raises:
        SystemExit: Where the file lacks either line, before anything is
                    written.
    """
    path   = Path("CITATION.cff")
    values = {"date-released": f'"{released}"', "version": version}

    # Writing the file back through a YAML library loses the aligned colons, so
    # the two lines are replaced as text.
    text, replaced = subn(
        r"(?m)^((date-released|version)\s*: ).*$",
        lambda match: match[1] + values[match[2]],
        path.read_text(encoding="utf-8")
    )
    if replaced != 2:
        raise SystemExit(
            "CITATION.cff must hold one top-level date-released line and one "
            "top-level version line, so mise bump changed no file."
        )

    path.write_text(text, encoding="utf-8")


def due(version: str) -> date:
    """
    Reads the due date of the open milestone named for the first two numbers
    of `version`, such as `0.3` for `0.3.0`.

    Raises:
        CalledProcessError : Where `gh` cannot read the milestone listing.
        SystemExit         : Where no open milestone of that name has a
                             due date.
    """
    title  = version.rpartition(".")[0]
    due_on = check_output(
        (
            "gh", "api", "repos/{owner}/{repo}/milestones", "--jq",
            f".[] | select(.title == {dumps(title)}) | .due_on // empty"
        ),
        text = True
    ).strip()
    if not due_on:
        raise SystemExit(
            f"No open milestone named {title} has a due date, so set its due "
            f"date to the Thursday the {version} release ships, opening the "
            "milestone if it does not exist, and run mise bump again."
        )

    return datetime.fromisoformat(due_on).date()


if __name__ == "__main__":

    bump()
    run(
        ("git", "diff", "--stat", "CITATION.cff", "pyproject.toml", "uv.lock"),
        check = True
    )
