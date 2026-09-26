#!/usr/bin/env python3
# MISE description = "Create, refresh, or deny the draft for the manifest's version"
"""
Maintains the draft release for `pyproject.toml`'s `[project].version` on
every push to `main`, using the runner's own interpreter and the `gh` it
carries.

Reads every release the repository holds for that version and takes one of
three paths from what it finds:

1. Creates a draft carrying the notes GitHub generates when no release
   carries the version.
2. Writes freshly generated notes onto the draft when only a draft carries
   the version, keeping whatever sits above the notes it replaces.
3. Fails the run, naming the version bump as the fix, when a published
   release carries the version.

The created draft and the refreshed one both record `main` as the place
the tag will be written, leaving the tag to land on whatever `main` holds
when the draft is published. Emits `version=`, `state=` (one of `created`,
`refreshed`, or `denied`), and `url=` to `$GITHUB_OUTPUT` when it is set and
to stdout otherwise, with the denial on stderr as an annotation.
"""

from contextlib import nullcontext
from json       import dumps, loads as from_json
from os         import environ
from pathlib    import Path
from subprocess import check_output
from sys        import stderr
from tomllib    import loads as from_toml


def create(version: str) -> str:
    """
    Creates a draft release for `version` carrying the notes GitHub
    generates, records `main` as the place its tag will be written, and
    returns the draft's URL.
    """
    return gh(
        "release",
        "create",
        version,
        "--draft",
        "--generate-notes",
        "--target",
        "main"
    )


def emit(*, state: str, url: str, version: str):
    """
    Appends the version, the path taken, and the URL to `$GITHUB_OUTPUT`, or
    prints them when it is unset.
    """
    path = environ.get("GITHUB_OUTPUT")
    with open(path, "a", encoding="utf-8") if path else nullcontext() as output:
        print(
            f"version={version}",
            f"state={state}",
            f"url={url}",
            file = output,
            sep  = "\n"
        )


def existing(version: str) -> list[dict]:
    """
    Searches the repository's release listing for `version`.

    Returns:
        Every release carrying that version, each with its `body`,
        `draft`, and `url`, in the order the listing returns them.
    """
    listing = gh(
        "api",
        "--method",
        "GET",
        "--paginate",  # `gh` returns one page of 30 releases by default
        "repos/{owner}/{repo}/releases",
        "--jq",
        # GitHub reports a release carrying no notes with a null body.
        f".[] | select(.tag_name == {dumps(version)}) "
        '| {body: (.body // ""), draft, url: .html_url}'
    )
    return list(map(from_json, listing.splitlines()))


def gh(*args: str) -> str:
    """
    Runs `gh` with `args`, raising on a nonzero status.

    Returns:
        Its stdout as text, with the surrounding whitespace removed.
    """
    return check_output(("gh", *args), text=True).strip()


def maintain() -> int:
    """
    Chooses among creating, refreshing, and denying the draft from what the
    repository's releases hold for the manifest's version, taking the deny
    path when a published release carries that version and the refresh path
    when only a draft does.

    Emits that version, the path taken, and the URL of either the draft it
    wrote or the published release carrying the version.

    Returns:
        Nonzero on the deny path, and zero on every other.
    """
    version = from_toml(
        Path("pyproject.toml").read_text(encoding="utf-8")
    )["project"]["version"]
    releases = existing(version)

    if published := [release for release in releases if not release["draft"]]:
        state = "denied"
        url   = published[0]["url"]
        print(
            f"::error::{version} is already published, so run mise bump to move "
            "[project].version in pyproject.toml to the next release.",
            file = stderr
        )
    elif releases:
        state = "refreshed"
        url   = refresh(releases[0]["body"], version)
    else:
        state = "created"
        url   = create(version)

    emit(state=state, url=url, version=version)
    return 1 if state == "denied" else 0


def refresh(body: str, version: str) -> str:
    """
    Writes the notes GitHub generates now onto the draft for `version` and
    records `main` as the place the tag will be written.

    The rewrite keeps whatever sits above the comment GitHub marks its
    generated notes with and replaces everything below it.

    Returns:
        The draft's URL as it stands after the write.
    """
    marker = "<!-- Release notes generated using configuration in "
    notes  = gh(
        "api",
        "repos/{owner}/{repo}/releases/generate-notes",
        "-f",
        f"tag_name={version}",
        "-f",
        "target_commitish=main",
        "--jq",
        ".body"
    )
    return gh(
        "release",
        "edit",
        version,
        "--notes",
        body.partition(marker)[0] + notes,
        "--target",
        "main"
    )


if __name__ == "__main__":

    raise SystemExit(maintain())
