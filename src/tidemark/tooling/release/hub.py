"""
Defines typed `ReleaseHub` and `ReleaseShell` protocols and default `gh`,
`git`, and `oras` implementations for release orchestration, keeping every
external interaction injectable for fast unit tests without subprocess mock
frameworks.
"""

from base64          import b64encode
from collections.abc import Mapping, Sequence
from json            import dumps, loads
from os              import environ
from pathlib         import Path
from pydantic        import BaseModel, Field
from subprocess      import CalledProcessError, CompletedProcess, PIPE, check_output, run
from tempfile        import TemporaryDirectory
from tenacity        import (
    RetryCallState, Retrying, retry_if_exception, stop_after_attempt,
    wait_exponential_jitter
)
from typing          import Any, ClassVar, Protocol, runtime_checkable

from tidemark.sources.storage.releases import Milestone, Release


def _announce_wait(attempt: RetryCallState):
    """
    Prints, before the first retry of `gh release verify`, what
    `GitHubHub.patience` is waiting for.
    """
    if attempt.attempt_number == 1:
        print(
            f"Waiting up to about four minutes for GitHub to serve release "
            f"{attempt.args[0][3]} and its attestation.",
            flush = True
        )


class DraftAsset(
    BaseModel,
    extra                    = "ignore",
    frozen                   = True,
    use_attribute_docstrings = True
):
    """
    One asset attached to a GitHub release draft or published release.
    """

    name: str
    """
    Filename of the release asset.
    """

    digest: str | None = None
    """
    SHA-256 digest reported by GitHub (`sha256:<64hex>`), when available.
    """

    size: int = 0
    """
    Size of the asset in bytes.
    """

    state: str = "uploaded"
    """
    Upload state reported by GitHub; `uploaded` indicates a complete file.
    """

    @property
    def hexdigest(self) -> str | None:
        """
        Hexadecimal SHA-256 digest without its `sha256:` prefix.
        """
        return self.digest.removeprefix("sha256:") if self.digest else None

    @property
    def whole(self) -> bool:
        """
        Whether GitHub reports the full asset as uploaded.
        """
        return self.state == "uploaded"

    def holds(self, hexdigest: str) -> bool:
        """
        Whether this asset is complete and matches `hexdigest`.
        """
        return self.whole and self.hexdigest == hexdigest


class DraftRelease(
    BaseModel,
    extra                    = "ignore",
    frozen                   = True,
    use_attribute_docstrings = True
):
    """
    One GitHub release returned by the repository releases endpoint.
    """

    draft: bool
    """
    Whether the release is still an unpublished draft.
    """

    html_url: str
    """
    Web URL of the release or draft.
    """

    tag_name: str
    """
    Git tag name carried by this release.
    """

    assets: tuple[DraftAsset, ...] = ()
    """
    Assets currently attached to this release.
    """

    body: str | None = None
    """
    Release notes shown on the release page.
    """

    id: int = 0
    """
    Numeric GitHub release identifier.
    """

    name: str | None = None
    """
    Title of the release.
    """

    prerelease: bool = False
    """
    Whether GitHub marks the release as a prerelease.
    """

    published_at: str | None = None
    """
    ISO 8601 publication timestamp in UTC, or `None` for drafts.
    """

    target_commitish: str = "main"
    """
    Branch or commit SHA targeted by the release tag.
    """

    @property
    def announced(self) -> dict[str, object]:
        """
        Maps each part publishing shows, other than the assets, to its
        value.
        """
        return {
            "body"            : self.body,
            "prerelease flag" : self.prerelease,
            "title"           : self.name
        }

    @property
    def by_name(self) -> dict[str, DraftAsset]:
        """
        Maps each attached asset's filename to its `DraftAsset` record.
        """
        return {asset.name: asset for asset in self.assets}

    @property
    def published(self) -> bool:
        """
        Whether this release has been published.
        """
        return not self.draft

    def edited_since(self, seen: Mapping[str, object]) -> list[str]:
        """
        Names each part of `announced` that differs from the one `seen`
        holds.
        """
        return [
            part for part, value in self.announced.items() if seen.get(part) != value
        ]


class JobInfo(
    BaseModel,
    extra                    = "ignore",
    frozen                   = True,
    use_attribute_docstrings = True
):
    """
    One job inside a GitHub Actions workflow run.
    """

    id: int
    """
    Numeric GitHub Actions job identifier.
    """

    name: str
    """
    Display name of the job (such as `🪸 Build`).
    """

    status: str
    """
    Current job status (`queued`, `in_progress`, or `completed`).
    """

    conclusion: str | None = None
    """
    Job conclusion once completed (`success`, `failure`, `cancelled`, etc.).
    """

    @property
    def failed(self) -> bool:
        """
        Whether the job completed with a failing conclusion.
        """
        return (
            self.finished and self.conclusion not in {"neutral", "skipped", "success"}
        )

    @property
    def finished(self) -> bool:
        """
        Whether the job has completed.
        """
        return self.status == "completed"

    @property
    def passed(self) -> bool:
        """
        Whether the job completed successfully.
        """
        return self.finished and self.conclusion == "success"


class WorkflowRunInfo(
    BaseModel,
    extra                    = "ignore",
    frozen                   = True,
    use_attribute_docstrings = True
):
    """
    One GitHub Actions workflow run inspected during release preflight or
    overlap.
    """

    id: int
    """
    Numeric GitHub Actions run identifier.
    """

    status: str
    """
    Current run status (`queued`, `in_progress`, or `completed`).
    """

    workflow: str
    """
    Display name of the workflow (such as `🌊 CI`, `🌊 Draft`, or `🌊 Pages`).
    """

    conclusion: str | None = None
    """
    Run conclusion once completed.
    """

    head_sha: str = ""
    """
    Commit SHA that triggered the run.
    """

    path: str = ""
    """
    Workflow file path (such as `.github/workflows/pages.yml`).
    """

    tree_id: str = ""
    """
    Git tree SHA (`head_commit.tree_id`) built by this run.
    """

    url: str = ""
    """
    Web URL of the workflow run.
    """

    @property
    def failed(self) -> bool:
        """
        Whether the run completed with a failing conclusion.
        """
        return (
            self.finished and self.conclusion not in {"neutral", "skipped", "success"}
        )

    @property
    def finished(self) -> bool:
        """
        Whether the run has completed.
        """
        return self.status == "completed"

    @property
    def passed(self) -> bool:
        """
        Whether the run completed successfully.
        """
        return self.finished and self.conclusion == "success"

    @property
    def shown(self) -> str:
        """
        Short human-readable standing of the run.
        """
        return (
            "failed" if self.failed
            else "in progress" if not self.finished
            else "passed" if self.passed
            else self.conclusion or self.status
        )


class MilestoneItem(
    BaseModel,
    extra                    = "ignore",
    frozen                   = True,
    use_attribute_docstrings = True
):
    """
    One open or merged issue or pull request inspected for release tidings
    and batched GraphQL milestone rollover.
    """

    number: int
    """
    Issue or pull request number.
    """

    is_pr: bool = False
    """
    Whether this item is a pull request rather than an issue.
    """

    labels: tuple[str, ...] = ()
    """
    Label names carried by this item.
    """

    merged: bool = False
    """
    Whether this pull request has been merged.
    """

    milestone_number: int | None = None
    """
    Number of the milestone currently assigned, or `None`.
    """

    node_id: str = ""
    """
    GitHub GraphQL global node ID used for batched milestone updates.
    """

    title: str = ""
    """
    Title of the issue or pull request.
    """

    @property
    def issue(self) -> bool:
        """
        Whether this item is an issue rather than a pull request.
        """
        return not self.is_pr

    def within(self, milestone_number: int | None) -> bool:
        """
        Whether this item already sits in `milestone_number`.
        """
        return (
            milestone_number is not None and self.milestone_number == milestone_number
        )


@runtime_checkable
class ReleaseShell(Protocol):
    """
    Local subprocess interface for git, oras, and verification commands.
    """

    def git(self, *arguments: str, cwd: Path | None = None) -> str:
        """
        Runs `git` with `arguments` and returns stripped stdout.
        """

    def oras_copy(self, *, destination: str, digest: str, layout: Path) -> str:
        """
        Pushes the OCI image manifest at `digest` from `layout` to
        `destination` via `oras cp --from-oci-layout`.
        """

    def run(
        self,
        argv  : Sequence[str],
        *,
        check : bool        = False,
        cwd   : Path | None = None,
        env   : Mapping[str, str] | None = None
    ) -> CompletedProcess[str]:
        """
        Runs `argv` and returns its `CompletedProcess`.
        """


@runtime_checkable
class ReleaseHub(Protocol):
    """
    GitHub API boundary for milestones, releases, workflows, GraphQL
    rollover, and Sigstore release attestation verification.
    """

    def close_milestone(self, number: int, *, description: str):
        """
        Closes milestone `number` with `description`.
        """

    def create_issue(
        self,
        *,
        body      : str,
        milestone : str,
        title     : str,
        labels    : Sequence[str] = ()
    ) -> int:
        """
        Files an issue in `milestone`, assigned to whoever runs the release,
        and returns its number.
        """

    def create_milestone(self, title: str, *, description: str) -> Milestone:
        """
        Opens a new milestone titled `title` with `description`.
        """

    def create_pull_request(
        self,
        *,
        base      : str,
        body      : str,
        head      : str,
        milestone : str,
        title     : str,
        labels    : Sequence[str] = ()
    ) -> str:
        """
        Opens a pull request from `head` into `base` and returns its web
        URL.
        """

    def delete_asset(self, tag: str, *, name: str):
        """
        Deletes asset `name` from the release tagged `tag`.
        """

    def download_artifact(self, run_id: int, *, into: Path, name: str) -> Path:
        """
        Downloads Actions artifact `name` from `run_id` into `into`.
        """

    def download_release_asset(self, tag: str, *, into: Path, name: str) -> Path:
        """
        Downloads release asset `name` from release `tag` into `into`.
        """

    def find_open_pull_request(self, *, head: str) -> str | None:
        """
        Returns the web URL of an open pull request for branch `head`
        against `main`, or `None` when none is open.
        """

    def merged_milestone_items(self, milestone_number: int) -> list[MilestoneItem]:
        """
        Lists closed/merged items belonging to `milestone_number`.
        """

    def milestone_node_id(self, number: int) -> str:
        """
        Returns the GraphQL global node ID for milestone `number`.
        """

    def move_items_to_milestone(
        self,
        items             : Sequence[MilestoneItem],
        milestone_node_id : str,
        milestone_number  : int
    ) -> list[int]:
        """
        Moves `items` into the target milestone via batched GraphQL
        mutations, returning the item numbers moved.
        """

    def open_items(self) -> list[MilestoneItem]:
        """
        Lists all open issues and pull requests in the repository.
        """

    def open_milestones(self) -> list[Milestone]:
        """
        Lists all open milestones in the repository.
        """

    def publish_release(self, tag: str, target_commit: str) -> str:
        """
        Publishes draft `tag` pinned to `target_commit`, locking it under
        GitHub Immutable Releases, and returns the published release URL.
        """

    def releases_for(self, tag: str) -> list[DraftRelease]:
        """
        Lists every draft or published release carrying `tag`.
        """

    def run_artifacts(self, run_id: int) -> list[str]:
        """
        Lists names of non-expired artifacts attached to `run_id`.
        """

    def run_jobs(self, run_id: int) -> list[JobInfo]:
        """
        Lists all jobs belonging to workflow run `run_id`.
        """

    def upload_asset(self, tag: str, *, path: Path):
        """
        Uploads `path` to release `tag` with `--clobber`.
        """

    def verify_release_attestation(self, tag: str):
        """
        Verifies the published release's Sigstore attestation via `gh
        release verify <tag>`.

        Raises:
            CalledProcessError: When the attestation does not verify.
        """

    def workflow_runs_for_commit(self, head: str) -> list[WorkflowRunInfo]:
        """
        Lists workflow runs recorded for commit `head`.
        """

    def workflow_runs_for_tree(
        self,
        workflow_file : str,
        *,
        tree          : str
    ) -> list[WorkflowRunInfo]:
        """
        Lists recent runs of `workflow_file` matching Git tree SHA `tree`.
        """


class DefaultShell(BaseModel, extra="forbid", frozen=True):
    """
    Production `ReleaseShell` executing local `git`, `oras`, and subprocess
    commands.
    """

    def git(self, *arguments: str, cwd: Path | None = None) -> str:
        """
        Runs `git` with `arguments` and returns stripped stdout.
        """
        return check_output(
            ["git", *arguments],
            cwd      = cwd,
            encoding = "utf-8",
            stderr   = PIPE
        ).strip()

    def oras_copy(self, *, destination: str, digest: str, layout: Path) -> str:
        """
        Pushes the OCI image manifest `digest` from local `layout` to
        `destination` using `oras cp --from-oci-layout`.
        """
        token = environ.get("GITHUB_TOKEN") or check_output(
            ["gh", "auth", "token"],
            encoding = "utf-8",
            stderr   = PIPE
        ).strip()
        auth = b64encode(f"x-access-token:{token}".encode()).decode("ascii")
        with TemporaryDirectory() as directory:
            config = Path(directory, "config.json")
            try:
                config.touch(exist_ok=False, mode=0o600)
                config.write_text(
                    dumps({"auths": {"ghcr.io": {"auth": auth}}}),
                    encoding = "utf-8"
                )
                return check_output(
                    [
                        "oras", "cp", "--from-oci-layout", "--to-registry-config",
                        str(config),
                        f"{layout}@{digest}",
                        destination
                    ],
                    encoding = "utf-8",
                    env      = {
                        key: value for key, value in environ.items()
                        if key not in {"GH_TOKEN", "GITHUB_TOKEN"}
                    },
                    stderr = PIPE
                ).strip()
            finally:
                config.unlink(missing_ok=True)

    def run(
        self,
        argv  : Sequence[str],
        *,
        check : bool        = False,
        cwd   : Path | None = None,
        env   : Mapping[str, str] | None = None
    ) -> CompletedProcess[str]:
        """
        Runs `argv`, capturing combined stdout and stderr as UTF-8 text.
        """
        return run(
            list(argv),
            capture_output = True,
            check          = check,
            cwd            = cwd,
            encoding       = "utf-8",
            env            = dict(env) if env is not None else None
        )


class GitHubHub(BaseModel, extra="forbid", frozen=True):
    """
    Production `ReleaseHub` communicating with GitHub through the `gh` CLI.
    """

    graphql_batch_size: int = 25
    """
    Maximum number of issue/PR milestone updates sent per GraphQL mutation.
    """

    patience: ClassVar[Retrying] = Retrying(
        before_sleep = _announce_wait,
        reraise      = True,
        retry        = retry_if_exception(
            lambda error: isinstance(error, CalledProcessError)
            and any(
                said in error.stderr
                for said in ("no attestations", "release not found")
            )
        ),
        stop = stop_after_attempt(10),
        wait = wait_exponential_jitter(max=60)
    )
    """
    Runs `gh release verify` again while it finds no release or no
    attestation, both of which GitHub serves some time after a release is
    published.
    """

    repository: str = Field(default_factory=Release.repository)
    """
    Target `owner/repo` slug resolved from `pyproject.toml`.
    """

    def _api(
        self,
        path   : str,
        *flags : str,
        body   : dict[str, Any] | None = None,
        method : str | None            = None
    ) -> Any:
        """
        Invokes `gh api` under `self.repository` and parses JSON output.
        """
        args = [
            "api",
            f"repos/{self.repository}/{path}".removesuffix("/"),
            *(["--method", method] if method else []),
            *flags
        ]
        if body is not None:
            args.extend(["--input", "-"])
        raw = self._gh(*args, stdin=dumps(body) if body is not None else None)
        return loads(raw) if raw else None

    def _gh(
        self,
        *arguments : str,
        env        : Mapping[str, str] | None = None,
        stdin      : str | None               = None
    ) -> str:
        """
        Executes `gh` with `arguments`, raising on nonzero exit.
        """
        return check_output(
            ["gh", *arguments],
            encoding = "utf-8",
            env      = environ | dict(env) if env else None,
            input    = stdin,
            stderr   = PIPE
        ).strip()

    def _paginated(self, path: str) -> list[dict[str, Any]]:
        """
        Reads every page of a paginated GitHub REST API listing.
        """
        pages = self._api(path, "--paginate", "--slurp")
        return [entry for page in pages for entry in page]

    def close_milestone(self, number: int, *, description: str):
        """
        Closes milestone `number` with `description`.
        """
        self._api(
            f"milestones/{number}",
            body   = {"description": description, "state": "closed"},
            method = "PATCH"
        )

    def create_issue(
        self,
        *,
        body      : str,
        milestone : str,
        title     : str,
        labels    : Sequence[str] = ()
    ) -> int:
        """
        Files an issue in `milestone` through `gh`, assigned to whoever runs
        the release, and returns its number.
        """
        filed = self._gh(
            "issue",
            "create",
            "--repo",
            self.repository,
            "--title",
            title,
            "--body",
            body,
            "--assignee",
            "@me",
            "--milestone",
            milestone,
            *(flag for label in labels for flag in ("--label", label))
        )
        return int(filed.strip().rsplit("/", 1)[-1])

    def create_milestone(self, title: str, *, description: str) -> Milestone:
        """
        Creates a new open milestone titled `title` with `description`.
        """
        payload = self._api(
            "milestones",
            body   = {"description": description, "title": title},
            method = "POST"
        )
        return Milestone.model_validate(payload)

    def create_pull_request(
        self,
        *,
        base      : str,
        body      : str,
        head      : str,
        milestone : str,
        title     : str,
        labels    : Sequence[str] = ()
    ) -> str:
        """
        Opens a pull request from `head` into `base` via `gh pr create` and
        returns its web URL.
        """
        args = [
            "pr", "create", "--repo", self.repository, "--base", base,
            "--head", head, "--title", title, "--body", body,
            "--assignee", "@me", "--draft", "--milestone", milestone
        ]
        for label in labels:
            args.extend(["--label", label])
        return self._gh(*args)

    def delete_asset(self, tag: str, *, name: str):
        """
        Deletes asset `name` from release `tag`.
        """
        self._gh(
            "release",
            "delete-asset",
            tag,
            name,
            "--repo",
            self.repository,
            "--yes"
        )

    def download_artifact(self, run_id: int, *, into: Path, name: str) -> Path:
        """
        Downloads artifact `name` from workflow run `run_id` into `into`.
        """
        into.mkdir(exist_ok=True, parents=True)
        self._gh(
            "run",
            "download",
            str(run_id),
            "--repo",
            self.repository,
            "--dir",
            str(into),
            "--name",
            name
        )
        return into

    def download_release_asset(self, tag: str, *, into: Path, name: str) -> Path:
        """
        Downloads asset `name` from release `tag` into `into`.
        """
        into.mkdir(exist_ok=True, parents=True)
        self._gh(
            "release",
            "download",
            tag,
            "--repo",
            self.repository,
            "--dir",
            str(into),
            "--pattern",
            name,
            "--clobber"
        )
        return into / name

    def find_open_pull_request(self, *, head: str) -> str | None:
        """
        Returns the web URL of an open pull request for `head` against
        `main`, or `None` when none exists.
        """
        owner   = self.repository.split("/", 1)[0]
        payload = self._api(f"pulls?state=open&head={owner}:{head}&base=main")
        return str(payload[0]["html_url"]) if payload else None

    def merged_milestone_items(self, milestone_number: int) -> list[MilestoneItem]:
        """
        Lists closed items in `milestone_number`.
        """
        return [
            _parse_item(item)
            for item in self._paginated(
                f"issues?milestone={milestone_number}&state=closed"
            )
        ]

    def milestone_node_id(self, number: int) -> str:
        """
        Reads the GraphQL `node_id` for milestone `number`.
        """
        return str(self._api(f"milestones/{number}")["node_id"])

    def move_items_to_milestone(
        self,
        items             : Sequence[MilestoneItem],
        milestone_node_id : str,
        milestone_number  : int
    ) -> list[int]:
        """
        Batches open issue and pull request milestone updates through
        GitHub's GraphQL API when `node_id` values are present, falling back
        to REST only for items lacking a `node_id`.
        """
        moved: list[int] = []
        graphql_ready = [item for item in items if item.node_id and milestone_node_id]

        for start in range(0, len(graphql_ready), self.graphql_batch_size):
            batch    = graphql_ready[start : start + self.graphql_batch_size]
            mutation = _graphql_move_mutation(batch, milestone_node_id)
            self._gh("api", "graphql", "-f", f"query={mutation}")
            moved.extend(item.number for item in batch)

        for item in [item for item in items if item not in graphql_ready]:
            self._api(
                f"issues/{item.number}",
                body   = {"milestone": milestone_number},
                method = "PATCH"
            )
            moved.append(item.number)

        return moved

    def open_items(self) -> list[MilestoneItem]:
        """
        Lists all open issues and pull requests in `self.repository`.
        """
        return [_parse_item(item) for item in self._paginated("issues?state=open")]

    def open_milestones(self) -> list[Milestone]:
        """
        Lists all open milestones in `self.repository`.
        """
        return [
            Milestone.model_validate(item)
            for item in self._paginated("milestones?state=open")
        ]

    def publish_release(self, tag: str, target_commit: str) -> str:
        """
        Publishes draft `tag` pinned at `target_commit`.
        """
        return self._gh(
            "release",
            "edit",
            tag,
            "--repo",
            self.repository,
            "--draft=false",
            "--target",
            target_commit
        )

    def releases_for(self, tag: str) -> list[DraftRelease]:
        """
        Lists all releases carrying `tag` in a single paginated listing.
        """
        return [
            DraftRelease.model_validate(entry)
            for entry in self._paginated("releases")
            if entry.get("tag_name") == tag
        ]

    def run_artifacts(self, run_id: int) -> list[str]:
        """
        Lists non-expired artifact names attached to `run_id`.
        """
        payload = self._api(f"actions/runs/{run_id}/artifacts")
        return [
            str(artifact["name"])
            for artifact in payload.get("artifacts", ())
            if not artifact.get("expired", False)
        ]

    def run_jobs(self, run_id: int) -> list[JobInfo]:
        """
        Lists jobs of workflow run `run_id`.
        """
        payload = self._api(f"actions/runs/{run_id}/jobs?per_page=100")
        return [JobInfo.model_validate(job) for job in payload.get("jobs", ())]

    def upload_asset(self, tag: str, *, path: Path):
        """
        Uploads `path` to release `tag` over HTTP/1.1 with `--clobber`.
        """
        self._gh(
            "release",
            "upload",
            tag,
            str(path),
            "--repo",
            self.repository,
            "--clobber",
            env = {"GODEBUG": "http2client=0"}
        )

    def verify_release_attestation(self, tag: str):
        """
        Verifies the Sigstore attestation for published release `tag` via
        `gh release verify`, run as `patience` sets.

        Raises:
            CalledProcessError: When the attestation does not verify.
        """
        self.patience(
            run,
            ["gh", "release", "verify", tag, "--repo", self.repository],
            capture_output = True,
            check          = True,
            encoding       = "utf-8"
        )

    def workflow_runs_for_commit(self, head: str) -> list[WorkflowRunInfo]:
        """
        Lists the newest workflow runs recorded for commit `head`.
        """
        payload = self._api(f"actions/runs?head_sha={head}&per_page=100")
        return [_parse_run(entry) for entry in payload.get("workflow_runs", ())]

    def workflow_runs_for_tree(
        self,
        workflow_file : str,
        *,
        tree          : str
    ) -> list[WorkflowRunInfo]:
        """
        Lists recent runs of `workflow_file` whose `head_commit.tree_id`
        matches `tree`, allowing tree-matched CI reuse across commits.
        """
        payload = self._api(
            f"actions/workflows/{workflow_file}/runs?per_page=50"
        )
        return [
            parsed
            for entry in payload.get("workflow_runs", ())
            if (parsed := _parse_run(entry)).tree_id == tree
        ]


def described(error: Exception) -> str:
    """
    Writes `error` for a reader to act on. A failed command takes the line
    naming its exit status or signal, followed by what it printed on each
    stream, and any other error its own message.

    Returns:
        The message.
    """
    if not isinstance(error, CalledProcessError):
        return str(error)
    return "\n".join(
        [
            str(error),
            *(text.strip() for text in (error.stdout, error.stderr) if text)
        ]
    )


def _graphql_move_mutation(
    items             : Sequence[MilestoneItem],
    milestone_node_id : str
) -> str:
    """
    Builds one batched GraphQL mutation updating `milestoneId` on every
    issue and pull request in `items`.
    """
    lines = ["mutation {"]
    for index, item in enumerate(items):
        field = "updatePullRequest" if item.is_pr else "updateIssue"
        key   = "pullRequestId" if item.is_pr else "id"
        lines.append(
            f"  m{index}: {field}(input: {{"
            f'{key}: "{item.node_id}", milestoneId: "{milestone_node_id}"'
            "}) { clientMutationId }"
        )
    lines.append("}")
    return "\n".join(lines)


def _parse_item(raw: Mapping[str, Any]) -> MilestoneItem:
    """
    Converts one GitHub REST API issue/PR dictionary into a `MilestoneItem`.
    """
    pull      = raw.get("pull_request")
    milestone = raw.get("milestone")
    return MilestoneItem(
        is_pr            = pull is not None,
        labels           = tuple(label["name"] for label in raw.get("labels", ())),
        merged           = bool(isinstance(pull, dict) and pull.get("merged_at")),
        milestone_number = milestone["number"] if isinstance(milestone, dict) else None,
        node_id          = str(raw.get("node_id", "")),
        number           = int(raw["number"]),
        title            = str(raw.get("title", ""))
    )


def _parse_run(raw: Mapping[str, Any]) -> WorkflowRunInfo:
    """
    Converts one GitHub Actions workflow run JSON record into a
    `WorkflowRunInfo`.
    """
    return WorkflowRunInfo(
        conclusion = raw.get("conclusion"),
        head_sha   = str(raw.get("head_sha", "")),
        id         = int(raw["id"]),
        path       = str(raw.get("path", "")),
        status     = str(raw.get("status", "")),
        tree_id    = str((raw.get("head_commit") or {}).get("tree_id", "")),
        url        = str(raw.get("html_url", "")),
        workflow   = str(raw.get("name", ""))
    )
