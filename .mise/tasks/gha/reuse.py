#!/usr/bin/env -S uv run --exact --locked
# MISE description = "Unpack each coverage report a run of the deployed tree attached"
"""
Unpacks each coverage report that a successful workflow run of the tree a
push to `main` deploys still holds, as the `gha:reuse` task the `🌊 Build`
job of the `🌊 Pages` workflow runs, so a suite already measured on that
tree is not run again. `Merged` holds the newest run of each workflow on the
head of the pull request that merged the commit, wherever that run succeeded
on the commit's own tree, and emits the address of each report it reuses as
an output named for the report.
"""

from collections.abc import Collection
from cyclopts        import App, Parameter
from more_itertools  import unique_everseen
from operator        import attrgetter
from os              import environ
from pathlib         import Path
from pydantic        import AliasPath, BaseModel, Field
from subprocess      import check_output
from task_io         import EnvironmentFile, GhCall
from typing          import Annotated, Self

app = App(name="gha:reuse", version_flags=())


class Artifact(BaseModel, extra="ignore", frozen=True):
    """
    One artifact a workflow run attached, as GitHub's listing of the run's
    artifacts describes it.
    """

    expired : bool
    id      : int
    name    : str


class PullRequest(BaseModel, extra="ignore", frozen=True):
    """
    One pull request a commit belongs to, as GitHub's listing of a commit's
    pull requests describes it.
    """

    head: str = Field(validation_alias=AliasPath("head", "sha"))


class Attachments(BaseModel, extra="ignore", frozen=True):
    """
    The artifacts one workflow run attached, as GitHub's listing of the
    run's artifacts returns them.
    """

    artifacts: list[Artifact]

    @classmethod
    def listed(cls, run: int) -> Self:
        """
        Lists the artifacts the workflow run numbered `run` attached.
        """
        return cls.model_validate_json(
            GhCall.api(f"actions/runs/{run}/artifacts").output()
        )


class WorkflowRun(BaseModel, extra="ignore", frozen=True):
    """
    One workflow run, as GitHub's listing of workflow runs describes it.
    """

    conclusion : str | None
    id         : int
    path       : str
    tree       : str = Field(validation_alias=AliasPath("head_commit", "tree_id"))
    url        : str = Field(validation_alias="html_url")

    @property
    def attached(self) -> list[Artifact]:
        """
        Lists the artifacts the run attached that have not expired.
        """
        return [
            artifact
            for artifact in Attachments.listed(self.id).artifacts
            if not artifact.expired
        ]

    @property
    def succeeded(self) -> bool:
        """
        Tells whether the run, in its latest attempt, ended in success.
        """
        return self.conclusion == "success"

    def download(self, artifact: Artifact, into: Path) -> str:
        """
        Unpacks `artifact` through `gh run download` into the directory
        under `into` named for it.

        Returns:
            The address of the artifact on the run's page.
        """
        GhCall.of(
            "run",
            "download",
            str(self.id),
            "--dir",
            str(into / artifact.name),
            "--name",
            artifact.name
        ).call()
        return f"{self.url}/artifacts/{artifact.id}"


class Merged(BaseModel, frozen=True):
    """
    The newest run of each workflow on the head of the pull request that
    merged a commit, kept wherever that run succeeded on the commit's own
    tree.
    """

    runs: list[WorkflowRun]

    @classmethod
    def read(cls, commit: str) -> Self:
        """
        Finds the pull request that merged `commit` through GitHub's listing
        of the pull requests a commit belongs to, then keeps the newest
        run of each workflow on that pull request's head whose tree is
        `commit`'s own, wherever that run succeeded.
        """
        tree = check_output(
            ["git", "rev-parse", f"{commit}^{{tree}}"],
            encoding = "utf-8"
        ).strip()
        runs = [
            run
            for pull in map(
                PullRequest.model_validate,
                GhCall.api(f"commits/{commit}/pulls").read()
            )
            for run in WorkflowRuns.listed(pull.head).workflow_runs
            if run.tree == tree
        ]
        newest = unique_everseen(
            sorted(runs, key=attrgetter("id"), reverse=True),
            key = attrgetter("path")
        )

        return cls(runs=[run for run in newest if run.succeeded])

    def reuse(self, into: Path, names: Collection[str]):
        """
        Unpacks each report `names` lists that one of these runs attached,
        taking it from the newest such run where two attached one name,
        and emits its address as an output named for the report, to
        `$GITHUB_OUTPUT` when the variable is set, and to stdout otherwise.
        """
        reusable = unique_everseen(
            (
                (run, artifact)
                for run in self.runs
                for artifact in run.attached
                if artifact.name in names
            ),
            key = lambda pair: pair[1].name
        )
        EnvironmentFile.OUTPUT.write(
            (artifact.name, run.download(artifact, into)) for run, artifact in reusable
        )


class WorkflowRuns(BaseModel, extra="ignore", frozen=True):
    """
    The workflow runs GitHub's listing of the runs on one commit returns.
    """

    workflow_runs: list[WorkflowRun]

    @classmethod
    def listed(cls, head: str) -> Self:
        """
        Lists the hundred newest runs of every workflow on the commit
        `head`.
        """
        return cls.model_validate_json(
            GhCall.api(f"actions/runs?head_sha={head}&per_page=100").output()
        )


@app.default
def main(
    *names : Annotated[
        str,
        Parameter(
            help = "The name of a coverage report to reuse, as the workflow that "
            "attaches it names the artifact."
        )
    ],
    into   : Annotated[
        Path,
        Parameter(
            help = "The directory each reused report is unpacked into, in a "
            "directory named for the report."
        )
    ]
):
    """
    Unpacks each named coverage report that the newest run of a workflow on
    the merged pull request's head attached, wherever that run succeeded on
    the tree of the commit `COMMIT` names, and emits each one's address.
    """
    Merged.read(environ["COMMIT"]).reuse(into, names)


if __name__ == "__main__":

    app()
