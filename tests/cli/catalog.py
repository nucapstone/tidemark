"""
Pins the `tidemark catalog` command, covering what it writes, what it
reports under `--check`, and the status each mode exits with.
"""

from collections.abc import Callable
from common.cli      import Step, invoke
from pathlib         import Path
from polars          import DataFrame, col, read_parquet
from pytest          import MonkeyPatch, fixture, mark

from tidemark.gauges.catalog    import Catalog
from tidemark.gauges.frames     import COOPS, KEY, StationSchema
from tidemark.identity.terminal import Notice, Unit, relative

type Assembling = Callable[[Catalog], None]


@fixture
def assembling(monkeypatch: MonkeyPatch) -> Assembling:
    """
    Hands a test the means to pose what a rebuild would return, without a
    request reaching any service, through one read handed to the bar the
    command counts reads on.

    Returns:
        A function pointing `Catalog.assembled` at the catalog it is
        given.
    """
    def point(live: Catalog):
        """
        Points `Catalog.assembled` at `live`, once `track` has handed over
        the one read.
        """
        monkeypatch.setattr(
            Catalog,
            "assembled",
            classmethod(
                lambda cls, shipped=None, track=iter: [*track(["read"]), live][-1]
            )
        )

    return point


@fixture
def stations(shipped: Path) -> DataFrame:
    """
    Reads the shipped table's rows, once `shipped` has pointed every read at
    the copy this test owns.
    """
    return Catalog.shipped().stations


@mark.parametrize(
    "dropped, expected",
    [(0, 0), (1, 1)],
    ids = ["matching", "drifted"]
)
def test_catalog_command_exits_on_whether_the_table_matches(
    assembling : Assembling,
    dropped    : int,
    expected   : int,
    stations   : DataFrame
):
    """
    Asserts that `tidemark catalog --check` exits zero when the live answer
    matches the shipped table and 1 when a station has gone from it.
    """
    assembling(Catalog(stations=stations.slice(dropped)))

    assert invoke("catalog", "--check").code == expected


def test_catalog_command_checks_a_gauge_it_left_out_as_drift(
    assembling : Assembling,
    stations   : DataFrame
):
    """
    Asserts that `tidemark catalog --check` reports a gauge the live answer
    left out as one the services add and exits 1, however closely every
    other gauge matches the shipped table.
    """
    assembling(Catalog(stations=stations, undeclared=["acme_tide_ME_X"]))
    result = invoke("catalog", "--check")

    assert result.code == 1
    assert result.output.splitlines() == [
        "acme_tide_ME_X is on the services and absent from the table"
    ]


def test_catalog_command_reads_under_a_bar_and_closes_on_the_folder_it_wrote(
    assembling  : Assembling,
    monkeypatch : MonkeyPatch,
    opened      : list[Step],
    shipped     : Path,
    stations    : DataFrame
):
    """
    Asserts that a rebuild counts each station it reads under `Reading`, and
    closes on `Wrote` beside the folder holding the table, above the page
    that explains the catalog.
    """
    assembling(Catalog(stations=stations))
    monkeypatch.chdir(shipped.parent.parent)
    result = invoke("catalog")

    assert opened == [("Reading", 1, Unit.STATION)]
    assert result.output.split()[:2] == ["Wrote", relative(shipped.parent)]
    assert result.unwrapped.endswith("Read tidemark.fyi/sources/stations")


def test_catalog_command_reports_every_notice_above_the_drift(
    assembling : Assembling,
    stations   : DataFrame
):
    """
    Asserts that `tidemark catalog --check` prints each notice the rebuild
    gathered on a notice line above each line of drift, so a reader sees
    what the rebuild could not read from the services beside what changed,
    rather than only the exit status.
    """
    assembling(
        Catalog(
            notices = [Notice(
                item   = "Greenstream_tide_ME_BKS",
                reason = "no Hohonu station"
            )],
            stations = stations.slice(1)
        )
    )
    result = invoke("catalog", "--check")

    assert result.code == 1
    assert result.output.splitlines() == [
        "   Notice ▌ Greenstream_tide_ME_BKS no Hohonu station",
        f"{stations[KEY][0]} is in the table and absent from the services"
    ]


def test_catalog_command_writes_only_when_it_is_not_checking(
    assembling : Assembling,
    shipped    : Path,
    stations   : DataFrame
):
    """
    Asserts that a rebuild writes the assembled table in the column order
    the catalog defines, and that the check mode leaves the file exactly as
    it found it.

    The table the rebuild returns drops a station, so a write during the
    check mode changes the file. Writing the committed table back would not,
    because `write_parquet` reproduces that file as it found it.
    """
    table  = stations.slice(1)
    before = shipped.read_bytes()

    assembling(Catalog(stations=table))
    invoke("catalog", "--check")

    assert shipped.read_bytes() == before
    assert (
        f"stations.parquet {len(table)} station "
        f"{len(table) - len(table.filter(col('source') == COOPS))} neracoos"
    ) in invoke("catalog").unwrapped
    assert shipped.read_bytes() != before
    written = read_parquet(shipped)

    assert written.columns  == StationSchema.columns()
    assert len(written)     == len(table)


def test_catalog_command_writes_the_rest_beside_a_gauge_it_left_out(
    assembling : Assembling,
    shipped    : Path,
    stations   : DataFrame
):
    """
    Asserts that a rebuild whose live answer left a gauge out, since no
    vendor is declared under its prefix, still writes every other gauge and
    exits zero, printing the notice naming it on a notice line.
    """
    notice = Notice(
        item   = "acme_tide_ME_X",
        reason = "opens on 'acme', which no vendor is declared under"
    )
    table = stations.slice(1)

    assembling(Catalog(notices=[notice], stations=table, undeclared=["acme_tide_ME_X"]))
    run = invoke("catalog")

    assert run.code == 0
    assert f"Notice ▌ {notice.item} {notice.reason}" in run.unwrapped
    assert len(read_parquet(shipped)) == len(table)
