"""
Tests `tidemark.tooling.release.workflow`, covering the complete resumable
state machine (`INIT -> PREFLIGHT -> STAGE -> PROVE -> REVIEW -> ATTACH
-> PUBLISH -> ROLLOVER -> DONE`), overlapped stages, explicit `REVIEW`
and `PUBLISH` checkpoints (including `--yes` never publishing), all
deterministic exit codes (`0`, `1`, `2`, `10`, `11`, `12`, `75`), and
post-publish resume.
"""

from collections.abc      import Mapping, Sequence
from common.release_stubs import (
    StubHub,
    StubShell,
    make_snapshot,
    stand_in_uv_version
)
from datetime          import UTC, datetime
from io                import BytesIO
from itertools         import groupby
from json              import dumps, loads
from packaging.version import Version
from pathlib           import Path
from polars            import col
from pytest            import MonkeyPatch, fixture, mark, param, raises
from requests          import Response
from subprocess        import CalledProcessError, CompletedProcess
from unittest.mock     import Mock

from tidemark.analysis.matchup.findings  import Findings
from tidemark.sources.storage            import oci
from tidemark.sources.storage.exceptions import Unseeded
from tidemark.sources.storage.oci        import Access, OciLayout, OciPuller, SnapshotManifest
from tidemark.sources.storage.releases   import Milestone, Pack, Packed, Tar
from tidemark.sources.storage.store      import Fingerprint
from tidemark.tooling.release            import milestones
from tidemark.tooling.release.attach     import AttachmentError
from tidemark.tooling.release.hub        import (
    DraftAsset, DraftRelease, JobInfo, MilestoneItem, ReleaseShell,
    WorkflowRunInfo
)
from tidemark.tooling.release.milestones import RELEASES_JSON
from tidemark.tooling.release.state      import (
    ExitCode, ReleaseManifest, ReleaseState, RolloverState, Stage
)
from tidemark.tooling.release.workflow   import (
    ReleaseOptions, ReleaseResult, ReleaseWorkflow
)
from tidemark.tooling.repo.replays     import Check

pytestmark = mark.reads("pyproject.toml")
NOW        = datetime(2026, 12, 20, 12, 0, tzinfo=UTC)
HEAD       = "a" * 40
TREE       = "b" * 40


@fixture(autouse=True)
def archive(monkeypatch: MonkeyPatch) -> dict[str, str]:
    """
    Stands in for the pins at the pinned head, holding the archived releases
    a case adds as version to digest.
    """
    pinned: dict[str, str] = {}

    def at(ref: str) -> oci.DataPins:
        return oci.DataPins.model_validate(
            {
                "archive"    : {
                    version: {
                        "digest"     : digest,
                        "provenance" : next(iter(oci.Provenance)),
                        "published"  : True
                    }
                    for version, digest in pinned.items()
                },
                "digest"     : "sha256:" + "0"*64,
                "parts"      : "sha256:" + "0"*64,
                "repository" : "ghcr.io/example/data"
            }
        )

    monkeypatch.setattr(oci.DataPins, "at", at)
    return pinned


class Killed(BaseException):
    """
    Ends a run the way a lost process does, past every `except` in the run.
    """


class Ledger:
    """
    Records each write of a run from `publish_release` on, and ends the run
    once the write at position `fatal` has landed.
    """

    def __init__(self, fatal: int | None = None):
        self.fatal             = fatal
        self.writes: list[str] = []

    def landed[T](self, write: str, *, result: T = None) -> T:
        """
        Records `write` once it has been made, passing back the `result` of
        the call that made it.
        """
        if self.writes or write == "publish":
            self.writes.append(write)
            if len(self.writes) - 1 == self.fatal:
                raise Killed(write)
        return result


class Rehearsal:
    """
    One checkout, cache, hub, and shell that successive release runs share.
    """

    def __init__(self, tmp_path: Path, *, fatal: int | None = None):
        self.checkout, self.layout, self.snapshot, self.packs_dir, self.records = (
            _setup_env(tmp_path)
        )
        self.cache  = tmp_path / "cache"
        self.ledger = Ledger(fatal)
        self.hub    = GitHubLikeHub(self.ledger)
        self.shell  = BranchingShell(self.checkout, self.ledger)
        self.stage  = ReleaseState.directory("2.0.0", root=self.cache)
        self.tmp    = tmp_path

    def run(self, **fields: object) -> ReleaseResult:
        return self.workflow(**fields).run()

    def workflow(self, **fields: object) -> ReleaseWorkflow:
        return ReleaseWorkflow(
            **{
                "cache_root"     : self.cache,
                "checkout"       : self.checkout,
                "hub"            : self.hub,
                "journal_path"   : self.tmp / "journal.json",
                "layout"         : self.layout,
                "now_factory"    : lambda: NOW,
                "options"        : ReleaseOptions(),
                "packed_records" : self.records,
                "packs_dir"      : self.packs_dir,
                "prover"         : _passing_prover,
                "puller"         : StubPuller(self.layout, self.snapshot),
                "replay_runner"  : _passing_replay,
                "shell"          : self.shell,
                "snapshot"       : self.snapshot,
                **fields
            }
        )


class StubPuller:

    def __init__(self, layout: OciLayout, snapshot: SnapshotManifest):
        self.raw = layout.blob(snapshot.digest).read_bytes()

    def manifest(self, reference: str, *, access: Access, **options: str) -> bytes:
        assert access is Access.ANONYMOUS
        return self.raw


class WorkflowHub(StubHub):
    """
    Stateful in-memory `ReleaseHub` supporting full end-to-end state-machine
    tests without subprocess mocking.
    """

    def __init__(self, *, attest_ok: bool = True, published: bool = False):
        self.attest_ok  = attest_ok
        self.milestones = [Milestone(description=None, number=10, title="2.0")]
        self.draft_assets : dict[str, DraftAsset] = {}
        self.draft_text   : dict[str, object]     = {}
        self.published = published
        self.open_list = [
            MilestoneItem(
                milestone_number = None,
                node_id          = "I_701",
                number           = 701,
                title            = "Next work"
            ),
            *(
                MilestoneItem(
                    labels  = ("tooling",),
                    node_id = f"I_{number}",
                    number  = number,
                    title   = f"Bump the package to `{version}`"
                )
                for number, version in ((801, "2.0.1"), (802, "2.1.0"), (803, "3.0.0"))
            )
        ]
        self.merged_list = [
            MilestoneItem(
                is_pr   = True,
                merged  = True,
                node_id = "PR_700",
                number  = 700,
                title   = "[700] Ship feature"
            )
        ]
        self.pages_jobs = [
            JobInfo(
                conclusion = "success",
                id         = 1,
                name       = "🪸 Build",
                status     = "completed"
            )
        ]
        self.ci_status     = ("completed", "success")
        self.draft_status  = ("completed", "success")
        self.publish_calls = 0
        self.attest_calls  = 0
        self.closed_milestones : list[int]             = []
        self.draft_payloads    : dict[str, bytes]      = {}
        self.prs               : list[tuple[str, str]] = []
        self.filed             : list[str]             = []
        self.taken             : set[str]              = set()

    def close_milestone(self, number: int, *, description: str):
        self.closed_milestones.append(number)

    def create_issue(
        self,
        *,
        body      : str,
        milestone : str,
        title     : str,
        labels    : Sequence[str] = ()
    ) -> int:
        self.filed.append(title)
        self.open_list.append(MilestoneItem(number=901, title=title))
        return 901

    def create_milestone(self, title: str, *, description: str) -> Milestone:
        created = Milestone(description=description, number=11, title=title)
        self.milestones.append(created)
        return created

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
        self.prs.append((base, head))
        return f"https://example.invalid/pull/{head}"

    def delete_asset(self, tag: str, *, name: str):
        self.draft_assets.pop(name, None)

    def download_artifact(self, run_id: int, *, into: Path, name: str) -> Path:
        into.mkdir(exist_ok=True, parents=True)
        (into / "artifact.tar").write_bytes(b"hermetic-site-tar")
        return into

    def download_release_asset(self, tag: str, *, into: Path, name: str) -> Path:
        into.mkdir(exist_ok=True, parents=True)
        target = into / name
        target.write_bytes(self.draft_payloads.get(name, b"media-bytes"))
        return target

    def merged_milestone_items(self, milestone_number: int) -> list[MilestoneItem]:
        return list(self.merged_list)

    def open_items(self) -> list[MilestoneItem]:
        return list(self.open_list)

    def open_milestones(self) -> list[Milestone]:
        return list(self.milestones)

    def publish_release(self, tag: str, target_commit: str) -> str:
        self.publish_calls += 1
        self.published      = True
        return f"https://example.invalid/releases/tag/{tag}"

    def releases_for(self, tag: str) -> list[DraftRelease]:

        if tag in self.taken:
            return [
                DraftRelease(
                    draft    = True,
                    html_url = f"https://example.invalid/releases/{tag}",
                    tag_name = tag
                )
            ]
        if tag != "2.0.0":
            return []
        return [
            DraftRelease(
                assets       = tuple(self.draft_assets.values()),
                draft        = not self.published,
                html_url     = f"https://example.invalid/releases/{tag}",
                published_at = "2026-12-20T12:00:00Z" if self.published else None,
                tag_name     = tag
            ).model_copy(update=self.draft_text)
        ]

    def run_artifacts(self, run_id: int) -> list[str]:
        return ["github-pages"]

    def run_jobs(self, run_id: int) -> list[JobInfo]:
        return list(self.pages_jobs)

    def upload_asset(self, tag: str, *, path: Path):
        self.draft_assets[path.name] = DraftAsset(
            digest = f"sha256:{Fingerprint.digest(path)}",
            name   = path.name,
            size   = path.stat().st_size,
            state  = "uploaded"
        )

    def verify_release_attestation(self, tag: str):
        self.attest_calls += 1
        if not self.attest_ok:
            raise CalledProcessError(1, "gh", stderr="no attestations\n")

    def workflow_runs_for_commit(self, head: str) -> list[WorkflowRunInfo]:
        return [
            WorkflowRunInfo(
                conclusion = self.draft_status[1],
                head_sha   = head,
                id         = 11,
                path       = ".github/workflows/draft.yml",
                status     = self.draft_status[0],
                workflow   = "🌊 Draft"
            ),
            WorkflowRunInfo(
                head_sha = head,
                id       = 12,
                path     = ".github/workflows/pages.yml",
                status   = "in_progress",
                workflow = "🌊 Pages"
            )
        ]

    def workflow_runs_for_tree(
        self,
        workflow_file : str,
        *,
        tree          : str
    ) -> list[WorkflowRunInfo]:
        return [
            WorkflowRunInfo(
                conclusion = self.ci_status[1],
                id         = 10,
                path       = f".github/workflows/{workflow_file}",
                status     = self.ci_status[0],
                tree_id    = tree,
                workflow   = "🌊 CI"
            )
        ]


class WorkflowShell(StubShell):
    """
    Stateful in-memory `ReleaseShell` simulating git, oras, and uv version.
    """

    def __init__(self, checkout: Path, *, head: str = HEAD, main: str = HEAD):
        self.checkout = checkout
        self.head     = head
        self.main     = main
        self.tag      = main
        self.tree     = TREE
        self.dirty    = False
        self.oras_calls: list[str] = []

    def git(self, *arguments: str, cwd: Path | None = None) -> str:

        if arguments[:2] == ("rev-parse", "origin/main"):
            return self.main
        if arguments[:2] == ("rev-parse", "HEAD"):
            return self.head
        if (
            len(arguments)   == 2
            and arguments[0] == "rev-parse"
            and arguments[1].endswith("^{tree}")
        ):
            return self.tree
        if arguments[:2] == ("status", "--porcelain"):
            return " M pyproject.toml\n" if self.dirty else ""
        if arguments[:2] == ("ls-remote", "origin"):
            if self.tag and arguments[2] == "refs/tags/2.0.0":
                return f"{self.tag}\t{arguments[2]}"
            return ""
        if arguments[0] == "commit":
            self.dirty = False
            self.head  = "c" * 40
            self.main  = "c" * 40
        return ""

    def oras_copy(self, *, destination: str, digest: str, layout: Path) -> str:
        self.oras_calls.append(destination)
        return "pushed"

    def run(
        self,
        argv  : Sequence[str],
        *,
        check : bool        = False,
        cwd   : Path | None = None,
        env   : Mapping[str, str] | None = None
    ) -> CompletedProcess[str]:

        if stand_in_uv_version(argv, checkout=self.checkout):
            self.dirty = True
        return CompletedProcess(list(argv), 0, "ok\n", "")


@mark.parametrize(
    ("delta", "past", "replayed", "missing", "outcome"),
    [
        param(
            5e-7,
            0.0,
            True,
            (False, False),
            "passed within numerical limits",
            id = "within-the-limit"
        ),
        param(
            5e-7,
            0.0,
            False,
            (False, False),
            "passed within numerical limits",
            id = "within-the-limit-beside-a-failed-replay"
        ),
        param(
            5e-7,
            2e-6,
            True,
            (False, False),
            "failed with these differences",
            id = "within-the-limit-beside-a-table-past-its-limit"
        ),
        param(
            5e-7,
            0.0,
            True,
            (True, True),
            "passed within numerical limits",
            id = "within-the-limit-before-a-staged-file-error"
        ),
        param(
            5e-7,
            0.0,
            True,
            (False, True),
            "passed within numerical limits",
            id = "within-the-limit-saved-before-a-staged-file-error"
        ),
        param(0.0, 0.0, True, (False, False), None, id="exact")
    ]
)
def test_release_names_the_lines_of_a_table_that_passed_within_its_limits(
    delta       : float,
    missing     : tuple[bool, bool],
    monkeypatch : MonkeyPatch,
    outcome     : str | None,
    past        : float,
    replayed    : bool,
    tmp_path    : Path
):
    """
    Asserts that a release names each line a rebuilt table drifts by,
    whether the check passed, another table in it failed, or a staged file
    stopped the release, on the run that proves it and on the rerun, and
    says nothing of an exact rebuild.
    """
    checkout, layout, snapshot, packs_dir, records = _setup_env(tmp_path)
    shipped = Findings.shipped()
    live    = shipped.model_copy(
        update = {
            "departures" : shipped.departures.with_columns(col("mad") + past),
            "spreads"    : shipped.spreads.with_columns(col("mad") + delta)
        }
    )
    command  = "tidemark measure --check (unified)"
    workflow = ReleaseWorkflow(
        cache_root     = tmp_path / "cache",
        checkout       = checkout,
        hub            = WorkflowHub(),
        journal_path   = tmp_path / "journal.json",
        layout         = layout,
        now_factory    = lambda: NOW,
        options        = ReleaseOptions(dry_run=True),
        packed_records = records,
        packs_dir      = packs_dir,
        prover         = lambda co, *, checked_keys, shell: (
            [Check.verified(command, [(shipped, live)])],
            [],
            []
        ),
        puller        = StubPuller(layout, snapshot),
        replay_runner = lambda co, sh, staging: Check(
            command = "replay",
            lines   = [],
            passed  = replayed
        ),
        shell    = WorkflowShell(checkout),
        snapshot = snapshot
    )
    error  = "staging directory lacks site.tar"
    drift  = shipped.drift(live)
    reason = ["Unexplained differences in departures"] if past else []

    for lacking in missing:
        with monkeypatch.context() as patched:
            if lacking:
                patched.setattr(
                    "tidemark.tooling.release.verify.verify_staging_manifest",
                    lambda **_: [error]
                )
            result = workflow.run()
        assert result.exit_code is (
            ExitCode.BLOCKED
            if past or lacking or not replayed
            else ExitCode.WAITING
        )
        assert (error in result.messages) is lacking
        assert [
            message
            for message in result.messages
            if message.startswith(f"{command} ") and "\n" in message
        ] == (
            ["\n".join((f"{command} {outcome}:", *drift, *reason))] if outcome else []
        )


class BranchingShell(WorkflowShell):
    """
    A `WorkflowShell` tracking the pushed branches, whose `origin/main`
    stays put until a pull request merges.
    """

    def __init__(self, checkout: Path, ledger: Ledger):
        super().__init__(checkout)
        self.bumped                 = ""
        self.fetched                = ""
        self.ledger                 = ledger
        self.pushed: dict[str, str] = {}

    def git(self, *arguments: str, cwd: Path | None = None) -> str:

        match arguments:
            case ("ls-remote", "--heads", *_, branch):
                self.fetched = self.pushed.get(branch, "")
                return f"{self.fetched}\trefs/heads/{branch}" if self.fetched else ""
            case ("rev-list", _) | ("rev-parse", "FETCH_HEAD"): return self.fetched
            case ("checkout", *_): pass
            case ("commit", *_):
                self.dirty = False
                self.head  = "c" * 40
            case ("push", *_, refspec):
                self.bumped = (self.checkout / "pyproject.toml").read_text()
                self.pushed[refspec.rpartition("/heads/")[2]] = self.head
            case ("show", "FETCH_HEAD:pyproject.toml"): return self.bumped
            case ("show", ref) if ref == f"FETCH_HEAD:{RELEASES_JSON}":
                return (self.checkout / RELEASES_JSON).read_text()
            case _: return super().git(*arguments, cwd=cwd)
        self.ledger.landed(arguments[0])
        return ""

    def run(self, argv: Sequence[str], **options: object) -> CompletedProcess[str]:
        return self.ledger.landed("uv version", result=super().run(argv, **options))


@mark.parametrize("version", ["2.0.1", "2.1", "3.0"])
def test_private_flag_expires_after_initial_release(version: str, tmp_path: Path):
    """
    Reject the exception before fetching the candidate or writing state.
    """
    hub            = WorkflowHub()
    hub.milestones = [Milestone(description=None, number=10, title=version)]
    result         = ReleaseWorkflow(
        checkout = tmp_path,
        hub      = hub,
        options  = ReleaseOptions(allow_private=True, publish=True)
    ).run()
    assert result.exit_code is ExitCode.USAGE
    assert "--allow-private" in result.messages[0]
    assert not hub.publish_calls


@mark.parametrize("fault", ["redirect", "missing", "digest", "size", "tag", None])
def test_private_resume_rechecks_the_digest_and_tag(
    fault       : str | None,
    monkeypatch : MonkeyPatch,
    tmp_path    : Path
):
    """
    A successful push cannot authorize a later invocation or a changed tag.
    """
    checkout, layout, snapshot, packs_dir, records = _setup_env(tmp_path)
    hub     = WorkflowHub()
    shell   = WorkflowShell(checkout)
    raw     = layout.blob(snapshot.digest).read_bytes()
    session = Mock()
    resumed = False
    monkeypatch.setenv("GITHUB_TOKEN", "credential")

    def get(url: str, **options: object) -> Response:
        assert not options["allow_redirects"]
        response             = Response()
        response.status_code = 200
        response.url         = url
        body                 = raw
        if url.endswith("/token"):
            assert options["auth"] == ("x-access-token", "credential")
            body = b'{"token":"private"}'
        else:
            assert options["headers"]["Authorization"] == "Bearer private"
            if resumed:
                if fault == "redirect":
                    response.status_code         = 307
                    response.headers["Location"] = "https://example.org/manifest"
                if fault == "missing":
                    response.status_code = 404
                if fault == "digest":
                    response.headers["Docker-Content-Digest"] = "sha256:" + "0"*64
                if fault == "size":
                    response.headers["Content-Length"] = str(len(raw) + 1)
                if fault == "tag" and url.endswith("/2.0.0"):
                    body = b"x" + raw[1:]
        response.raw = BytesIO(body)
        return response

    session.get = get
    workflow    = ReleaseWorkflow(
        cache_root     = tmp_path / "cache",
        checkout       = checkout,
        hub            = hub,
        journal_path   = tmp_path / "journal.json",
        layout         = layout,
        now_factory    = lambda: NOW,
        options        = ReleaseOptions(allow_private=True, yes=True),
        packed_records = records,
        packs_dir      = packs_dir,
        prover         = _passing_prover,
        puller         = OciPuller(layout, session=session),
        replay_runner  = _passing_replay,
        shell          = shell,
        snapshot       = snapshot
    )
    first = workflow.run()
    assert first.stage is Stage.PUBLISH
    assert first.state.private_snapshot
    assert "Public" in " ".join(first.messages)
    resumed = True
    blocked = workflow.model_copy(
        update = {"options": ReleaseOptions(publish=True, yes=True)}
    ).run()
    assert blocked.exit_code is ExitCode.BLOCKED
    assert "--allow-private" in blocked.messages[0]
    assert not hub.publish_calls
    result = workflow.model_copy(
        update = {"options": ReleaseOptions(allow_private=True, publish=True, yes=True)}
    ).run()
    assert len(shell.oras_calls) == 1
    assert hub.publish_calls == int(fault is None)
    assert result.exit_code is (ExitCode.BLOCKED if fault else ExitCode.OK)


class GitHubLikeHub(WorkflowHub):
    """
    A `WorkflowHub` whose closed milestones, moved items, and pull requests
    read back the way GitHub reports them.
    """

    def __init__(self, ledger: Ledger):
        super().__init__()
        self.ledger = ledger

    def close_milestone(self, number: int, *, description: str):
        super().close_milestone(number, description=description)
        self.milestones = [each for each in self.milestones if each.number != number]
        self.ledger.landed("close")

    def create_milestone(self, title: str, *, description: str) -> Milestone:
        return self.ledger.landed(
            "milestone",
            result = super().create_milestone(title, description=description)
        )

    def create_pull_request(self, **fields: object) -> str:
        return self.ledger.landed(
            "pull request",
            result = super().create_pull_request(**fields)
        )

    def find_open_pull_request(self, *, head: str) -> str | None:
        return next(
            (
                f"https://example.invalid/pull/{branch}"
                for _, branch in self.prs
                if branch == head
            ),
            None
        )

    def move_items_to_milestone(
        self,
        items             : Sequence[MilestoneItem],
        milestone_node_id : str,
        milestone_number  : int
    ) -> list[int]:
        numbers        = [item.number for item in items]
        self.open_list = [
            item.model_copy(update={"milestone_number": milestone_number})
            if item.number in numbers
            else item
            for item in self.open_list
        ]
        self.ledger.landed("move")
        return numbers

    def publish_release(self, tag: str, target_commit: str) -> str:
        return self.ledger.landed(
            "publish",
            result = super().publish_release(tag, target_commit)
        )

    def releases_for(self, tag: str) -> list[DraftRelease]:
        releases = super().releases_for(tag)
        if tag == "2.0.0":
            return releases
        return [
            each.model_copy(update={"draft": True, "published_at": None})
            for each in releases
        ]


def _passing_prover(
    checkout     : Path,
    *,
    checked_keys : Sequence[str],
    shell        : ReleaseShell
) -> tuple[list[Check], list[str], list[str]]:
    return ([Check(command="unified", lines=[], passed=True)], [], [])


def _passing_replay(checkout: Path, shell: ReleaseShell, staging: Path) -> Check:
    return Check(
        command = "tidemark replay --from staging --check",
        lines   = [],
        passed  = True
    )


def _setup_env(
    tmp_path: Path
) -> tuple[Path, OciLayout, SnapshotManifest, Path, dict[Tar, Packed]]:
    checkout = tmp_path / "repo"
    (checkout / ".github").mkdir(parents=True)
    (checkout / ".mise").mkdir()
    (checkout / "docs").mkdir()
    (checkout / "pyproject.toml").write_text('[project]\nversion = "2.0.0"\n')
    (checkout / ".mise/mise.lock").write_text("m\n")
    (checkout / "docs/bun.lock").write_text("b\n")
    (checkout / "uv.lock").write_text("u\n")
    (checkout / ".github/release.yml").write_text(
        "changelog:\n"
        "  categories:\n"
        "    - title: '⛵ Tooling'\n"
        "      labels: ['tooling']\n"
    )
    layout, snapshot = make_snapshot(tmp_path)
    packs_dir        = tmp_path / "packs"
    packs_dir.mkdir(exist_ok=True)
    (packs_dir / "NOTICE.md").write_bytes(b"NOTICE text")
    (packs_dir / "gnss.tar.zst").write_bytes(b"tar-payload")
    tar    = Tar(pack=Pack.GNSS)
    packed = Packed(fingerprints={})
    packed.write(packs_dir, tar)
    return checkout, layout, snapshot, packs_dir, {tar: packed}


def test_a_blocked_run_saves_no_approval(tmp_path: Path):
    """
    Asserts `--approve-notes` on a run preflight blocks approves nothing.
    """
    release             = Rehearsal(tmp_path)
    release.shell.dirty = True
    assert release.run(options=approved).exit_code is ExitCode.BLOCKED
    release.shell.dirty = False

    result = release.run(options=ReleaseOptions(publish=True))

    assert result.exit_code is ExitCode.CHECKPOINT
    assert release.hub.publish_calls == 0


@mark.parametrize(
    ("taken", "second", "refusal"),
    [
        param(
            set(),
            True,
            "the version bump takes one issue titled "
            '"Bump the package to `2.1.0`", and #802, #902 are',
            id = "second-bump-issue"
        ),
        param(
            {"2.1.0"},
            False,
            "--next 2.1 already has a release",
            id = "next-released"
        )
    ]
)
def test_a_change_while_the_publish_prompt_waits_stops_the_publish(
    refusal  : str,
    second   : bool,
    taken    : set[str],
    tmp_path : Path
):
    """
    Asserts a second bump issue, or a release on the `--next` version,
    made while the publish prompt waits refuses the release before it is
    published.
    """
    release = Rehearsal(tmp_path)

    def changes(question: str, *, default: bool) -> bool:

        if "Publish immutable release" in question:
            release.hub.taken = taken
            if second:
                release.hub.open_list.append(
                    MilestoneItem(number=902, title="Bump the package to `2.1.0`")
                )
        return True

    result = release.run(prompt=changes)

    assert (result.exit_code, result.stage) == (ExitCode.BLOCKED, Stage.PUBLISH)
    assert result.messages[-1] == refusal
    assert release.hub.publish_calls == 0


@mark.parametrize(
    ("published_first", "readable", "owed"),
    [
        param(True, True, True, id="published-then-failed"),
        param(False, True, False, id="never-published"),
        param(True, False, False, id="publication-unreadable")
    ]
)
def test_a_publish_that_errors_says_what_it_left_owed(
    monkeypatch     : MonkeyPatch,
    owed            : bool,
    published_first : bool,
    readable        : bool,
    tmp_path        : Path
):
    """
    Asserts a publish command that errors after GitHub has published reports
    the release out and its bump owed, one that published nothing reports
    neither, and one whose outcome cannot be read says so.
    """
    release      = Rehearsal(tmp_path)
    publish      = release.hub.publish_release
    releases_for = release.hub.releases_for
    failed       = []

    def errored(tag: str, target_commit: str) -> str:

        if published_first:
            publish(tag, target_commit)
        failed.append(tag)
        raise CalledProcessError(1, "gh", stderr="connection reset\n")

    def read(tag: str) -> list[DraftRelease]:

        if failed and not readable:
            raise CalledProcessError(1, "gh")
        return releases_for(tag)

    with monkeypatch.context() as patched:
        patched.setattr(release.hub, "publish_release", errored)
        patched.setattr(release.hub, "releases_for", read)
        result = release.run(options=publishes)

    assert (result.exit_code, result.stage) == (ExitCode.ERROR, None)
    assert (
        result.messages[-1]
        == "2.0.0 is published, and its version bump is still owed. Run "
        "`mise release` to finish it."
    ) is owed
    assert any(
        message.startswith("Whether 2.0.0 was published could not be read")
        for message in result.messages
    ) is not readable
    assert ReleaseState.read(release.stage / "state.json").published is owed

    if published_first:
        assert release.run().stage is Stage.DONE
        assert release.hub.publish_calls == 1


@mark.parametrize("tag", ["9" * 40, ""], ids=["another-commit", "no-tag"])
def test_the_tag_is_read_back_after_publishing(tag: str, tmp_path: Path):
    """
    Asserts a publishing run whose tag does not name the checked commit once
    published files no issue and opens no pull request.
    """
    release = Rehearsal(tmp_path)
    publish = release.hub.publish_release

    def moved(name: str, target_commit: str) -> str:
        release.shell.tag = tag
        return publish(name, target_commit)

    release.hub.publish_release = moved
    release.hub.open_list       = []

    result = release.run(options=publishes)

    assert (result.exit_code, result.stage) == (ExitCode.BLOCKED, Stage.PUBLISH)
    assert release.hub.publish_calls == 1
    assert (release.hub.filed, release.hub.prs) == ([], [])


@mark.parametrize("published", [False, True], ids=["publishing", "published"])
def test_a_release_with_no_bump_issue_files_one(published: bool, tmp_path: Path):
    """
    Asserts a release with no bump issue files one once its tag is read
    back, and opens the pull request from the branch it numbers.
    """
    release               = Rehearsal(tmp_path)
    release.hub.published = published
    release.hub.open_list = []

    result = release.run(options=publishes)

    assert result.stage is Stage.DONE, result.messages
    assert release.hub.filed == [
        "Bump the package to `2.1.0` so each merge refreshes the release draft"
    ]
    assert release.hub.prs == [("main", "901/version-bump")]


@mark.parametrize(
    ("answer", "yes", "asked", "shown"),
    [
        param(
            "3.0",
            False,
            [("Version after 2.0.0", "2.0.1")],
            "would open milestone 3.0",
            id = "answered"
        ),
        param("3.0", True, [], "would open milestone 2.0.1", id="yes-takes-offer"),
        param(
            "soon",
            False,
            [("Version after 2.0.0", "2.0.1")],
            "Invalid version: 'soon'",
            id = "not-a-version"
        )
    ]
)
def test_the_next_version_is_asked_for_with_the_next_patch_offered(
    answer   : str,
    asked    : list[tuple[str, str]],
    shown    : str,
    tmp_path : Path,
    yes      : bool
):
    """
    Asserts a run without `--next` asks for the next version offering the
    next patch, takes the offer under `--yes`, and refuses an answer that is
    not a version.
    """
    heard: list[tuple[str, str]] = []

    def ask(question: str, offered: str, /) -> str:
        heard.append((question, offered))
        return answer

    result = Rehearsal(tmp_path).run(
        ask_next = ask,
        options  = ReleaseOptions(approve_notes=True, dry_run=True, yes=yes)
    )

    assert heard == asked
    assert shown in result.messages


def test_a_bump_lost_before_its_lock_is_locked_on_the_rerun(
    monkeypatch : MonkeyPatch,
    tmp_path    : Path
):
    """
    Asserts a rerun locks a version bump whose run was lost once
    `pyproject.toml` was written.
    """
    release = Rehearsal(tmp_path)
    lock    = release.checkout / "uv.lock"
    run     = release.shell.run

    def cut_off(argv: Sequence[str], **options: object):
        run(argv, **options)
        raise Killed(argv[0])

    def locked(argv: Sequence[str], **options: object) -> CompletedProcess[str]:
        lock.write_text(argv[2])
        return run(argv, **options)

    monkeypatch.setattr(release.shell, "run", cut_off)
    with raises(Killed):
        release.run(options=publishes)
    monkeypatch.setattr(release.shell, "run", locked)

    assert release.run().exit_code is ExitCode.OK
    assert lock.read_text() == "2.1.0"


def test_a_changed_next_renames_the_release_the_opening_notes_name(tmp_path: Path):
    """
    Asserts the drafted opening line follows `--next`, leaving the rest of
    the file as edited.
    """
    release = Rehearsal(tmp_path)
    release.run()
    opening = release.stage / "opening.md"
    opening.write_text(opening.read_text() + "\nKept by hand.\n")

    release.run(options=ReleaseOptions(successor=Version("3.0")))

    text = opening.read_text()
    assert text.startswith("The 3.0 release of *Tidemark*.")
    assert text.endswith("\nKept by hand.\n")


@mark.parametrize("dry_run", [True, False], ids=["dry-run", "own-file"])
def test_a_changed_next_leaves_other_opening_notes_alone(
    dry_run  : bool,
    tmp_path : Path
):
    """
    Asserts `--next` renames no release in the opening notes on a dry run,
    nor in a file `--opening` names.
    """
    release = Rehearsal(tmp_path)
    release.run()
    opening = release.stage / "opening.md" if dry_run else tmp_path / "own.md"
    opening.write_text("The 2.1 release of *Tidemark*.\n")

    release.run(
        options = ReleaseOptions(
            dry_run   = dry_run,
            opening   = None if dry_run else opening,
            successor = Version("3.0")
        )
    )

    assert opening.read_text() == "The 2.1 release of *Tidemark*.\n"


def test_a_defect_in_the_proof_keeps_its_traceback(tmp_path: Path):
    """
    Asserts a `ValueError` from the prover reaches the caller instead of
    reading as a blocked release.
    """

    def defective(*_arguments: object, **_fields: object):
        raise ValueError("operands could not be broadcast")

    with raises(ValueError, match="broadcast"):
        Rehearsal(tmp_path).run(prover=defective)


approved  = ReleaseOptions(approve_notes=True)
publishes = ReleaseOptions(approve_notes=True, publish=True)
WRITES    = (
    "publish", "state", "state", "state", "state", "milestone", "state",
    "move", "state", "checkout", "releases.json", "uv version", "commit",
    "push", "pull request", "state", "close", "state", "state"
)


@mark.parametrize(
    "fatal",
    [
        None,
        *(
            param(index, id=f"{index}-{write}")
            for index, write in enumerate(WRITES[:-1])
        )
    ]
)
def test_rerun_after_each_write_from_publish_to_done(
    fatal       : int | None,
    monkeypatch : MonkeyPatch,
    tmp_path    : Path
):
    """
    Asserts a run lost after any one write before `DONE` is saved, `main`
    having moved since, leaves a release the next run finishes once, with
    one successor milestone, one bump pull request, and no state for the
    successor release.
    """
    release = Rehearsal(tmp_path, fatal=fatal)
    write   = ReleaseState.write
    update  = milestones.update_releases_manifest

    def written(state: ReleaseState, path: Path, /):
        write(state, path)
        release.ledger.landed("state")

    def updated(**fields: object):
        update(**fields)
        release.ledger.landed("releases.json")

    monkeypatch.setattr(ReleaseState, "write", written)
    monkeypatch.setattr(milestones, "update_releases_manifest", updated)
    if fatal is None:
        result = release.run(options=publishes)
        assert release.ledger.writes == list(WRITES)
    else:
        with raises(Killed):
            release.run(options=publishes)
        release.shell.main = "d" * 40
        result             = release.run()

    assert result.exit_code is ExitCode.OK, result.messages
    assert result.stage is Stage.DONE
    state = ReleaseState.read(release.stage / "state.json")
    assert state.stage is Stage.DONE and state.rollover.milestone_closed
    assert release.hub.publish_calls == 1
    assert release.hub.closed_milestones == [10]
    assert [each.title for each in release.hub.milestones] == ["2.1"]
    assert {item.milestone_number for item in release.hub.open_list} == {11}
    assert release.hub.prs == [("main", "802/version-bump")]
    assert list(release.shell.pushed) == ["802/version-bump"]
    entries = loads((release.checkout / RELEASES_JSON).read_text(encoding="utf-8"))
    assert [entry["tag"] for entry in entries] == ["2.0.0"]
    assert not ReleaseState.directory("2.1.0", root=release.cache).exists()


@mark.parametrize(
    ("published", "outcome", "stage", "remedy"),
    [
        param(
            False,
            ExitCode.BLOCKED,
            Stage.PREFLIGHT,
            "Title one open issue that way, then rerun.",
            id = "before-publishing"
        ),
        param(
            True,
            ExitCode.ERROR,
            None,
            "Leave one issue under that title, then rerun to resume.",
            id = "during-rollover"
        )
    ]
)
def test_a_release_with_two_bump_issues_stops_and_names_them(
    outcome   : ExitCode,
    published : bool,
    remedy    : str,
    stage     : Stage | None,
    tmp_path  : Path
):
    """
    Asserts a run finding two version bump issues publishes nothing, names
    them beside what to do, and that a release already published keeps its
    milestone open until one is left.
    """
    release               = Rehearsal(tmp_path)
    release.hub.published = published
    release.hub.open_list.append(
        MilestoneItem(number=902, title="Bump the package to `2.1.0`")
    )

    result = release.run(options=publishes)

    assert (result.exit_code, result.stage) == (outcome, stage)
    assert any("#802, #902 are" in each for each in result.messages)
    assert any(remedy in each for each in result.messages)
    assert result.messages[-1].endswith("to finish it.") is published
    assert release.hub.publish_calls == 0
    assert release.hub.closed_milestones == []
    assert release.hub.prs == []


@mark.parametrize("command", ["gh", "uv"])
def test_a_missing_command_is_named_in_place_of_a_traceback(
    command     : str,
    monkeypatch : MonkeyPatch,
    tmp_path    : Path
):
    """
    Asserts a command the machine lacks ends the run naming it and saying
    what to do.
    """
    release = Rehearsal(tmp_path)

    def absent():
        raise FileNotFoundError(2, "No such file or directory", command)

    monkeypatch.setattr(release.hub, "open_milestones", absent)

    result = release.run()

    assert (result.exit_code, result.stage, result.messages) == (
        ExitCode.ERROR, None,
        (
            f"`{command}` is not installed or not on `PATH`.",
            "Install it (`mise install` provides `gh` and `uv`), then rerun "
            "through `mise release` to resume."
        )
    )


def test_a_draft_edited_after_a_lost_approved_run_is_not_published(
    monkeypatch : MonkeyPatch,
    tmp_path    : Path
):
    """
    Asserts an edit to the draft made after an approved run was lost
    while attaching blocks the publishing run, and that the run after it
    publishes.
    """
    release = Rehearsal(tmp_path)
    with monkeypatch.context() as patched:
        patched.setattr(release.hub, "upload_asset", Mock(side_effect=Killed))
        with raises(Killed):
            release.run(options=approved)
    release.hub.draft_text = {"body": "Rewritten"}

    again = ReleaseOptions(publish=True)
    assert release.run(options=again).exit_code is ExitCode.BLOCKED
    assert release.hub.publish_calls == 0
    assert release.run(options=again).exit_code is ExitCode.OK


def test_a_dry_run_leaves_out_a_bump_issue_closed_in_the_next_milestone(tmp_path: Path):
    """
    Asserts `--dry-run` files no bump issue where one is closed in the next
    milestone, and names the branch that issue numbers.
    """
    release = Rehearsal(tmp_path)
    release.hub.milestones.append(Milestone(description=None, number=11, title="2.1"))
    closed = next(item for item in release.hub.open_list if item.number == 802)
    release.hub.open_list.remove(closed)
    release.hub.merged_list.append(closed)

    messages = release.run(options=ReleaseOptions(dry_run=True)).messages

    assert not any(line.startswith("would file") for line in messages)
    assert any(line.startswith("would push `802/version-bump`") for line in messages)


def test_a_dry_run_leaves_out_what_the_draft_and_registry_hold(tmp_path: Path):
    """
    Asserts `--dry-run` after a run stopped to publish lists no push of the
    data snapshot, no upload, and no removal of an asset already dropped.
    """
    release = Rehearsal(tmp_path)
    release.hub.draft_assets["extra.txt"] = DraftAsset(name="extra.txt", size=1)
    dropping = approved.model_copy(update={"drop_assets": ("extra.txt",)})

    before = release.run(options=dropping.model_copy(update={"dry_run": True}))
    assert "would delete extra.txt from the 2.0.0 draft" in before.messages
    assert release.run(options=dropping).stage is Stage.PUBLISH
    after = release.run(options=ReleaseOptions(dry_run=True))

    assert after.exit_code is ExitCode.WAITING, after.messages
    assert next(line for line in after.messages if line.startswith("would ")) == (
        f"would publish release 2.0.0 and its tag at {HEAD}"
    )


def test_a_dry_run_lists_the_push_to_a_branch_that_lacks_the_bump(tmp_path: Path):
    """
    Asserts `--dry-run` names the push where the bump issue's branch holds
    only commits made by hand.
    """
    release = Rehearsal(tmp_path)
    release.shell.pushed["802/version-bump"] = "e" * 40
    release.shell.bumped = '[project]\nversion = "2.0.0"\n'

    result = release.run(options=ReleaseOptions(dry_run=True))

    assert result.exit_code is ExitCode.WAITING, result.messages
    assert (
        "would push `802/version-bump` with pyproject.toml, uv.lock, and the "
        "releases.json entry for 2.0.0"
    ) in result.messages


def test_a_dry_run_lists_the_upload_replacing_a_changed_asset(tmp_path: Path):
    """
    Asserts `--dry-run` names the upload replacing a `site.tar` on the draft
    whose digest differs from the staged one.
    """
    release = Rehearsal(tmp_path)
    release.hub.draft_assets["site.tar"] = DraftAsset(
        digest = f"sha256:{'0' * 64}",
        name   = "site.tar",
        size   = 1,
        state  = "uploaded"
    )

    messages = release.run(options=ReleaseOptions(dry_run=True)).messages

    assert "would upload site.tar to the 2.0.0 draft" in messages


def test_a_dry_run_names_each_write_and_sends_none(tmp_path: Path):
    """
    Asserts `--dry-run` before publishing names each write of the release
    and its rollover, and sends none.
    """
    release = Rehearsal(tmp_path)

    result = release.run(options=ReleaseOptions(approve_notes=True, dry_run=True))

    assert result.exit_code is ExitCode.WAITING, result.messages
    assert [
        verb
        for verb, _ in groupby(
            message.split()[1]
            for message in result.messages
            if message.startswith("would ")
        )
    ] == ["push", "upload", "publish", "open", "move", "push", "open", "close"]
    assert (release.hub.publish_calls, release.hub.draft_assets) == (0, {})
    assert (release.hub.filed, release.hub.prs, release.shell.oras_calls) == (
        [],
        [],
        []
    )
    assert [each.title for each in release.hub.milestones] == ["2.0"]


def test_a_finished_release_owes_nothing_when_the_next_one_stops(tmp_path: Path):
    """
    Asserts a run stopped on `2.1` names nothing owed on `2.0.0`, whose
    rollover finished.
    """
    release = Rehearsal(tmp_path)
    assert release.run(options=publishes).stage is Stage.DONE

    result = release.run()

    assert result.exit_code is ExitCode.BLOCKED, result.messages
    assert [line for line in result.messages if "still owed" in line] == []


@mark.parametrize("published", [False, True], ids=["unpublished", "published"])
@mark.parametrize(
    ("version", "entries", "pushed"),
    [
        param(
            "2.0.0",
            "[]",
            "pyproject.toml, uv.lock, and the releases.json entry for 2.0.0",
            id = "main-unbumped"
        ),
        param("2.1.0", "[]", "the releases.json entry for 2.0.0", id="main-bumped"),
        param("2.1.0", '[{"tag": "2.0.0"}]', None, id="main-holds-both")
    ]
)
def test_a_dry_run_lists_only_the_bump_writes_main_lacks(
    entries     : str,
    monkeypatch : MonkeyPatch,
    published   : bool,
    pushed      : str | None,
    tmp_path    : Path,
    version     : str
):
    """
    Asserts `--dry-run` lists the push to the open bump issue's branch and
    its pull request only where `main` lacks the bump or the record, and
    lists the manifest and lockfile only where it lacks the bump.
    """
    release               = Rehearsal(tmp_path)
    release.hub.published = published
    pose_main(
        entries     = entries,
        monkeypatch = monkeypatch,
        release     = release,
        version     = version
    )

    result = release.run(options=ReleaseOptions(approve_notes=True, dry_run=True))

    assert result.exit_code is ExitCode.WAITING, result.messages
    assert [
        line
        for line in result.messages
        if line.startswith(("would file", "would push `", "would open the draft"))
    ] == (
        [
            f"would push `802/version-bump` with {pushed}",
            "would open the draft pull request that closes the issue"
        ]
        if pushed
        else []
    )


@mark.parametrize("fatal", range(9))
def test_a_dry_run_lists_the_writes_the_next_run_sends(fatal: int, tmp_path: Path):
    """
    Asserts `--dry-run` after a run lost at any write from publishing on
    lists the writes the next run sends, in order, and sends none.
    """
    release = Rehearsal(tmp_path, fatal=fatal)
    listed  = {
        "close"        : "would close milestone 2.0 with its closing notes",
        "milestone"    : "would open milestone 2.1",
        "move"         : "would move open issues and pull requests to milestone 2.1",
        "pull request" : "would open the draft pull request that closes the issue",
        "push"         : (
            "would push `802/version-bump` with pyproject.toml, uv.lock, and the "
            "releases.json entry for 2.0.0"
        )
    }
    with raises(Killed):
        release.run(options=publishes)
    landed = len(release.ledger.writes)

    dry = release.run(options=ReleaseOptions(dry_run=True))

    assert len(release.ledger.writes) == landed
    assert release.run(options=approved).exit_code is ExitCode.OK
    assert [line for line in dry.messages if line.startswith("would ")] == [
        listed[write] for write in release.ledger.writes[landed:] if write in listed
    ]


def test_a_manifest_sealed_for_another_head_stops_before_the_push(tmp_path: Path):
    """
    Asserts a manifest left from another head blocks a run before anything
    is pushed or proved.
    """
    release = Rehearsal(tmp_path)
    release.run()
    (release.stage / "state.json").rename(tmp_path / "state.json")
    (release.stage / "proof.json").rename(tmp_path / "proof.json")
    release.shell.head = release.shell.main = "d" * 40
    prover = Mock()

    result = release.run(prover=prover)

    assert result.exit_code is ExitCode.BLOCKED
    assert f"Move {release.stage} aside" in result.messages[-1]
    assert len(release.shell.oras_calls) == 1
    assert not prover.called


def test_a_milestone_closed_by_hand_is_reported_for_its_notes(
    monkeypatch : MonkeyPatch,
    tmp_path    : Path
):
    """
    Asserts a rerun finishing a release whose milestone was closed by hand
    after the bump says to check its closing notes.
    """
    release = Rehearsal(tmp_path)
    with monkeypatch.context() as patched:
        patched.setattr(
            release.hub,
            "close_milestone",
            Mock(side_effect=CalledProcessError(1, "gh"))
        )
        assert release.run(options=publishes).exit_code is ExitCode.ERROR
    release.hub.milestones = [
        each for each in release.hub.milestones if each.number != 10
    ]

    result = release.run()

    assert result.exit_code is ExitCode.OK
    assert "check that it carries the approved closing notes" in result.messages[0]


@mark.parametrize(
    ("version", "entries", "owed"),
    [
        param("2.0.0", "[]", "version bump", id="main-unbumped"),
        param("2.1.0", "[]", "`releases.json` entry", id="main-bumped"),
        param(
            "2.1.0",
            '[{"tag": "2.0.0"}]',
            "milestone rollover",
            id = "main-holds-both"
        ),
        param("2.1.0", "<<<<<<<", "version bump", id="record-unreadable")
    ]
)
def test_the_owed_line_names_what_main_lacks(
    entries     : str,
    monkeypatch : MonkeyPatch,
    owed        : str,
    tmp_path    : Path,
    version     : str
):
    """
    Asserts a run stopped after publishing names the version bump, the
    `releases.json` entry, or the milestone rollover by what `main` holds.
    """
    release               = Rehearsal(tmp_path)
    release.hub.attest_ok = False
    release.hub.published = True
    pose_main(
        entries     = entries,
        monkeypatch = monkeypatch,
        release     = release,
        version     = version
    )

    assert release.run(options=ReleaseOptions(approve_notes=True)).messages[-1] == (
        f"2.0.0 is published, and its {owed} is still owed. Run `mise release` to "
        "finish it."
    )


@mark.parametrize(
    "given",
    [(), ("closing",), ("opening",), ("closing", "opening")],
    ids = ["neither", "closing", "opening", "both"]
)
@mark.parametrize("stopped", ["unattested", "unapproved", "unreadable"])
def test_the_command_that_finishes_a_release_names_the_note_files_given(
    given       : tuple[str, ...],
    monkeypatch : MonkeyPatch,
    stopped     : str,
    tmp_path    : Path
):
    """
    Asserts a run stopped after publishing, or unable to read whether it
    published, names a command carrying the `--closing` and `--opening`
    files it was given, and `--approve-notes` where its notes await
    approval.
    """
    release = Rehearsal(tmp_path)
    release.run()
    notes = {name: tmp_path / f"own {name}.md" for name in given}
    for name, path in notes.items():
        path.write_text(
            f"{(release.stage / f'{name}.md').read_text()}\nKept by hand.\n"
        )
    command = "mise release" + "".join(
        f" --{name} '{path}'" for name, path in notes.items()
    )
    failed = Mock(side_effect=CalledProcessError(1, "gh"))

    if stopped == "unattested":
        release.hub.attest_ok = False
    elif stopped == "unapproved":
        release.hub.published = True
        command               = f"{command} --approve-notes"
    else:

        def unread(tag: str, target_commit: str) -> str:
            monkeypatch.setattr(release.hub, "releases_for", failed)
            return failed()

        monkeypatch.setattr(release.hub, "publish_release", unread)

    result = release.run(
        options = ReleaseOptions(
            approve_notes = stopped != "unapproved",
            publish       = True,
            **notes
        )
    )

    assert any(
        line.endswith(
            (
                f"still owed. Run `{command}` to finish it.",
                f"still owed, and `{command}` finishes it."
            )
        )
        for line in result.messages
    ), result.messages


@mark.parametrize("again", [False, True], ids=["one-stop", "two-stops"])
def test_a_draft_edited_after_the_review_stop_is_not_published(
    again    : bool,
    tmp_path : Path
):
    """
    Asserts an edit to the draft made after a run stopped for review blocks
    the publishing run, a second stop for review between the two keeping the
    first draft, and that the run after it publishes.
    """
    release = Rehearsal(tmp_path)
    assert release.run().stage is Stage.REVIEW
    release.hub.draft_text = {"body": "Rewritten"}
    if again:
        assert release.run().stage is Stage.REVIEW

    assert release.run(options=publishes).exit_code is ExitCode.BLOCKED
    assert release.hub.publish_calls == 0
    assert release.run(options=publishes).exit_code is ExitCode.OK


def test_a_missing_file_keeps_its_traceback(monkeypatch: MonkeyPatch, tmp_path: Path):
    """
    Asserts a `FileNotFoundError` naming no command reaches the caller.
    """
    release = Rehearsal(tmp_path)

    def absent():
        raise FileNotFoundError(2, "No such file or directory", "releases.json")

    monkeypatch.setattr(release.hub, "open_milestones", absent)

    with raises(FileNotFoundError, match="releases.json"):
        release.run()


def test_a_moved_tag_is_pushed_again_on_the_next_run(tmp_path: Path):
    """
    Asserts a failed registry check before publishing makes the next run
    push the snapshot again.
    """
    release = Rehearsal(tmp_path)
    release.run(options=approved)

    moved   = Mock(manifest=Mock(return_value=b"moved"))
    blocked = release.run(options=publishes, puller=moved)

    assert blocked.exit_code is ExitCode.BLOCKED
    assert "Rerun to push the snapshot again" in blocked.messages[-1]
    assert release.run(options=publishes).exit_code is ExitCode.OK
    assert len(release.shell.oras_calls) == 2


def test_a_new_site_archive_is_replayed_again(tmp_path: Path):
    """
    Asserts a recorded proof is reused for the same `site.tar` alone.
    """
    release            = Rehearsal(tmp_path)
    replays: list[int] = []

    def replayed(checkout: Path, shell: ReleaseShell, staging: Path) -> Check:
        replays.append(1)
        return _passing_replay(checkout, shell, staging)

    def site(payload: bytes):
        def download(run_id: int, *, into: Path, name: str) -> Path:
            into.mkdir(exist_ok=True, parents=True)
            (into / "artifact.tar").write_bytes(payload)
            return into

        release.hub.download_artifact = download

    dry = ReleaseOptions(dry_run=True)
    for payload, expected in ((b"first", 1), (b"first", 1), (b"second", 2)):
        site(payload)
        release.run(options=dry, replay_runner=replayed)
        assert len(replays) == expected


@mark.parametrize("changed", ["closing.md", "opening.md", "dispositions"])
def test_a_change_after_approval_is_asked_about_again(changed: str, tmp_path: Path):
    """
    Asserts neither edited notes nor a new disposition publish on an earlier
    approval.
    """
    release = Rehearsal(tmp_path)
    release.run(options=approved)
    if changed == "dispositions":
        release.hub.open_list.append(
            MilestoneItem(milestone_number=10, node_id="I_702", number=702)
        )
    else:
        (release.stage / changed).write_text("Something nobody approved.\n")

    result = release.run(options=ReleaseOptions(defer_open=True, publish=True))

    assert result.exit_code is ExitCode.CHECKPOINT
    assert result.stage is Stage.REVIEW
    assert release.hub.publish_calls == 0


def test_a_private_release_reads_its_archive_with_credentials(
    archive  : dict[str, str],
    tmp_path : Path
):
    """
    Asserts `--allow-private` reads archived pins with credentials.
    """
    archive["1.3.0"] = "sha256:" + "3"*64
    puller           = Mock()
    puller.manifest.side_effect = Unseeded("stop")

    Rehearsal(tmp_path).run(
        options = ReleaseOptions(allow_private=True),
        puller  = puller
    )

    assert puller.manifest.call_args.kwargs["access"] is Access.AUTHENTICATED


@mark.parametrize(
    ("asking", "outcome", "published"),
    [
        param("Approve release notes", ExitCode.CHECKPOINT, False, id="review"),
        param("Publish immutable release", ExitCode.BLOCKED, False, id="publish"),
        param("Approve release notes", ExitCode.CHECKPOINT, True, id="published")
    ]
)
def test_notes_edited_while_a_prompt_waits_are_not_published(
    asking    : str,
    outcome   : ExitCode,
    published : bool,
    tmp_path  : Path
):
    """
    Asserts an answer covers only the notes the run read before asking.
    """
    release               = Rehearsal(tmp_path)
    release.hub.published = published

    def edited(question: str, *, default: bool) -> bool:

        if asking in question:
            (release.stage / "closing.md").write_text("Edited meanwhile.\n")
        return True

    assert release.run(prompt=edited).exit_code is outcome
    assert release.hub.publish_calls == 0
    assert release.hub.closed_milestones == []


@mark.parametrize("recorded", [True, False], ids=["edited", "never-approved"])
def test_a_published_release_sends_only_approved_notes(
    monkeypatch : MonkeyPatch,
    recorded    : bool,
    tmp_path    : Path
):
    """
    Asserts rollover after `PUBLISH` stops at a checkpoint on notes edited
    since their approval, or never approved, and sends them once approved.
    """
    release = Rehearsal(tmp_path)

    def refused(**_fields: object) -> str:
        raise CalledProcessError(1, "gh")

    if recorded:
        with monkeypatch.context() as patched:
            patched.setattr(release.hub, "create_pull_request", refused)
            assert release.run(options=publishes).exit_code is ExitCode.ERROR
        (release.stage / "closing.md").write_text("Something nobody approved.\n")
    else:
        release.hub.published = True

    assert release.run().exit_code is ExitCode.CHECKPOINT
    assert release.hub.closed_milestones == []
    assert release.run(options=approved).exit_code is ExitCode.OK
    assert release.hub.closed_milestones == [10]


@mark.parametrize(
    ("given", "outcome"),
    [
        param(None, ExitCode.OK, id="retry-without-next"),
        param(Version("4.0"), ExitCode.USAGE, id="retry-with-another")
    ]
)
def test_the_successor_survives_a_run_lost_before_it_was_saved(
    given    : Version | None,
    outcome  : ExitCode,
    tmp_path : Path
):
    """
    Asserts a rerun after a run lost once the successor milestone opened
    keeps that successor and refuses a different `--next`.
    """
    release = Rehearsal(tmp_path, fatal=1)
    first   = publishes.model_copy(update={"successor": Version("3.0")})
    with raises(Killed):
        release.run(options=first)

    result = release.run(options=ReleaseOptions(successor=given))

    assert result.exit_code is outcome, result.messages
    assert "3.0" in [each.title for each in release.hub.milestones]
    assert "2.1" not in [each.title for each in release.hub.milestones]
    assert "4.0" not in [each.title for each in release.hub.milestones]


def test_a_proof_whose_process_dies_after_staging_blocks_at_prove(tmp_path: Path):
    """
    Asserts a proof run again for a changed site, whose process ends without
    a result, returns its reason at `PROVE`.
    """
    release = Rehearsal(tmp_path)
    release.run()
    proof = release.stage / "proof.json"
    proof.chmod(0o644)
    proof.write_text(dumps(loads(proof.read_text()) | {"site_sha256": "0" * 64}))

    def dies(checkout: Path, **options: object):
        raise RuntimeError("The proof's process ended without a result.")

    result = release.run(prover=dies)

    assert (result.exit_code, result.stage) == (ExitCode.BLOCKED, Stage.PROVE)
    assert result.messages[-1] == "The proof's process ended without a result."


def test_a_published_release_closed_by_hand_is_not_dropped(tmp_path: Path):
    """
    Asserts a release published with its attestation unverified, whose
    milestone someone closed, is reported instead of starting the next one.
    """
    release               = Rehearsal(tmp_path)
    release.hub.attest_ok = False
    release.run(options=publishes)
    release.hub.attest_ok  = True
    release.hub.milestones = [Milestone(description=None, number=11, title="2.1")]

    result = release.run()

    assert result.exit_code is ExitCode.BLOCKED
    assert "Reopen the milestone" in result.messages[0]
    assert not ReleaseState.directory("2.1.0", root=release.cache).exists()


def test_a_published_release_rolls_over_after_main_moves(tmp_path: Path):
    """
    Asserts a release published before its state was saved is not reported
    as drifted once `main` moves.
    """
    release = Rehearsal(tmp_path)
    release.run(options=approved)
    release.hub.published = True
    release.shell.main    = "d" * 40

    assert release.run().exit_code is ExitCode.OK


@mark.parametrize(
    ("owner", "failing", "outcome"),
    [
        param("shell", "oras_copy", ExitCode.BLOCKED, id="while-staging"),
        param("hub", "publish_release", ExitCode.ERROR, id="while-publishing"),
        param(
            "hub",
            "verify_release_attestation",
            ExitCode.ERROR,
            id = "after-publishing"
        )
    ]
)
def test_a_failed_command_is_reported_with_its_status_and_output(
    failing     : str,
    outcome     : ExitCode,
    owner       : str,
    monkeypatch : MonkeyPatch,
    tmp_path    : Path
):
    """
    Asserts a command failing at any stage ends the run with a result naming
    its exit status and what it printed.
    """
    release = Rehearsal(tmp_path)

    def refused(*_values: object, **_options: object):
        """
        Fails as a command does.
        """
        raise CalledProcessError(1, "gh", stderr="HTTP 500\n")

    monkeypatch.setattr(getattr(release, owner), failing, refused)

    result = release.run(options=publishes)

    assert result.exit_code is outcome
    assert "Command 'gh' returned non-zero exit status 1.\nHTTP 500" in result.messages


def test_a_release_list_refused_after_publishing_still_reports_the_publish(
    monkeypatch : MonkeyPatch,
    tmp_path    : Path
):
    """
    Asserts a run whose release list fails once the attestation verifies has
    already reported the publish and saved the attestation as verified.
    """
    release = Rehearsal(tmp_path)
    listed  = release.hub.releases_for

    def refused(tag: str) -> list[DraftRelease]:

        if release.hub.attest_calls:
            raise CalledProcessError(1, ["gh"])
        return listed(tag)

    monkeypatch.setattr(release.hub, "releases_for", refused)

    result = release.run(options=publishes)

    assert result.exit_code is ExitCode.ERROR, result.messages
    assert (
        "published immutable release 2.0.0: "
        "https://example.invalid/releases/tag/2.0.0"
    ) in result.messages
    assert ReleaseState.read(release.stage / "state.json").verified_attestation


draft_edits = mark.parametrize(
    ("field", "value", "named"),
    [
        param("body", "Rewritten", "body", id="body"),
        param("name", "Renamed", "title", id="title"),
        param("prerelease", True, "prerelease flag", id="prerelease")
    ]
)


@draft_edits
@mark.parametrize(
    "resumed",
    [
        param(ReleaseOptions(publish=True), id="publish"),
        param(ReleaseOptions(), id="resume")
    ]
)
def test_a_draft_edited_after_the_publish_stop_is_not_published(
    field    : str,
    named    : str,
    resumed  : ReleaseOptions,
    tmp_path : Path,
    value    : object
):
    """
    Asserts an edit to the draft's title, body, or prerelease flag made
    after a run stopped at the publish step is named before anything
    publishes, and that the run after it publishes.
    """
    release = Rehearsal(tmp_path)
    assert release.run(options=approved).stage is Stage.PUBLISH
    release.hub.draft_text = {field: value}

    result = release.run(options=resumed)

    assert result.exit_code is ExitCode.BLOCKED
    assert named in result.messages[-1]
    assert release.hub.publish_calls == 0
    assert release.run(options=ReleaseOptions(publish=True)).exit_code is ExitCode.OK


def test_a_rerun_keeps_the_next_version_answered_before(tmp_path: Path):
    """
    Asserts a rerun at a terminal keeps the next version the first run was
    answered with, without asking again.
    """
    release = Rehearsal(tmp_path)
    ask     = Mock(return_value="2.1")

    release.run(ask_next=ask)

    assert release.run(ask_next=ask).state.rollover.next_milestone == "2.1"
    ask.assert_called_once()


@draft_edits
@mark.parametrize("asking", ["Approve release notes", "Publish immutable release"])
def test_a_draft_edited_while_a_prompt_waits_is_not_published(
    asking   : str,
    field    : str,
    named    : str,
    tmp_path : Path,
    value    : object
):
    """
    Asserts an edit to the draft's title, body, or prerelease flag during
    either prompt stops the publish.
    """
    release = Rehearsal(tmp_path)

    def edited(question: str, *, default: bool) -> bool:

        if asking in question:
            release.hub.draft_text = {field: value}
        return True

    result = release.run(prompt=edited)

    assert result.exit_code is ExitCode.BLOCKED
    assert named in result.messages[-1]
    assert release.hub.publish_calls == 0


def test_a_state_holding_notes_approved_loads_unapproved(tmp_path: Path):
    """
    Asserts a state saved with `notes_approved` keeps its progress and reads
    as not approved.
    """
    release = Rehearsal(tmp_path)
    release.run(options=approved)
    path  = release.stage / "state.json"
    saved = loads(path.read_bytes())
    del saved["approval"]
    path.write_text(dumps({**saved, "notes_approved": True}))

    held = ReleaseState.read(path)

    assert held is not None
    assert (held.approval, held.stage) == (None, Stage.PUBLISH)
    stopped = release.run(options=ReleaseOptions(publish=True))
    assert stopped.exit_code is ExitCode.CHECKPOINT
    assert release.hub.publish_calls == 0


@mark.parametrize(("bumped", "dry_run"), [("2.1.0", True), (None, False)])
def test_a_closed_release_is_not_marked_done(
    bumped   : str | None,
    dry_run  : bool,
    tmp_path : Path
):
    """
    Asserts neither a dry run nor a missing version bump saves `DONE`.
    """
    release                = Rehearsal(tmp_path)
    release.hub.milestones = []
    path = release.stage / "state.json"
    ReleaseState(
        head       = HEAD,
        published  = True,
        rollover   = RolloverState(bumped_version=bumped),
        stage      = Stage.ROLLOVER,
        tree       = TREE,
        updated_at = NOW,
        version    = "2.0.0"
    ).write(path)

    release.run(options=ReleaseOptions(dry_run=dry_run))

    assert ReleaseState.read(path).stage is Stage.ROLLOVER


def test_an_asset_replaced_while_the_prompt_waits_is_not_published(tmp_path: Path):
    """
    Asserts the draft is checked again after the publish prompt is answered.
    """
    release = Rehearsal(tmp_path)

    def replaced(question: str, *, default: bool) -> bool:
        release.hub.draft_assets["site.tar"] = DraftAsset(
            digest = "sha256:" + "e"*64,
            name   = "site.tar",
            size   = 1
        )
        return True

    assert release.run(options=approved, prompt=replaced).exit_code is ExitCode.BLOCKED
    assert release.hub.publish_calls == 0


def test_drift_before_publishing_says_how_to_start_over(tmp_path: Path):
    """
    Asserts the drift report names the folder to move aside, and that a
    rerun from a checkout of the new head, once it is moved, reaches the
    next checkpoint.
    """
    release = Rehearsal(tmp_path)
    release.run()
    release.shell.main = "d" * 40

    drifted = release.run()

    assert drifted.exit_code is ExitCode.DRIFTED
    assert f"Move {release.stage} aside" in drifted.messages[-1]
    release.stage.rename(tmp_path / "set-aside")
    release.shell.head = release.shell.main
    assert release.run().exit_code is ExitCode.CHECKPOINT


def test_dry_run_leaves_no_drafted_notes_behind(tmp_path: Path):
    """
    Asserts a dry run removes the descriptions it drafted and keeps one that
    was already on disk.
    """
    release = Rehearsal(tmp_path)
    release.stage.mkdir(parents=True)
    (release.stage / "opening.md").write_text("Edited by hand\n")

    release.run(options=ReleaseOptions(dry_run=True))

    assert not (release.stage / "closing.md").exists()
    assert (release.stage / "opening.md").read_text() == "Edited by hand\n"


def test_dry_run_reports_the_conflicting_manifest_a_real_run_blocks_on(tmp_path: Path):
    """
    Asserts a dry run blocks on a manifest sealed with other contents and
    sends nothing.
    """
    release = Rehearsal(tmp_path)
    release.stage.mkdir(parents=True)
    (release.stage / "manifest.json").write_text("{}")

    result = release.run(options=ReleaseOptions(dry_run=True))

    assert result.exit_code is ExitCode.BLOCKED
    assert "immutable manifest already exists" in result.messages[-1]
    assert str(release.stage) in result.messages[-1]
    assert release.shell.oras_calls == []


def test_each_prompt_shows_the_lines_it_approves(tmp_path: Path):
    """
    Asserts both prompts carry the notes' paths, the private package notice,
    and, before publishing, the assets attached.
    """
    release          = Rehearsal(tmp_path)
    asked: list[str] = []

    def prompt(question: str, *, default: bool) -> bool:
        asked.append(question)
        return True

    release.run(
        options = ReleaseOptions(allow_private=True),
        prompt  = prompt,
        puller  = Mock(
            manifest = Mock(
                return_value = release.layout.blob(
                    release.snapshot.digest
                ).read_bytes()
            )
        )
    )

    review, publish = asked
    for question in (review, publish):
        assert str(release.stage / "closing.md") in question
        assert "change its visibility to Public" in question
    assert "attached" in publish


@mark.parametrize("published", [False, True], ids=["publishing", "resumed"])
@mark.parametrize(
    ("given", "recorded"),
    [
        param("2026-12-21T08:30:15Z", "2026-12-21T08:30:15Z", id="github"),
        param(None, "2026-12-20T12:00:00Z", id="local-clock")
    ]
)
def test_the_release_record_takes_the_instant_github_gives(
    given     : str | None,
    published : bool,
    recorded  : str,
    tmp_path  : Path
):
    """
    Asserts a run publishing the release, like one resuming past it, records
    the instant GitHub says it was published, and reads the local clock only
    where GitHub gives none.
    """
    release                = Rehearsal(tmp_path)
    release.hub.draft_text = {"published_at": given}
    release.hub.published  = published

    result = release.run(options=publishes)

    assert result.exit_code is ExitCode.OK, result.messages
    entries = loads((release.checkout / RELEASES_JSON).read_text(encoding="utf-8"))
    assert [entry["published"] for entry in entries] == [recorded]


def test_full_resumable_workflow_checkpoints_and_yes_never_publishes(tmp_path: Path):
    """
    Asserts a run stops at `REVIEW`, then with `--yes` at `PUBLISH` without
    publishing, and that `--publish` reaches `DONE` with the attestation
    verified, the draft's media staged, the bump pull request opened, and
    the recorded bytes counting the snapshot.
    """
    checkout, layout, snapshot, packs_dir, records = _setup_env(tmp_path)
    hub        = WorkflowHub()
    talk_bytes = b"webm-talk-stream"
    talk_tmp   = tmp_path / "talk-ref.webm"
    talk_tmp.write_bytes(talk_bytes)
    hub.draft_payloads["talk-2.0.webm"] = talk_bytes
    hub.draft_assets["talk-2.0.webm"]   = DraftAsset(
        digest = f"sha256:{Fingerprint.digest(talk_tmp)}",
        name   = "talk-2.0.webm",
        size   = len(talk_bytes)
    )
    shell      = WorkflowShell(checkout)
    cache_root = tmp_path / "release-cache"

    # Dry-run exits 75 (WAITING) without mutating GitHub or GHCR.
    dry = ReleaseWorkflow(
        cache_root     = cache_root,
        checkout       = checkout,
        hub            = hub,
        journal_path   = tmp_path / "journal.json",
        layout         = layout,
        now_factory    = lambda: NOW,
        options        = ReleaseOptions(dry_run=True),
        packed_records = records,
        packs_dir      = packs_dir,
        prover         = _passing_prover,
        puller         = StubPuller(layout, snapshot),
        replay_runner  = _passing_replay,
        shell          = shell,
        snapshot       = snapshot
    ).run()
    assert dry.exit_code is ExitCode.WAITING
    assert shell.oras_calls == []
    assert hub.publish_calls == 0
    sealed_path = ReleaseState.directory("2.0.0", root=cache_root) / "manifest.json"
    assert not sealed_path.exists()
    assert not (sealed_path.parent / "staging" / "manifest.json").exists()

    # A manifest sealed with other contents blocks the run without a traceback.
    sealed_path.write_text("{}")
    refused = ReleaseWorkflow(
        cache_root     = cache_root,
        checkout       = checkout,
        hub            = hub,
        journal_path   = tmp_path / "journal.json",
        layout         = layout,
        now_factory    = lambda: NOW,
        options        = ReleaseOptions(),
        packed_records = records,
        packs_dir      = packs_dir,
        prover         = _passing_prover,
        puller         = StubPuller(layout, snapshot),
        replay_runner  = _passing_replay,
        shell          = shell,
        snapshot       = snapshot
    ).run()
    assert refused.exit_code is ExitCode.BLOCKED
    assert "immutable manifest already exists" in refused.messages[-1]
    sealed_path.rename(tmp_path / "refused-manifest.json")
    shell.oras_calls.clear()

    # First real run pauses at REVIEW checkpoint (exit 11).
    review = ReleaseWorkflow(
        cache_root     = cache_root,
        checkout       = checkout,
        hub            = hub,
        journal_path   = tmp_path / "journal.json",
        layout         = layout,
        now_factory    = lambda: NOW,
        options        = ReleaseOptions(),
        packed_records = records,
        packs_dir      = packs_dir,
        prover         = _passing_prover,
        puller         = StubPuller(layout, snapshot),
        replay_runner  = _passing_replay,
        shell          = shell,
        snapshot       = snapshot
    ).run()
    assert review.exit_code is ExitCode.CHECKPOINT
    assert review.stage is Stage.REVIEW
    assert len(shell.oras_calls) == 1
    sealed = ReleaseManifest.read(sealed_path)
    assert sealed is not None and "talk-2.0.webm" in sealed.asset_names

    # Running with --yes (without --publish) approves notes & attaches,
    # then MUST stop at PUBLISH checkpoint (exit 11)!
    yes_only = ReleaseWorkflow(
        cache_root     = cache_root,
        checkout       = checkout,
        hub            = hub,
        journal_path   = tmp_path / "journal.json",
        layout         = layout,
        now_factory    = lambda: NOW,
        options        = ReleaseOptions(yes=True),
        packed_records = records,
        packs_dir      = packs_dir,
        prover         = _passing_prover,
        puller         = StubPuller(layout, snapshot),
        replay_runner  = _passing_replay,
        shell          = shell,
        snapshot       = snapshot
    ).run()
    assert yes_only.exit_code is ExitCode.CHECKPOINT
    assert yes_only.stage is Stage.PUBLISH
    assert hub.publish_calls == 0
    assert {"NOTICE.md", "site.tar", "talk-2.0.webm"} <= set(
        hub.draft_assets
    )

    # Passing --publish crosses PUBLISH, verifies Sigstore, rolls over -> DONE (0).
    done = ReleaseWorkflow(
        cache_root     = cache_root,
        checkout       = checkout,
        hub            = hub,
        journal_path   = tmp_path / "journal.json",
        layout         = layout,
        now_factory    = lambda: NOW,
        options        = ReleaseOptions(approve_notes=True, publish=True),
        packed_records = records,
        packs_dir      = packs_dir,
        prover         = _passing_prover,
        puller         = StubPuller(layout, snapshot),
        replay_runner  = _passing_replay,
        shell          = shell,
        snapshot       = snapshot
    ).run()
    assert done.exit_code is ExitCode.OK
    assert done.stage is Stage.DONE
    assert done.state is not None
    assert done.state.published is True
    assert done.state.verified_attestation is True
    assert done.state.rollover.bumped_version == "2.1.0"
    assert done.state.rollover.bumped_pr_url is not None
    assert done.state.rollover.milestone_closed is True
    assert hub.publish_calls == 1
    assert hub.closed_milestones == [10]
    assert hub.prs == [("main", "802/version-bump")]

    # releases.json records anchor asset sizes + snapshot.compressed_bytes.
    rel_entries    = loads((checkout / RELEASES_JSON).read_text(encoding="utf-8"))
    expected_bytes = (
        sum(asset.size for asset in sealed.assets if asset.name != "NOTICE.md")
        + snapshot.compressed_bytes
    )
    assert rel_entries[0]["bytes"] == expected_bytes


def test_next_can_change_until_rollover(tmp_path: Path):
    """
    Asserts a release published but not yet rolled over takes a different
    `--next`, and rolls over to it.
    """
    release               = Rehearsal(tmp_path)
    release.hub.published = True
    assert release.run().exit_code is ExitCode.CHECKPOINT
    again = approved.model_copy(update={"successor": Version("3.0")})

    assert release.run(options=again).exit_code is ExitCode.OK
    assert [each.title for each in release.hub.milestones] == ["3.0"]


@mark.parametrize(
    ("drafts", "recorded"),
    [
        param((False,), "2026-12-21T08:30:15Z", id="listed-after-attestation"),
        param((True, False), "2026-12-21T08:30:15Z", id="listed-behind-a-draft"),
        param((True,), "2026-12-20T12:00:00Z", id="still-a-draft"),
        param((), "2026-12-20T12:00:00Z", id="unlisted")
    ]
)
def test_a_rerun_counts_every_asset_while_github_lists_the_draft(
    drafts      : tuple[bool, ...],
    monkeypatch : MonkeyPatch,
    recorded    : str,
    tmp_path    : Path
):
    """
    Asserts a rerun past the publish records every asset's size while GitHub
    lists only the draft or nothing, and GitHub's publish instant where
    the release is listed, alone or behind a draft, once the attestation
    verifies.
    """
    release                = Rehearsal(tmp_path)
    release.hub.draft_text = {"published_at": "2026-12-21T08:30:15Z"}
    release.hub.attest_ok  = False
    lost = release.run(options=publishes)
    assert lost.exit_code is ExitCode.ERROR, lost.messages

    release.hub.attest_ok = True
    checked               = release.hub.attest_calls
    listed                = release.hub.releases_for

    def lagging(tag: str) -> list[DraftRelease]:

        return [
            current.model_copy(update={"draft": True, "published_at": None})
            if draft or release.hub.attest_calls == checked
            else current
            for current in listed(tag)
            for draft in drafts
        ]

    monkeypatch.setattr(release.hub, "releases_for", lagging)

    result = release.run(options=publishes)

    assert result.exit_code is ExitCode.OK, result.messages
    entries = loads((release.checkout / RELEASES_JSON).read_text(encoding="utf-8"))
    assert [(entry["bytes"], entry["published"]) for entry in entries] == [
        (
            milestones.release_bytes(
                tuple(release.hub.draft_assets.values()),
                release.snapshot
            ),
            recorded
        )
    ]


@mark.parametrize(
    "head",
    [
        param(None, id="unsealed"),
        param("d" * 40, id="sealed-for-another-commit")
    ]
)
def test_a_rerun_with_no_assets_to_count_waits_for_github(
    head        : str | None,
    monkeypatch : MonkeyPatch,
    tmp_path    : Path
):
    """
    Asserts a rerun past the publish rolls nothing over while GitHub lists
    no release and no manifest is sealed for the published commit.
    """
    release               = Rehearsal(tmp_path)
    release.hub.attest_ok = False
    release.run(options=publishes)
    release.hub.attest_ok = True
    monkeypatch.setattr(release.hub, "releases_for", Mock(return_value=[]))

    path   = release.stage / "manifest.json"
    sealed = ReleaseManifest.read(path)
    path.rename(tmp_path / "manifest.json")
    if head:
        path.write_text(sealed.model_copy(update={"head": head}).model_dump_json())

    result = release.run(options=publishes)

    assert result.exit_code is ExitCode.WAITING, result.messages
    assert "Rerun once GitHub lists it" in result.messages[-1]
    assert (release.hub.closed_milestones, release.hub.prs) == ([], [])


@mark.parametrize(
    "refusal",
    [
        param(CalledProcessError(1, ["oras"]), id="failed-command"),
        param(Unseeded("ghcr anonymous pull denied"), id="unseeded")
    ]
)
def test_a_refused_snapshot_push_blocks_at_stage(
    monkeypatch : MonkeyPatch,
    refusal     : Exception,
    tmp_path    : Path
):
    """
    Asserts a snapshot push that fails as a command, or as `Unseeded`,
    blocks the run at `STAGE`.
    """
    release = Rehearsal(tmp_path)
    monkeypatch.setattr(release.shell, "oras_copy", Mock(side_effect=refusal))

    result = release.run()

    assert (result.exit_code, result.stage) == (ExitCode.BLOCKED, Stage.STAGE)


def test_refused_notes_are_not_sent_after_publishing(tmp_path: Path):
    """
    Asserts an emptied closing description blocks the rollover of a
    published release, leaving its milestone open.
    """
    release               = Rehearsal(tmp_path)
    release.hub.published = True
    release.run()
    (release.stage / "closing.md").write_text("")

    assert release.run(options=approved).exit_code is ExitCode.BLOCKED
    assert release.hub.closed_milestones == []


def test_retry_without_next_keeps_the_successor_already_opened(
    monkeypatch : MonkeyPatch,
    tmp_path    : Path
):
    """
    Asserts a rerun that omits `--next` bumps to the successor the first
    run opened.
    """
    release = Rehearsal(tmp_path)

    def refused(**_fields: object) -> str:
        raise CalledProcessError(1, "gh")

    with monkeypatch.context() as patched:
        patched.setattr(release.hub, "create_pull_request", refused)
        stopped = release.run(
            options = ReleaseOptions(
                approve_notes = True,
                publish       = True,
                successor     = Version("3.0")
            )
        )
        assert stopped.exit_code is ExitCode.ERROR

    assert release.run().state.rollover.bumped_version == "3.0.0"
    assert release.hub.prs == [("main", "803/version-bump")]


def test_the_contributing_guide_documents_the_private_flag():
    """
    Asserts the guide's release steps name `--allow-private`.
    """
    guide = Path(__file__).parents[4] / ".github" / "CONTRIBUTING.md"

    assert "--allow-private" in guide.read_text(encoding="utf-8")


def test_workflow_exit_codes_for_usage_blocked_drifted_waiting_and_error(
    tmp_path: Path
):
    """
    Asserts deterministic exit codes `2` (usage), `10` (blocked), `12`
    (drifted head), `75` (`--no-wait`), `1` (Sigstore attestation failure
    with immediate `published=True` persistence and resume verification),
    post-publish rollover resume, and live `packed_records` preflight.
    """
    checkout, layout, snapshot, packs_dir, records = _setup_env(tmp_path)
    hub        = WorkflowHub()
    shell      = WorkflowShell(checkout)
    cache_root = tmp_path / "release-cache"

    # ExitCode.USAGE (2) for non-increasing --next
    bad_next = ReleaseWorkflow(
        cache_root = cache_root,
        checkout   = checkout,
        hub        = hub,
        options    = ReleaseOptions(successor=Version("1.0")),
        shell      = shell
    ).run()
    assert bad_next.exit_code is ExitCode.USAGE

    # ExitCode.BLOCKED (10) when no open milestones
    empty_hub            = WorkflowHub()
    empty_hub.milestones = []
    no_ms                = ReleaseWorkflow(
        cache_root = cache_root,
        checkout   = checkout,
        hub        = empty_hub,
        options    = ReleaseOptions(),
        shell      = shell
    ).run()
    assert no_ms.exit_code is ExitCode.BLOCKED

    # Live packed_records runs when packed_records=None and blocks mismatched data/
    live_data_blocked = ReleaseWorkflow(
        cache_root   = tmp_path / "live-records-cache",
        checkout     = checkout,
        hub          = WorkflowHub(),
        journal_path = tmp_path / "journal.json",
        layout       = layout,
        options      = ReleaseOptions(),
        packs_dir    = tmp_path / "empty-packs",
        shell        = shell,
        snapshot     = snapshot
    ).run()
    assert live_data_blocked.exit_code is ExitCode.BLOCKED
    assert any("data/ differs" in m for m in live_data_blocked.messages)

    # ExitCode.WAITING (75) under --no-wait when CI is in progress
    wait_hub           = WorkflowHub()
    wait_hub.ci_status = ("in_progress", None)
    waiting            = ReleaseWorkflow(
        cache_root     = cache_root,
        checkout       = checkout,
        hub            = wait_hub,
        journal_path   = tmp_path / "journal.json",
        layout         = layout,
        options        = ReleaseOptions(no_wait=True),
        packed_records = records,
        packs_dir      = packs_dir,
        shell          = shell,
        snapshot       = snapshot
    ).run()
    assert waiting.exit_code is ExitCode.WAITING

    # ExitCode.DRIFTED (12) when origin/main moved away from pinned state.head
    ReleaseState(
        head       = "1" * 40,
        stage      = Stage.REVIEW,
        tree       = TREE,
        updated_at = NOW,
        version    = "2.0.0"
    ).write(ReleaseState.directory("2.0.0", root=cache_root) / "state.json")
    drifted = ReleaseWorkflow(
        cache_root = cache_root,
        checkout   = checkout,
        hub        = hub,
        options    = ReleaseOptions(),
        shell      = shell
    ).run()
    assert drifted.exit_code is ExitCode.DRIFTED

    # ExitCode.ERROR (1) when Sigstore attestation verification fails: persists
    # published=True and verified_attestation=False, then re-verifies on resume.
    err_cache = tmp_path / "err-cache"
    err_hub   = WorkflowHub(attest_ok=False)
    err_res   = ReleaseWorkflow(
        cache_root     = err_cache,
        checkout       = checkout,
        hub            = err_hub,
        journal_path   = tmp_path / "journal.json",
        layout         = layout,
        now_factory    = lambda: NOW,
        options        = ReleaseOptions(approve_notes=True, publish=True),
        packed_records = records,
        packs_dir      = packs_dir,
        prover         = _passing_prover,
        puller         = StubPuller(layout, snapshot),
        replay_runner  = _passing_replay,
        shell          = WorkflowShell(checkout),
        snapshot       = snapshot
    ).run()
    assert err_res.exit_code is ExitCode.ERROR
    persisted = ReleaseState.read(
        ReleaseState.directory("2.0.0", root=err_cache) / "state.json"
    )
    assert persisted is not None
    assert persisted.published is True and persisted.verified_attestation is False

    # Resuming while attestation still fails re-runs verification and exits ERROR.
    retry_fail = ReleaseWorkflow(
        cache_root     = err_cache,
        checkout       = checkout,
        hub            = err_hub,
        journal_path   = tmp_path / "journal.json",
        layout         = layout,
        now_factory    = lambda: NOW,
        options        = ReleaseOptions(),
        packed_records = records,
        packs_dir      = packs_dir,
        shell          = WorkflowShell(checkout),
        snapshot       = snapshot
    ).run()
    assert retry_fail.exit_code is ExitCode.ERROR
    assert err_hub.attest_calls == 2
    assert [result.messages[-2:] for result in (err_res, retry_fail)] == [
        (
            "2.0.0 is published. Rerun to verify it again and finish the rollover.",
            "2.0.0 is published, and its version bump is still owed. Run "
            "`mise release` to finish it."
        )
    ] * 2

    # Once attestation succeeds on resume, finishes ROLLOVER -> DONE cleanly!
    err_hub.attest_ok = True
    retry_ok          = ReleaseWorkflow(
        cache_root     = err_cache,
        checkout       = checkout,
        hub            = err_hub,
        journal_path   = tmp_path / "journal.json",
        layout         = layout,
        now_factory    = lambda: NOW,
        options        = ReleaseOptions(),
        packed_records = records,
        packs_dir      = packs_dir,
        shell          = WorkflowShell(checkout),
        snapshot       = snapshot
    ).run()
    assert retry_ok.exit_code is ExitCode.OK
    assert retry_ok.stage is Stage.DONE
    assert retry_ok.state is not None and retry_ok.state.verified_attestation is True

    # Reset pyproject.toml and test resuming an already-published release directly.
    (checkout / "pyproject.toml").write_text('[project]\nversion = "2.0.0"\n')
    pub_hub = WorkflowHub(published=True)
    pub_hub.draft_assets["site.tar"] = DraftAsset(name="site.tar", size=50)
    pub_res = ReleaseWorkflow(
        cache_root     = tmp_path / "pub-cache",
        checkout       = checkout,
        hub            = pub_hub,
        journal_path   = tmp_path / "journal.json",
        layout         = layout,
        now_factory    = lambda: NOW,
        options        = ReleaseOptions(approve_notes=True),
        packed_records = records,
        packs_dir      = packs_dir,
        shell          = WorkflowShell(checkout),
        snapshot       = snapshot
    ).run()
    assert pub_res.exit_code is ExitCode.OK
    assert pub_res.stage is Stage.DONE
    pub_entries = loads((checkout / RELEASES_JSON).read_text(encoding="utf-8"))
    assert pub_entries[0]["bytes"] == 50 + snapshot.compressed_bytes


@mark.parametrize(
    ("manifest_status", "token_status", "expected"),
    [
        param(404, 200, "missing from the registry", id="missing"),
        param(200, 403, "could not check", id="token-refused"),
        param(418, 200, "could not check", id="other-status")
    ]
)
@mark.parametrize("dry_run", [True, False])
def test_an_archived_release_the_registry_lacks_blocks_the_release(
    archive         : dict[str, str],
    dry_run         : bool,
    expected        : str,
    manifest_status : int,
    token_status    : int,
    tmp_path        : Path
):
    """
    Asserts an archived pin the registry does not hold, or could not be
    asked about, blocks a dry run and a real run before anything is pushed.
    """
    release          = Rehearsal(tmp_path)
    archive["1.3.0"] = "sha256:" + "3"*64

    def get(url: str, **_options: object) -> Response:
        response             = Response()
        response.url         = url
        response.status_code = (
            token_status if url.endswith("/token") else manifest_status
        )
        response.raw = BytesIO(b'{"token":"anonymous"}')
        return response

    session     = Mock()
    session.get = get

    result = release.run(
        options = ReleaseOptions(dry_run=dry_run),
        puller  = OciPuller(release.layout, session=session)
    )

    assert result.exit_code is ExitCode.BLOCKED
    assert result.stage is Stage.PREFLIGHT
    said = [line for line in result.messages if "1.3.0" in line]
    assert len(said) == 1 and expected in said[0]
    assert ("missing from" in said[0]) is (manifest_status == 404)
    assert ("--allow-private" in said[0]) is (manifest_status != 404)
    assert release.shell.oras_calls == []


def test_workflow_interactive_prompts_drift_and_failure_branches(tmp_path: Path):
    """
    Asserts the exit code of interactive `REVIEW` and `PUBLISH` prompts
    under `--defer-open` and `--drop-asset`, a dry run on a published
    release, and a waiting stage, and the exit code and stage of a refused
    upload, a failed proof, refused notes, and drift before `ATTACH` and
    `PUBLISH`.
    """
    checkout, layout, snapshot, packs_dir, records = _setup_env(tmp_path)

    # Interactive prompts approve both REVIEW and PUBLISH -> DONE (0)
    answers: list[str] = []

    def interactive_yes(question: str, *, default: bool) -> bool:
        answers.append(question)
        return True

    hub = WorkflowHub()
    hub.draft_assets["stale.bin"] = DraftAsset(name="stale.bin", size=5)
    res = ReleaseWorkflow(
        cache_root     = tmp_path / "interactive-cache",
        checkout       = checkout,
        hub            = hub,
        journal_path   = tmp_path / "journal.json",
        layout         = layout,
        now_factory    = lambda: NOW,
        options        = ReleaseOptions(defer_open=True, drop_assets=("stale.bin",)),
        packed_records = records,
        packs_dir      = packs_dir,
        prompt         = interactive_yes,
        prover         = _passing_prover,
        puller         = StubPuller(layout, snapshot),
        replay_runner  = _passing_replay,
        shell          = WorkflowShell(checkout),
        snapshot       = snapshot
    ).run()
    assert res.exit_code is ExitCode.OK
    assert len(answers) == 2

    # Reset pyproject.toml back to 2.0.0 after rollover bumped it to 2.1.0.
    (checkout / "pyproject.toml").write_text('[project]\nversion = "2.0.0"\n')

    # Dry-run on already-published release exits WAITING (75)
    pub_dry = ReleaseWorkflow(
        cache_root     = tmp_path / "pub-dry",
        checkout       = checkout,
        hub            = WorkflowHub(published=True),
        journal_path   = tmp_path / "journal.json",
        layout         = layout,
        options        = ReleaseOptions(dry_run=True),
        packed_records = records,
        packs_dir      = packs_dir,
        shell          = WorkflowShell(checkout),
        snapshot       = snapshot
    ).run()
    assert pub_dry.exit_code is ExitCode.WAITING

    # Stage waiting (Pages build still running under --no-wait) -> WAITING (75)
    stage_wait_hub            = WorkflowHub()
    stage_wait_hub.pages_jobs = [JobInfo(id=1, name="🪸 Build", status="in_progress")]
    stage_wait                = ReleaseWorkflow(
        cache_root     = tmp_path / "stage-wait",
        checkout       = checkout,
        hub            = stage_wait_hub,
        journal_path   = tmp_path / "journal.json",
        layout         = layout,
        options        = ReleaseOptions(no_wait=True),
        packed_records = records,
        packs_dir      = packs_dir,
        shell          = WorkflowShell(checkout),
        snapshot       = snapshot
    ).run()
    assert stage_wait.exit_code is ExitCode.WAITING

    # Refused upload -> BLOCKED (10) at ATTACH
    class LateRogueHub(WorkflowHub):

        def upload_asset(self, tag: str, *, path: Path):
            raise AttachmentError("draft upload refused")

    attach_fail = ReleaseWorkflow(
        cache_root     = tmp_path / "attach-fail",
        checkout       = checkout,
        hub            = LateRogueHub(),
        journal_path   = tmp_path / "journal.json",
        layout         = layout,
        now_factory    = lambda: NOW,
        options        = ReleaseOptions(approve_notes=True),
        packed_records = records,
        packs_dir      = packs_dir,
        prover         = _passing_prover,
        puller         = StubPuller(layout, snapshot),
        replay_runner  = _passing_replay,
        shell          = WorkflowShell(checkout),
        snapshot       = snapshot
    ).run()
    assert attach_fail.exit_code is ExitCode.BLOCKED
    assert attach_fail.stage is Stage.ATTACH

    # Proof failure -> BLOCKED (10) at PROVE
    bad_prove = ReleaseWorkflow(
        cache_root     = tmp_path / "bad-prove",
        checkout       = checkout,
        hub            = WorkflowHub(),
        journal_path   = tmp_path / "journal.json",
        layout         = layout,
        now_factory    = lambda: NOW,
        options        = ReleaseOptions(),
        packed_records = records,
        packs_dir      = packs_dir,
        prover         = lambda co, *, checked_keys, shell: (
            [Check(command="compare", lines=["drift"], passed=False)],
            [],
            []
        ),
        puller        = StubPuller(layout, snapshot),
        replay_runner = _passing_replay,
        shell         = WorkflowShell(checkout),
        snapshot      = snapshot
    ).run()
    assert bad_prove.exit_code is ExitCode.BLOCKED and bad_prove.stage is Stage.PROVE
    assert "compare failed:\ndrift" in bad_prove.messages

    # Refused notes (empty closing file) -> BLOCKED (10) at REVIEW
    empty_closing = tmp_path / "empty-closing.md"
    empty_closing.write_text("", encoding="utf-8")
    bad_notes = ReleaseWorkflow(
        cache_root     = tmp_path / "bad-notes",
        checkout       = checkout,
        hub            = WorkflowHub(),
        journal_path   = tmp_path / "journal.json",
        layout         = layout,
        now_factory    = lambda: NOW,
        options        = ReleaseOptions(approve_notes=True, closing=empty_closing),
        packed_records = records,
        packs_dir      = packs_dir,
        prover         = _passing_prover,
        puller         = StubPuller(layout, snapshot),
        replay_runner  = _passing_replay,
        shell          = WorkflowShell(checkout),
        snapshot       = snapshot
    ).run()
    assert bad_notes.exit_code is ExitCode.BLOCKED and bad_notes.stage is Stage.REVIEW

    # Head drift right before ATTACH -> DRIFTED (12)
    class DriftingShell(WorkflowShell):

        def __init__(self, checkout: Path):
            super().__init__(checkout)
            self.main_reads = 0

        def git(self, *arguments: str, cwd: Path | None = None) -> str:

            if arguments[:2] == ("rev-parse", "origin/main"):
                self.main_reads += 1
                return HEAD if self.main_reads == 1 else "d" * 40
            return super().git(*arguments, cwd=cwd)

    drifted_attach = ReleaseWorkflow(
        cache_root     = tmp_path / "drift-attach",
        checkout       = checkout,
        hub            = WorkflowHub(),
        journal_path   = tmp_path / "journal.json",
        layout         = layout,
        now_factory    = lambda: NOW,
        options        = ReleaseOptions(approve_notes=True, publish=True),
        packed_records = records,
        packs_dir      = packs_dir,
        prover         = _passing_prover,
        puller         = StubPuller(layout, snapshot),
        replay_runner  = _passing_replay,
        shell          = DriftingShell(checkout),
        snapshot       = snapshot
    ).run()
    assert drifted_attach.exit_code is ExitCode.DRIFTED
    assert drifted_attach.stage is Stage.ATTACH

    # Head drift right before PUBLISH -> DRIFTED (12)
    class PublishDriftShell(WorkflowShell):

        def __init__(self, checkout: Path):
            super().__init__(checkout)
            self.main_reads = 0

        def git(self, *arguments: str, cwd: Path | None = None) -> str:

            if arguments[:2] == ("rev-parse", "origin/main"):
                self.main_reads += 1
                return HEAD if self.main_reads <= 2 else "e" * 40
            return super().git(*arguments, cwd=cwd)

    drifted_publish = ReleaseWorkflow(
        cache_root     = tmp_path / "drift-publish",
        checkout       = checkout,
        hub            = WorkflowHub(),
        journal_path   = tmp_path / "journal.json",
        layout         = layout,
        now_factory    = lambda: NOW,
        options        = ReleaseOptions(approve_notes=True, publish=True),
        packed_records = records,
        packs_dir      = packs_dir,
        prover         = _passing_prover,
        puller         = StubPuller(layout, snapshot),
        replay_runner  = _passing_replay,
        shell          = PublishDriftShell(checkout),
        snapshot       = snapshot
    ).run()
    assert drifted_publish.exit_code is ExitCode.DRIFTED
    assert drifted_publish.stage is Stage.PUBLISH


def pose_main(
    monkeypatch : MonkeyPatch,
    release     : Rehearsal,
    *,
    entries     : str,
    version     : str
):
    """
    Answers each read of `origin/main` with a tree declaring `version` whose
    `releases.json` holds `entries`.
    """
    git = release.shell.git

    def shown(*arguments: str, cwd: Path | None = None) -> str:

        match arguments:
            case ("show", "origin/main:pyproject.toml"):
                return f'[project]\nversion = "{version}"\n'
            case ("show", ref) if ref == f"origin/main:{RELEASES_JSON}": return entries
            case _: return git(*arguments, cwd=cwd)

    monkeypatch.setattr(release.shell, "git", shown)


@mark.parametrize(
    ("tag", "main", "found", "dry_run"),
    [
        param("9" * 40, HEAD, f"on {'9' * 40}", False, id="another-commit"),
        param("", HEAD, "missing from origin", False, id="no-tag"),
        param(HEAD, "d" * 40, f"on {HEAD}", False, id="state-gone-and-main-moved"),
        param("9" * 40, HEAD, f"on {'9' * 40}", True, id="dry-run-saves-no-state")
    ]
)
def test_a_published_tag_off_the_pinned_commit_stops_the_rollover(
    dry_run  : bool,
    found    : str,
    main     : str,
    tag      : str,
    tmp_path : Path
):
    """
    Asserts a published release whose tag does not name the commit the run
    is pinned to closes no milestone, opens no pull request, and names the
    checkout to rerun from, adding where a tag names a commit and the run
    has saved its state how to go on without that checkout, and the bump
    still owed.
    """
    release               = Rehearsal(tmp_path)
    release.hub.published = True
    release.shell.main    = main
    release.shell.tag     = tag

    result = release.run(
        options = ReleaseOptions(approve_notes=True, dry_run=dry_run)
    )

    assert (result.exit_code, result.stage) == (ExitCode.BLOCKED, Stage.PUBLISH)
    refusal = (
        f"2.0.0 is published and its tag is {found}, while this run is pinned to "
        f"{main}. Nothing was rolled over. Rerun from the checkout that published "
        "2.0.0, whose .cache/release/2.0.0/state.json pins the commit it published."
    )
    recovery = (
        f"Where no checkout still holds that file, confirm that {tag} is the "
        f"commit released, set `head` in {release.stage / 'state.json'} to it, "
        "then rerun."
    )
    owed = (
        "2.0.0 is published, and its version bump is still owed. Run "
        "`mise release` to finish it."
    )
    lines = (refusal,) if dry_run else (refusal, *([recovery] if tag else []), owed)
    assert result.messages[-len(lines):] == lines
    assert (release.hub.closed_milestones, release.hub.prs) == ([], [])
