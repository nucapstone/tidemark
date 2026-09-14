#!/usr/bin/env python3
# MISE description = "Render a workflow step summary and exit with its gate verdict"
"""
Renders a Tidemark step summary and gates the workflow's exit code, using
the runner's own interpreter and nothing outside the standard library.

The `ci` subcommand reads `NEEDS`, the workflow's `needs` context as
JSON, and exits nonzero unless the `check` matrix succeeded. The `draft`
subcommand reads `DRAFT_STATE`, `DRAFT_URL`, and `VERSION` from the cut step
and always exits zero. Both render into `$GITHUB_STEP_SUMMARY` when it is
set and to stdout otherwise.
"""

from argparse import ArgumentParser
from json     import loads as from_json
from os       import environ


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


def render_ci() -> int:
    """
    Renders the CI summary and returns the matrix verdict as an exit status.
    """
    passed  = from_json(environ["NEEDS"])["check"]["result"] == "success"
    codecov = (
        f"https://app.codecov.io/gh/{environ['GITHUB_REPOSITORY']}"
        f"/commit/{environ['SHA']}"
    )

    emit(
        body = f"{'✅' if passed else '❌'} Run {commit_link()} on `{environ['REF']}`. "
                f"[Coverage]({codecov}) on **Codecov**.",
        title = "CI"
    )
    return 0 if passed else 1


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


if __name__ == "__main__":

    parser    = ArgumentParser(prog="summarize")
    summaries = parser.add_subparsers(dest="summary", required=True)
    summaries.add_parser("ci").set_defaults(render=render_ci)
    summaries.add_parser("draft").set_defaults(render=render_draft)
    raise SystemExit(parser.parse_args().render())
