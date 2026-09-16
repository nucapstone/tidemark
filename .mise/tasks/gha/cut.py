#!/usr/bin/env python3
# MISE description = "Create, refresh, or deny the draft for the manifest's version"
"""
Maintains the draft release for `pyproject.toml`'s `[project].version` on
every push to `main`, using the runner's own interpreter and the `gh` it
carries.

Reads every release the repository holds and takes one of three paths
from what it finds for that version. It creates a draft carrying the
notes GitHub generates when no release carries the version, fails the run
naming the version bump as the fix when a published release carries it,
and writes freshly generated notes onto the draft otherwise. The created
draft and the refreshed one both record `main` as the place the tag will
be written, leaving the tag to land on whatever `main` holds when the draft
is published. Emits `version=`, `state=` (one of `created`, `refreshed`,
or `denied`), and `url=` to `$GITHUB_OUTPUT` when it is set and to stdout
otherwise, with the denial on stderr as an annotation.
"""

from json       import loads as from_json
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
    ).strip()


def emit(*lines: str):
    """
    Appends `lines` to `$GITHUB_OUTPUT`, or prints them when it is unset.
    """
    if path := environ.get("GITHUB_OUTPUT"):
        with open(path, "a", encoding="utf-8") as output:
            output.writelines(f"{line}\n" for line in lines)
    else:
        print("\n".join(lines))


def existing(version: str) -> list[dict]:
    """
    Returns every release the repository's listing carries for `version`,
    each with its `body`, `draft`, and `url`, in the order the listing
    returns them.
    """
    listing = gh(
        "api",
        "--method",
        "GET",
        "--paginate",  # gh returns one page of 30 releases by default
        "repos/{owner}/{repo}/releases",
        "--jq",
        ".[] | {body, draft, tag_name, url: .html_url}"
    )
    # GitHub reports a release carrying no notes with a null body.
    return [
        release | {"body": release["body"] or ""}
        for release in map(from_json, listing.splitlines())
        if release["tag_name"] == version
    ]


def gh(*args: str) -> str:
    """
    Runs `gh` with `args` and returns its stdout as text, raising on a
    nonzero status.
    """
    return check_output(("gh", *args), text=True)


def maintain() -> int:
    """
    Chooses among creating, refreshing, and denying the draft from what the
    repository's releases hold for the manifest's version, taking the deny
    path when a published release carries that version and the refresh path
    when only a draft does.

    Emits that version, the path taken, and the draft's URL, and returns
    nonzero on the deny path.
    """
    version = from_toml(
        Path("pyproject.toml").read_text(encoding="utf-8")
    )["project"]["version"]
    releases  = existing(version)
    published = [release for release in releases if not release["draft"]]

    if published:
        state = "denied"
        url   = published[0]["url"]
        print(
            f"::error::{version} is already published, so bump "
            "[project].version in pyproject.toml to ship a new release.",
            file = stderr
        )
    elif releases:
        state = "refreshed"
        url   = refresh(releases[0]["body"], version)
    else:
        state = "created"
        url   = create(version)

    emit(f"version={version}", f"state={state}", f"url={url}")
    return 1 if state == "denied" else 0


def refresh(body: str, version: str) -> str:
    """
    Writes the notes GitHub generates now onto the draft for `version`,
    records `main` as the place the tag will be written, and returns the
    draft's URL as it stands after the write.

    The rewrite keeps whatever sits above the comment GitHub marks its
    generated notes with and replaces everything below it.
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
    gh(
        "release",
        "edit",
        version,
        "--notes",
        body.partition(marker)[0] + notes,
        "--target",
        "main"
    )
    return gh(
        "release",
        "view",
        version,
        "--json",
        "url",
        "--jq",
        ".url"
    ).strip()


if __name__ == "__main__":

    raise SystemExit(maintain())
