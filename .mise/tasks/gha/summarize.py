#!/usr/bin/env python3
# MISE description = "Render a workflow step summary and exit with its gate verdict"
"""
Renders a Tidemark step summary and gates the workflow's exit code, using
the runner's own interpreter and nothing outside the standard library.

The `ci` and `warm` subcommands read `NEEDS`, the workflow's `needs` context
as JSON, and exit nonzero unless the job each gates succeeded. The `draft`
subcommand reads `DRAFT_STATE`, `DRAFT_URL`, and `VERSION` from the cut step
and always exits zero. Each renders into `$GITHUB_STEP_SUMMARY` when it is
set and to stdout otherwise.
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


def render_gate(job: str, title: str) -> int:
    """
    Renders the `title` summary and returns the `job`'s result as an exit
    status.

    Args:
        job   : The key the workflow's `needs` context holds the result
                under.
        title : The name the summary heading carries after `🌊 Tidemark`.
    """
    passed = from_json(environ["NEEDS"])[job]["result"] == "success"

    emit(
        body = f"{'✅' if passed else '❌'} Run {commit_link()} on `{environ['REF']}`.",
        title = title
    )
    return 0 if passed else 1


def renders() -> dict[str, Callable[[], int]]:
    """
    Returns each subcommand beside the render it runs.
    """
    return {
        "ci"    : partial(render_gate, "check", "CI"),
        "draft" : render_draft,
        "warm"  : partial(render_gate, "sweep", "Warm")
    }


if __name__ == "__main__":

    parser    = ArgumentParser(prog="summarize")
    summaries = parser.add_subparsers(dest="summary", required=True)

    for summary, render in renders().items():
        summaries.add_parser(summary).set_defaults(render=render)

    raise SystemExit(parser.parse_args().render())
