#!/usr/bin/env -S uv run --exact --locked --script
# MISE description = "Write a workflow step summary and exit with its gate verdict"
# /// script
# dependencies    = ["minijinja==2.24.0"]
# requires-python = ">=3.14"
# ///
"""
Writes a Tidemark workflow step summary and gates the workflow's exit code
through `Gate`, as the `gha:summarize` task every workflow's gate job runs,
from the Jinja template `.github/scripts/summaries/` holds under the running
workflow file's own name, or `base.md.j2` where it holds none. The task
exits nonzero when any job the gate waited on ended in anything other than
success, since each workflow's own `paths` filter decides whether it runs at
all rather than skipping a job once it has.
"""

from dataclasses import asdict, dataclass
from github      import EnvironmentFile, Manifest
from json        import loads
from minijinja   import Environment, load_from_path
from os          import environ
from pathlib     import Path
from typing      import Self


@dataclass(frozen=True, kw_only=True)
class Gate:
    """
    The gate job a workflow ends on, holding each job it waited on, as the
    workflow's `needs` context gives it, beside what the runner's variables
    say about the workflow run.
    """

    commit     : str
    file       : Path
    needs      : dict[str, Need]
    ref        : str
    repository : str
    server     : str
    workflow   : str

    @property
    def succeeded(self) -> bool:
        """
        Tells whether every job the gate waited on succeeded.
        """
        return all(need.succeeded for need in self.needs.values())

    @property
    def summary(self) -> str:
        """
        Fills in the workflow's template from the `needs` context, passed
        as the mapping the runner gives, so the template can name any output
        declared by a job the gate waited on. It also passes the template
        every output named for a coverage report the workflow run attached
        or reused, as `reports`, for the summary to link.
        """
        precision = Manifest.read().precision
        summaries = Path(".github/scripts/summaries")
        named     = self.file.with_suffix(".md.j2").name

        return Environment(
            filters = {
                "from_json" : loads,
                "linked"    : self.link,
                "percent"   : lambda value, sign="": f"{value:{sign}.{precision}f}"
            },
            keep_trailing_newline = True,
            loader                = load_from_path(summaries),
            lstrip_blocks         = True,
            trim_blocks           = True
        ).render_template(
            named if (summaries / named).is_file() else "base.md.j2",
            check_mark  = "✅" if self.succeeded else "❌",
            commit_link = self.link(self.commit),
            needs       = {name: asdict(need) for name, need in self.needs.items()},
            ref         = self.ref,
            succeeded   = self.succeeded,
            workflow    = self.workflow,
            reports     = {
                name: url
                for need in self.needs.values()
                for name, url in need.outputs.items()
                if name.endswith("-coverage") and url
            }
        )

    def link(self, sha: str) -> str:
        """
        Builds the Markdown link to the commit `sha` names, shown as the
        seven characters GitHub shortens a commit to.
        """
        return f"[`{sha[:7]}`]({self.server}/{self.repository}/commit/{sha})"

    @classmethod
    def running(cls) -> Self:
        """
        Reads the gate of the running workflow from `NEEDS`, the workflow's
        `needs` context as JSON, and from the variables the runner sets. The
        commit comes from `COMMIT`, which a workflow running under a pull
        request sets to the head of its branch, and from `GITHUB_SHA` where
        `COMMIT` is unset or empty.
        """
        return cls(
            commit = environ.get("COMMIT") or environ["GITHUB_SHA"],
            file   = Path(environ["GITHUB_WORKFLOW_REF"].partition("@")[0]),
            needs  = {
                name: Need(**job) for name, job in loads(environ["NEEDS"]).items()
            },
            ref        = environ.get("GITHUB_HEAD_REF") or environ["GITHUB_REF_NAME"],
            repository = environ["GITHUB_REPOSITORY"],
            server     = environ["GITHUB_SERVER_URL"],
            workflow   = environ["GITHUB_WORKFLOW"].removeprefix("🌊 ")
        )

    def summarize(self) -> int:
        """
        Appends the summary to `$GITHUB_STEP_SUMMARY` when it is set, and
        otherwise prints it to stdout.

        Returns:
            The verdict of every job the gate waited on, as an exit status.
        """
        with EnvironmentFile("GITHUB_STEP_SUMMARY").opened() as page:
            print(self.summary, end="", file=page)
        return 0 if self.succeeded else 1


@dataclass(frozen=True, kw_only=True)
class Need:
    """
    One job a gate job waited on, as the workflow's `needs` context gives
    it.
    """

    outputs : dict[str, str]
    result  : str

    @property
    def succeeded(self) -> bool:
        """
        Tells whether the job ended in success.
        """
        return self.result == "success"


if __name__ == "__main__":

    raise SystemExit(Gate.running().summarize())
