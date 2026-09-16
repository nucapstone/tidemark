#!/usr/bin/env python3
# MISE description = "Render a workflow step summary and exit with its gate verdict"
"""
Renders a Tidemark step summary and gates the workflow's exit code, using
the runner's own interpreter and nothing outside the standard library.

The `ci` and `warm` subcommands read `NEEDS`, which holds the workflow's
`needs` context as JSON, and exit nonzero unless it lists at least
one job and every job it lists succeeded. The `draft` subcommand reads
`DRAFT_STATE`, `DRAFT_URL`, and `VERSION` from the cut step and always exits
zero. Each writes its summary to `$GITHUB_STEP_SUMMARY` when that variable
is set and prints it otherwise.
"""

from argparse        import ArgumentParser
from collections.abc import Callable
from functools       import partial
from json            import loads as from_json
from os              import environ


def commit_link() -> str:
    """
    Returns the Markdown link to the commit the run inspected.
    """
    sha = environ["SHA"]
    return (
        f"[`{sha[:7]}`]({environ['GITHUB_SERVER_URL']}/"
        f"{environ['GITHUB_REPOSITORY']}/commit/{sha})"
    )


def emit(body: str, title: str):
    """
    Appends a `## 🌊 Tidemark {title}` section holding `body` to
    `$GITHUB_STEP_SUMMARY`, or prints it when the variable is unset.
    """
    text = f"## 🌊 Tidemark {title}\n\n{body}\n"
    if path := environ.get("GITHUB_STEP_SUMMARY"):
        with open(path, "a", encoding="utf-8") as summary:
            summary.write(text)
    else:
        print(text, end="")


def render_draft() -> int:
    """
    Renders the Draft summary across the cut, existing, and no-op states.
    """
    release = f"[*Tidemark* {environ['VERSION']}]({environ['DRAFT_URL']})"
    lines   = {
        "cut"       : f"Cut {release} draft from {commit_link()}.",
        "drafted"   : f"An existing draft for {release} was left untouched.",
        "published" : f"{release} is already published. No draft cut.",
        ""          : f"No version bump in {commit_link()}. Draft not cut."
    }

    emit(body=lines[environ["DRAFT_STATE"]], title="Draft")
    return 0


def render_gate(title: str) -> int:
    """
    Writes the summary for a gate and returns its exit status, 0 when
    `NEEDS` lists at least one job and every job it lists succeeded, and
    1 otherwise.

    Args:
        title: The name the summary heading shows after `🌊 Tidemark`.
    """
    needs  = from_json(environ["NEEDS"])
    passed = bool(needs) and all(job["result"] == "success" for job in needs.values())

    emit(
        body = f"{'✅' if passed else '❌'} Run {commit_link()} on `{environ['REF']}`.",
        title = title
    )
    return 0 if passed else 1


def subcommands() -> dict[str, Callable[[], int]]:
    """
    Returns a mapping from each subcommand's name to the function that
    writes its summary and returns its exit status.
    """
    return {
        "ci"    : partial(render_gate, "CI"),
        "draft" : render_draft,
        "warm"  : partial(render_gate, "Warm")
    }


if __name__ == "__main__":

    parser    = ArgumentParser(prog="summarize")
    summaries = parser.add_subparsers(dest="summary", required=True)

    for summary, render in subcommands().items():
        summaries.add_parser(summary).set_defaults(render=render)

    raise SystemExit(parser.parse_args().render())
