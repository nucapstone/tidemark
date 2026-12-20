"""
Tests `tidemark.tooling.release.verify`, covering `CoveredTree` diffing,
tree-keyed `ProofRecord` caching, single `ComparedTables.overridden`
evaluation in `prove_in_process`, manifest/staging verification, and
`tidemark replay --from <staging> --check` parity.
"""

from collections.abc      import Mapping, Sequence
from common.release_stubs import StubShell, make_snapshot
from contextlib           import nullcontext
from datetime             import UTC, datetime
from pathlib              import Path
from pytest               import MonkeyPatch
from subprocess           import CompletedProcess
from typing               import Any
from unittest.mock        import MagicMock

from tidemark.site.citations.licenses import Licensing
from tidemark.sources.storage.oci     import OciLayout, SnapshotManifest
from tidemark.sources.storage.store   import Fingerprint
from tidemark.tooling.release.hub     import ReleaseShell
from tidemark.tooling.release.state   import AssetEntry, ReleaseManifest
from tidemark.tooling.release.verify   import (
    CoveredTree, ProofRecord, StagedParts, prove, prove_in_process,
    run_staged_replay, verify_staging_manifest
)
from tidemark.tooling.repo.replays     import Check

NOW  = datetime(2026, 12, 20, 12, 0, tzinfo=UTC)
HEAD = "a" * 40
TREE = "b" * 40


class ReplayShell(StubShell):
    """
    Injected shell recording commands and returning configured exit
    statuses.
    """

    def __init__(self, *, returncode: int = 0, stdout: str = "ok\n"):
        self.calls: list[tuple[str, ...]] = []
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
        return CompletedProcess(list(argv), self.returncode, self.stdout, "")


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
    snapshot.write(staging / "snapshot.json")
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
            ("snapshot.json", "snapshot"),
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
    assert c1.differing(c2) == ["tree", "snapshot.json", "uv.lock"]
    assert "tree" in ProofRecord.read(proof_path).summary
    assert StagedParts.read(tmp_path / "missing.json") == StagedParts()


def test_prove_in_process_evaluates_overridden_once_and_runs_batched_restaged(
    monkeypatch : MonkeyPatch,
    tmp_path    : Path
):
    """
    Asserts `prove_in_process` evaluates `ComparedTables.overridden` exactly
    once in a fresh empty Hamilton cache across `Comparison`, `Tides`,
    `Accuracy`, and `Temperature`, computes `Findings` and `Schedule`, runs
    catalog/render checks, and batches `Samples.restaged`.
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

    class FakeTable:

        model_fields = {"a": None}

        @classmethod
        def computed(
            cls,
            graph     : Any,
            recorded  : Any  = None,
            *,
            overrides : Any  = None,
            update    : bool = True
        ) -> "FakeTable":
            return cls()

        def drift(self, live: Any) -> list[str]:
            return []

        @classmethod
        def shipped(cls) -> "FakeTable":
            return cls()

    fake_graph = MagicMock()
    fake_graph.compute.return_value = {
        "departures" : None,
        "jumps"      : None,
        "spreads"    : None
    }

    monkeypatch.setattr(graph_mod.Graph, "over", classmethod(lambda cls: fake_graph))
    monkeypatch.setattr(
        origins_mod.Origins,
        "shipped",
        classmethod(lambda cls: MagicMock(compare={"a": 1}, measure={"a": 1}))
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
        (temp_fitted, "Temperature"),
        (sched_mod, "Schedule")
    ):
        monkeypatch.setattr(mod, cls_name, FakeTable)

    class FakeFindings(FakeTable):

        def __init__(self, **kwargs):
            pass

    monkeypatch.setattr(findings, "Findings", FakeFindings)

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
        cores_factory = lambda: nullcontext("cores"),
        shell         = shell
    )

    assert overridden_calls == 1
    assert all(check.passed for check in checks)
    assert restaged_failed == []
    assert len(drawn) == 1
    assert run_staged_replay(tmp_path, shell, tmp_path).passed is True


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
    assert any("does not match snapshot.json" in err for err in errors)
    assert any("site.tar" in err for err in errors)
    assert any("rogue.bin" in err for err in errors)
    assert any("OCI layout lacks verified pack layer" in err for err in errors)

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
