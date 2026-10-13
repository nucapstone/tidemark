"""
Pins the `tidemark catalog` command, covering what it writes, what it
reports under `--check`, and the status each mode exits with.
"""

from collections.abc import Callable
from common.cli      import invoke
from pathlib         import Path
from polars          import DataFrame, read_parquet
from pytest          import CaptureFixture, MonkeyPatch, fixture, mark

from tidemark.gauges.catalog import Catalog
from tidemark.gauges.frames  import KEY, StationSchema

type Assembling = Callable[[Catalog], None]


@fixture
def assembling(monkeypatch: MonkeyPatch) -> Assembling:
    """
    Hands a test the means to pose what a rebuild would return, without a
    request reaching any service.

    Returns:
        A function pointing `Catalog.assembled` at the catalog it is
        given.
    """
    def point(live: Catalog):
        """
        Points `Catalog.assembled` at `live`.
        """
        monkeypatch.setattr(
            Catalog,
            "assembled",
            classmethod(lambda cls, shipped=None: live)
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
    capsys     : CaptureFixture,
    stations   : DataFrame
):
    """
    Asserts that `tidemark catalog --check` reports a gauge the live answer
    left out as one the services add and exits 1, however closely every
    other gauge matches the shipped table.
    """
    assembling(Catalog(stations=stations, undeclared=["acme_tide_ME_X"]))

    assert invoke("catalog", "--check").code == 1
    assert capsys.readouterr().out.splitlines() == [
        "acme_tide_ME_X is on the services and absent from the table"
    ]


def test_catalog_command_reports_every_notice_above_the_drift(
    assembling : Assembling,
    capsys     : CaptureFixture,
    stations   : DataFrame
):
    """
    Asserts that `tidemark catalog --check` prints each notice the rebuild
    gathered above each line of drift, so a reader sees what the rebuild
    could not read from the services beside what changed, rather than only
    the exit status.
    """
    assembling(
        Catalog(
            notices  = ["Greenstream_tide_ME_BKS maps to no Hohonu station"],
            stations = stations.slice(1)
        )
    )

    assert invoke("catalog", "--check").code == 1

    assert capsys.readouterr().out.splitlines() == [
        "Greenstream_tide_ME_BKS maps to no Hohonu station",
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
    assert invoke("catalog").unwrapped == f"Wrote {len(table)} stations"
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
    exits zero, printing the notice naming it above the count.
    """
    notice = "acme_tide_ME_X opens on 'acme', which no vendor is declared under"
    table  = stations.slice(1)

    assembling(Catalog(notices=[notice], stations=table, undeclared=["acme_tide_ME_X"]))
    run = invoke("catalog")

    assert (run.code, run.unwrapped) == (0, f"{notice} Wrote {len(table)} stations")
    assert len(read_parquet(shipped)) == len(table)
