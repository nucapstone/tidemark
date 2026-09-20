#!/usr/bin/env -S uv run --exact --locked --script
# MISE description = "Render a workflow step summary and exit with its gate verdict"
# /// script
# dependencies    = ["jinja2==3.1.6"]
# requires-python = ">=3.14"
# ///
"""
Renders a Tidemark step summary and gates the workflow's exit code, reading
one Jinja template per workflow from `.github/scripts/summaries/`.

The one argument names the template, and the script renders it against
`NEEDS`, the workflow's `needs` context read as JSON, so a summary can name
any output a job it waited on declares. The script exits nonzero when any
of those jobs ended in anything other than success, where a skipped job
counts as passing only when the `changes` job reported that job's surface
untouched, which is how `🌊 CI` skips the rows of a surface a pull request
leaves alone. Each summary renders into `$GITHUB_STEP_SUMMARY` when it is
set and to stdout otherwise.
"""

from argparse   import ArgumentParser
from contextlib import nullcontext
from jinja2     import Environment, FileSystemLoader
from json       import loads as from_json
from os         import environ


def commit_link() -> str:
    """
    Returns the Markdown link to the commit the run inspected.
    """
    sha = environ["SHA"]
    return (
        f"[`{sha[:7]}`]({environ['GITHUB_SERVER_URL']}/"
        f"{environ['GITHUB_REPOSITORY']}/commit/{sha})"
    )


def gate(workflow: str) -> int:
    """
    Renders the `workflow` template against the gate's `needs` context and
    returns the verdict of every job the gate waited on as an exit status.

    Appends the summary to `$GITHUB_STEP_SUMMARY` when it is set, and
    otherwise prints it to stdout through `nullcontext()`.
    """
    needs     = from_json(environ["NEEDS"])
    untouched = sorted(
        surface
        for surface, touched in (
            needs.get("changes", {})
                 .get("outputs", {})
                 .items()
        )
        if touched == "false"
    )
    succeeded = all(
        job["result"] == "success" or (job["result"] == "skipped" and name in untouched)
        for name, job in needs.items()
    )
    summary = Environment(
        keep_trailing_newline = True,
        loader                = FileSystemLoader(".github/scripts/summaries"),
        lstrip_blocks         = True,
        trim_blocks           = True
    ).get_template(f"{workflow}.md.j2").render(
        check_mark  = "✅" if succeeded else "❌",
        commit_link = commit_link(),
        needs       = needs,
        ref         = environ["REF"],
        succeeded   = succeeded,
        untouched   = untouched
    )

    path = environ.get("GITHUB_STEP_SUMMARY")
    with open(path, "a", encoding="utf-8") if path else nullcontext() as page:
        print(summary, end="", file=page)
    return 0 if succeeded else 1


if __name__ == "__main__":

    parser = ArgumentParser(prog="summarize")
    parser.add_argument(
        "workflow",
        help = "a template's stem under .github/scripts/summaries/"
    )
    raise SystemExit(gate(parser.parse_args().workflow))
