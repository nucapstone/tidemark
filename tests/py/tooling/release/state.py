"""
Tests `tidemark.tooling.release.state`, covering deterministic `ExitCode`
values, linear `Stage` ordering, atomic `Journal` carry-forward merging
and resolution, immutable `0o444` `ReleaseManifest` sealing, and atomic
`ReleaseState` persistence under `.cache/release/<version>/`.
"""

from common.repo import ROOT
from datetime    import UTC, datetime
from operator    import attrgetter
from pathlib     import Path
from pytest      import raises
from stat        import S_IMODE

from tidemark.tooling.release.state import (
    AssetEntry, Disposition, ExitCode, Journal, ReleaseManifest, ReleaseState,
    RolloverState, Stage
)

NOW    = datetime(2026, 12, 20, 12, 0, tzinfo=UTC)
DIGEST = "a" * 64


def test_exit_codes_and_stage_ordering():
    """
    Asserts deterministic exit codes and strict linear stage progression.
    """
    assert (
        ExitCode.OK, ExitCode.ERROR, ExitCode.USAGE, ExitCode.BLOCKED,
        ExitCode.CHECKPOINT, ExitCode.DRIFTED, ExitCode.WAITING
    ) == (0, 1, 2, 10, 11, 12, 75)

    assert Stage.INIT.order == 0
    assert Stage.DONE.order == 8
    assert Stage.PUBLISH.reached(Stage.REVIEW)
    assert not Stage.PREFLIGHT.reached(Stage.PROVE)


def test_journal_persists_failures_held_and_skipped_and_resolves_cleanly(
    tmp_path: Path
):
    """
    Asserts that `Journal` reads empty on missing or corrupt files, writes
    atomically via `Store.replacing`, preserves unresolved failures/held
    packs/skipped rebuilds across retries, and resolves them after a clean
    update.
    """
    path = tmp_path / "release" / "journal.json"
    assert Journal.read(path) == Journal()

    path.parent.mkdir(parents=True)
    path.write_text("{broken", encoding="utf-8")
    assert Journal.read(path) == Journal()

    first = Journal.read(path).merged(
        commit   = "abc123",
        failures = (("mise run data:fetch:gauges", "exited nonzero"),),
        held     = ("coops",),
        now      = NOW,
        skipped  = ("compare",)
    )
    first.write(path)

    loaded = Journal.read(path)
    assert len(loaded.unresolved) == 3
    assert {entry.id for entry in loaded.unresolved} == {
        "fetch:mise run data:fetch:gauges", "held:coops", "skipped:compare"
    }

    # A second partial failure preserves prior entries alongside new ones.
    second = loaded.merged(
        commit   = "def456",
        failures = (("mise run data:fetch:gnss", "timeout"),),
        now      = NOW
    )
    assert len(second.unresolved) == 4

    # A clean update resolves every recorded entry.
    second.merged(commit="789abc", now=NOW).write(path)
    assert Journal.read(path).unresolved == ()


def test_release_manifest_writes_immutable_0o444_and_refuses_mutation(tmp_path: Path):
    """
    Asserts that `ReleaseManifest.write_immutable` seals the file `0o444`,
    accepts an idempotent rewrite of identical contents, and raises
    `ValueError` when asked to overwrite an existing manifest with differing
    contents.
    """
    path     = tmp_path / "2.0.0" / "manifest.json"
    manifest = ReleaseManifest(
        assets = (
            AssetEntry(
                name   = "site.tar",
                role   = "site",
                sha256 = DIGEST,
                size   = 1024
            ),
        ),
        created_at         = NOW,
        head               = "1" * 40,
        snapshot_digest    = f"sha256:{DIGEST}",
        snapshot_reference = f"ghcr.io/nucapstone/tidemark-data@sha256:{DIGEST}",
        tree               = "2" * 40,
        version            = "2.0.0"
    )
    assert ReleaseManifest.read(path) is None

    manifest.write_immutable(path)
    assert S_IMODE(path.stat().st_mode) == 0o444
    assert ReleaseManifest.read(path) == manifest
    assert manifest.asset_names == frozenset({"site.tar"})

    # Identical binding (even with a newer timestamp) succeeds idempotently.
    manifest.model_copy(
        update = {"created_at": datetime(2026, 12, 20, 13, 0, tzinfo=UTC)}
    ).write_immutable(path)

    # Different head or asset refuses to mutate the immutable manifest.
    different = manifest.model_copy(update={"head": "9" * 40})
    with raises(ValueError, match="immutable manifest already exists"):
        different.write_immutable(path)


def test_release_state_isolated_directory_advance_waivers_and_atomic_io(tmp_path: Path):
    """
    Asserts that `ReleaseState` stores state under `<root>/<version>/`,
    round-trips atomically, merges waivers, and advances stages cleanly.
    """
    folder = ReleaseState.directory("2.0.0", root=tmp_path / "release")
    assert folder == tmp_path / "release" / "2.0.0"
    assert ReleaseState.directory("2.0.0").parts[-2:] == ("release", "2.0.0")

    state_path = folder / "state.json"
    assert ReleaseState.read(state_path) is None

    state_path.parent.mkdir(parents=True)
    state_path.write_text("not json", encoding="utf-8")
    assert ReleaseState.read(state_path) is None

    state = ReleaseState(
        head       = "a" * 40,
        tree       = "b" * 40,
        updated_at = NOW,
        version    = "2.0.0"
    )
    state = state.with_waivers([("held:coops", "NOAA outage")], now=NOW)
    assert state.waived_by_id["held:coops"].reason == "NOAA outage"

    advanced = state.advance(
        Stage.ROLLOVER,
        now      = NOW,
        rollover = RolloverState(
            milestone_closed = True,
            moved_items      = (10, 11),
            next_milestone   = "2.1",
            pages_run_id     = 99
        )
    )
    advanced.write(state_path)

    loaded = ReleaseState.read(state_path)
    assert loaded == advanced
    assert loaded is not None
    assert loaded.stage is Stage.ROLLOVER
    assert loaded.rollover.moved_items == (10, 11)

    disp = Disposition(id="item:1", kind="open_item", summary="open #1")
    assert disp.status == "unresolved"


def test_the_data_page_names_the_checkpoints_and_the_attach_in_stage_order():
    """
    Asserts that the data page's account of `mise release` first names
    the `REVIEW` checkpoint, the attaching of the anchor assets, and the
    `PUBLISH` checkpoint in the order `Stage` runs them, so the assets reach
    the draft before publication is confirmed.
    """
    page  = (ROOT / "docs/pages/data/index.md").read_text(encoding="utf-8").lower()
    named = {
        Stage.ATTACH  : "attaches the verified anchor assets",
        Stage.PUBLISH : "`publish`",
        Stage.REVIEW  : "`review`"
    }
    places = {stage: page.find(phrase) for stage, phrase in named.items()}

    assert -1 not in places.values()
    assert sorted(places, key=places.__getitem__) == sorted(
        places,
        key = attrgetter("order")
    )
