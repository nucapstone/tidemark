#!/usr/bin/env -S uv run --exact --locked
# MISE alias       = "bump"
# MISE description = "Move the version to the next minor release wherever it is written"
"""
Moves `[project].version` in `pyproject.toml` to the next minor release,
as the `repo:bump` task, and writes the same version into `uv.lock` and
`CITATION.cff` through `Release`. The citation also records the date the
release ships, which is the due date of the open milestone named for that
release. The milestone is read from the repository `gh` resolves before any
file is written, so a missing milestone or a failed read leaves every file
as it was.
"""

from datetime   import date, datetime
from json       import dumps
from pathlib    import Path
from pydantic   import BaseModel
from re         import subn
from subprocess import check_output, run
from typing     import Self


class Release(BaseModel, extra="ignore", frozen=True):
    """
    The next minor release, named by the version `uv version --bump minor`
    would write.
    """

    version: str

    @property
    def due(self) -> date:
        """
        Reads the due date of the open milestone named for the first two
        numbers of the version, such as `0.3` for `0.3.0`, in the repository
        `gh` resolves, which is the one `GH_REPO` names when it is set and
        the working tree's otherwise.

        Raises:
            CalledProcessError : Where `gh` cannot read the milestone
                                 listing.
            SystemExit         : Where no open milestone of that name has a
                                 due date.
        """
        title  = self.version.rpartition(".")[0]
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
                f"date to the Thursday the {self.version} release ships, opening the "
                "milestone if it does not exist, and run mise bump again."
            )

        return datetime.fromisoformat(due_on).date()

    def apply(self):
        """
        Writes the version and the date the release ships into
        `CITATION.cff` first. `uv version` then writes the version into
        `pyproject.toml`, updates `uv.lock` to match, and reinstalls the
        package, so `tidemark --version` reports the new version. The
        manifest is written last because the next release is read from
        it, so rerunning the task after a failed write arrives at the same
        version rather than skipping one.
        """
        self.stamp()

        # `.mise/config.toml` sets `UV_LOCKED`, under which `uv` exits with an error
        # wherever `uv.lock` would change, so this one write lifts it.
        run(("uv", "version", self.version, "--no-locked"), check=True)

    @classmethod
    def next(cls) -> Self:
        """
        Reads the next minor version from `uv version`'s dry run, which
        writes nothing.
        """
        dry = check_output(
            (
                "uv", "version", "--bump", "minor",
                "--dry-run", "--output-format", "json"
            ),
            text = True
        )
        return cls.model_validate_json(dry)

    def stamp(self):
        """
        Writes the version and the date the release ships over the `version`
        and `date-released` lines of `CITATION.cff`, leaving every other
        line unchanged.

        Raises:
            SystemExit: Where the file lacks either line, before anything
                        is written.
        """
        path   = Path("CITATION.cff")
        values = {"date-released": f'"{self.due}"', "version": self.version}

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


if __name__ == "__main__":

    Release.next().apply()
    run(
        ("git", "diff", "--stat", "CITATION.cff", "pyproject.toml", "uv.lock"),
        check = True
    )
