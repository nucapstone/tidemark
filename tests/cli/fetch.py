"""
Pins the `tidemark fetch` commands, covering which gauges `gauges` fetches,
the flags it passes each one, how many it fetches at once, and what it
prints for each, the passes `swot` lists, downloads, and keeps, the login
it reads or asks for and the table it writes, and the names and the answers
each refuses, the answers `geoid` refuses to keep, the refusal `gnss` names,
and the closing each of the two prints once it fetches or keeps.
"""

from collections.abc    import Callable, Iterable
from common.cli         import CliRun, Step, invoke
from common.credentials import account, rejection, unavailable
from common.granules    import Archive, kin, ledger, listed
from common.midas       import line
from common.series      import saved_levels, whole_month
from common.services    import Answered, Answering
from concurrent.futures import ThreadPoolExecutor
from hashlib            import sha256
from importlib          import import_module
from polars             import read_parquet
from pyarrow            import ArrowInvalid
from pytest             import MonkeyPatch, fixture, mark, param
from re                 import escape, search
from requests           import ConnectionError as Unreachable, HTTPError
from rich.prompt        import Confirm
from rich.style         import Style
from threading          import Barrier
from unittest.mock      import MagicMock, Mock, call

from tidemark.cli.fetch         import estimated
from tidemark.gauges.catalog    import Catalog
from tidemark.gauges.exceptions import Unreferenced
from tidemark.gauges.frames     import KEY
from tidemark.gauges.ranges     import Extent, Range
from tidemark.gauges.schemas    import Fetched
from tidemark.gauges.series     import CoopsSeries, ErddapSeries, Fetch, Series, UsgsSeries
from tidemark.geodesy.geoid     import GeoidGrid
from tidemark.identity.terminal import Notice, Unit
from tidemark.pipeline.config   import Variant
from tidemark.storage.store     import Store
from tidemark.swot.schemas      import Granule, Listing

type Asked     = tuple[str, bool]
type Searching = Callable[..., None]


@fixture
def archive(archive: Archive, authenticate: MagicMock, landing: Store) -> Archive:
    """
    Takes the stand-in for PO.DAAC's archive and points every source of a
    login at a login Earthdata accepts, with every fetch landing under the
    test's own data root.
    """
    authenticate.return_value = account(token="token")

    return archive


@fixture
def fetching(landing: Store, monkeypatch: MonkeyPatch) -> list[Asked]:
    """
    Stands in for each gauge's fetch from the ERDDAP or from the USGS Water
    Data API, for the gage datum each USGS gauge is noted for, which no
    case reads as unsurveyed, and for the months a NOAA station asks for and
    saves, so the command runs without a request reaching any service, with
    every fetch landing under the test's own data root.

    Returns:
        The station and the refresh each fetch was given, in the order the
        fetches ran.
    """
    asked: list[Asked] = []

    def fetch(series: ErddapSeries, *, refresh: bool) -> Fetch:
        """
        Records what `series` was fetched with and returns a fetch of it
        that added one reading.
        """
        asked.append((series.station, refresh))
        return landed(series)

    def months(series: CoopsSeries, *, refresh: bool) -> list[Range]:
        """
        Records what `series` was asked with and names one month for it.
        """
        asked.append((series.station, refresh))
        return [whole_month(2025, 6)]

    def save(self: CoopsSeries, months: Iterable[Range]) -> Fetch:
        """
        Reads each month it is handed and returns a fetch of the station
        that added one reading for each.
        """
        return landed(self, added=len(list(months)))

    monkeypatch.setattr(CoopsSeries, "months", months)
    monkeypatch.setattr(CoopsSeries, "save", save)
    monkeypatch.setattr(ErddapSeries, "fetch", fetch)
    monkeypatch.setattr(UsgsSeries, "fetch", fetch)
    monkeypatch.setattr(UsgsSeries, "unsurveyed", None)

    return asked


@fixture
def granules() -> list[Granule]:
    """
    Lists the two passes the search lists in every case below that lists
    any.
    """
    return listed(214, 242)


@fixture
def landing(data: Store, monkeypatch: MonkeyPatch) -> Store:
    """
    Lands every fetch under the test's own data root, run from the folder
    holding it, so the folder a ledger names reads `data/...` on one line.

    Returns:
        `data`.
    """
    monkeypatch.chdir(data.root.parent)

    return data


@fixture
def large(monkeypatch: MonkeyPatch, terminal: None) -> MagicMock:
    """
    Makes every fetch large enough to ask before it requests a pass, by
    lowering the gigabytes it asks from to none, at the terminal `terminal`
    attaches, and stands in for the prompt, which answers no.

    Returns:
        The prompt, which a case answers through `return_value`, or whose
        input it ends through `side_effect`, as a Ctrl-D does.
    """
    asked = MagicMock(return_value=False)
    monkeypatch.setattr(import_module("tidemark.cli.fetch"), "ASKED_FROM", 0)
    monkeypatch.setattr(Confirm, "ask", asked)

    return asked


@fixture
def listing(
    data        : Store,
    granules    : list[Granule],
    monkeypatch : MonkeyPatch
) -> Searching:
    """
    Answers the search with the passes given, the two in `granules` unless a
    case names others, each in the file the search names, so no case reaches
    Earthdata, with every fetch landing under the test's own data root.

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
            classmethod(
                lambda cls, subset: cls(
                    [kin(granule, subset.variant) for granule in found]
                )
            )
        )

    answer()

    return answer


def closing(variant: Variant, **counts: int) -> str:
    """
    Writes the closing a fetch of the two passes `granules` lists in the
    file `variant` names ends on, as `CliRun.unwrapped` reads it, a pattern
    leaving the time it took open: the folder it fetched into and the
    ledger's rows, which `ledger` writes from `counts`.
    """
    return (
        rf"Fetched data/swot/SWOT_L2_LR_SSH_D/{variant}/ \d+:\d\d:\d\d count each note "
        rf"─+ {escape(ledger(**counts))}"
    )


def estimate(result: CliRun) -> str:
    """
    Reads what a gauge fetch prints above its ledger's column names, which
    is the notice naming about how long its months from NOAA take, as one
    line, or nothing where it prints none.
    """
    return result.unwrapped.partition("gauge fetched from to")[0].strip()


def landed(series: Series, *, added: int = 1) -> Fetch:
    """
    Writes a fetch of `series` that added `added` readings to a series
    holding none before it.
    """
    return Fetch(
        added     = added,
        directory = series.directory,
        extent    = Extent(first=None, last=None, rows=added),
        station   = series.station
    )


def test_fetch_fetches_each_named_gauge_and_prints_its_row_in_turn(
    fetching: list[Asked]
):
    """
    Asserts that each gauge named on the command line is fetched once,
    however often it is named, with the refresh the flag gives, a NOAA
    station through the months it asks for, and that the row each fetch
    lands as prints under the column names in the order the gauges were
    first named, every gauge fetched from the ERDDAP ahead of every USGS
    gauge and every USGS gauge ahead of every NOAA station.
    """
    result = invoke(
        "fetch",
        "gauges",
        "NWLON_8418150",
        "USGS_tide_Saco_ME",
        "Hohonu_tide_Bath_ME",
        "USGS_tide_Saco_ME",
        "--refresh"
    )

    assert result.code == 0
    assert [line.rstrip() for line in result.output.splitlines()[3:6]] == [
        f"  Fetched   {station:<19}{' ' * 12}1"
        for station in ("Hohonu_tide_Bath_ME", "USGS_tide_Saco_ME", "NWLON_8418150")
    ]
    assert search(
        r" 3 \d+:\d\d:\d\d Read tidemark\.fyi/data/series$",
        result.unwrapped
    )
    assert sorted(fetching) == [
        ("Hohonu_tide_Bath_ME", True),
        ("NWLON_8418150", True),
        ("USGS_tide_Saco_ME", True)
    ]


@mark.parametrize(
    "failure",
    [
        param(
            ArrowInvalid("Parquet magic bytes not found in footer"),
            id = "not parquet"
        ),
        param(HTTPError("502 Server Error: Bad Gateway"), id="refused")
    ]
)
@mark.parametrize(
    "kind, method, station",
    [
        param(ErddapSeries, "fetch", "Greenstream_tide_ME_BKS", id="erddap"),
        param(CoopsSeries, "months", "NWLON_8418150", id="noaa"),
        param(UsgsSeries, "fetch", "USGS_tide_Saco_ME", id="usgs")
    ]
)
@mark.usefixtures("fetching")
def test_fetch_names_a_gauge_that_failed_and_fetches_every_other(
    failure     : Exception,
    kind        : type,
    method      : str,
    monkeypatch : MonkeyPatch,
    station     : str
):
    """
    Asserts that a gauge whose fetch the server refused, or answered with a
    file that is not Parquet, is named on a failure line of its own, beside
    the fetch that tries it again, while every other gauge is still fetched
    and printed, a NOAA station's and a USGS gauge's as much as one fetched
    from the ERDDAP, and that the command then exits 1.
    """
    def fail(series: CoopsSeries | ErddapSeries | UsgsSeries, **_: object) -> Fetch:
        """
        Fails the fetch of the gauge `station` names as its service did, and
        fetches any other.
        """
        if series.station == station:
            raise failure
        return landed(series)

    monkeypatch.setattr(kind, method, fail)
    result = invoke("fetch", "gauges", station, "Hohonu_tide_Bath_ME")

    assert result.code == 1
    assert result.reported == (
        f"Failed ▌ {station} {failure} · mise run data:fetch:gauges -- {station}"
    )
    assert "Fetched Hohonu_tide_Bath_ME 1" in result.unwrapped
    assert station not in result.unwrapped


@mark.parametrize(
    "months, reason",
    [
        param(1, "1 month to fetch, about 0:01:00", id="one"),
        param(1561, "1,561 months to fetch, about 0:17:00", id="every station")
    ]
)
def test_a_fetch_names_about_how_long_its_months_from_noaa_take(
    months : int,
    reason : str
):
    """
    Asserts that the notice a fetch prints before asking NOAA for its months
    names how many there are and about how long they take, at the pace a
    whole fetch of every NOAA station measured.
    """
    assert estimated(months) == Notice(item="CO-OPS", reason=reason)


@mark.usefixtures("fetching")
def test_fetch_names_how_long_noaa_takes_before_asking_for_stations_holding_nothing():
    """
    Asserts that a fetch of NOAA stations holding no month prints how many
    months it asks NOAA for and about how long they take.
    """
    result = invoke(
        "fetch",
        "gauges",
        "NWLON_8418150",
        "8419317",
        "Hohonu_tide_Bath_ME"
    )

    assert estimate(result) == "Notice ▌ CO-OPS 2 months to fetch, about 0:01:00"


@mark.parametrize(
    "flags, line",
    [
        param([], "", id="holding a month"),
        param(
            ["--refresh"],
            "Notice ▌ CO-OPS 1 month to fetch, about 0:01:00",
            id = "refresh"
        )
    ]
)
@mark.usefixtures("clone", "fetching")
def test_fetch_names_how_long_a_station_holding_a_month_takes_under_refresh_alone(
    answering : Answering,
    catalog   : Catalog,
    flags     : list[str],
    line      : str
):
    """
    Asserts that a fetch of a NOAA station already holding a month prints no
    estimate unless `--refresh` asks for its whole series again.
    """
    saved_levels(
        answering,
        whole_month(2025, 6),
        catalog.series("NWLON_8418150")[0],
        ("2025-06-01 00:00", 1.0, "v")
    )

    assert estimate(invoke("fetch", "gauges", *flags, "NWLON_8418150")) == line


@mark.usefixtures("clone", "fetching")
def test_fetch_names_how_long_noaa_takes_where_any_station_holds_nothing(
    answering : Answering,
    catalog   : Catalog
):
    """
    Asserts that a fetch of a NOAA station holding a month beside one
    holding none prints the estimate for the months both ask NOAA for.
    """
    saved_levels(
        answering,
        whole_month(2025, 6),
        catalog.series("NWLON_8418150")[0],
        ("2025-06-01 00:00", 1.0, "v")
    )

    assert estimate(invoke("fetch", "gauges", "NWLON_8418150", "8419317")) == (
        "Notice ▌ CO-OPS 2 months to fetch, about 0:01:00"
    )


@mark.usefixtures("clone", "fetching")
def test_fetch_names_how_long_noaa_takes_once_a_station_records_another_request(
    answering : Answering,
    catalog   : Catalog
):
    """
    Asserts that a fetch of a NOAA station holding a month under another
    request than it is fetched with prints the estimate, since NOAA is asked
    for the station's whole record again.
    """
    portland = catalog.series("NWLON_8418150")[0]
    saved_levels(
        answering,
        whole_month(2025, 6),
        portland,
        ("2025-06-01 00:00", 1.0, "v")
    )
    manifest = Store.manifest(portland.directory)
    manifest.write_text(manifest.read_text().replace('"stnd"', '"mllw"'))

    assert estimate(invoke("fetch", "gauges", "NWLON_8418150")) == (
        "Notice ▌ CO-OPS 1 month to fetch, about 0:01:00"
    )


@mark.usefixtures("fetching")
def test_fetch_names_no_estimate_where_no_month_is_asked_for(monkeypatch: MonkeyPatch):
    """
    Asserts that a fetch of a NOAA station holding nothing prints no
    estimate where the station asks NOAA for no month.
    """
    monkeypatch.setattr(CoopsSeries, "months", lambda series, *, refresh: [])

    assert estimate(invoke("fetch", "gauges", "NWLON_8418150")) == ""


@mark.parametrize(
    "gauges, steps",
    [
        param(
            ["Greenstream_tide_ME_BKS", "Hohonu_tide_Bath_ME"],
            [("Fetching", 2, Unit.GAUGE)],
            id = "erddap"
        ),
        param(
            ["USGS_tide_Saco_ME", "Hohonu_tide_Bath_ME"],
            [("Fetching", 2, Unit.GAUGE)],
            id = "usgs"
        ),
        param(
            ["Hohonu_tide_Bath_ME", "NWLON_8418150"],
            [("Fetching", 2, Unit.GAUGE), ("Fetching", 1, Unit.MONTH)],
            id = "noaa"
        )
    ]
)
@mark.usefixtures("fetching")
def test_fetch_counts_gauges_and_noaa_months_in_its_progress_bar(
    gauges : list[str],
    opened : list[Step],
    steps  : list[Step]
):
    """
    Asserts that the bar a gauge fetch draws counts every gauge it fetches
    under `Fetching`, beside a second row counting the months it asks NOAA
    for wherever it asks for any.
    """
    invoke("fetch", "gauges", *gauges)

    assert opened == steps


def test_fetch_fetches_two_gauges_at_a_time(catalog: Catalog, monkeypatch: MonkeyPatch):
    """
    Asserts that the gauges fetched from the ERDDAP and the USGS gauges each
    go through a pool of two workers beside a pool of the default size for
    the NOAA stations, and that two fetches run at once, each waiting for
    the other to start before either finishes.
    """
    paired = Barrier(2, timeout=10)
    pools  = Mock(wraps=ThreadPoolExecutor)

    def fetch(series: ErddapSeries, **_) -> Fetch:
        """
        Waits for a second fetch to join this one.
        """
        paired.wait()
        return landed(series)

    monkeypatch.setattr(
        import_module("tidemark.cli.fetch"),
        "ThreadPoolExecutor",
        pools
    )
    monkeypatch.setattr(ErddapSeries, "fetch", fetch)

    assert invoke("fetch", "gauges", *catalog.low_cost[KEY][:4]).code == 0
    assert pools.call_args_list == [call(2), call(2), call()]


def test_fetch_refuses_a_name_the_station_catalog_does_not_list(
    catalog  : Catalog,
    fetching : list[Asked]
):
    """
    Asserts that a name the station catalog does not list exits 1 on a
    failure line naming it, over the gauges the catalog does list, and that
    nothing is fetched, not even the names the catalog lists.
    """
    result = invoke("fetch", "gauges", "Hohonu_tide_Bath_ME", "NWLON_0000000")

    assert result.code == 1
    assert result.reported == (
        "Failed ▌ NWLON_0000000 not in the station catalog · mise run "
        f"data:fetch:gauges -- GAUGE Gauges {' '.join(catalog.stations[KEY])}"
    )
    assert fetching == []


def test_fetch_without_a_name_fetches_every_gauge_the_catalog_lists(
    catalog  : Catalog,
    fetching : list[Asked]
):
    """
    Asserts that naming no gauge fetches every gauge the station catalog
    lists, the NOAA stations among them, each without a refresh.
    """
    invoke("fetch", "gauges")

    assert sorted(fetching) == [
        (station, False) for station in sorted(catalog.stations[KEY])
    ]


def test_fetching_refuses_when_earthdata_lists_no_pass(
    data    : Store,
    listing : Searching
):
    """
    Asserts that a search listing no pass over the box around the gauges
    writes nothing and exits 1 on a failure line for each file naming its
    reach and the setting that names the collection.
    """
    listing([])
    result = invoke("fetch", "swot")

    assert result.code == 1
    assert result.reported == " ".join(
        f"Failed ▌ Level 2 {variant} NASA Earthdata lists no pass over the box around "
        "every gauge's 50 km reach · set collection-short-name under [tool.tidemark]"
        for variant in (Variant.EXPERT, Variant.UNSMOOTHED)
    )
    assert not (data.root / "swot").exists()


@mark.usefixtures("listing", "threaded")
def test_fetching_again_downloads_only_the_passes_that_failed(
    archive  : Archive,
    granules : list[Granule]
):
    """
    Asserts that a pass whose download fails leaves the others in place and
    the table written from them, exits 1 on a failure line naming the file
    and how many of its passes failed, and is the only pass the next fetch
    downloads.
    """
    archive.failing = {granules[1].name}
    failed          = invoke("fetch", "swot", "--threads", "2")
    archive.failing.clear()
    archive.asked.clear()
    result = invoke("fetch", "swot")

    assert failed.code == 1
    assert search(
        fetches(
            expert = closing(
                failed  = 1,
                fetched = 1,
                samples = 6,
                variant = Variant.EXPERT
            )
        ),
        failed.unwrapped
    )
    assert failed.reported == (
        "Failed ▌ Level 2 Expert 1 pass failed to fetch · mise run data:fetch:swot l2"
    )
    assert result.code == 0
    assert archive.asked == [granules[1].name]
    assert search(
        fetches(
            expert = closing(
                fetched = 1,
                kept    = 1,
                samples = 12,
                variant = Variant.EXPERT
            ),
            unsmoothed = closing(
                fetched = 0,
                kept    = 2,
                samples = 24,
                variant = Variant.UNSMOOTHED
            )
        ),
        result.unwrapped
    )


@mark.usefixtures("archive", "listing", "threaded")
def test_fetching_again_keeps_every_pass_without_logging_in(authenticate: MagicMock):
    """
    Asserts that a second fetch downloads nothing and reads no login, since
    every listed pass of either file is already present.
    """
    invoke("fetch", "swot")
    authenticate.side_effect = unavailable()

    result = invoke("fetch", "swot")

    assert result.code == 0
    assert search(
        fetches(
            expert = closing(
                fetched = 0,
                kept    = 2,
                samples = 12,
                variant = Variant.EXPERT
            ),
            unsmoothed = closing(
                fetched = 0,
                kept    = 2,
                samples = 24,
                variant = Variant.UNSMOOTHED
            )
        ),
        result.unwrapped
    )


@mark.usefixtures("archive", "listing", "prompted", "terminal", "threaded")
def test_fetching_asks_for_a_login_at_a_terminal_where_none_is_saved(
    monkeypatch: MonkeyPatch
):
    """
    Asserts that a fetch run at a terminal with no login saved opens the
    prompt `tidemark login earthdata` opens, prints the line that command
    prints on the fetch's own screen rather than a second one, and goes on
    to download every pass.
    """
    opened = MagicMock()
    monkeypatch.setattr(import_module("tidemark.cli.login"), "screen", opened)
    result = invoke("fetch", "swot")

    assert result.code == 0
    opened.assert_not_called()
    assert "Logged in to NASA Earthdata as jybbs, with a token that expires on" in (
        result.unwrapped
    )
    assert search(fetches().removeprefix("^"), result.unwrapped)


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
    assert search(
        closing(
            empty   = 1,
            fetched = 2,
            samples = 6,
            variant = Variant.EXPERT
        ),
        result.unwrapped
    )


@mark.usefixtures("listing", "threaded")
def test_fetching_counts_passes_in_its_progress_bar(
    archive  : Archive,
    granules : list[Granule],
    opened   : list[Step]
):
    """
    Asserts that a fetch waits under `Listing` for each file and then under
    `Writing` for each table with no count, and that the bar of each file
    counts toward the passes it requests rather than their bytes, so a rerun
    counts toward only the passes still missing, here the Expert pass that
    failed, and draws no bar for a file missing none.
    """
    archive.failing = {granules[1].name}
    invoke("fetch", "swot")
    archive.failing.clear()
    invoke("fetch", "swot")

    assert opened == [
        ("Listing", None, None),
        ("Listing", None, None),
        ("Fetching", 2, Unit.PASS),
        ("Writing", None, None),
        ("Fetching", 2, Unit.PASS),
        ("Writing", None, None),
        ("Listing", None, None),
        ("Listing", None, None),
        ("Fetching", 1, Unit.PASS),
        ("Writing", None, None),
        ("Writing", None, None)
    ]


@mark.usefixtures("archive", "listing")
def test_fetching_downloads_every_listed_pass_and_writes_their_samples(
    data     : Store,
    granules : list[Granule],
    threaded : MagicMock
):
    """
    Asserts that a first fetch downloads both passes into the directory of
    the Expert file and then into that of the Unsmoothed file, within the
    reach each takes, and writes each file's samples beside its passes, all
    on the one pool `pool` opens, which threads stand in for, where each
    Unsmoothed sample carries the corrections of the Expert sample nearest
    it.
    """
    result   = invoke("fetch", "swot")
    swot     = data.root / "swot" / "SWOT_L2_LR_SSH_D"
    expert   = read_parquet(swot / "Expert" / "samples.parquet")
    smoothed = read_parquet(swot / "Unsmoothed" / "samples.parquet")

    threaded.assert_called_once_with()
    assert result.code == 0
    assert search(fetches(), result.unwrapped)

    for variant in (Variant.EXPERT, Variant.UNSMOOTHED):
        assert sorted(path.name for path in (swot / variant).iterdir()) == [
            *sorted(kin(granule, variant).name for granule in granules),
            "manifest.json", "samples.parquet"
        ]

    assert smoothed["dac"].is_in(expert["dac"].implode()).all()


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


@mark.usefixtures("listing", "threaded")
def test_fetching_refuses_when_every_download_fails(
    archive  : Archive,
    data     : Store,
    granules : list[Granule]
):
    """
    Asserts that a fetch left holding no pass of either file writes no table
    and no closing, and exits 1 on a failure line for each file.
    """
    archive.failing = {
        kin(granule, variant).name
        for granule in granules
        for variant in (Variant.EXPERT, Variant.UNSMOOTHED)
    }
    result = invoke("fetch", "swot")

    assert result.code == 1
    assert result.output == ""
    assert result.reported == (
        "Failed ▌ Level 2 Expert 2 passes failed to fetch · mise run data:fetch:swot "
        "l2 Failed ▌ Level 2 Unsmoothed 2 passes failed to fetch · mise run "
        "data:fetch:swot l2"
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
    assert search(
        closing(Variant.EXPERT, fetched=2, samples=12),
        result.unwrapped
    )
    assert archive.asked == []


@mark.usefixtures("data")
@mark.parametrize(
    "answer",
    [
        param(Answered(content=b"altered"), id="an-altered-grid"),
        param(Answered(reason="Not Found", status_code=404), id="a-refusal")
    ]
)
def test_fetching_the_geoid_names_an_answer_it_cannot_keep(
    answer    : Answered,
    answering : Answering
):
    """
    Asserts that `tidemark fetch geoid` exits 1 and names the failure
    where PROJ's CDN refuses the request or answers with bytes whose digest
    differs from the one PROJ's catalog records.
    """
    answering(Fetched, answer)

    result = invoke("fetch", "geoid")

    assert result.code == 1
    assert result.refused.startswith("GEOID18 ")
    assert result.refused.endswith("· mise run data:fetch:geoid")


@mark.usefixtures("data")
def test_fetching_the_gnss_table_names_a_refusal(answering: Answering):
    """
    Asserts that `tidemark fetch gnss` exits 1 and names the failure where
    NGL's server refuses the request.
    """
    answering(Fetched, Answered(reason="Not Found", status_code=404))

    result = invoke("fetch", "gnss")

    assert result.code == 1
    assert result.refused.startswith("NGL's table ")
    assert result.refused.endswith("· mise run data:fetch:gnss")


@mark.usefixtures("data")
def test_fetching_the_geoid_closes_on_the_grid_it_fetched_then_kept(
    answering   : Answering,
    monkeypatch : MonkeyPatch
):
    """
    Asserts that `tidemark fetch geoid` closes on `Fetched` beside the
    folder holding the grid on a first fetch and on `Kept` on the next,
    which requests nothing, each over a ledger naming the grid's file and
    its bytes.
    """
    grid = GeoidGrid(digest=sha256(b"grid").hexdigest())
    monkeypatch.setattr(import_module("tidemark.cli.fetch"), "GeoidGrid", lambda: grid)
    answering(Fetched, Answered(content=b"grid"))

    fetched, kept = invoke("fetch", "geoid"), invoke("fetch", "geoid")

    assert (fetched.code, kept.code) == (0, 0)
    assert fetched.output.split()[0] == "Fetched"
    assert kept.output.split()[0] == "Kept"
    assert "data/geoid/" in "".join(kept.output.split())
    assert search(r"us_noaa_g2018u0\.tif 4 byte", kept.unwrapped)


@mark.usefixtures("data")
def test_fetching_the_gnss_table_closes_on_its_stations_and_the_day_ngl_wrote_it(
    answering: Answering
):
    """
    Asserts that `tidemark fetch gnss` closes on `Fetched` beside the folder
    holding NGL's table on a first fetch and on `Kept` on the next, each
    over a ledger naming the table's file, its one station, and the day its
    `Last-Modified` header names.
    """
    answering(
        Fetched,
        Answered(
            content = line(
                latitude  = 43.6,
                longitude = -70.2,
                sigma     = 0.0,
                span      = 0.0,
                station   = "MEYA",
                up        = 0.0
            ).encode(),
            headers = {"Last-Modified": "Wed, 14 Oct 2026 04:55:19 GMT"}
        )
    )

    fetched, kept = invoke("fetch", "gnss"), invoke("fetch", "gnss")

    assert (fetched.code, kept.code) == (0, 0)
    assert fetched.output.split()[0] == "Fetched"
    assert kept.output.split()[0] == "Kept"
    assert search(
        r"midas\.IGS\.txt 1 station written by NGL on 2026-10-14",
        kept.unwrapped
    )


def fetches(
    expert     : str = closing(Variant.EXPERT, fetched=2, samples=12),
    unsmoothed : str = closing(Variant.UNSMOOTHED, fetched=2, samples=24)
) -> str:
    """
    Writes what a fetch of both Level 2 files prints, as `CliRun.unwrapped`
    reads it: the closing of the Expert file, then that of the Unsmoothed
    file, each a first fetch of both passes unless a case names another,
    then the page that explains the passes and the task that reads them
    next.
    """
    return (
        f"^{expert} {unsmoothed} "
        r"Read tidemark\.fyi/data/swot Next mise run data:schedule$"
    )


@mark.usefixtures("archive", "listing", "threaded")
def test_a_large_fetch_asks_first_and_fetches_nothing_on_no(
    data  : Store,
    large : MagicMock
):
    """
    Asserts that a fetch coming to its threshold prints a notice naming each
    file's passes, size, and time, and asks before requesting any, in the
    terminal's own ink and answering no by default, where an answer of no
    fetches nothing and exits 0.
    """
    result = invoke("fetch", "swot")

    assert result.code == 0
    assert result.unwrapped == (
        "Notice ▌ Level 2 Expert 2 passes to fetch, about 0.0 GB, at least 0:00:18 at "
        "64 requests at once Notice ▌ Level 2 Unsmoothed 2 passes to fetch, about 0.0 "
        "GB, at least 0:00:27 at 64 requests at once"
    )
    assert [asked.args[0].plain for asked in large.call_args_list] == [
        "Fetch about 0.0 GB over at least 0:00:45 into data/?"
    ]
    assert large.call_args.kwargs["default"] is False
    assert large.call_args.kwargs["console"].get_style("prompt.choices") == Style()
    assert not list(data.root.rglob("*.nc"))


@mark.usefixtures("listing", "threaded")
def test_a_large_fetch_names_only_the_files_missing_a_pass(
    archive  : Archive,
    granules : list[Granule],
    large    : MagicMock
):
    """
    Asserts that the notice a large fetch prints before it asks names only
    the files still missing a pass, leaving out a file holding every pass.
    """
    archive.failing = {kin(granule, Variant.UNSMOOTHED).name for granule in granules}
    invoke("fetch", "swot", "--yes")
    archive.failing.clear()

    assert invoke("fetch", "swot").unwrapped == (
        "Notice ▌ Level 2 Unsmoothed 2 passes to fetch, about 0.0 GB, at least "
        "0:00:27 at 64 requests at once"
    )


@mark.usefixtures("archive", "large", "listing", "threaded")
def test_a_large_fetch_declined_leaves_what_another_fetch_kept(data: Store):
    """
    Asserts that an answer of no leaves in place a directory whose manifest
    records another fetch, which the fetch would have emptied had it gone
    on, and that the notice counts every listed pass as missing from it.
    """
    kept = data.root / "swot" / "SWOT_L2_LR_SSH_D" / "Expert"
    kept.mkdir(parents=True)
    (kept / "manifest.json").write_text('{"reach": "another"}')
    (kept / "part.nc").write_bytes(b"a part another fetch kept")
    result = invoke("fetch", "swot")

    assert result.code == 0
    assert "Level 2 Expert 2 passes to fetch" in result.unwrapped
    assert sorted(path.name for path in kept.iterdir()) == ["manifest.json", "part.nc"]


@mark.usefixtures("archive", "listing", "threaded")
def test_a_large_fetch_goes_on_once_the_answer_is_yes(large: MagicMock):
    """
    Asserts that an answer of yes at the prompt fetches every pass.
    """
    large.return_value = True
    result             = invoke("fetch", "swot")

    assert result.code == 0
    assert search(fetches().removeprefix("^"), result.unwrapped)


@mark.parametrize(
    ("terminal", "asked"),
    [param(False, False, id="detached"), param(True, True, id="unanswered")],
    indirect = ["terminal"]
)
@mark.usefixtures("archive", "listing", "threaded")
def test_a_large_fetch_without_an_answer_needs_yes(asked: bool, large: MagicMock):
    """
    Asserts that a large fetch with no terminal to ask at, or whose prompt
    reads the end of its input, fetches nothing and exits 1 on a failure
    line naming the fetch again with `--yes`.
    """
    large.side_effect = EOFError
    result            = invoke("fetch", "swot")

    assert (large.called, result.code) == (asked, 1)
    assert result.reported == (
        "Failed ▌ 0.0 GB to fetch with no answer at a terminal to confirm it · mise "
        "run data:fetch:swot l2 --yes"
    )
    assert not result.output.count("Fetched")


@mark.parametrize("terminal", [False], ids=["detached"], indirect=True)
@mark.usefixtures("archive", "listing", "threaded")
def test_a_large_fetch_under_yes_fetches_without_asking(large: MagicMock):
    """
    Asserts that `--yes` fetches every pass of a large fetch without asking,
    even with no terminal attached.
    """
    result = invoke("fetch", "swot", "--yes")

    assert (large.called, result.code) == (False, 0)
    assert result.output.count("Fetched") == 2


@mark.usefixtures("listing")
def test_a_fetch_into_a_synced_folder_is_refused(
    data        : Store,
    monkeypatch : MonkeyPatch
):
    """
    Asserts that a fetch whose data root a file provider such as iCloud
    Drive syncs exits 1 before listing a pass, on a failure line naming
    the folder and the attribute that leaves the data folder alone out of
    the sync.
    """
    monkeypatch.setattr(Store, "synced", property(lambda store: store.root.parent))
    result = invoke("fetch", "swot")

    assert result.code == 1
    assert "".join(result.errors.split()) == (
        f"Failed▌{data.root.parent}/syncedbyafileprovidersuchasiCloudDrive·xattr-w"
        f"com.apple.fileprovider.ignore#P1'{data.root}'"
    )
    assert not (data.root / "swot").exists()


@mark.usefixtures("data", "saved")
def test_a_level_3_fetch_lists_under_its_own_screen(
    catalogued  : MagicMock,
    monkeypatch : MonkeyPatch,
    opened      : list[Step]
):
    """
    Asserts that `fetch swot l3` opens one screen, on which it reads the
    saved AVISO+ login and waits under `Listing` while AVISO's catalog is
    read.
    """
    commands = import_module("tidemark.cli.fetch")
    screens  = MagicMock(wraps=commands.screen)
    monkeypatch.setattr(commands, "screen", screens)
    invoke("fetch", "swot", "l3")

    screens.assert_called_once_with()
    assert opened == [("Listing", None, None)]


@mark.usefixtures("archive", "listing", "saved", "threaded")
def test_a_level_that_fails_to_list_leaves_the_other_fetched(catalogued: MagicMock):
    """
    Asserts that `l2 l3` fetches every Level 2 pass and closes on each
    of its files where AVISO's catalog does not answer, then exits 1 on
    a failure line naming the Level 3 file, the error, and the fetch that
    lists it again.
    """
    catalogued.side_effect = Unreachable("Connection reset by peer")
    result                 = invoke("fetch", "swot", "l2", "l3")

    assert result.code == 1
    assert search(
        fetches(),
        result.unwrapped
    )
    assert result.reported == (
        "Failed ▌ Level 3 Unsmoothed AVISO's catalog could not be read "
        "(ConnectionError) · mise run data:fetch:swot l3"
    )


@mark.usefixtures("fetching")
def test_fetch_names_each_usgs_gauge_whose_gage_datum_no_survey_set(
    monkeypatch: MonkeyPatch
):
    """
    Asserts that a USGS gauge whose gage datum no survey set is named on a
    notice above the ledger before its series is fetched, and the gauge is
    then fetched like any other.
    """
    monkeypatch.setattr(
        UsgsSeries,
        "unsurveyed",
        Notice(item="USGS_tide_Saco_ME", reason="gage datum at 0.0 ft above NAVD 88")
    )
    result = invoke("fetch", "gauges", "USGS_tide_Saco_ME")

    assert result.code == 0
    assert estimate(
        result = result
    ) == "Notice ▌ USGS_tide_Saco_ME gage datum at 0.0 ft above NAVD 88"
    assert "Fetched USGS_tide_Saco_ME 1" in result.unwrapped


@mark.usefixtures("fetching")
def test_fetch_names_a_usgs_gauge_off_navd88_and_fetches_every_other(
    monkeypatch: MonkeyPatch
):
    """
    Asserts that a USGS gauge whose monitoring location records its altitude
    on a datum other than NAVD 88 is named on a failure line of its own and
    never fetched, while every other gauge is, and that the command then
    exits 1.
    """
    def refuse(series: UsgsSeries) -> Notice | None:
        """
        Refuses the gauge's gage datum as `UsgsRequest.from_location` does.
        """
        raise Unreferenced("USGS-432742070225401 records its altitude on NGVD29")

    fetched = Mock()
    monkeypatch.setattr(UsgsSeries, "unsurveyed", property(refuse))
    monkeypatch.setattr(UsgsSeries, "fetch", fetched)
    result = invoke("fetch", "gauges", "USGS_tide_Saco_ME", "Hohonu_tide_Bath_ME")

    assert result.code == 1
    fetched.assert_not_called()
    assert result.reported == (
        "Failed ▌ USGS_tide_Saco_ME USGS-432742070225401 records its altitude on "
        "NGVD29 · "
        "mise run data:fetch:gauges -- USGS_tide_Saco_ME"
    )
    assert "Fetched Hohonu_tide_Bath_ME 1" in result.unwrapped
