"""
Tests `tidemark.tooling.release.verify`, covering `CoveredTree` diffing,
tree-keyed `ProofRecord` caching, single `ComparedTables.overridden`
evaluation in `prove_in_process`, manifest/staging verification, and
`tidemark replay --from <staging> --check` parity.
"""

from collections.abc      import Callable, Mapping, Sequence
from common.release_stubs import StubShell, make_snapshot
from common.workers       import killed, proved
from contextlib           import nullcontext
from datetime             import UTC, datetime
from io                import StringIO
from json              import loads
from multiprocessing   import popen_fork
from os                import WNOHANG, getpid
from pathlib           import Path
from polars            import DataFrame, col, concat, lit
from pytest            import CaptureFixture, MonkeyPatch, mark, param, raises
from pytest_subprocess import FakeProcess
from rich.console      import Console
from shlex             import join
from subprocess        import CompletedProcess
from typing            import Any, Self
from unittest.mock     import MagicMock

from tidemark.analysis.matchup          import comparison
from tidemark.analysis.matchup.findings import Findings
from tidemark.analysis.network          import fitted as network
from tidemark.analysis.pipeline.graph   import Graph
from tidemark.analysis.temperature      import fitted as temperature
from tidemark.analysis.tides            import fitted as tides
from tidemark.site.citations.licenses   import Licensing
from tidemark.site.identity.terminal    import Screen
from tidemark.sources.storage           import atomic
from tidemark.sources.storage.oci       import OciLayout, SnapshotManifest
from tidemark.sources.storage.store     import Fingerprint, Store
from tidemark.sources.storage.tables    import Tables
from tidemark.sources.swot              import schedule
from tidemark.sources.swot.origins      import Origins
from tidemark.sources.swot.samples      import Samples
from tidemark.tooling.cli.replay        import replay
from tidemark.tooling.release           import verify
from tidemark.tooling.release.hub       import ReleaseShell
from tidemark.tooling.release.state     import AssetEntry, ReleaseManifest
from tidemark.tooling.release.verify    import (
    CoveredTree, ProofRecord, StagedParts, prove, prove_apart,
    prove_in_process, run_staged_replay, verify_staging_manifest
)
from tidemark.tooling.repo              import observer
from tidemark.tooling.repo.clones       import Clone
from tidemark.tooling.repo.replays      import Check, Checked, Replay, ReplayScope
from tidemark.tooling.repo.verification import Verification

pytestmark = mark.reads()
NOW        = datetime(2026, 12, 20, 12, 0, tzinfo=UTC)
HEAD       = "a" * 40
TREE       = "b" * 40


class ReplayShell(StubShell):
    """
    Injected shell recording commands and returning configured exit
    statuses.
    """

    def __init__(self, *, returncode: int = 0, stdout: str = "ok\n"):
        self.calls : list[tuple[str, ...]] = []
        self.pids  : set[int]              = set()
        self.returncode = returncode
        self.stdout     = stdout

    def run(
        self,
        argv  : Sequence[str],
        *,
        check : bool        = False,
        cwd   : Path | None = None,
        env   : Mapping[str, str] | None = None
    ) -> CompletedProcess[str]:
        self.calls.append(tuple(argv))
        self.pids.add(getpid())
        return CompletedProcess(list(argv), self.returncode, self.stdout, "")


class Unchanged:
    """
    Stands in for a record of tables a rebuild leaves as they shipped.
    """

    model_fields = {"a": None}

    def __init__(self, **kwargs: object):
        pass

    @classmethod
    def computed(
        cls,
        graph     : Any,
        recorded  : Any  = None,
        *,
        overrides : Any  = None,
        update    : bool = True
    ) -> Self:
        return cls()

    def drift(self, live: Any) -> list[str]:
        return []

    @classmethod
    def schemas(cls) -> dict[str, type]:
        return {}

    @classmethod
    def shipped(cls) -> Self:
        assert Store.repository() in atomic.HELD.directories
        return cls()


def _build_staged_fixture(
    tmp_path: Path
) -> tuple[Path, OciLayout, SnapshotManifest, ReleaseManifest, Path]:
    checkout = tmp_path / "repo"
    (checkout / ".mise").mkdir(parents=True)
    (checkout / "docs").mkdir(parents=True)
    (checkout / ".mise/mise.lock").write_text("mise-lock\n")
    (checkout / "docs/bun.lock").write_text("bun-lock\n")
    (checkout / "uv.lock").write_text("uv-lock\n")

    layout, snapshot = make_snapshot(tmp_path)

    staging = tmp_path / "staging"
    staging.mkdir()
    (staging / "site.tar").write_bytes(b"site-archive")
    (staging / "NOTICE.md").write_bytes(b"NOTICE text")
    (staging / "talk-2.0.webm").write_bytes(b"webm-video")

    assets = tuple(
        AssetEntry(
            name   = name,
            role   = role,
            sha256 = Fingerprint.digest(staging / name),
            size   = (staging / name).stat().st_size
        )
        for name, role in (
            ("NOTICE.md", "notice"),
            ("site.tar", "site"),
            ("talk-2.0.webm", "media")
        )
    )
    manifest = ReleaseManifest(
        assets             = assets,
        created_at         = NOW,
        head               = HEAD,
        snapshot_digest    = snapshot.digest,
        snapshot_reference = snapshot.reference,
        tree               = TREE,
        version            = "2.0.0"
    )
    return checkout, layout, snapshot, manifest, staging


def test_covered_tree_and_proof_record_cache_reuse(tmp_path: Path):
    """
    Asserts `CoveredTree.differing` detects tree, snapshot, and lockfile
    changes, and `prove()` caches and reuses passing proofs keyed by
    `head^{tree}`.
    """
    checkout, layout, snapshot, manifest, staging = _build_staged_fixture(tmp_path)
    proof_path  = tmp_path / "release" / "proof.json"
    staged_path = tmp_path / "release" / "staged.json"
    shell       = ReplayShell()
    calls       = 0

    def fake_prover(
        path         : Path,
        *,
        checked_keys : Sequence[str],
        shell        : ReleaseShell
    ) -> tuple[list[Check], list[str], list[str]]:
        nonlocal calls
        calls += 1
        return (
            [Check(command="unified", lines=[], passed=True)],
            [],
            ['{"name":"a.nc","sampling":"s","stamp":{}}']
        )

    first = prove(
        checkout    = checkout,
        layout      = layout,
        licensing   = Licensing.shipped(),
        manifest    = manifest,
        now         = NOW,
        proof_path  = proof_path,
        prover      = fake_prover,
        shell       = shell,
        snapshot    = snapshot,
        staged_path = staged_path,
        staging     = staging
    )
    assert first.passed and not first.reused and calls == 1
    assert ("tidemark", "replay", "--from", str(staging), "--check") in shell.calls

    # Second run on same tree + snapshot + lockfiles reuses proof without rerunning.
    second = prove(
        checkout    = checkout,
        layout      = layout,
        licensing   = Licensing.shipped(),
        manifest    = manifest,
        now         = NOW,
        proof_path  = proof_path,
        prover      = fake_prover,
        shell       = shell,
        snapshot    = snapshot,
        staged_path = staged_path,
        staging     = staging
    )
    assert second.passed and second.reused and calls == 1

    # Changing a lockfile invalidates CoveredTree.
    c1 = CoveredTree.read(checkout=checkout, snapshot_digest=snapshot.digest, tree=TREE)
    (checkout / "uv.lock").write_text("changed\n")
    c2 = CoveredTree.read(
        checkout        = checkout,
        snapshot_digest = "sha256:" + "0" * 64,
        tree            = "c" * 40
    )
    assert c1.differing(c2) == ["tree", "data.toml", "uv.lock"]
    assert "tree" in ProofRecord.read(proof_path).summary
    assert StagedParts.read(tmp_path / "missing.json") == StagedParts()


def test_prove_apart_refuses_tables_changed_while_its_commands_run(
    monkeypatch : MonkeyPatch,
    tmp_path    : Path
):
    """
    Asserts a table published between the proof and its last command ends
    the proof.
    """

    class PublishingShell(ReplayShell):

        def run(self, argv: Sequence[str], **options: Any) -> CompletedProcess[str]:
            """
            Publishes a table ahead of answering.
            """
            with atomic.publication() as stage:
                stage(tmp_path / "table.parquet").write_bytes(b"changed")
            return super().run(argv, **options)

    monkeypatch.setattr(Store, "repository", classmethod(lambda cls: tmp_path))
    monkeypatch.setattr(verify, "prove_in_process", proved)

    with raises(RuntimeError, match="Tables changed"):
        prove_apart(tmp_path, shell=PublishingShell())


@mark.parametrize(
    "late", [param(False, id="as-timed"), param(True, id="reaped-late")]
)
def test_prove_apart_reports_the_signal_that_ended_its_worker(
    late        : bool,
    monkeypatch : MonkeyPatch,
    tmp_path    : Path
):
    """
    Asserts a worker ending without a result raises with its exit code,
    one not yet reaped as the pool writes its error included, and that no
    command runs after it.
    """
    if late:
        polled = popen_fork.Popen.poll

        def unreaped(popen: popen_fork.Popen, flag: int = WNOHANG) -> int | None:
            """
            Reaps the child only on a blocking wait.
            """
            return popen.returncode if flag == WNOHANG else polled(popen, flag)

        monkeypatch.setattr(popen_fork.Popen, "poll", unreaped)

    monkeypatch.setattr(Store, "repository", classmethod(lambda cls: tmp_path))
    monkeypatch.setattr(verify, "prove_in_process", killed)
    shell = ReplayShell()

    with raises(RuntimeError, match="exit code -9"):
        prove_apart(tmp_path, shell=shell)

    assert shell.calls == []


def test_prove_in_process_evaluates_overridden_once_and_runs_batched_restaged(
    monkeypatch : MonkeyPatch,
    tmp_path    : Path
):
    """
    Asserts `prove_in_process` evaluates `ComparedTables.overridden` exactly
    once in a fresh empty Hamilton cache across `Comparison`, `Tides`,
    `Accuracy`, and `Temperature`, computes `Findings` and `Schedule`, and
    batches `Samples.restaged`.
    """
    from tidemark.analysis.matchup     import comparison, findings
    from tidemark.analysis.network     import fitted as net_fitted
    from tidemark.analysis.pipeline    import graph as graph_mod
    from tidemark.analysis.temperature import fitted as temp_fitted
    from tidemark.analysis.tides       import fitted as tide_fitted
    from tidemark.sources.swot         import origins as origins_mod, samples as samples_mod, schedule as sched_mod

    overridden_calls = 0

    def fake_overridden(
        graph    : Any,
        recorded : Any,
        *,
        update   : bool = True
    ) -> dict[str, str]:
        nonlocal overridden_calls
        overridden_calls += 1
        return {
            "gnss"    : "g",
            "samples" : "s",
            "series"  : "r",
            "tracks"  : "t"
        }

    fake_graph = MagicMock()
    fake_graph.compute.side_effect = lambda *fields, overrides=None: {
        field: None for field in fields
    }

    fake_recorded = MagicMock(compare={"a": 1}, measure={"a": 1}, schedule={"a": 1})
    fake_recorded.stopped.return_value = False
    monkeypatch.setattr(graph_mod.Graph, "over", classmethod(lambda cls: fake_graph))
    monkeypatch.setattr(
        origins_mod.Origins,
        "shipped",
        classmethod(lambda cls: fake_recorded)
    )
    monkeypatch.setattr(
        comparison.ComparedTables,
        "overridden",
        staticmethod(fake_overridden)
    )
    for mod, cls_name in (
        (comparison, "Comparison"),
        (tide_fitted, "Tides"),
        (net_fitted, "Accuracy"),
        (temp_fitted, "Temperature")
    ):
        monkeypatch.setattr(mod, cls_name, Unchanged)

    findings_computed_calls = 0

    class FakeFindings(Unchanged):

        model_fields = {"departures": None, "jumps": None, "spreads": None}

        @classmethod
        def computed(
            cls,
            graph    : Any,
            recorded : Any  = None,
            *,
            update   : bool = True
        ) -> "FakeFindings":
            nonlocal findings_computed_calls
            findings_computed_calls += 1
            return cls()

    schedule_computed_calls = 0

    class FakeSchedule(Unchanged):

        model_fields = {"counts": None}

        @classmethod
        def computed(cls, graph: Any, recorded: Any = None) -> "FakeSchedule":
            nonlocal schedule_computed_calls
            schedule_computed_calls += 1
            return cls()

    monkeypatch.setattr(findings, "Findings", FakeFindings)
    monkeypatch.setattr(sched_mod, "Schedule", FakeSchedule)

    part = samples_mod.Restaged(name="part.nc", sampling="sig", stamp={"p": "1"})
    fake_samples = MagicMock()
    fake_samples.restaged.return_value = {part: True}
    monkeypatch.setattr(
        samples_mod.Samples,
        "over",
        classmethod(lambda cls: fake_samples)
    )

    shell = ReplayShell()
    checks, restaged_failed, drawn = prove_in_process(
        tmp_path,
        checked_keys  = [part.model_dump_json(), "bad-json"],
        cores_factory = lambda: nullcontext("cores")
    )

    assert overridden_calls == 1
    assert findings_computed_calls == 0
    assert schedule_computed_calls == 0
    assert fake_graph.compute.call_count == 2
    assert all(check.passed for check in checks)
    assert restaged_failed == []
    assert len(drawn) == 1
    assert run_staged_replay(tmp_path, shell, tmp_path).passed is True

    # Differing measure/schedule origins fall back to computed(graph, recorded) once.
    diff_recorded = MagicMock(
        compare  = {"a": 1},
        measure  = {"b": 2},
        schedule = {"c": 3}
    )
    diff_recorded.stopped.return_value = False
    diff_recorded.parts.side_effect    = lambda cmd: (
        {"l2/expert": "diff"} if cmd == "schedule" else {"l2/expert": "orig"}
    )
    monkeypatch.setattr(
        origins_mod.Origins,
        "shipped",
        classmethod(lambda cls: diff_recorded)
    )
    prove_in_process(
        tmp_path,
        cores_factory = lambda: nullcontext("cores")
    )
    assert findings_computed_calls == 1
    assert schedule_computed_calls == 1

    # Empty measure overrides & empty recorded.measure hit single fallback cleanly.
    empty_rec = MagicMock(compare={"a": 1}, measure={"a": 1}, schedule={})
    empty_rec.stopped.return_value = False
    monkeypatch.setattr(
        origins_mod.Origins,
        "shipped",
        classmethod(lambda cls: empty_rec)
    )
    monkeypatch.setattr(
        comparison.ComparedTables,
        "overridden",
        staticmethod(lambda g, r, *, update=True: {"other": 1})
    )
    prove_in_process(tmp_path, cores_factory=lambda: nullcontext("cores"))
    assert findings_computed_calls == 2

    none_measure = MagicMock(compare={}, measure={}, schedule={})
    none_measure.stopped.return_value = False
    monkeypatch.setattr(
        origins_mod.Origins,
        "shipped",
        classmethod(lambda cls: none_measure)
    )
    prove_in_process(tmp_path, cores_factory=lambda: nullcontext("cores"))
    assert findings_computed_calls == 3

    # Origins.stopped reporting failures short-circuits compute and fails checks.
    def failing_stopped(command: str, shown: Any, *, check: bool) -> bool:
        shown.errors.print(f"{command} input drifted")
        return True

    stopped_rec = MagicMock()
    stopped_rec.stopped.side_effect = failing_stopped
    monkeypatch.setattr(
        origins_mod.Origins,
        "shipped",
        classmethod(lambda cls: stopped_rec)
    )
    stopped_checks, _, _ = prove_in_process(
        tmp_path,
        cores_factory = lambda: nullcontext("cores")
    )
    assert len(stopped_checks) == 3
    assert all(not c.passed for c in stopped_checks)
    assert any("compare input drifted" in line for line in stopped_checks[0].lines)


@mark.usefixtures("data")
def test_prove_starts_no_command_from_the_process_that_ran_the_proof(
    monkeypatch : MonkeyPatch,
    tmp_path    : Path
):
    """
    Asserts `prove` runs its proof in a process other than the one every
    command starts from.
    """
    checkout, layout, snapshot, manifest, staging = _build_staged_fixture(tmp_path)
    monkeypatch.setattr(verify, "prove_in_process", proved)
    shell = ReplayShell()

    result = prove(
        checkout    = checkout,
        layout      = layout,
        licensing   = Licensing.shipped(),
        manifest    = manifest,
        now         = NOW,
        proof_path  = tmp_path / "proof.json",
        shell       = shell,
        snapshot    = snapshot,
        staged_path = tmp_path / "staged.json",
        staging     = staging
    )

    assert result.passed
    assert len(shell.calls) == 3
    assert int(result.checks[0].lines[0]) not in shell.pids


@mark.parametrize(
    ("status", "ending"),
    [
        param(1, "returned non-zero exit status 1.", id="exit-status"),
        param(-11, "died with <Signals.SIGSEGV: 11>.", id="signal")
    ]
)
def test_a_failed_replay_opens_its_lines_on_the_exit_status_or_signal(
    ending   : str,
    status   : int,
    tmp_path : Path
):
    """
    Asserts a failed command's lines open on how it ended, above what it
    printed.
    """
    check = run_staged_replay(
        tmp_path,
        ReplayShell(returncode=status, stdout="boom\n"),
        tmp_path
    )

    assert check.lines[0].endswith(ending)
    assert check.lines[1:] == ["boom"]


@mark.parametrize(
    ("drift", "verification"),
    [
        param([], None, id = "exact"),
        param(
            ["counts differs"],
            Verification(exact_exit=1, verdict="failed"),
            id = "drifted"
        )
    ]
)
def test_prove_in_process_judges_a_drifted_schedule_as_a_failed_table_check(
    drift        : list[str],
    monkeypatch  : MonkeyPatch,
    tmp_path     : Path,
    verification : Verification | None
):
    """
    Asserts a schedule table that no longer matches carries a failed
    verdict, under which a stopped release names each drifted line, whereas
    an exact one carries none.
    """

    class Scheduled(Unchanged):

        def drift(self, live: Any) -> list[str]:
            return drift

    recorded = MagicMock(compare={}, measure={}, schedule={})
    recorded.stopped.return_value = False
    samples = MagicMock()
    samples.restaged.return_value = {}
    monkeypatch.setattr(Graph, "over", MagicMock())
    monkeypatch.setattr(Origins, "shipped", lambda: recorded)
    monkeypatch.setattr(Samples, "over", lambda: samples)
    monkeypatch.setattr(comparison.ComparedTables, "overridden", MagicMock())
    for module, name in (
        (comparison, "Comparison"),
        (tides, "Tides"),
        (network, "Accuracy"),
        (temperature, "Temperature")
    ):
        monkeypatch.setattr(module, name, Unchanged)
    monkeypatch.setattr("tidemark.analysis.matchup.findings.Findings", Unchanged)
    monkeypatch.setattr(schedule, "Schedule", Scheduled)

    checks, _, _ = prove_in_process(
        tmp_path,
        cores_factory = lambda: nullcontext("cores")
    )

    assert (checks[-1].lines, checks[-1].verification) == (drift, verification)


@mark.parametrize(
    ("ship", "rebuild", "verdict"),
    [
        param(
            DataFrame.clone,
            lambda rows: rows.with_columns(col("mad") + 5e-7),
            "numerical",
            id = "within-the-limit"
        ),
        param(
            DataFrame.clone,
            lambda rows: rows.with_columns(col("mad") + 2e-6),
            "failed",
            id = "past-the-limit"
        ),
        param(
            DataFrame.clone,
            lambda rows: rows.with_columns(col("samples") + 1),
            "failed",
            id = "a-changed-count"
        ),
        param(
            DataFrame.clone,
            lambda rows: rows.slice(1),
            "failed",
            id = "a-missing-row"
        ),
        param(
            DataFrame.clone,
            lambda rows: concat(
                [rows, rows.head(1).with_columns(lit("added").alias("bin"))]
            ),
            "failed",
            id = "an-added-row"
        ),
        param(
            DataFrame.clone,
            lambda rows: rows.with_columns(col("bin") + " changed"),
            "failed",
            id = "changed-text"
        ),
        param(
            DataFrame.clone,
            lambda rows: rows.with_columns(col("mad") * float("nan")),
            "failed",
            id = "nan-against-a-number"
        ),
        param(
            lambda rows: rows.with_columns(col("mad") * 0.0),
            lambda rows: rows.with_columns(col("mad") * -1.0),
            "exact",
            id = "negative-zero-against-zero"
        ),
        param(DataFrame.clone, DataFrame.reverse, "exact", id="reordered-rows")
    ]
)
@mark.usefixtures("data")
def test_one_rebuilt_measurement_reads_alike_in_a_replay_and_a_release_proof(
    capsys      : CaptureFixture[str],
    fp          : FakeProcess,
    monkeypatch : MonkeyPatch,
    rebuild     : Callable[[DataFrame], DataFrame],
    ship        : Callable[[DataFrame], DataFrame],
    tmp_path    : Path,
    verdict     : str
):
    """
    Asserts that the replay command, the report it writes, and the release
    proof reach the same verdict on the same rebuilt tables, and that the
    proof keeps the lines of the exact check beside it.
    """
    packaged = Findings.shipped()
    shipped  = packaged.model_copy(update={"spreads": ship(packaged.spreads)})
    live     = shipped.model_copy(update={"spreads": rebuild(shipped.spreads)})
    monkeypatch.setattr(Findings, "shipped", classmethod(lambda cls: shipped))
    replayed = Replay(checking=True, only=ReplayScope.DATA, tag=None)
    replayed.directory.mkdir(parents=True)
    replayed.rebuilt.mkdir(parents=True)
    screen = Screen(console=Console(file=StringIO()), errors=Console(file=StringIO()))

    def observing(
        cls      : type[Check],
        clone    : Clone,
        commands : Mapping[Checked, Sequence[str]],
        **_      : object
    ) -> dict[Checked, Check]:
        checked = {}
        for name, command in commands.items():
            status        = observer.observe(name, Path(command[-2]), False)
            checked[name] = cls(
                command = join(command),
                lines   = [],
                passed  = status == 0,
                status  = status
            )
        return checked

    monkeypatch.setattr(Check, "every", classmethod(observing))
    monkeypatch.setattr(Clone, "head", property(lambda clone: HEAD))
    monkeypatch.setattr(
        Replay,
        "active_checks",
        lambda replay: {Checked.MEASURE: ("mise", "run", "data:measure")}
    )
    monkeypatch.setattr(Replay, "archived_site", lambda replay, **_: None)
    monkeypatch.setattr(Replay, "install", lambda replay, **_: None)
    monkeypatch.setattr(Replay, "prepare", lambda replay: None)
    with monkeypatch.context() as observed:
        for owner, name in ((Screen, "drifted"), (Tables, "drift")):
            observed.setattr(owner, name, owner.__dict__[name])
        observed.setattr(
            observer,
            "measure",
            lambda *, check: screen.drifted(Findings.shipped().drift(live))
        )
        replayed.check()
    for step in ("seed", "check"):
        fp.register(["mise", "run", f"site:replay:{step}"])

    failed = verdict == "failed"
    said   = {
        "exact"     : "passed every check",
        "failed"    : "failed: measure",
        "numerical" : "passed within numerical limits"
    }
    assert replay(None, check=True, only=ReplayScope.DATA) == int(failed)
    assert said[verdict] in capsys.readouterr().out

    replayed.compare()
    report   = loads(replayed.found.read_bytes())
    reported = report["verification"]["checks"]["measure"]
    assert reported["verdict"] == verdict
    assert report["checks"]["measure"]["passed"] is not failed

    recorded = MagicMock(compare={}, measure={}, schedule={})
    recorded.stopped.return_value = False
    monkeypatch.setattr(Origins, "shipped", classmethod(lambda cls: recorded))
    monkeypatch.setattr(Graph, "over", classmethod(lambda cls: MagicMock()))
    monkeypatch.setattr(
        comparison.ComparedTables,
        "overridden",
        staticmethod(lambda graph, recorded, *, update=True: {})
    )
    for module, name in (
        (comparison, "Comparison"),
        (tides, "Tides"),
        (network, "Accuracy"),
        (temperature, "Temperature"),
        (schedule, "Schedule")
    ):
        monkeypatch.setattr(module, name, Unchanged)
    monkeypatch.setattr(
        Findings,
        "computed",
        classmethod(lambda cls, graph, recorded=None, **_: live)
    )
    samples = MagicMock()
    samples.restaged.return_value = {}
    monkeypatch.setattr(Samples, "over", classmethod(lambda cls: samples))

    checks, _, _ = prove_in_process(
        tmp_path,
        cores_factory = lambda: nullcontext("cores")
    )
    proved = next(
        check for check in checks
        if check.command == "tidemark measure --check (unified)"
    )

    assert proved.verification.model_dump(mode="json") == reported
    assert proved.passed is not failed
    assert proved.verification.exact_exit == int(verdict != "exact")
    assert proved.lines[:len(shipped.drift(live))] == shipped.drift(live)


def test_verify_additional_branches_size_mismatch_missing_role_and_failed_prove(
    monkeypatch : MonkeyPatch,
    tmp_path    : Path
):
    """
    Covers restoring a pre-existing `HAMILTON_CACHE_DIR`, `Findings` with
    differing measure/compare origins, size mismatch and missing role in
    `verify_staging_manifest`, and failed `prove()` with restage errors.
    """
    from tidemark.tooling.release.verify import _empty_hamilton_cache

    monkeypatch.setenv("HAMILTON_CACHE_DIR", "/tmp/original-hamilton")
    with _empty_hamilton_cache() as scratch:
        assert scratch.is_dir()
    from os import environ
    assert environ["HAMILTON_CACHE_DIR"] == "/tmp/original-hamilton"

    checkout, layout, snapshot, manifest, staging = _build_staged_fixture(tmp_path)
    # Size mismatch on site.tar + missing required role
    (staging / "site.tar").write_bytes(b"short")
    short_manifest = manifest.model_copy(
        update = {"assets": tuple(a for a in manifest.assets if a.role != "notice")}
    )
    errs = verify_staging_manifest(
        layout    = layout,
        licensing = Licensing.shipped(),
        manifest  = short_manifest,
        snapshot  = snapshot,
        staging   = staging
    )
    assert any("lacks required notice asset" in err for err in errs)
    assert any("size" in err for err in errs)

    # Restore site.tar and test failed replay + failed restage in prove()
    (staging / "site.tar").write_bytes(b"site-archive")
    failed = prove(
        checkout          = checkout,
        in_process_result = (
            [Check(command="unified", lines=["drift"], passed=False)],
            ["bad_part.nc"],
            []
        ),
        layout        = layout,
        licensing     = Licensing.shipped(),
        manifest      = manifest,
        proof_path    = tmp_path / "fail-proof.json",
        replay_runner = lambda stg, sh, co: Check(
            command = "replay",
            lines   = ["err"],
            passed  = False
        ),
        shell       = ReplayShell(returncode=1),
        snapshot    = snapshot,
        staged_path = tmp_path / "fail-staged.json",
        staging     = staging
    )
    assert not failed.passed
    assert any("restaged samples differed" in err for err in failed.errors)
    assert not (tmp_path / "fail-proof.json").exists()


def test_verify_staging_manifest_catches_tampering_missing_and_unlicensed(
    tmp_path: Path
):
    """
    Asserts `verify_staging_manifest` fails on digest mismatch, size
    mismatch, missing files, missing roles, unlicensed assets, and missing
    OCI blobs.
    """
    _, layout, snapshot, manifest, staging = _build_staged_fixture(tmp_path)
    assert verify_staging_manifest(
        layout    = layout,
        licensing = Licensing.shipped(),
        manifest  = manifest,
        snapshot  = snapshot,
        staging   = staging
    ) == []

    # Tamper NOTICE.md and update manifest entry to wrong notice digest -> rejected!
    tampered_notice = b"OTHER NOTICE"
    (staging / "NOTICE.md").write_bytes(tampered_notice)
    wrong_notice_manifest = manifest.model_copy(
        update = {
            "assets": tuple(
                AssetEntry(
                    name   = "NOTICE.md",
                    role   = "notice",
                    sha256 = Fingerprint.digest(staging / "NOTICE.md"),
                    size   = len(tampered_notice)
                )
                if a.role == "notice"
                else a
                for a in manifest.assets
            )
        }
    )
    notice_errs = verify_staging_manifest(
        layout    = layout,
        licensing = Licensing.shipped(),
        manifest  = wrong_notice_manifest,
        snapshot  = snapshot,
        staging   = staging
    )
    assert any("does not match data.toml notice" in err for err in notice_errs)
    (staging / "NOTICE.md").write_bytes(b"NOTICE text")

    # Tamper site.tar content (same size, wrong digest) and remove talk-2.0.webm
    (staging / "site.tar").write_bytes(b"SITE-ARCHIVE")
    (staging / "talk-2.0.webm").unlink()
    bad_manifest = manifest.model_copy(
        update = {
            "assets"          : (
                *manifest.assets,
                AssetEntry(
                    name   = "rogue.bin",
                    role   = "media",
                    sha256 = "0" * 64,
                    size   = 1
                )
            ),
            "snapshot_digest" : "sha256:" + "0" * 64
        }
    )
    errors = verify_staging_manifest(
        layout    = OciLayout(root=tmp_path / "empty-oci"),
        licensing = Licensing.shipped(),
        manifest  = bad_manifest,
        snapshot  = snapshot,
        staging   = staging
    )
    assert any("does not match data.toml" in err for err in errors)
    assert any("site.tar" in err for err in errors)
    assert any("rogue.bin" in err for err in errors)
    assert any("OCI layout lacks verified layer" in err for err in errors)

    # Failed prove returns manifest errors directly without executing prover.
    failed = prove(
        checkout    = tmp_path,
        layout      = OciLayout(root=tmp_path / "empty-oci"),
        licensing   = Licensing.shipped(),
        manifest    = bad_manifest,
        proof_path  = tmp_path / "p.json",
        shell       = ReplayShell(),
        snapshot    = snapshot,
        staged_path = tmp_path / "s.json",
        staging     = staging
    )
    assert not failed.passed and failed.errors
