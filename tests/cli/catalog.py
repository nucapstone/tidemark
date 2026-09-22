"""
Pins the `tidemark catalog` command, covering what it writes, what it
reports under `--check`, and the status each mode exits with.
"""

from collections.abc  import Callable
from common.cli       import invoke
from pandas           import read_parquet
from pathlib          import Path
from pytest           import CaptureFixture, MonkeyPatch, fixture, mark
from syrupy.assertion import SnapshotAssertion

from tidemark.gauges.catalog import Catalog
from tidemark.gauges.frames  import StationSchema


@fixture
def assembling(monkeypatch: MonkeyPatch) -> Callable[[Catalog], None]:
    """
    Returns a function pointing `Catalog.assembled` at the catalog it is
    given, so a test poses what a rebuild would return without a request.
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


@mark.parametrize(
    "dropped, expected",
    [(0, 0), (1, 1)],
    ids = ["matching", "drifted"]
)
def test_catalog_command_exits_on_whether_the_table_matches(
    assembling : Callable,
    dropped    : int,
    expected   : int,
    shipped    : Path
):
    """
    Asserts that `tidemark catalog --check` exits zero when the live answer
    matches the shipped table and 1 when a station has gone from it.
    """
    assembling(Catalog(stations=Catalog.shipped().stations.iloc[dropped:]))

    assert invoke("catalog", "--check").code == expected


def test_catalog_command_reports_every_notice_above_the_drift(
    assembling : Callable,
    capsys     : CaptureFixture,
    shipped    : Path
):
    """
    Asserts that `tidemark catalog --check` prints each notice the rebuild
    gathered above each line of drift, so a reader sees what the rebuild
    could not read from the services beside what changed, rather than only
    the exit status.
    """
    stations = Catalog.shipped().stations
    assembling(
        Catalog(
            notices  = ["Greenstream_tide_ME_BKS maps to no Hohonu station"],
            stations = stations.iloc[1:]
        )
    )

    assert invoke("catalog", "--check").code == 1

    assert capsys.readouterr().out.splitlines() == [
        "Greenstream_tide_ME_BKS maps to no Hohonu station",
        f"{stations.index[0]} is in the table and absent from the services"
    ]


def test_catalog_command_writes_only_when_it_is_not_checking(
    assembling : Callable,
    shipped    : Path
):
    """
    Asserts that a rebuild writes the assembled table with the index and
    the column order the catalog defines, and that the check mode leaves the
    file exactly as it found it.

    The table the rebuild returns drops a station, so a write during the
    check mode changes the file. Writing the committed table back would not,
    because `to_parquet` reproduces that file as it found it.
    """
    table  = Catalog.shipped().stations.iloc[1:]
    before = shipped.read_bytes()

    assembling(Catalog(stations=table))
    invoke("catalog", "--check")

    assert shipped.read_bytes() == before
    assert invoke("catalog").output.strip() == f"Wrote {len(table)} stations"
    assert shipped.read_bytes() != before
    written = read_parquet(shipped)

    assert list(written.columns) == StationSchema.columns()
    assert written.index.name    == "station"
    assert len(written)          == len(table)


def test_catalog_help_text(snapshot: SnapshotAssertion):
    """
    Asserts that `tidemark catalog --help` exits zero and prints the help
    text the fixture file holds, so a change to the `--check` help text is
    reviewed as a diff.
    """
    result = invoke("catalog", "--help")

    assert result.code == 0
    assert result.output == snapshot
