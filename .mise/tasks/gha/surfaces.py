#!/usr/bin/env python3
# MISE description = "Report which surfaces a pull request touches"
"""
Reports which of the surfaces `.github/surfaces.toml` declares a pull
request touches, one `<surface>=true` or `<surface>=false` line apiece,
appended to `$GITHUB_OUTPUT` when it is set and printed otherwise. The `🌊
CI` workflow reads those outputs to skip the rows of a surface the change
leaves alone, so a change to the package alone runs no site row.

A changed file that no surface claims marks every surface touched, which
covers the workflows, the tool pins, and the manifest that every row reads,
so an undeclared path runs everything rather than nothing. A run with no
pull request behind it, such as a manual dispatch, does the same.

The changed files come from GitHub's own listing of the pull request rather
than from `git diff`, since the runner's checkout holds one commit and the
listing is what the pull request page shows.
"""

from contextlib import nullcontext
from fnmatch    import fnmatchcase
from os         import environ
from subprocess import run
from tomllib    import loads as from_toml


def changed(number: str) -> list[str]:
    """
    Returns every file pull request `number` changes, as GitHub lists them.
    """
    listing = run(
        [
            "gh", "api", "--jq", ".[].filename", "--paginate",
            f"repos/{environ['GITHUB_REPOSITORY']}/pulls/{number}/files"
        ],
        capture_output = True,
        check          = True,
        text           = True
    )
    return listing.stdout.split()


def touched(files: list[str], surfaces: dict[str, list[str]]) -> dict[str, bool]:
    """
    Returns whether each surface is touched by `files`, where a file that no
    surface claims touches all of them.
    """
    claimed = {
        name: [
            file
            for file in files
            if any(fnmatchcase(file, pattern) for pattern in patterns)
        ]
        for name, patterns in surfaces.items()
    }
    unclaimed = set(files) - {file for files in claimed.values() for file in files}
    return {name: bool(unclaimed or claimed[name]) for name in surfaces}


if __name__ == "__main__":

    with open(".github/surfaces.toml", encoding="utf-8") as registry:
        declared = from_toml(registry.read())["surfaces"]

    number  = environ.get("PULL_REQUEST")
    verdict = touched(changed(number), declared) if number else dict.fromkeys(
        declared,
        True
    )
    path = environ.get("GITHUB_OUTPUT")
    with open(path, "a", encoding="utf-8") if path else nullcontext() as output:
        for name, flag in verdict.items():
            print(f"{name}={str(flag).lower()}", file=output)
