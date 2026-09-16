#!/usr/bin/env -S uv run --script
# MISE description = "Render a workflow step summary and exit with its gate verdict"
# /// script
# dependencies    = ["jinja2==3.1.6"]
# requires-python = ">=3.14"
# ///
"""
Renders a Tidemark step summary and gates the workflow's exit code, reading
one Jinja template per workflow from `.github/scripts/templates/`.

Every subcommand reads `NEEDS`, the workflow's `needs` context as JSON,
and marks the summary with the verdict of every job the gate waited
on. It exits nonzero when any of those jobs ended in anything other
than success. The `draft` and `pages` subcommands also read the outputs
their workflows declare, meaning the release state, version, and URL for
one and the deployed address for the other. Each summary renders into
`$GITHUB_STEP_SUMMARY` when it is set and to stdout otherwise.
"""

from argparse import ArgumentParser
from jinja2   import Environment, FileSystemLoader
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


def emit(workflow: str, **context):
    """
    Renders the `workflow` template into `$GITHUB_STEP_SUMMARY`, or prints
    it when the variable is unset.

    Args:
        workflow : The template's stem under `.github/scripts/templates/`.
        context  : The values that template reads beyond the shared ones.
    """
    environment = Environment(
        keep_trailing_newline = True,
        loader                = FileSystemLoader(".github/scripts/templates"),
        lstrip_blocks         = True,
        trim_blocks           = True
    )
    text = environment.get_template(f"{workflow}.md.j2").render(
        commit_link = commit_link(),
        ref         = environ["REF"],
        **context
    )

    if path := environ.get("GITHUB_STEP_SUMMARY"):
        with open(path, "a", encoding="utf-8") as summary:
            summary.write(text)
    else:
        print(text, end="")


def gate(jobs: dict[str, dict], workflow: str, **context) -> int:
    """
    Renders the `workflow` summary marked with the verdict of every job the
    gate waited on and returns that verdict as an exit status.

    Args:
        jobs     : The `needs` context, one entry per job the gate waited
                   on.
        workflow : The template's stem under `.github/scripts/templates/`.
        context  : The values that template reads beyond the shared ones.
    """
    succeeded = all(job["result"] == "success" for job in jobs.values())

    emit(
        workflow,
        check_mark = "✅" if succeeded else "❌",
        succeeded  = succeeded,
        **context
    )
    return 0 if succeeded else 1


def needs() -> dict[str, dict]:
    """
    Returns the workflow's `needs` context, keyed by job id, each entry
    carrying that job's result and any outputs it declared.
    """
    return from_json(environ["NEEDS"])


def outputs(job: dict) -> dict[str, str]:
    """
    Returns the outputs the `job` declared, empty when it declared none or
    never ran.
    """
    return job.get("outputs", {})


def render_ci() -> int:
    """
    Renders the CI summary and returns the verdict of the `check` matrix.
    """
    return gate(needs(), "ci")


def render_draft() -> int:
    """
    Renders the Draft summary for whichever outcome the cut job reported,
    and returns that job's verdict. The outcomes are a new draft, an
    existing draft, a version already published, and a version that did
    not change.
    """
    jobs = needs()
    return gate(jobs, "draft", cut=outputs(jobs["cut"]))


def render_pages() -> int:
    """
    Renders the Pages summary and returns the verdict of the build and the
    deploy together.
    """
    jobs = needs()
    return gate(jobs, "pages", deploy=outputs(jobs["deploy"]))


if __name__ == "__main__":

    parser    = ArgumentParser(prog="summarize")
    summaries = parser.add_subparsers(dest="summary", required=True)
    summaries.add_parser("ci").set_defaults(render=render_ci)
    summaries.add_parser("draft").set_defaults(render=render_draft)
    summaries.add_parser("pages").set_defaults(render=render_pages)
    raise SystemExit(parser.parse_args().render())
