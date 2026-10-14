"""
Pins the `tidemark fetch` commands, covering which gauges `gauges` fetches,
the flags it passes each one, how many it fetches at once, and what it
prints for each, the passes `swot` lists, downloads, and keeps, the login
it reads or asks for and the table it writes, and the names and the answers
each refuses.
"""

from collections.abc    import Callable
from common.cli         import Step, invoke
from common.credentials import account, rejection, unavailable
from common.granules    import Archive, listed
from concurrent.futures import ThreadPoolExecutor
from importlib          import import_module
from pyarrow            import ArrowInvalid
from pytest             import MonkeyPatch, fixture, mark
from re                 import escape, search
from requests           import HTTPError
from threading          import Barrier
from unittest.mock      import MagicMock

from tidemark.gauges.catalog    import Catalog
from tidemark.gauges.frames     import KEY
from tidemark.gauges.series     import Extent, Fetch, Series
from tidemark.identity.logs     import pool
from tidemark.identity.terminal import Unit
from tidemark.storage.store     import Store
from tidemark.swot.schemas      import Granule, Listing

type Asked     = tuple[str, bool]
type Searching = Callable[..., None]


@fixture
def archive(
    archive      : Archive,
    authenticate : MagicMock,
    data         : Store,
    monkeypatch  : MonkeyPatch
) -> Archive:
    """
    Takes the stand-in for PO.DAAC's archive and points every source of a
    login at a login Earthdata accepts, with every fetch landing under the
    test's own data root, run from the folder holding it, so the folder a
    closing names reads `data/swot/...` on one line.
    """
    authenticate.return_value = account(token="token")
    monkeypatch.chdir(data.root.parent)

    return archive


@fixture
def fetching(monkeypatch: MonkeyPatch) -> list[Asked]:
    """
    Stands in for each series' fetch, so the command runs without a request
    reaching the ERDDAP.

    Returns:
        The station and the refresh each fetch was given, in the order the
        fetches ran.
    """
    asked: list[Asked] = []

    def fetch(series: Series, *, refresh: bool) -> Fetch:
        """
        Records what `series` was fetched with and returns a fetch of it
        that added one reading.
        """
        asked.append((series.station, refresh))
        return landed(series)

    monkeypatch.setattr(Series, "fetch", fetch)

    return asked


@fixture
def granules() -> list[Granule]:
    """
    Lists the two passes the search lists in every case below that lists
    any.
    """
    return listed(214, 242)


@fixture
def listing(
    data        : Store,
    granules    : list[Granule],
    monkeypatch : MonkeyPatch
) -> Searching:
    """
    Answers the search with the passes given, the two in `granules` unless
    a case names others, so no case reaches Earthdata, with every fetch
    landing under the test's own data root.

    Returns:
        A function setting what the search lists.
    """
    def answer(listed: list[Granule] | None = None):
        """
        Makes the search list `listed`, or `granules` when nothing is given.
        """
        found = granules if listed is None else listed
        monkeypatch.setattr(
            Listing,
            "searched",
            classmethod(lambda cls, subset: cls(found))
        )

    answer()

    return answer


@fixture
def threaded(monkeypatch: MonkeyPatch):
    """
    Settles every part a fetch keeps on threads in place of the pool of
    processes the command opens, which serve the same calls without starting
    a process.
    """
    monkeypatch.setattr(import_module("tidemark.cli.fetch"), "pool", ThreadPoolExecutor)


def landed(series: Series) -> Fetch:
    """
    Writes a fetch of `series` that added one reading to a series holding
    none before it.
    """
    return Fetch(
        added     = 1,
        directory = series.directory,
        extent    = Extent(first=None, last=None, rows=1),
        station   = series.station
    )


def ledger(
    *,
    fetched : int,
    samples : int,
    empty   : int = 0,
    failed  : int = 0,
    kept    : int = 0
) -> str:
    """
    Writes the closing a fetch of the two passes `granules` lists ends on,
    as `CliRun.unwrapped` reads it, a pattern leaving the time it took open:
    the folder it fetched into, the ledger's rows, the page that explains
    the passes, and the task that reads them next.
    """
    rows = " ".join(
        [
            "listed 2 pass over 50 km reaches",
            f"fetched {fetched} pass",
            f"kept {kept} pass from an earlier fetch",
            f"empty {empty} pass no sample in reach",
            *([f"failed {failed} pass"] if failed else []),
            f"samples.parquet {samples} sample"
        ]
    )

    return (
        rf"Fetched data/swot/SWOT_L2_LR_SSH_D/Expert/ \d+:\d\d:\d\d count each note ─+ "
        rf"{escape(rows)} Read tidemark\.fyi/sources/swot Next mise run data:schedule$"
    )


@mark.parametrize(
    "failure",
    [
        ArrowInvalid("Parquet magic bytes not found in footer"),
        HTTPError("502 Server Error: Bad Gateway")
    ],
    ids = ["not parquet", "refused"]
)
def test_fetch_names_a_gauge_that_failed_and_fetches_every_other(
    failure     : Exception,
    monkeypatch : MonkeyPatch
):
    """
    Asserts that a gauge whose fetch the server refused, or answered with a
    file that is not Parquet, is named on a failure line of its own, beside
    the fetch that tries it again, while every gauge after it is still
    fetched and printed, and that the command then exits 1.
    """
    def fetch(series: Series, *, refresh: bool) -> Fetch:
        """
        Fails the Saco gauge and fetches any other.
        """
        if series.station == "USGS_tide_Saco_ME":
            raise failure
        return landed(series)

    monkeypatch.setattr(Series, "fetch", fetch)
    result = invoke("fetch", "gauges", "USGS_tide_Saco_ME", "Hohonu_tide_Bath_ME")

    assert result.code == 1
    assert result.reported == (
        f"Failed ▌ USGS_tide_Saco_ME {failure} · mise run data:fetch:gauges -- "
        "USGS_tide_Saco_ME"
    )
    assert "Fetched Hohonu_tide_Bath_ME 1" in result.unwrapped
    assert "USGS_tide_Saco_ME" not in result.unwrapped


@mark.usefixtures("fetching")
def test_fetch_counts_gauges_in_its_progress_bar(opened: list[Step]):
    """
    Asserts that the bar a gauge fetch draws counts every gauge it fetches,
    under `Fetching`.
    """
    invoke("fetch", "gauges", "USGS_tide_Saco_ME", "Hohonu_tide_Bath_ME")

    assert opened == [("Fetching", 2, Unit.GAUGE)]


def test_fetch_fetches_each_named_gauge_and_prints_its_row_in_turn(
    fetching: list[Asked]
):
    """
    Asserts that each gauge named on the command line is fetched once,
    however often it is named, with the refresh the flag gives, and that the
    row each fetch lands as prints under the column names in the order the
    gauges were first named.
    """
    result = invoke(
        "fetch",
        "gauges",
        "USGS_tide_Saco_ME",
        "Hohonu_tide_Bath_ME",
        "USGS_tide_Saco_ME",
        "--refresh"
    )

    assert result.code == 0
    assert result.errors == ""
    assert [line.rstrip() for line in result.output.splitlines()[2:4]] == [
        f"  Fetched   {station:<19}{' ' * 11}1"
        for station in ("USGS_tide_Saco_ME", "Hohonu_tide_Bath_ME")
    ]
    assert search(
        r" 2 \d+:\d\d:\d\d Read tidemark\.fyi/sources/series$",
        result.unwrapped
    )
    assert sorted(fetching) == [
        ("Hohonu_tide_Bath_ME", True),
        ("USGS_tide_Saco_ME", True)
    ]


@mark.usefixtures("listing", "threaded")
def test_fetching_again_downloads_only_the_passes_that_failed(
    archive  : Archive,
    granules : list[Granule]
):
    """
    Asserts that a pass whose download fails leaves the others in place and
    the table written from them, exits 1 naming how many failed, and is the
    only pass the next fetch downloads.
    """
    archive.failing = {granules[1].name}
    failed          = invoke("fetch", "swot", "--threads", "2")
    archive.failing.clear()
    archive.asked.clear()
    result = invoke("fetch", "swot")

    assert failed.code == 1
    assert search(ledger(failed=1, fetched=1, samples=6), failed.unwrapped)
    assert failed.reported == (
        "Failed ▌ 1 pass failed to fetch · mise run data:fetch:swot"
    )
    assert result.code == 0
    assert archive.asked == [granules[1].name]
    assert search(ledger(fetched=1, kept=1, samples=12), result.unwrapped)


@mark.usefixtures("archive", "listing", "threaded")
def test_fetching_again_keeps_every_pass_without_logging_in(authenticate: MagicMock):
    """
    Asserts that a second fetch downloads nothing and reads no login, since
    every listed pass is already present.
    """
    invoke("fetch", "swot")
    authenticate.side_effect = unavailable()

    result = invoke("fetch", "swot")

    assert result.code == 0
    assert search(ledger(fetched=0, kept=2, samples=12), result.unwrapped)


@mark.usefixtures("archive", "listing", "prompted", "terminal", "threaded")
def test_fetching_asks_for_a_login_at_a_terminal_where_none_is_saved():
    """
    Asserts that a fetch run at a terminal with no login saved opens the
    prompt `tidemark login earthdata` opens, prints the line that command
    prints, and goes on to download every pass.
    """
    result = invoke("fetch", "swot")

    assert result.code == 0
    assert "Logged in to NASA Earthdata as jybbs, with a token that expires on" in (
        result.unwrapped
    )
    assert search(ledger(fetched=2, samples=12), result.unwrapped)


@mark.usefixtures("listing", "terminal", "typed")
def test_fetching_at_a_terminal_stops_on_a_login_earthdata_rejects(
    archive      : Archive,
    authenticate : MagicMock
):
    """
    Asserts that a fetch run at a terminal with no login saved exits 1,
    downloading nothing, where Earthdata rejects the login typed at the
    prompt `tidemark login earthdata` opens.
    """
    authenticate.side_effect = [unavailable(), unavailable(), rejection()]
    result = invoke("fetch", "swot")

    assert result.code == 1
    assert result.refused.startswith(
        "NASA Earthdata rejected the login typed at the prompt (rejected), so "
        "nothing was written."
    )
    assert archive.asked == []


@mark.usefixtures("listing", "threaded")
def test_fetching_counts_a_pass_holding_no_sample_within_reach(
    archive  : Archive,
    granules : list[Granule]
):
    """
    Asserts that a pass whose footprint touches the box but holds no sample
    within reach of a gauge is kept and counted apart, with the table
    written from the other pass alone.
    """
    archive.remote = {granules[0].name}
    result         = invoke("fetch", "swot")

    assert result.code == 0
    assert search(ledger(empty=1, fetched=2, samples=6), result.unwrapped)


@mark.usefixtures("listing", "threaded")
def test_fetching_counts_passes_in_its_progress_bar(
    archive  : Archive,
    granules : list[Granule],
    opened   : list[Step]
):
    """
    Asserts that a fetch waits under `Listing` and `Writing` with no count,
    and that its bar counts toward the passes it requests rather than their
    bytes, so a rerun counts toward only the passes still missing.
    """
    archive.failing = {granules[1].name}
    invoke("fetch", "swot")
    archive.failing.clear()
    invoke("fetch", "swot")

    assert opened == [
        ("Listing", None, None),
        ("Fetching", 2, Unit.PASS),
        ("Writing", None, None),
        ("Listing", None, None),
        ("Fetching", 1, Unit.PASS),
        ("Writing", None, None)
    ]


@mark.usefixtures("archive", "listing")
def test_fetching_downloads_every_listed_pass_and_writes_their_samples(
    data        : Store,
    granules    : list[Granule],
    monkeypatch : MonkeyPatch
):
    """
    Asserts that a first fetch downloads both passes into the directory of
    the Expert file and writes their samples beside them, settling the parts
    and writing the table on the one pool of worker processes `pool` opens.
    """
    opened = MagicMock(wraps=pool)
    monkeypatch.setattr(import_module("tidemark.cli.fetch"), "pool", opened)
    result  = invoke("fetch", "swot")
    fetched = data.root / "swot" / "SWOT_L2_LR_SSH_D" / "Expert"

    opened.assert_called_once_with()
    assert result.code == 0
    assert search(ledger(fetched=2, samples=12), result.unwrapped)
    assert sorted(path.name for path in fetched.iterdir()) == [
        *sorted(granule.name for granule in granules),
        "manifest.json", "samples.parquet"
    ]


@mark.usefixtures("listing")
def test_fetching_refuses_a_login_earthdata_rejects(authenticate: MagicMock):
    """
    Asserts that a saved login Earthdata rejects ends the fetch with one
    line carrying what Earthdata answered.
    """
    authenticate.side_effect = rejection("invalid_credentials")
    result = invoke("fetch", "swot")

    assert result.code == 1
    assert result.refused.startswith(
        "NASA Earthdata rejected the saved login (invalid_credentials), so nothing was "
        "downloaded."
    )


def test_fetch_fetches_two_gauges_at_a_time(monkeypatch: MonkeyPatch):
    """
    Asserts that the gauges are fetched through a pool of two workers, and
    that two fetches run at once, each waiting for the other to start before
    either finishes.
    """
    sizes  = []
    paired = Barrier(2, timeout=10)

    class Pool(ThreadPoolExecutor):
        """
        A pool recording how many workers it was opened with.
        """

        def __init__(self, max_workers: int):
            """
            Records `max_workers` and opens the pool.
            """
            sizes.append(max_workers)
            super().__init__(max_workers)

    def fetch(series: Series, **_) -> Fetch:
        """
        Waits for a second fetch to join this one.
        """
        paired.wait()
        return landed(series)

    monkeypatch.setattr(import_module("tidemark.cli.fetch"), "ThreadPoolExecutor", Pool)
    monkeypatch.setattr(Series, "fetch", fetch)

    assert invoke("fetch", "gauges", *Catalog.shipped().erddap[KEY][:4]).code == 0
    assert sizes == [2]


@mark.usefixtures("listing", "threaded")
def test_fetching_refuses_when_every_download_fails(
    archive  : Archive,
    data     : Store,
    granules : list[Granule]
):
    """
    Asserts that a fetch left holding no pass at all writes no table and
    exits 1.
    """
    archive.failing = {granule.name for granule in granules}
    result          = invoke("fetch", "swot")

    assert result.code == 1
    assert result.reported == (
        "Failed ▌ 2 passes failed to fetch · mise run data:fetch:swot"
    )
    assert not list(data.root.rglob("samples.parquet"))


@mark.parametrize("terminal", [False], ids=["detached"], indirect=True)
@mark.usefixtures("listing", "terminal")
def test_fetching_refuses_without_a_saved_login_where_no_terminal_can_answer(
    authenticate: MagicMock
):
    """
    Asserts that a fetch with passes to download, no login saved, and no
    terminal to type one at exits 1 naming the task that saves one.
    """
    authenticate.side_effect = unavailable()
    result = invoke("fetch", "swot")

    assert result.code == 1
    assert result.refused.startswith(
        "No NASA Earthdata login is saved, so nothing was downloaded. · Run `mise run "
        "data:login:earthdata`"
    )


@mark.usefixtures("service", "threaded")
def test_fetching_requests_the_lines_of_each_pass_the_opendap_service_serves(
    archive : Archive,
    listing : Searching
):
    """
    Asserts that every listed pass the OPeNDAP service serves is fetched
    through it, with nothing downloaded whole, and counted and written into
    the table as a whole download would be.
    """
    listing(listed(214, 242, served=True))
    result = invoke("fetch", "swot")

    assert result.code == 0
    assert search(ledger(fetched=2, samples=12), result.unwrapped)
    assert archive.asked == []


def test_fetch_refuses_a_gauge_the_erddap_publishes_no_series_for(
    fetching: list[Asked]
):
    """
    Asserts that a name the catalog files no ERDDAP series under, a NOAA
    station among them, exits 1 on a failure line naming it, over the gauges
    the ERDDAP does publish, and that nothing is fetched, not even the names
    it knows.
    """
    result = invoke("fetch", "gauges", "Hohonu_tide_Bath_ME", "NWLON_8418150")

    assert result.code == 1
    assert result.reported == (
        "Failed ▌ NWLON_8418150 no series on the ERDDAP · mise run "
        f"data:fetch:gauges -- GAUGE Gauges {' '.join(Catalog.shipped().erddap[KEY])}"
    )
    assert fetching == []


def test_fetch_without_a_name_fetches_every_gauge_the_erddap_publishes_whole(
    fetching: list[Asked]
):
    """
    Asserts that naming no gauge fetches every gauge whose series the
    NERACOOS ERDDAP publishes, each from its first reading and without
    a refresh.
    """
    invoke("fetch", "gauges")

    assert sorted(fetching) == [
        (station, False) for station in sorted(Catalog.shipped().erddap[KEY])
    ]


def test_fetching_refuses_when_earthdata_lists_no_pass(
    data    : Store,
    listing : Searching
):
    """
    Asserts that a search listing no pass over the box around the gauges
    writes nothing and exits 1 on a failure line naming the collection, the
    reach, and the setting that names the collection.
    """
    listing([])
    result = invoke("fetch", "swot")

    assert result.code == 1
    assert result.reported == (
        "Failed ▌ SWOT_L2_LR_SSH_D lists no pass over the box around every gauge's 50 "
        "km reach · set collection-short-name under [tool.tidemark]"
    )
    assert not (data.root / "swot").exists()
