#!/usr/bin/env -S uv run --exact --locked --script
# MISE description = "Render a workflow step summary and exit with its gate verdict"
# /// script
# dependencies    = ["jinja2==3.1.6"]
# requires-python = ">=3.14"
# ///
"""
Renders a Tidemark step summary and gates the workflow's exit code, as
the `gha:summarize` task every workflow's gate job runs, reading the Jinja
template `.github/scripts/summaries/` holds under the running workflow
file's own name, or `base.md.j2` where it holds none.

The script renders that template against `NEEDS`, the workflow's `needs`
context read as JSON, so a summary can name any output a job it waited
on declares, and links every output named for a coverage report the run
attached. It reads the workflow's name and its ref from the variables the
runner sets, and the commit from `COMMIT`, which a workflow running under a
pull request sets to the head of its branch, falling back to `GITHUB_SHA`.
The script exits nonzero when any of those jobs ended in anything other than
success, since each workflow's own `paths` filter determines whether it runs
at all rather than skipping a job once it has.
"""

from contextlib import nullcontext
from jinja2     import Environment, FileSystemLoader
from json       import loads as from_json
from os         import environ
from pathlib    import Path


def gate() -> int:
    """
    Renders the running workflow's template against the gate's `needs`
    context and returns the verdict of every job the gate waited on as an
    exit status.

    Appends the summary to `$GITHUB_STEP_SUMMARY` when it is set, and
    otherwise prints it to stdout through `nullcontext()`.
    """
    needs       = from_json(environ["NEEDS"])
    succeeded   = all(job["result"] == "success" for job in needs.values())
    stem        = Path(environ["GITHUB_WORKFLOW_REF"].partition("@")[0]).stem
    environment = Environment(
        keep_trailing_newline = True,
        loader                = FileSystemLoader(".github/scripts/summaries"),
        lstrip_blocks         = True,
        trim_blocks           = True
    )
    environment.filters |= {"from_json": from_json, "linked": linked}
    summary = environment.select_template([f"{stem}.md.j2", "base.md.j2"]).render(
        check_mark  = "✅" if succeeded else "❌",
        commit_link = linked(environ.get("COMMIT") or environ["GITHUB_SHA"]),
        needs       = needs,
        ref         = environ.get("GITHUB_HEAD_REF") or environ["GITHUB_REF_NAME"],
        succeeded   = succeeded,
        workflow    = environ["GITHUB_WORKFLOW"].removeprefix("🌊 "),
        reports     = {
            name: url
            for job in needs.values()
            for name, url in job["outputs"].items()
            if name.endswith("-coverage") and url
        }
    )

    path = environ.get("GITHUB_STEP_SUMMARY")
    with open(path, "a", encoding="utf-8") if path else nullcontext() as page:
        print(summary, end="", file=page)
    return 0 if succeeded else 1


def linked(sha: str) -> str:
    """
    Returns the Markdown link to the commit `sha` names, shortened to the
    seven characters GitHub shows.
    """
    return (
        f"[`{sha[:7]}`]({environ['GITHUB_SERVER_URL']}/"
        f"{environ['GITHUB_REPOSITORY']}/commit/{sha})"
    )


if __name__ == "__main__":

    raise SystemExit(gate())
