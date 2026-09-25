#!/usr/bin/env -S uv run --exact --locked --script
# MISE description = "Render a workflow step summary and exit with its gate verdict"
# /// script
# dependencies    = ["minijinja==2.24.0"]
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
from functools  import partial
from json       import loads as from_json
from minijinja  import Environment, load_from_path
from os         import environ
from pathlib    import Path
from tomllib    import loads as from_toml


def gate() -> int:
    """
    Renders the running workflow's template against the gate's `needs`
    context and returns the verdict of every job the gate waited on as an
    exit status.

    Appends the summary to `$GITHUB_STEP_SUMMARY` when it is set, and
    otherwise prints it to stdout through `nullcontext()`.
    """
    manifest  = from_toml(Path("pyproject.toml").read_text(encoding="utf-8"))
    needs     = from_json(environ["NEEDS"])
    succeeded = all(job["result"] == "success" for job in needs.values())
    summaries = Path(".github/scripts/summaries")
    named     = Path(environ["GITHUB_WORKFLOW_REF"].partition("@")[0]).with_suffix(
        ".md.j2"
    ).name
    summary = Environment(
        filters = {
            "from_json" : from_json,
            "linked"    : linked,
            "percent"   : partial(
                percent,
                manifest["tool"]["coverage"]["report"]["precision"]
            )
        },
        keep_trailing_newline = True,
        loader                = load_from_path(summaries),
        lstrip_blocks         = True,
        trim_blocks           = True
    ).render_template(
        named if (summaries / named).is_file() else "base.md.j2",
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
    Builds the Markdown link to the commit `sha` names, shown as the seven
    characters GitHub shortens a commit to.
    """
    return (
        f"[`{sha[:7]}`]({environ['GITHUB_SERVER_URL']}/"
        f"{environ['GITHUB_REPOSITORY']}/commit/{sha})"
    )


def percent(precision: int, value: float, sign: str = "") -> str:
    """
    Writes `value` to `precision` decimal places, the precision a coverage
    total is rounded to, where a `sign` of `+` marks a gain.
    """
    return f"{value:{sign}.{precision}f}"


if __name__ == "__main__":

    raise SystemExit(gate())
