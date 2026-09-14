#!/usr/bin/env python3
# MISE description = "Cut a draft release on a version bump, emitting state and URL"
"""
Cuts a draft release when `pyproject.toml`'s `[project].version` moves,
using the runner's own interpreter and the `gh` it carries.

Reads the version at HEAD and HEAD~1, treating a HEAD~1 that lacks the
manifest or carries no parseable version as changed. When the version moved,
or the run is a `workflow_dispatch`, probes `gh release view`, cutting a
missing release with `gh release create --draft` targeted at the commit
that carried the bump, leaving an existing draft untouched, and skipping
a published release. Emits `version=`, `state=` (one of `cut`, `drafted`,
`published`, or empty when nothing happened), and `url=` to `$GITHUB_OUTPUT`
when it is set and to stdout otherwise, with annotations on stderr.
"""

from json       import loads as from_json
from os         import environ
from pathlib    import Path
from subprocess import CompletedProcess, run
from sys        import stderr
from tomllib    import TOMLDecodeError, loads as from_toml


def capture(*command: str, check: bool = False) -> CompletedProcess[str]:
    """
    Runs `command` with both streams captured as text, raising on a nonzero
    status only when `check` is set.
    """
    return run(command, capture_output=True, check=check, text=True)


def cut_draft(version: str) -> str:
    """
    Creates a draft release for the version at the run's commit and returns
    its URL.
    """
    return capture(
        "gh",
        "release",
        "create",
        version,
        "--draft",
        "--generate-notes",
        "--target",
        environ["GITHUB_SHA"],
        check = True
    ).stdout.strip()


def emit(*lines: str):
    """
    Appends `lines` to `$GITHUB_OUTPUT`, or prints them when it is unset.
    """
    if path := environ.get("GITHUB_OUTPUT"):
        with open(path, "a", encoding="utf-8") as output:
            output.writelines(f"{line}\n" for line in lines)
    else:
        print("\n".join(lines))


def existing_release(version: str) -> dict | None:
    """
    Returns the `isDraft` and `url` record for the version's release, or
    `None` when no release exists for it.
    """
    probe = capture("gh", "release", "view", version, "--json", "isDraft,url")
    return from_json(probe.stdout) if probe.returncode == 0 else None


def previous_version() -> str | None:
    """
    Returns `[project].version` from `pyproject.toml` at HEAD~1, or `None`
    when HEAD~1 lacks the manifest or carries no parseable version.
    """
    show = capture("git", "show", "HEAD~1:pyproject.toml")
    if show.returncode != 0:
        return None
    try:
        return from_toml(show.stdout)["project"]["version"]
    except (KeyError, TOMLDecodeError):
        return None


if __name__ == "__main__":

    head = from_toml(
        Path("pyproject.toml").read_text(encoding="utf-8")
    )["project"]["version"]
    changed = previous_version() != head
    state   = ""
    url     = ""

    if changed or environ["GITHUB_EVENT_NAME"] == "workflow_dispatch":
        release = existing_release(head)

        if release is None:
            state = "cut"
            url   = cut_draft(head)
        elif release["isDraft"]:
            state = "drafted"
            url   = release["url"]
            print(
                f"::notice::Draft for {head} already exists, leaving it untouched.",
                file = stderr
            )
        else:
            state = "published"
            url   = release["url"]
            print(
                f"::warning::{head} is already published, skipping the draft cut.",
                file = stderr
            )

    emit(f"version={head}", f"state={state}", f"url={url}")
