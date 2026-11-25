"""
Pins the `tidemark compare` command, covering what it writes, what it
records reading, what it reports under `--check`, the record a check hands
its rebuild, and the status each mode exits with.
"""

from common.cli    import Rebuilding, invoke
from common.midas  import MEASURED
from common.series import pinned_through
from pathlib       import Path
from pytest        import MonkeyPatch, fixture, mark, param

from tidemark.analysis.matchup.comparison import Comparison
from tidemark.analysis.pipeline.config    import Variant
from tidemark.analysis.tides.fitted       import Tides
from tidemark.site.identity.terminal      import relative
from tidemark.sources.storage.store       import Fingerprint
from tidemark.sources.swot.origins        import Digests, Origins
from tidemark.sources.swot.samples        import Samples
from tidemark.sources.swot.schemas        import Subset

pytestmark = [mark.reads("pyproject.toml"), mark.usefixtures("shelved")]

ABSENT = Fingerprint(digests=frozendict({"absent": "0" * 64}), manifest=None)
"""
A record of one file the store holds none of.
"""

PINNED = Fingerprint(
    digests  = frozendict(),
    manifest = None,
    readings = pinned_through(2025, 6, 1)
)
"""
A record of a gauge's readings, whose directory the store holds none of.
"""


@fixture
def tided(compared: Path, rebuilding: Rebuilding) -> list[Origins | None]:
    """
    Points the rebuild of the tide fit at the tide fit the package ships.

    Returns:
        The record each rebuild of the tide fit was handed, as the rebuilds
        run.
    """
    return rebuilding(Tides.shipped())


@fixture
def handed(
    compared   : Path,
    rebuilding : Rebuilding,
    tided      : list[Origins | None]
) -> list[Origins | None]:
    """
    Points the rebuild at the comparison the package ships, beside the tide
    fit `tided` points it at.

    Returns:
        The record each rebuild was handed, as the rebuilds run.
    """
    return rebuilding(Comparison.shipped())


@mark.parametrize("flags", [("--check",), ()], ids=["checking", "writing"])
@mark.usefixtures("data")
def test_the_compare_check_alone_rebuilds_from_the_record_parts_json_holds(
    flags  : tuple[str, ...],
    handed : list[Origins | None],
    tided  : list[Origins | None]
):
    """
    Asserts that `tidemark compare --check` hands its rebuild the record
    `parts.json` holds, so the rebuild reads exactly the parts it names, and
    that a rebuild writing the comparison hands it none, handing the tide
    fit's rebuild the same, each bringing the samples table up to date and
    keeping no digest.
    """
    result = invoke("compare", *flags)

    assert (result.code, handed) == (0, [Origins.shipped() if flags else None])
    assert tided == handed
    assert not Digests.path().exists()


@mark.parametrize(
    "folder, fingerprint, remedy",
    [
        param("swot/l2/expert", ABSENT, "mise run data:fetch:swot", id="part"),
        param(
            "gauges/Hohonu_tide_Bath_ME",
            ABSENT,
            "mise run data:fetch:gauges",
            id = "range"
        ),
        param(
            "gauges/Hohonu_tide_Bath_ME",
            PINNED,
            "mise run data:fetch:gauges",
            id = "readings"
        )
    ]
)
@mark.usefixtures("compared", "data")
def test_the_compare_check_names_each_recorded_read_the_store_lacks_before_computing(
    folder      : str,
    monkeypatch : MonkeyPatch,
    fingerprint : Fingerprint,
    remedy      : str
):
    """
    Asserts that `tidemark compare --check` exits 1 naming each SWOT part
    or range of a gauge's series `parts.json` records that the store lacks,
    and each gauge whose readings it records that the store holds none of,
    beside the fetch that keeps it again, before it computes anything.
    """
    Origins(compare=frozendict({folder: fingerprint})).write()
    monkeypatch.setattr(Comparison, "computed", None)
    result = invoke("compare", "--check")

    assert (
        result.code,
        "is missing" in result.reported,
        remedy in result.reported
    ) == (
        1, True, True
    )


@mark.parametrize(
    "flags, held",
    [
        param((), True, id="held"),
        param((), False, id="missing"),
        param(("--check",), True, id="beside --check")
    ]
)
@mark.usefixtures("compared", "data")
def test_the_compare_check_of_the_parts_alone_exits_on_whether_the_store_holds_each(
    flags       : tuple[str, ...],
    held        : bool,
    monkeypatch : MonkeyPatch
):
    """
    Asserts that `tidemark compare --only parts` exits 0 and prints nothing
    where the store holds each recorded part under the recorded SHA-256, and
    1 naming each it lacks otherwise, computing nothing either way.
    """
    subset = Subset.over()
    subset.directory.mkdir(parents=True)
    part = subset.directory / "a.nc"
    part.write_bytes(b"a")
    Origins().kept("compare", {subset: [part]}).write()
    monkeypatch.setattr(Comparison, "computed", None)

    if not held:
        part.unlink()

    result = invoke("compare", "--only", "parts", *flags)

    assert (result.code, "is missing" in result.reported) == (int(not held), not held)
    assert held == (result.reported == "")


@mark.parametrize(
    "dropped, flags",
    [
        param(0, (), id="alone"),
        param(0, ("--check",), id="beside --check"),
        param(1, (), id="drifted")
    ]
)
@mark.usefixtures("compared", "data")
def test_the_compare_check_of_the_tables_alone_reads_the_samples_as_they_stand(
    dropped     : int,
    flags       : tuple[str, ...],
    monkeypatch : MonkeyPatch
):
    """
    Asserts that `tidemark compare --only tables` rebuilds from the record
    `parts.json` holds without bringing the samples table up to date, writes
    nothing, and exits 0 where the rebuild matches and 1 where a row has
    gone from it, and that it exits 1 before computing anything where no
    digest of a recorded part is kept.
    """
    handed  = []
    shipped = Comparison.shipped()
    live    = shipped.model_copy(
        update = {"residuals": shipped.residuals.slice(dropped)}
    )
    subset = Subset.over(variant=Variant.UNSMOOTHED)
    subset.directory.mkdir(parents=True)
    part = subset.directory / "a.nc"
    part.write_bytes(b"a")
    recorded = Origins().kept("compare", {subset: [part]})
    recorded.write()
    monkeypatch.setattr(Samples, "unstaged", lambda table, recorded: [])
    monkeypatch.setattr(
        Comparison,
        "computed",
        classmethod(
            lambda cls, graph, recorded, *, update:
                handed.append((recorded, update)) or live
        )
    )
    monkeypatch.setattr(
        Tides,
        "computed",
        classmethod(
            lambda cls, graph, recorded, *, update:
                handed.append((recorded, update)) or Tides.shipped()
        )
    )
    refused = invoke("compare", "--only", "tables", *flags)

    assert (refused.code, handed) == (1, [])
    assert "mise run data:compare -- --only parts" in refused.reported

    recorded.hashed("compare")
    part.unlink()
    result = invoke("compare", "--only", "tables", *flags)

    assert (result.code, handed) == (dropped, [(recorded, False)] * 2)
    assert ("residuals holds" in result.output) == bool(dropped)
    assert Origins.shipped() == recorded


@mark.parametrize("dropped", [0, 1], ids=["matching", "drifted"])
@mark.usefixtures("compared", "tided")
def test_the_compare_command_exits_on_whether_the_comparison_matches(
    dropped    : int,
    rebuilding : Rebuilding
):
    """
    Asserts that `tidemark compare --check` exits zero when a rebuild
    matches the comparison the package ships and 1 when a gauge has gone
    from it, printing a line for the table that differs.
    """
    shipped = Comparison.shipped()
    rebuilding(
        shipped.model_copy(update={"residuals": shipped.residuals.slice(dropped)})
    )
    result = invoke("compare", "--check")

    assert result.code == dropped
    assert ("residuals holds" in result.output) == bool(dropped)


@mark.usefixtures("tided")
def test_the_compare_command_refuses_a_rebuild_that_paired_no_pass(
    compared   : Path,
    rebuilding : Rebuilding
):
    """
    Asserts that the command exits 1 where no pass pairs with a gauge's
    level, printing a failure line that names the fetch to run and writing
    nothing, so a rebuild never empties the comparison the package ships.
    """
    shipped = Comparison.shipped()
    before  = (compared / "residuals.parquet").read_bytes()
    rebuilding(shipped.model_copy(update={"residuals": shipped.residuals.clear()}))
    result = invoke("compare")

    assert result.code == 1
    assert result.reported.endswith(
        "holds no pass paired with a gauge's level · mise run data:fetch:swot"
    )
    assert (compared / "residuals.parquet").read_bytes() == before


@mark.usefixtures("data", "tided")
def test_the_compare_command_writes_only_when_it_is_not_checking(
    compared    : Path,
    monkeypatch : MonkeyPatch,
    rebuilding  : Rebuilding,
    recorded    : Path
):
    """
    Asserts that a rebuild writes the comparison it computed and closes on
    `Wrote` beside the folder holding it, over a ledger counting the gauges
    and the readings removed it wrote beside the steps it computed and read
    back, and that the check mode leaves every file as it found it.
    """
    shipped   = Comparison.shipped()
    residuals = shipped.residuals.slice(1)

    rebuilding(shipped.model_copy(update={"residuals": residuals}))
    invoke("compare", "--check")

    assert Comparison.shipped().residuals.equals(shipped.residuals)
    assert not recorded.exists()

    monkeypatch.chdir(compared.parent)
    result = invoke("compare")

    assert result.output.split()[:2] == ["Wrote", relative(compared)]
    assert (
        f"residuals.parquet {len(residuals):,} gauge "
        f"{residuals['passes'].sum():,} passes"
    ) in result.unwrapped
    assert (
        f"screens.parquet {len(shipped.screens):,} screen "
        f"{shipped.screens['removed'].sum():,} readings removed"
    ) in result.unwrapped
    assert (
        f"gaps.parquet {len(Tides.shipped().gaps):,} length "
        f"{Tides.shipped().gaps['trials'].sum():,} stretches"
    ) in result.unwrapped
    assert result.unwrapped.endswith("Read tidemark.fyi/methods/residuals")
    assert Comparison.shipped().residuals.equals(residuals)
    assert (
        Origins.shipped().compare,
        Origins.shipped().velocities
    ) == (
        Origins().kept("compare", Comparison.parts()).compare,
        {"compare": MEASURED}
    )
