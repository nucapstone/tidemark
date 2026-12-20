"""
Pins the `tidemark fetch` commands, covering which gauges `gauges` fetches,
the flags it passes each one, how many it fetches at once, and what it
prints for each, the passes `swot` lists, downloads, and keeps, the login
it reads or asks for and the table it writes, and the names and the answers
each refuses, the answers `geoid` refuses to keep, the refusal `gnss` names,
the closing each of the two prints once it fetches or keeps, the stations
`tides` fetches the predictions of and the gauges it fetches GoMOFS's water
level around, and its closing and the refusals it names.
"""

from collections.abc    import Callable, Iterable, Sequence
from common.cli         import CliRun, Step, invoke
from common.coast       import SHORE, archived, coasted, ranged
from common.credentials import account, rejection, unavailable
from common.granules    import Archive, aviso_path, kin, ledger, listed, parted, result
from common.midas       import line
from common.releases    import Releasing, tarred
from common.series      import fresh, saved_levels, utc, whole_month
from common.services    import Answered, Answering, usgs_feature
from datetime           import date
from hashlib            import sha256
from json               import loads
from os                 import utime
from pathlib            import Path
from polars             import DataFrame, col, read_parquet
from pyarrow            import ArrowInvalid
from pytest             import MonkeyPatch, Subtests, fixture, mark, param, raises
from re                 import escape, search
from requests           import ConnectionError as Unreachable, HTTPError
from rich.prompt        import Confirm
from rich.style         import Style
from shutil             import rmtree
from threading          import Barrier
from time_machine       import TimeMachineFixture
from types              import SimpleNamespace
from unittest.mock      import MagicMock, Mock, call
from xarray             import Dataset

from tidemark.analysis.geodesy.coast     import Coastline
from tidemark.analysis.geodesy.geoid     import GeoidGrid
from tidemark.analysis.geodesy.motion    import MidasTable
from tidemark.analysis.pipeline.config   import PipelineConfig, Variant
from tidemark.analysis.tides.databases   import TidalDatabase
from tidemark.site.identity.terminal     import Notice, Unit
from tidemark.sources.gauges.catalog     import Catalog
from tidemark.sources.gauges.exceptions  import Misdated, Unreferenced
from tidemark.sources.gauges.frames      import Instant, KEY
from tidemark.sources.gauges.nowcasts    import GomofsNowcasts
from tidemark.sources.gauges.predictions import CoopsPredictions
from tidemark.sources.gauges.ranges      import Extent, Range
from tidemark.sources.gauges.schemas     import UsgsLocation
from tidemark.sources.gauges.series      import CoopsSeries, ErddapSeries, Fetch, Month, Series, UsgsSeries
from tidemark.sources.services.schemas   import Fetched
from tidemark.sources.storage.releases   import Credit, Pack
from tidemark.sources.storage.store      import Evidence, Fingerprint, Replacements, Source, Store
from tidemark.sources.swot.aviso         import AvisoPass, AvisoSubset
from tidemark.sources.swot.exceptions    import Truncated
from tidemark.sources.swot.origins       import Origins
from tidemark.sources.swot.schedule      import Schedule
from tidemark.sources.swot.schemas       import Granule, Listing, Subset
from tidemark.tooling.cli                import fetch, login
from tidemark.tooling.cli.fetch          import estimated

pytestmark = [
    mark.reads("pyproject.toml"),
    mark.usefixtures("shelved")
]
type Asked     = tuple[str, bool]
type Carrying  = Callable[..., None]
type Searching = Callable[..., None]
# `MEYA` is the one line of NGL's table every case fetching or seeding a download
# reads.
MEYA = line(
    latitude  = 43.6,
    longitude = -70.2,
    sigma     = 0.0,
    span      = 0.0,
    station   = "MEYA",
    up        = 0.0
)
REACHES = {Variant.EXPERT: 50, Variant.UNSMOOTHED: 10}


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
def carrying(monkeypatch: MonkeyPatch, released: Releasing, tmp_path: Path) -> Carrying:
    """
    Stands a download in for the record `tidemark fetch` builds and answers
    the newest release as carrying its tar.

    Returns:
        A function taking the download and the `manifest.json` the tar
        holds beside the download's file, which holds `MEYA`.
    """

    def carry(download: GeoidGrid | MidasTable, manifest: str):
        """
        Packs `manifest` and the file under the download's directory below
        `data/` into its tar, which the release then carries.
        """
        packed = tmp_path / "packed" / "data" / download.source
        packed.mkdir(parents=True)
        (packed / "manifest.json").write_text(manifest, encoding="utf-8")
        (packed / download.path.name).write_text(MEYA, encoding="utf-8")
        released(
            carried = {
                download.pack: tarred(
                    download.pack,
                    packed,
                    directory = tmp_path / "tars",
                    root      = packed.parent
                )
            }
        )
        monkeypatch.setattr(
            fetch,
            type(download).__name__,
            lambda: download
        )

    return carry


@fixture
def fetching(
    landing     : Store,
    monkeypatch : MonkeyPatch,
    release     : Releasing
) -> list[Asked]:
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

    def months(series: CoopsSeries, *, refresh: bool) -> list[Month]:
        """
        Records what `series` was asked with and names one month for it.
        """
        asked.append((series.station, refresh))
        return fresh(whole_month(2025, 6))

    def save(
        self   : CoopsSeries,
        months : Sequence[Month],
        track  : Callable[[Sequence[Month]], Iterable[Month]] = iter
    ) -> Fetch:
        """
        Hands each month it is handed to `track`, sending none, and returns
        a fetch of the station that added one reading for each.
        """
        return landed(self, added=len([*track(months)]))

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
    monkeypatch.setattr(fetch, "ASKED_FROM", 0)
    monkeypatch.setattr(Confirm, "ask", asked)

    return asked


@fixture
def listing(
    data        : Store,
    granules    : list[Granule],
    monkeypatch : MonkeyPatch,
    release     : Releasing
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


@fixture
def ngl(answering: Answering):
    """
    Answers NGL's server with a table holding the one station `MEYA` reads,
    written on the day its `Last-Modified` header names.
    """
    answering(
        Fetched,
        Answered(
            content = MEYA.encode(),
            headers = {"Last-Modified": "Wed, 14 Oct 2026 04:55:19 GMT"}
        )
    )


@fixture
def scheduled(data: Store, monkeypatch: MonkeyPatch):
    """
    Stands in for the tidal database, which writes a cut of one node, for
    each station's predictions, which download no year, and for the shipped
    pass schedule, whose looks read `looks`, so a tides fetch reaches only
    the GoMOFS fetch a case sets.
    """

    def cut(self: TidalDatabase, refresh: bool) -> bool:
        self.path.parent.mkdir(exist_ok=True, parents=True)
        DataFrame({"longitude": [-70.7]}).write_parquet(self.path)

        return False

    monkeypatch.setattr(TidalDatabase, "fetch", cut)
    monkeypatch.setattr(CoopsPredictions, "fetch", lambda self: 0)
    monkeypatch.setattr(
        Schedule,
        "shipped",
        classmethod(lambda cls: SimpleNamespace(looks="looks"))
    )


def closing(variant: Variant, **counts: int) -> str:
    """
    Writes the closing a fetch of the two passes `granules` lists in the
    file `variant` names ends on, as `CliRun.unwrapped` reads it, a pattern
    leaving the time it took open: the folder it fetched into and the
    ledger's rows, which `ledger` writes from `counts`.
    """
    return (
        rf"Fetched data/swot/l2/{variant.lower()}/ \d+:\d\d:\d\d count each note "
        rf"─+ {escape(ledger(reach_km=REACHES[variant], **counts))}"
    )


def estimate(result: CliRun) -> str:
    """
    Reads what a gauge fetch prints above its ledger's column names, which
    is the notice naming about how long its months from NOAA take, as one
    line, or nothing where it prints none.
    """
    return result.unwrapped.partition("gauge fetched new revised from to")[0].strip()


def landed(series: Series, *, added: int = 1) -> Fetch:
    """
    Writes a fetch of `series` that added `added` readings to a series
    holding none before it, in one range new to it and none revised.
    """
    return Fetch(
        added     = added,
        directory = series.directory,
        extent    = Extent(rows=added),
        new       = 1,
        revised   = 0,
        station   = series.station
    )


def packing(
    data     : Store,
    released : Releasing,
    tmp_path : Path,
    newer    : tuple[str, ...] = ()
) -> list[Subset]:
    """
    Fetches both Level 2 files, then registers through `released` a release
    carrying each file's tar of what the fetch kept, beside each newer
    release `newer` names carrying the same tars.

    Returns:
        The fetch of each Level 2 file.
    """
    invoke("fetch", "swot")
    subsets = Subset.packed()
    tars    = {
        subset.pack: tarred(
            subset.pack,
            subset.directory,
            directory = tmp_path,
            root      = data.root
        )
        for subset in subsets
    }
    released(carried=tars, others=tars if newer else {}, skipped=newer)

    return subsets


def test_fetch_fetches_each_named_gauge_and_prints_its_row_in_turn(
    fetching: list[Asked]
):
    """
    Asserts that each gauge named on the command line is fetched once,
    however often it is named, with the refresh the flag gives, a NOAA
    station through the months it asks for, and that the row each fetch
    lands as prints under the column names in the order the gauges were
    first named, every gauge fetched from the ERDDAP ahead of every USGS
    gauge and every USGS gauge ahead of every NOAA station, each naming its
    readings, its ranges fetched new, and its ranges replaced as revised,
    above the totals.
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
    assert " ".join(
        f"Fetched {station} 1 1 0"
        for station in ("Hohonu_tide_Bath_ME", "USGS_tide_Saco_ME", "NWLON_8418150")
    ) in result.unwrapped
    assert search(
        r" 3 3 0 \d+:\d\d:\d\d Read tidemark\.fyi/data/series$",
        result.unwrapped
    )
    assert sorted(fetching) == [
        ("Hohonu_tide_Bath_ME", True),
        ("NWLON_8418150", True),
        ("USGS_tide_Saco_ME", True)
    ]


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
        param(1561, "1,561 months to fetch, about 0:12:00", id="every station")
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

    assert estimate(result) == (
        f"{unreleased(Pack.COOPS)} Notice ▌ CO-OPS 2 months to fetch, about 0:01:00"
    )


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
        f"{unreleased(Pack.COOPS)} Notice ▌ CO-OPS 2 months to fetch, about 0:01:00"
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
        f"{unreleased(Pack.COOPS)} Notice ▌ CO-OPS 1 month to fetch, about 0:01:00"
    )


@mark.usefixtures("fetching")
def test_fetch_names_no_estimate_where_no_month_is_asked_for(monkeypatch: MonkeyPatch):
    """
    Asserts that a fetch of a NOAA station holding nothing prints no
    estimate where the station asks NOAA for no month.
    """
    monkeypatch.setattr(CoopsSeries, "months", lambda series, *, refresh: [])

    assert estimate(invoke("fetch", "gauges", "NWLON_8418150")) == unreleased(
        pack = Pack.COOPS
    )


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
            [("Seeding", None, None), ("Fetching", 2, Unit.GAUGE)],
            id = "usgs"
        ),
        param(
            ["Hohonu_tide_Bath_ME", "NWLON_8418150"],
            [
                ("Seeding", None, None),
                ("Fetching", 2, Unit.GAUGE),
                ("Fetching", 1, Unit.MONTH)
            ],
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
    for wherever it asks for any, after waiting under `Seeding` while the
    newest release is read wherever it fetches a NOAA station or a USGS
    gauge.
    """
    invoke("fetch", "gauges", *gauges)

    assert opened == steps


def test_fetch_seeds_the_ranges_each_usgs_gauge_lacks_from_the_newest_release(
    answering : Answering,
    catalog   : Catalog,
    clone     : Store,
    fetching  : list[Asked],
    released  : Releasing,
    tmp_path  : Path
):
    """
    Asserts that a fetch of a USGS gauge holding nothing seeds each range
    the newest release holds for it under the request its monitoring
    location gives, prints the release, how long ago it was published, and
    how many ranges it seeded, and then fetches the gauge.
    """
    (saco,) = catalog.series("USGS_tide_Saco_ME")
    covered = Range(end=utc(2025, 6, 2), start=utc(2025, 6, 1))
    answering(
        UsgsLocation,
        *[Answered(body=usgs_feature(saco.usgs_id))] * 2
    )
    saco.ranges.prepare(saco.request)
    DataFrame({"time": [utc(2025, 6, 1)]}, schema={"time": Instant}).write_parquet(
        saco.directory / covered.name
    )
    tar = tarred(Pack.USGS, saco.directory, directory=tmp_path, root=clone.root)
    rmtree(saco.directory)
    released(carried={Pack.USGS: tar})

    assert estimate(invoke("fetch", "gauges", "USGS_tide_Saco_ME")) == (
        "Seeded 1 USGS range from release 0.4.0, published 2 days ago"
    )
    assert saco.ranges.held == [covered]
    assert fetching == [("USGS_tide_Saco_ME", False)]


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


@mark.usefixtures("shore")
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
        f"every gauge's {REACHES[variant]} km reach · "
        "set collection-short-name under [tool.tidemark]"
        for variant in (Variant.EXPERT, Variant.UNSMOOTHED)
    )
    assert not (data.root / "swot").exists()


@mark.usefixtures("listing")
def test_fetching_without_a_coastline_stops_before_listing_any_pass(data: Store):
    """
    Asserts that a fetch where `data/coast/` holds no coastline raises the
    error naming the task that fetches it before it lists or writes any
    pass.
    """
    with raises(FileNotFoundError, match="mise run data:fetch:coast"):
        invoke("fetch", "swot")

    assert not (data.root / "swot").exists()


@mark.usefixtures("listing", "shore", "threaded")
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
            seeded     = (Variant.EXPERT,),
            unsmoothed = closing(
                fetched = 0,
                kept    = 2,
                samples = 24,
                variant = Variant.UNSMOOTHED
            )
        ),
        result.unwrapped
    )


@mark.usefixtures("archive", "listing", "shore", "threaded")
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
            seeded     = (),
            unsmoothed = closing(
                fetched = 0,
                kept    = 2,
                samples = 24,
                variant = Variant.UNSMOOTHED
            )
        ),
        result.unwrapped
    )


@mark.usefixtures("archive", "listing", "prompted", "shore", "terminal", "threaded")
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
    monkeypatch.setattr(login, "screen", opened)
    result = invoke("fetch", "swot")

    assert result.code == 0
    opened.assert_not_called()
    assert "Logged in to NASA Earthdata as jybbs, with a token that expires on" in (
        result.unwrapped
    )
    assert search(fetches(seeded=()).removeprefix("^"), result.unwrapped)


@mark.usefixtures("archive", "settled_files", "shore", "threaded")
def test_two_unchanged_fetches_reuse_every_pass_digest(
    granules    : list[Granule],
    listing     : Searching,
    monkeypatch : MonkeyPatch
):
    """
    Count pass reads across listing, sample staging, and the next fetch.
    """
    assert invoke("fetch", "swot").code == 0
    subsets = Subset.packed()
    for subset in subsets:
        for path in subset.passes:
            utime(path, (1, 1))
        assert subset.revisions

    reads  = []
    digest = Fingerprint.digest

    def counted(path: Path) -> str:
        """
        Count only reads of pass contents.
        """
        if path.suffix == ".nc":
            reads.append(path)
        return digest(path)

    monkeypatch.setattr(Fingerprint, "digest", staticmethod(counted))
    listing(granules[:1])
    assert invoke("fetch", "swot").code == 0
    assert reads == []
    assert all(len(subset.passes) == 1 for subset in subsets)
    inodes = {path: path.stat().st_ino for subset in subsets for path in subset.passes}
    for _ in range(2):
        assert invoke("fetch", "swot").code == 0
        assert reads == []
        assert all(path.stat().st_ino == inode for path, inode in inodes.items())

    live = subsets[0].passes[0]
    copy = live.with_suffix(".partial")
    copy.write_bytes(bytes(live.stat().st_size))
    utime(copy, (1, 1))
    copy.replace(live)
    assert subsets[0].revisions == {(live, digest(live))}
    assert reads == [live]


@mark.usefixtures("listing", "shore", "terminal", "typed")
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


@mark.usefixtures("listing", "shore", "threaded")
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


@mark.usefixtures("listing", "shore", "threaded")
def test_fetching_counts_passes_in_its_progress_bar(
    archive  : Archive,
    granules : list[Granule],
    opened   : list[Step]
):
    """
    Asserts that a fetch waits under `Listing` and then under `Seeding`
    for each file and under `Staging` for each file with no count, and that
    the one bar of every file's passes counts toward the passes it requests
    rather than their bytes, so a rerun counts toward only the passes still
    missing, here the Expert pass that failed.
    """
    archive.failing = {granules[1].name}
    invoke("fetch", "swot")
    archive.failing.clear()
    invoke("fetch", "swot")

    assert opened == [
        *[("Listing", None, None), ("Seeding", None, None)] * 2,
        ("Fetching", 4, Unit.PASS),
        *[("Staging", None, None)] * 2,
        *[("Listing", None, None), ("Seeding", None, None)] * 2,
        ("Fetching", 1, Unit.PASS),
        *[("Staging", None, None)] * 2
    ]


@mark.usefixtures("archive", "listing", "shore")
def test_fetching_downloads_every_listed_pass_and_writes_their_samples(
    data     : Store,
    granules : list[Granule],
    subtests : Subtests,
    threaded : MagicMock
):
    """
    Asserts that a first fetch downloads both passes into the directory of
    the Expert file and then into that of the Unsmoothed file, within the
    reach each takes, and writes each file's samples beside its passes, all
    on the one pool `pool` opens, which threads stand in for, where each
    Unsmoothed sample carries the corrections of the Expert sample nearest
    it, once the seed of each file names why it seeded no pass.
    """
    result  = invoke("fetch", "swot")
    swot    = data.root / "swot"
    written = read_parquet(swot / "samples" / "*.parquet")
    names   = {
        variant: sorted(kin(granule, variant).name for granule in granules)
        for variant in (Variant.EXPERT, Variant.UNSMOOTHED)
    }

    threaded.assert_called_once_with()
    assert result.code == 0
    assert search(fetches(), result.unwrapped)

    for variant, held in names.items():
        with subtests.test(variant=variant):
            assert sorted(
                path.name for path in (swot / "l2" / variant.lower()).iterdir()
            ) == [
                *held,
                "manifest.json"
            ]

    assert sorted(path.name for path in (swot / "samples").iterdir()) == sorted(
        [
            *(name.replace(
                ".nc",
                ".parquet"
            ) for held in names.values() for name in held),
            "manifest.json"
        ]
    )
    assert written.filter(file=Variant.UNSMOOTHED).filter(
        ~col("dac").is_in(written.filter(file=Variant.EXPERT)["dac"].implode())
    )["dac"].to_list() == []


@mark.parametrize("variant", [Variant.EXPERT, Variant.UNSMOOTHED])
@mark.usefixtures("archive", "listing", "shore", "threaded")
def test_fetching_one_variant_fetches_that_file_alone(data: Store, variant: Variant):
    """
    Asserts that `--variant` seeds, lists, and fetches the Level 2 file it
    names alone, leaving no directory for the other.
    """
    result = invoke("fetch", "swot", "--variant", variant.lower())
    swot   = data.root / "swot" / "l2"

    assert (result.code, result.unwrapped.count(" Fetched data/swot/")) == (0, 1)
    assert result.unwrapped.startswith(unseeded(variant))
    assert sorted(path.name for path in swot.iterdir()) == [variant.lower()]


@mark.usefixtures("archive", "listing", "shore", "threaded")
def test_fetching_keeps_the_unsmoothed_file_within_the_reach_the_settings_name(
    data: Store
):
    """
    Asserts that `--unsmoothed-reach-m` sets the reach the Unsmoothed file's
    manifest records, wider than the default, as the sweep reads it.
    """
    result = invoke(
        "fetch",
        "swot",
        "--variant",
        "unsmoothed",
        "--unsmoothed-reach-m",
        "50000"
    )
    manifest = loads(
        (data.root / "swot" / "l2" / "unsmoothed" / "manifest.json").read_text()
    )

    assert result.code == 0
    assert manifest["reach"]["meters"] == 50_000 > PipelineConfig().unsmoothed_reach_m


@mark.usefixtures("listing", "shore")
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


@mark.usefixtures("listing", "shore", "threaded")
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
    assert result.unwrapped == unseeded(Variant.EXPERT, Variant.UNSMOOTHED)
    assert result.reported == (
        "Failed ▌ Level 2 Expert 2 passes failed to fetch · mise run data:fetch:swot "
        "l2 Failed ▌ Level 2 Unsmoothed 2 passes failed to fetch · mise run "
        "data:fetch:swot l2"
    )
    assert not list(data.root.rglob("samples"))


@mark.parametrize("terminal", [False], ids=["detached"], indirect=True)
@mark.usefixtures("listing", "shore", "terminal")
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


@mark.usefixtures("service", "shore", "threaded")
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


@mark.parametrize(
    ("noun", "holds"),
    [
        param("coast", "the OpenStreetMap coastline", id="coast"),
        param("gnss", "NGL's table", id="gnss")
    ]
)
@mark.usefixtures("data")
def test_fetching_a_dated_file_names_a_refusal(
    answering : Answering,
    holds     : str,
    noun      : str
):
    """
    Asserts that `tidemark fetch coast` and `tidemark fetch gnss` exit 1 and
    name the failure where the server refuses the request.
    """
    answering(Fetched, Answered(reason="Not Found", status_code=404))

    result = invoke("fetch", noun)

    assert result.code == 1
    assert result.refused.startswith(f"{holds} ")
    assert result.refused.endswith(f"· mise run data:fetch:{noun}")


@mark.usefixtures("data", "release")
def test_fetching_the_coast_closes_on_its_points_and_the_day_of_its_data(
    answering: Answering
):
    """
    Asserts that `tidemark fetch coast` closes on `Fetched` beside the
    folder holding the cut on a first fetch, once the seed names why it took
    nothing, and on `Kept` on the next, which requests nothing, each over
    a ledger naming the cut's file, its points, and the day of the data its
    README states.
    """
    answering(Fetched, Answered(content=archived(SHORE)))

    fetched, kept = invoke("fetch", "coast"), invoke("fetch", "coast")

    assert (fetched.code, kept.code) == (0, 0)
    assert search(
        r"^Notice ▌ coast\.tar\.zst no OpenStreetMap coastline seeded, .* Fetched",
        fetched.unwrapped
    )
    assert kept.output.split()[0] == "Kept"
    assert search(
        r"coastline\.parquet 2 point from OpenStreetMap on 2026-10-31",
        kept.unwrapped
    )


def test_fetching_the_coast_seeds_its_cut_from_the_newest_release_carrying_it(
    data     : Store,
    released : Releasing,
    tmp_path : Path
):
    """
    Asserts that a fetch of the coastline into a directory holding none
    moves the cut and its `manifest.json` out of the tar the newest release
    carrying it holds, prints a line naming the release, and keeps the cut
    without a request to osmdata, which no case answers.
    """
    held   = coasted()
    packed = tmp_path / "packed" / "data"
    (packed / "coast").mkdir(parents=True)

    for path in held.files:
        path.copy(packed / "coast" / path.name)

    rmtree(held.directory)
    released(
        carried = {
            Pack.COAST: tarred(
                Pack.COAST,
                packed / "coast",
                directory = tmp_path / "tars",
                root      = packed
            )
        }
    )
    seeded = invoke("fetch", "coast")

    assert seeded.code == 0
    assert seeded.unwrapped.startswith(
        "Seeded 1 OpenStreetMap coastline from release 0.4.0, published 2 days ago Kept"
    )
    assert Coastline.recorded(data.directory(Source.COAST)) == held


@mark.parametrize(
    ("answers", "closed"),
    [
        param([ranged(archived(SHORE))], "Kept", id="unchanged"),
        param(
            [
                ranged(archived(SHORE, stated="2026-11-01T00:00:00Z")),
                Answered(content=archived(SHORE, stated="2026-11-01T00:00:00Z"))
            ],
            "Fetched",
            id = "newer"
        ),
        param(
            [Answered(content=archived(SHORE)), Answered(content=archived(SHORE))],
            "Fetched",
            id = "ranges-ignored"
        )
    ]
)
@mark.usefixtures("data")
def test_a_coast_refresh_downloads_only_where_osmdata_states_another_day(
    answering : Answering,
    answers   : list[Answered],
    closed    : str,
    release   : Releasing
):
    """
    Asserts that `tidemark fetch coast --refresh` over a held cut closes
    on `Kept` where the README the range request reads states the day the
    cut records, and on `Fetched` once it downloads the archive, where the
    day is newer or the server answers with the whole archive, reading no
    release either way.
    """
    coasted()
    answering(Fetched, *answers)

    result = invoke("fetch", "coast", "--refresh")

    assert (result.code, result.output.split()[0], list(release.calls)) == (
        0, closed,
        []
    )


@mark.usefixtures("data")
@mark.usefixtures("release")
def test_fetching_the_geoid_closes_on_the_grid_it_fetched_then_kept(
    answering   : Answering,
    monkeypatch : MonkeyPatch
):
    """
    Asserts that `tidemark fetch geoid` closes on `Fetched` beside the
    folder holding the grid on a first fetch, once the seed names why it
    took nothing from a repository that has published no release, and on
    `Kept` on the next, which seeds and requests nothing, each over a ledger
    naming the grid's file and its bytes.
    """
    grid = GeoidGrid(digest=sha256(b"grid").hexdigest())
    monkeypatch.setattr(fetch, "GeoidGrid", lambda: grid)
    answering(Fetched, Answered(content=b"grid"))

    fetched, kept = invoke("fetch", "geoid"), invoke("fetch", "geoid")

    assert (fetched.code, kept.code) == (0, 0)
    assert fetched.unwrapped.startswith(
        "Notice ▌ geoid.tar.zst no GEOID18 grid seeded, since no release the "
        "repository has published carries geoid.tar.zst Fetched"
    )
    assert kept.output.split()[0] == "Kept"
    assert "data/geoid/" in "".join(kept.output.split())
    assert search(r"us_noaa_g2018u0\.tif 4 byte", kept.unwrapped)


@mark.usefixtures("data", "ngl", "release")
def test_fetching_the_gnss_table_closes_on_its_stations_and_the_day_ngl_wrote_it():
    """
    Asserts that `tidemark fetch gnss` closes on `Fetched` beside the
    folder holding NGL's table on a first fetch, once the seed names why it
    took nothing, and on `Kept` on the next, each over a ledger naming the
    table's file, its one station, and the day its `Last-Modified` header
    names.
    """
    fetched, kept = invoke("fetch", "gnss"), invoke("fetch", "gnss")

    assert (fetched.code, kept.code) == (0, 0)
    assert search(
        r"^Notice ▌ gnss\.tar\.zst no NGL table seeded, .* Fetched",
        fetched.unwrapped
    )
    assert kept.output.split()[0] == "Kept"
    assert search(
        r"midas\.IGS\.txt 1 station written by NGL on 2026-10-14",
        kept.unwrapped
    )


@mark.parametrize(
    "download, carried",
    [
        param(
            GeoidGrid(digest=sha256(b"grid").hexdigest()),
            GeoidGrid(digest=sha256(b"grid").hexdigest()),
            id = "geoid"
        ),
        param(MidasTable(), MidasTable(published=date(2026, 10, 14)), id="gnss")
    ]
)
def test_a_download_seeds_its_file_from_the_newest_release_carrying_it(
    carried  : GeoidGrid | MidasTable,
    carrying : Carrying,
    data     : Store,
    download : GeoidGrid | MidasTable
):
    """
    Asserts that a fetch of the grid or of NGL's table into a directory
    holding neither moves the file and its `manifest.json` out of the tar
    the newest release carrying it holds, prints a line naming the release,
    and then keeps the file without a request to its server, which no case
    answers, the directory's manifest recording the request the release's
    does, so NGL's table keeps the day NGL wrote it.
    """
    carrying(download, carried.manifest)
    seeded = invoke("fetch", download.source)

    assert seeded.code == 0
    assert seeded.unwrapped.startswith(
        f"Seeded 1 {download.pack.named(1)} from release 0.4.0, published 2 days ago "
        "Kept"
    )
    assert (data.directory(download.source) / download.path.name).read_text(
        encoding = "utf-8"
    ) == MEYA
    assert type(download).recorded(data.directory(download.source)) == carried


@mark.usefixtures("data", "ngl")
def test_a_gnss_refresh_reads_no_release(released: Releasing):
    """
    Asserts that `tidemark fetch gnss --refresh` asks NGL for its newest
    table without reading any release, as the pull before a pack runs it.
    """
    released()

    assert (invoke("fetch", "gnss", "--refresh").code, list(released.calls)) == (0, [])


@mark.parametrize(
    "held",
    [param(True, id="holding-the-grid"), param(False, id="lacking-the-grid")]
)
@mark.usefixtures("data")
def test_a_geoid_refresh_downloads_the_grid_and_reads_no_release(
    answering   : Answering,
    held        : bool,
    monkeypatch : MonkeyPatch,
    release     : Releasing
):
    """
    Asserts that `tidemark fetch geoid --refresh` downloads the grid from
    PROJ's CDN, again where the directory holds it and without the seed a
    fetch lacking it takes otherwise, checking its digest, and closes on
    `Fetched` without reading any release, where the stand-in for PROJ's CDN
    holds one answer alone.
    """
    grid = GeoidGrid(digest=sha256(b"grid").hexdigest())
    monkeypatch.setattr(fetch, "GeoidGrid", lambda: grid)

    if held:
        Store.prepare(grid.directory, grid)
        grid.write(b"grid")

    answering(Fetched, Answered(content=b"grid"))

    result = invoke("fetch", "geoid", "--refresh")

    assert (result.code, result.output.split()[0], list(release.calls)) == (
        0, "Fetched",
        []
    )


@mark.parametrize(
    ("held", "fetched", "refreshed"),
    [
        param(True, 0, 2, id="holding-every-pass"),
        param(False, 2, 0, id="holding-no-pass")
    ]
)
@mark.usefixtures("archive", "listing", "shore", "threaded")
def test_a_swot_refresh_requests_every_pass_and_reads_no_release(
    archive   : Archive,
    fetched   : int,
    granules  : list[Granule],
    held      : bool,
    refreshed : int,
    release   : Releasing
):
    """
    Asserts that `tidemark fetch swot --refresh` reads no release, whether
    the directories hold every listed pass or none, where a fetch holding
    none seeds from one otherwise, and downloads every pass of both files,
    counting each as fetched again where it was held and new where it was
    not.
    """
    if held:
        invoke("fetch", "swot")
        archive.asked.clear()
        release.calls.clear()

    result = invoke("fetch", "swot", "--refresh")

    assert (result.code, list(release.calls)) == (0, [])
    assert len(archive.asked) == 2 * len(granules)
    assert search(
        fetches(
            expert = closing(
                fetched   = fetched,
                refreshed = refreshed,
                samples   = 12,
                variant   = Variant.EXPERT
            ),
            seeded     = (),
            unsmoothed = closing(
                fetched   = fetched,
                refreshed = refreshed,
                samples   = 24,
                variant   = Variant.UNSMOOTHED
            )
        ),
        result.unwrapped
    )


@mark.usefixtures("archive", "shore", "threaded")
def test_a_pass_the_archive_made_a_newer_file_of_is_replaced_and_recorded(
    data    : Store,
    listing : Searching,
    release : Releasing
):
    """
    Asserts that once the archive lists a newer file of a pass a fetch kept,
    the next fetch keeps the newer file in place of the older one, counts
    it as replaced in the Expert file's ledger, and records it among the
    replacements beside the older file it removed, on the evidence of its
    product counter.
    """
    (older,) = listed(214)
    newer    = Granule.model_validate(result(counter=2, pass_number=214))
    listing([older])
    invoke("fetch", "swot", "--variant", "expert")
    listing([newer])

    fetched = invoke("fetch", "swot", "--variant", "expert")
    subset  = Subset.over(variant=Variant.EXPERT)

    assert fetched.code == 0
    assert ledger(
        fetched  = 0,
        listed   = 1,
        replaced = 1,
        samples  = 6
    ) in fetched.unwrapped
    assert [part.name for part in subset.passes] == [newer.name]
    assert [
        (each.evidence, each.revised, each.replaced)
        for each in Replacements.read(subset.directory).root
    ] == [(Evidence.COUNTER, newer.name, older.name)]


@mark.parametrize("flags", [(), ("--refresh",)])
@mark.usefixtures("data", "release", "saved", "shore", "threaded")
def test_a_delayed_forward_fetch_preserves_the_reprocessed_pass(
    flags       : tuple[str, ...],
    monkeypatch : MonkeyPatch
):
    """
    Upgrade a listed and an unlisted pass while a third stays retired.
    """
    subset   = AvisoSubset.over()
    found    = AvisoPass.named(aviso_path(52, 270))
    live     = subset.directory / found.name
    upgraded = subset.directory / Path(aviso_path(52, 313)).name
    retired  = subset.directory / Path(aviso_path(52, 214)).name
    subset.prepare()
    for path in (upgraded, retired):
        Dataset(attrs={"temporality": "forward"}).to_netcdf(path, engine="netcdf4")
    monkeypatch.setattr(AvisoPass, "listed", Mock(return_value=[found]))

    def install(*args):

        original = upgraded.stat()
        for path in (live, upgraded):
            Dataset(attrs={"temporality": "reproc"}).to_netcdf(path, engine="netcdf4")
        utime(upgraded, ns=(original.st_atime_ns, original.st_mtime_ns))

    monkeypatch.setattr(fetch, "declined", install)
    monkeypatch.setattr(AvisoSubset, "underived", lambda self, coastline: [])
    monkeypatch.setattr(
        fetch.Samples,
        "update",
        lambda self, cores: {path: 1 for path in self.level3.passes}
    )
    monkeypatch.setattr(AvisoSubset, "downloaded", Mock(side_effect=AssertionError))
    assert invoke("fetch", "swot", "l3", *flags).code == 0
    AvisoSubset.downloaded.assert_not_called()
    assert not retired.exists()
    for path in (live, upgraded):
        with subset.opened(path) as held:
            assert held.temporality == "reproc"


@mark.parametrize("stream", ["forward", "reproc"])
@mark.usefixtures("data", "saved", "shore", "threaded")
def test_an_explicit_refresh_replaces_an_unreadable_pass(
    monkeypatch : MonkeyPatch,
    stream      : str
):
    """
    Missing temporality in a damaged file must not prevent a fresh download.
    """
    subset = AvisoSubset.over()
    found  = AvisoPass.named(aviso_path(52, 270, stream))
    subset.prepare()
    live = subset.directory / found.name
    live.write_bytes(b"not NetCDF")
    monkeypatch.setattr(AvisoPass, "listed", Mock(return_value=[found]))
    monkeypatch.setattr(
        AvisoPass,
        "subset",
        Mock(return_value=Dataset(attrs={"temporality": stream}))
    )
    monkeypatch.setattr(AvisoSubset, "underived", lambda self, coastline: [])
    monkeypatch.setattr(
        fetch.Samples,
        "update",
        lambda self, cores: {path: 1 for path in self.level3.passes}
    )
    assert invoke("fetch", "swot", "l3", "--refresh").code == 0
    with subset.opened(live) as held:
        assert held.temporality == stream


@mark.usefixtures("archive", "shore", "threaded")
def test_a_stale_listing_keeps_a_concurrently_added_pass(
    listing     : Searching,
    monkeypatch : MonkeyPatch
):
    """
    A second pass arrives after the source has listed only the first.
    """
    first, second = listed(214, 270)
    listing([first])
    subset = Subset.over(variant=Variant.EXPERT)

    def install(*args):
        subset.prepare()
        parted(second, subset)

    monkeypatch.setattr(fetch, "declined", install)
    assert invoke("fetch", "swot", "--variant", "expert").code == 0
    assert [path.name for path in subset.passes] == [first.name, second.name]


@mark.usefixtures("archive", "shore", "threaded")
def test_a_changed_manifest_invalidates_a_two_pass_fetch(
    listing     : Searching,
    monkeypatch : MonkeyPatch
):
    """
    A replacement after planning makes the previously held pass missing too.
    """
    first, second = listed(214, 270)
    listing([first, second])
    subset = Subset.over(variant=Variant.EXPERT)
    subset.prepare()
    parted(first, subset)

    def change(*args):
        Store.manifest(subset.directory).write_text("{}")

    monkeypatch.setattr(fetch, "declined", change)
    fetched = invoke("fetch", "swot", "--variant", "expert")
    assert fetched.code == 1
    assert "stored passes changed after listing" in fetched.reported
    assert Store.manifest(subset.directory).read_text() == "{}"
    assert [path.name for path in subset.passes] == [first.name]


@mark.usefixtures("data")
def test_delayed_seed_and_prune_preserve_a_newer_counter(tmp_path: Path):
    """
    Install revision 02 after listing revision 01 but before the seed lands.
    """
    subset = Subset.over(variant=Variant.EXPERT)
    older  = Granule.model_validate(result(counter=1))
    newer  = Granule.model_validate(result(counter=2))
    assert newer.name == older.name.replace("_01.nc", "_02.nc")
    absent = subset.absent([older])
    assert absent == [older]
    staged = tmp_path / "staged" / "swot" / "l2" / "expert"
    Store.prepare(staged, subset)
    (staged / older.name).write_bytes(b"release")
    subset.prepare()
    live = subset.directory / newer.name
    live.write_bytes(b"refresh")

    assert subset.seed(absent, tmp_path / "staged") == 0
    assert subset.absent([older]) == []
    assert subset.absent(absent, refresh=True) == []
    assert subset.prune([older]) == 0
    assert subset.passes == [live]
    assert live.read_bytes() == b"refresh"


@mark.usefixtures("release", "shore", "threaded")
def test_a_newer_file_that_fails_to_download_records_no_replacement(
    archive : Archive,
    listing : Searching
):
    """
    Asserts that once the archive lists a newer file of a pass a fetch
    kept and that file fails to download, the fetch exits 1 and records no
    replacement, since no part takes the older one's place.
    """
    (older,) = listed(214)
    newer    = Granule.model_validate(result(counter=2, pass_number=214))
    listing([older])
    invoke("fetch", "swot", "--variant", "expert")
    listing([newer])
    archive.failing = {newer.name}

    assert (
        invoke("fetch", "swot", "--variant", "expert").code,
        Replacements.read(Subset.over(variant=Variant.EXPERT).directory).root
    ) == (1, [])


@mark.usefixtures("data")
def test_a_release_recording_another_grid_seeds_nothing_and_the_grid_is_downloaded(
    answering : Answering,
    carrying  : Carrying
):
    """
    Asserts that a release whose `manifest.json` for the grid records
    another digest than the fetch requests moves nothing, printing a line
    naming no grid seeded from it, and that the fetch then downloads the
    grid from PROJ's CDN.
    """
    grid = GeoidGrid(digest=sha256(b"grid").hexdigest())
    carrying(grid, GeoidGrid().manifest)
    answering(Fetched, Answered(content=b"grid"))

    assert invoke("fetch", "geoid").unwrapped.startswith(
        "Seeded 0 GEOID18 grids from release 0.4.0, published 2 days ago Fetched"
    )
    assert grid.path.read_bytes() == b"grid"


def unreleased(pack: Pack) -> str:
    """
    Writes the notice a seed prints where no release the repository has
    published carries the tar of `pack`.
    """
    return (
        f"Notice ▌ {pack.asset} no {pack.named(1)} seeded, since no release the "
        f"repository has published carries {pack.asset}"
    )


@mark.usefixtures("archive", "listing", "shore", "threaded")
def test_a_large_fetch_asks_first_and_fetches_nothing_on_no(
    data  : Store,
    large : MagicMock
):
    """
    Asserts that a fetch coming to its threshold prints a notice naming each
    file's passes, size, and time, and asks before requesting any, naming
    the time of the longest file, since every file's passes are requested
    at once, in the terminal's own ink and answering no by default, where an
    answer of no fetches nothing and exits 0.
    """
    result = invoke("fetch", "swot")

    assert result.code == 0
    assert result.unwrapped == (
        f"{unseeded(Variant.EXPERT, Variant.UNSMOOTHED)} Notice ▌ Level 2 Expert 2 "
        "passes to fetch, about 0.0 GB, at least 0:00:18 at 2 requests at once Notice "
        "▌ Level 2 Unsmoothed 2 passes to fetch, about 0.0 GB, at least 0:00:27 at 2 "
        "requests at once"
    )
    assert [asked.args[0].plain for asked in large.call_args_list] == [
        "Fetch about 0.0 GB over at least 0:00:27 into data/?"
    ]
    assert large.call_args.kwargs["default"] is False
    assert large.call_args.kwargs["console"].get_style("prompt.choices") == Style()
    assert not list(data.root.rglob("*.nc"))


@mark.usefixtures("listing", "shore", "threaded")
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
        f"{unseeded(Variant.UNSMOOTHED)} Notice ▌ Level 2 Unsmoothed 2 passes to "
        "fetch, about 0.0 GB, at least 0:00:27 at 2 requests at once"
    )


@mark.usefixtures("archive", "large", "listing", "shore", "threaded")
def test_a_large_fetch_declined_leaves_what_another_fetch_kept(data: Store):
    """
    Asserts that an answer of no leaves in place a directory whose manifest
    records another fetch, which the fetch would have emptied had it gone
    on, and that the notice counts every listed pass as missing from it.
    """
    kept = data.root / "swot" / "l2" / "expert"
    kept.mkdir(parents=True)
    (kept / "manifest.json").write_text('{"reach": "another"}')
    (kept / "part.nc").write_bytes(b"a part another fetch kept")
    result = invoke("fetch", "swot")

    assert result.code == 0
    assert "Level 2 Expert 2 passes to fetch" in result.unwrapped
    assert sorted(path.name for path in kept.iterdir()) == ["manifest.json", "part.nc"]


@mark.usefixtures("archive", "listing", "shore", "threaded")
def test_a_large_fetch_goes_on_once_the_answer_is_yes(large: MagicMock):
    """
    Asserts that an answer of yes at the prompt fetches every pass.
    """
    large.return_value = True
    result             = invoke("fetch", "swot")

    assert result.code == 0
    assert search(fetches(seeded=()).removeprefix("^"), result.unwrapped)


@mark.parametrize(
    ("terminal", "asked"),
    [param(False, False, id="detached"), param(True, True, id="unanswered")],
    indirect = ["terminal"]
)
@mark.usefixtures("archive", "listing", "shore", "threaded")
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
@mark.usefixtures("archive", "listing", "shore", "threaded")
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


@mark.usefixtures("saved", "shore")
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
    screens = MagicMock(wraps=fetch.screen)
    monkeypatch.setattr(fetch, "screen", screens)
    invoke("fetch", "swot", "l3")

    screens.assert_called_once_with()
    assert opened == [("Listing", None, None)]


@mark.usefixtures("archive", "listing", "saved", "shore", "threaded")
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
    assert estimate(result) == (
        "Notice ▌ USGS_tide_Saco_ME gage datum at 0.0 ft above NAVD 88 "
        f"{unreleased(Pack.USGS)}"
    )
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


@mark.parametrize(
    "flags, day, line",
    [
        param([], 7, unreleased(Pack.COOPS), id="a week behind"),
        param(
            [],
            8,
            f"{unreleased(Pack.COOPS)} Notice ▌ CO-OPS 1 month to fetch, about 0:01:00",
            id = "past a week behind"
        ),
        param(
            ["--refresh"],
            2,
            "Notice ▌ CO-OPS 1 month to fetch, about 0:01:00",
            id = "refresh"
        )
    ]
)
@mark.usefixtures("clone", "fetching")
def test_fetch_names_how_long_a_station_takes_past_a_week_behind_or_under_refresh(
    answering    : Answering,
    catalog      : Catalog,
    day          : int,
    flags        : list[str],
    line         : str,
    time_machine : TimeMachineFixture
):
    """
    Asserts that a fetch of a NOAA station NOAA still operates prints the
    estimate once its newest reading is more than a week old, and under
    `--refresh` whatever it holds, which also reads no release.
    """
    portland = catalog.series("NWLON_8418150")[0]
    saved_levels(
        answering,
        whole_month(2025, 6),
        portland,
        ("2025-06-01 00:00", 1.0, "v")
    )
    portland.air.ranges.prepare(portland.air.request)
    time_machine.move_to(utc(2025, 6, day, 0, 0, 1), tick=False)

    assert estimate(invoke("fetch", "gauges", *flags, "NWLON_8418150")) == line


@mark.usefixtures("fetching")
def test_fetch_fetches_every_gauge_and_every_month_at_once(
    catalog     : Catalog,
    monkeypatch : MonkeyPatch,
    pools       : Mock
):
    """
    Asserts that the gauges fetched from the ERDDAP, the USGS gauges, and
    the NOAA stations go through one pool holding a thread for each gauge,
    every ERDDAP fetch waiting for every other to start before any finishes,
    whereas each station's months go through a fan-out of its own, which the
    stand-in for its fetch opens none of.
    """
    gauges = [
        *catalog.low_cost[KEY][:4],
        "NWLON_8418150", "8419317", "USGS_tide_Saco_ME"
    ]
    met = Barrier(4, timeout=10)

    def fetch(series: ErddapSeries, **_) -> Fetch:
        """
        Waits for every other gauge fetched from the ERDDAP to join this
        one.
        """
        met.wait()
        return landed(series)

    monkeypatch.setattr(ErddapSeries, "fetch", fetch)

    assert invoke("fetch", "gauges", *gauges).code == 0
    assert pools.call_args_list == [call(7)]


@mark.parametrize(
    "flags, width",
    [param([], 2, id="every pass"), param(["--threads", "1"], 1, id="held")]
)
@mark.usefixtures("archive", "listing", "shore", "threaded")
def test_fetching_sends_every_pass_at_once_unless_threads_holds_the_count(
    flags : list[str],
    pools : Mock,
    width : int
):
    """
    Asserts that a fetch opens a pool for every pass each Level 2 file
    lacks, each in flight at once, unless `--threads` names how many.
    """
    assert invoke("fetch", "swot", *flags).code == 0
    assert pools.call_args_list == [call(width)] * 2


@mark.usefixtures("clone", "fetching")
def test_fetch_seeds_the_months_each_noaa_station_lacks_from_the_newest_release(
    answering : Answering,
    catalog   : Catalog,
    data      : Store,
    released  : Releasing,
    tmp_path  : Path
):
    """
    Asserts that a fetch of two NOAA stations holding nothing seeds each
    month the newest release holds for either, prints the release, how long
    ago it was published, and how many months it seeded across both, and
    then prints the estimate for the stations still more than a week behind.
    """
    stations = catalog.series("NWLON_8413320", "NWLON_8418150")
    for series in stations:
        for month in (4, 5):
            saved_levels(
                answering,
                whole_month(2025, month),
                series,
                (f"2025-0{month}-01 00:00", 1.0, "v")
            )
    tar = tarred(
        Pack.COOPS,
        *(series.directory for series in stations),
        directory = tmp_path,
        root      = data.root
    )
    for series in stations:
        rmtree(series.directory)
    released(carried={Pack.COOPS: tar})

    assert estimate(invoke("fetch", "gauges", "NWLON_8413320", "NWLON_8418150")) == (
        "Seeded 4 NOAA months from release 0.4.0, published 2 days ago Notice ▌ "
        "CO-OPS 2 months to fetch, about 0:01:00"
    )
    assert [series.ranges.held for series in stations] == [
        [whole_month(2025, 4), whole_month(2025, 5)]
    ] * 2
    assert not list(stations[0].store.root.rglob(Credit.path))


@mark.usefixtures("listing", "shore", "threaded")
def test_fetching_seeds_each_absent_pass_the_newest_release_holds(
    archive  : Archive,
    data     : Store,
    granules : list[Granule],
    released : Releasing,
    tmp_path : Path
):
    """
    Asserts that a fetch lacking a pass of either Level 2 file that began
    before the newest release was published moves in the part that file's
    tar holds of it, prints the release, how long ago it was published, and
    how many passes of each file it seeded, and downloads nothing.
    """
    for subset in packing(data, released, tmp_path):
        (subset.directory / kin(granules[1], subset.variant).name).unlink()

    archive.asked.clear()

    assert invoke("fetch", "swot").unwrapped.startswith(
        "Seeded 1 Level 2 Expert pass from release 0.4.0, published 2 days ago "
        "Seeded 1 Level 2 Unsmoothed pass from release 0.4.0, published 2 days ago "
        "Fetched data/swot/"
    )
    assert archive.asked == []


@mark.usefixtures("clone", "fetching")
def test_fetch_downloads_nothing_for_a_station_newer_than_the_release(
    answering    : Answering,
    catalog      : Catalog,
    released     : Releasing,
    time_machine : TimeMachineFixture,
    tmp_path     : Path
):
    """
    Asserts that a fetch of a NOAA station whose newest reading follows
    the instant the newest release carrying the stations' tar was published
    downloads no tar and prints no seed line, the station also sitting
    within a week of now.
    """
    portland = catalog.series("NWLON_8418150")[0]
    saved_levels(
        answering,
        whole_month(2025, 6),
        portland,
        ("2025-06-01 00:00", 1.0, "v")
    )
    portland.air.ranges.prepare(portland.air.request)
    time_machine.move_to(utc(2025, 6, 3), tick=False)
    tar = tmp_path / Pack.COOPS.asset
    tar.write_bytes(b"tar")
    released(carried={Pack.COOPS: [tar]}, days=5)

    assert estimate(invoke("fetch", "gauges", "NWLON_8418150")) == ""
    assert [command[:3] for command in released.calls] == [
        ["gh", "release", "list"],
        ["gh", "release", "view"]
    ]


@mark.usefixtures("listing", "shore", "threaded")
def test_fetching_passes_newer_than_the_release_downloads_them_from_the_archive(
    archive  : Archive,
    granules : list[Granule],
    released : Releasing,
    tmp_path : Path
):
    """
    Asserts that a fetch whose absent passes all began after the newest
    release carrying each file's tar was published takes nothing from the
    release and prints no seed line, downloading every pass of both Level 2
    files from PO.DAAC's archive.
    """
    tars = {pack: tmp_path / pack.asset for pack in Subset.packs.values()}
    for tar in tars.values():
        tar.write_bytes(b"tar")
    released(carried={pack: [tar] for pack, tar in tars.items()}, days=1000)

    assert search(fetches(seeded=()), invoke("fetch", "swot").unwrapped)
    assert sorted(archive.asked) == sorted(
        kin(granule, variant).name
        for granule in granules
        for variant in (Variant.EXPERT, Variant.UNSMOOTHED)
    )


@mark.parametrize(
    "arguments",
    [
        param(
            ["--refresh", "NWLON_8418150", "USGS_tide_Saco_ME"],
            id = "under refresh"
        ),
        param(
            ["Hohonu_tide_Bath_ME", "Greenstream_tide_ME_BKS"],
            id = "only erddap gauges"
        )
    ]
)
@mark.usefixtures("fetching")
def test_fetch_reads_no_release_under_refresh_or_for_erddap_gauges_alone(
    arguments : list[str],
    release   : Releasing
):
    """
    Asserts that a fetch under `--refresh`, which asks every source for
    everything again, NOAA and the USGS among them, and a fetch naming only
    gauges the NERACOOS ERDDAP serves, which stay out of the seed, seed
    nothing and read no release.
    """
    invoke("fetch", "gauges", *arguments)

    assert not release.calls


def test_fetching_the_tides_seeds_each_station_s_years_from_the_newest_release(
    data         : Store,
    monkeypatch  : MonkeyPatch,
    released     : Releasing,
    time_machine : TimeMachineFixture,
    tmp_path     : Path
):
    """
    Asserts that `tidemark fetch tides` on a store holding no prediction
    seeds each year of Seavey Island and Fort Point the newest release
    holds and asks the Data API only for the current year, which the release
    predates.
    """
    time_machine.move_to(utc(2026, 6, 1), tick=False)
    stations = [CoopsPredictions(station=each) for each in ("8419870", "8423898")]

    for each in stations:
        Store.prepare(each.directory, each)

        for year in range(2022, 2026):
            DataFrame({"time": [utc(year, 1, 1)], "tide": [1.0]}).write_parquet(
                each.path(year)
            )

    tar = tarred(
        Pack.COOPS_PREDICTIONS,
        *(each.directory for each in stations),
        directory = tmp_path,
        root      = data.root
    )

    for each in stations:
        rmtree(each.directory)

    def cut(self: TidalDatabase, refresh: bool) -> bool:
        self.path.parent.mkdir(exist_ok=True, parents=True)
        DataFrame({"longitude": [-70.7]}).write_parquet(self.path)

        return False

    released(carried={Pack.COOPS_PREDICTIONS: tar})
    asked = MagicMock()
    monkeypatch.setattr(CoopsPredictions, "save", asked)
    monkeypatch.setattr(GomofsNowcasts, "fetch", lambda self, looks: 0)
    monkeypatch.setattr(TidalDatabase, "fetch", cut)

    assert invoke("fetch", "tides").code == 0
    assert [len(each.written) for each in stations] == [4, 4]
    assert asked.call_args_list == [call(2026)] * 2


def unseeded(*variants: Variant) -> str:
    """
    Writes the notice the seed of each Level 2 file `variants` names prints
    where `release` answers as `gh` does for a repository that has published
    no release, as `CliRun.unwrapped` reads them.
    """
    return " ".join(unreleased(Subset.packs[variant]) for variant in variants)


@mark.parametrize("lacking", [False, True], ids=["whole", "a recorded part lacking"])
@mark.usefixtures("listing", "recorded", "shore", "threaded")
def test_fetching_under_release_seeds_from_that_release_alone(
    archive  : Archive,
    data     : Store,
    granules : list[Granule],
    lacking  : bool,
    released : Releasing,
    tmp_path : Path
):
    """
    Asserts that a fetch under `--release` seeds each pass of either Level
    2 file the release's tars hold that the store lacks, asks no service for
    anything, and exits 0, and that a part `parts.json` records which the
    store still lacks once seeded fails the fetch, naming the part.
    """
    subsets = packing(
        data     = data,
        newer    = ("1.1.0",),
        released = released,
        tmp_path = tmp_path
    )
    expert           = subsets[0].directory / kin(granules[0], subsets[0].variant).name
    recorded_digests = {"absent.nc": "0" * 64} if lacking else {
        expert.name: Fingerprint.digest(expert)
    }
    Origins(
        catalog = frozendict(
            {
                "catalog": Fingerprint(
                    digests  = frozendict({"unseeded": "0" * 64}),
                    manifest = None
                )
            }
        ),
        schedule = frozendict(
            {
                Origins.folder("schedule", subsets[0]): Fingerprint(
                    digests  = frozendict(recorded_digests),
                    manifest = None
                )
            }
        )
    ).write()

    for subset in subsets:
        (subset.directory / kin(granules[1], subset.variant).name).unlink()

    archive.asked.clear()
    result = invoke("fetch", "swot", "--release", "0.4.0")

    assert result.unwrapped.startswith(
        "Seeded 1 Level 2 Expert pass from release 0.4.0, published 2 days ago "
        "Seeded 1 Level 2 Unsmoothed pass from release 0.4.0, published 2 days ago"
    )
    assert (result.code, archive.asked, "absent.nc" in result.reported) == (
        int(lacking),
        [],
        lacking
    )


@mark.parametrize("tag", ["1.0.0", "1.1.0"])
@mark.usefixtures("recorded")
def test_a_named_release_restores_all_three_swot_products(
    data     : Store,
    released : Releasing,
    tag      : str,
    tmp_path : Path
):
    """
    Restore each product under its level even when the archive uses the
    original collection directories and an earlier request schema.
    """
    folders = Origins.collections if tag == "1.0.0" else Origins.levels
    packed  = tmp_path / "packed"
    names   = {
        Pack.SWOT_EXPERT        : listed(214)[0].name,
        Pack.SWOT_UNSMOOTHED    : listed(214, variant=Variant.UNSMOOTHED)[0].name,
        Pack.SWOT_L3_UNSMOOTHED : Path(aviso_path(52, 270)).name
    }
    tars = {}
    for folder, pack in folders.items():
        directory = packed / folder
        directory.mkdir(parents=True)
        Store.manifest(directory).write_text('{"request": "earlier"}')
        (directory / names[pack]).write_bytes(pack.encode())
        tars[pack] = tarred(pack, directory, directory=tmp_path, root=packed)

    released(others=tars, skipped=(tag,))
    assert invoke("fetch", "swot", "l2", "l3", "--release", tag).code == 0
    for folder, pack in Origins.levels.items():
        assert (data.root / folder / names[pack]).read_bytes() == pack.encode()


@mark.parametrize("concurrent", [False, True])
@mark.usefixtures("recorded")
def test_a_named_level_three_restoration_checks_the_revision(
    concurrent  : bool,
    data        : Store,
    monkeypatch : MonkeyPatch,
    released    : Releasing,
    tmp_path    : Path
):
    """
    Replace an existing forward pass, but report one installed during
    extraction.
    """
    subset = AvisoSubset.over()
    subset.prepare()
    packed = tmp_path / "packed"
    folder = packed / subset.directory.relative_to(data.root)
    Store.prepare(folder, subset)
    live     = subset.directory / Path(aviso_path(52, 270)).name
    archived = folder / live.name
    Dataset(attrs={"temporality": "reproc"}).to_netcdf(archived, engine="netcdf4")
    released(
        carried = {
            subset.pack: tarred(subset.pack, folder, directory=tmp_path, root=packed)
        }
    )
    forward  = Dataset(attrs={"temporality": "forward"})
    validate = Pack.validate_inventory

    def change(pack: Pack, root: Path, *, tag: str):
        validate(pack, root, tag=tag)
        forward.to_netcdf(live, engine="netcdf4")

    if concurrent:
        monkeypatch.setattr(Pack, "validate_inventory", change)
    else:
        forward.to_netcdf(live, engine="netcdf4")

    fetched = invoke("fetch", "swot", "l3", "--release", "0.4.0")
    assert fetched.code == int(concurrent)
    if concurrent:
        assert "changed during restoration" in fetched.unwrapped
    with subset.opened(live) as held:
        assert held.temporality == ("forward" if concurrent else "reproc")


@mark.usefixtures("recorded")
def test_a_named_level_three_restoration_requires_every_requested_part(
    data        : Store,
    monkeypatch : MonkeyPatch,
    released    : Releasing,
    tmp_path    : Path
):
    """
    Another fetch installs an unrelated pass under the same manifest.
    """
    subset = AvisoSubset.over()
    subset.prepare()
    packed = tmp_path / "packed"
    folder = packed / subset.directory.relative_to(data.root)
    Store.prepare(folder, subset)
    (folder / Path(aviso_path(52, 270)).name).write_bytes(b"requested")
    released(
        carried = {
            subset.pack: tarred(subset.pack, folder, directory=tmp_path, root=packed)
        }
    )
    validate = Pack.validate_inventory
    other    = subset.directory / Path(aviso_path(52, 313)).name

    def change(pack: Pack, root: Path, *, tag: str):
        validate(pack, root, tag=tag)
        other.write_bytes(b"newer")

    monkeypatch.setattr(Pack, "validate_inventory", change)
    fetched = invoke("fetch", "swot", "l3", "--release", "0.4.0")
    assert fetched.code == 1
    assert "changed during restoration" in fetched.unwrapped
    assert subset.passes == [other]


@mark.usefixtures("archive", "listing", "recorded", "shore", "threaded")
def test_a_named_restoration_refuses_a_concurrent_manifest_change(
    data        : Store,
    monkeypatch : MonkeyPatch,
    released    : Releasing,
    tmp_path    : Path
):
    """
    Change the request during extraction with no missing provenance entries.
    """
    expert   = packing(data=data, released=released, tmp_path=tmp_path)[0]
    validate = Pack.validate_inventory

    def change(pack: Pack, root: Path, *, tag: str):
        validate(pack, root, tag=tag)
        Store.manifest(expert.directory).write_text("{}")

    monkeypatch.setattr(Pack, "validate_inventory", change)
    fetched = invoke("fetch", "swot", "--release", "0.4.0", "--variant", "expert")
    assert fetched.code == 1
    assert "changed during restoration" in fetched.unwrapped
    assert not Store.matches(expert.directory, expert)


@mark.usefixtures("listing", "recorded", "shore", "threaded")
def test_fetching_under_a_release_whose_tar_fails_exits_1_over_another_manifest(
    data     : Store,
    granules : list[Granule],
    released : Releasing,
    tmp_path : Path
):
    """
    Asserts that a tar failing to read leaves a fetch under `--release`
    exiting 1 even where the directory already records another manifest,
    which a tar this fetch moved in alone excuses from `parts.json`.
    """
    expert = packing(data=data, released=released, tmp_path=tmp_path)[0]
    expert.directory.mkdir(exist_ok=True, parents=True)
    Store.manifest(expert.directory).write_text(
        expert.manifest.replace("50000", "20000")
    )
    broken = tmp_path / "broken" / expert.pack.asset
    broken.parent.mkdir()
    broken.write_bytes(b"not a tar")
    released(carried={expert.pack: [broken]})
    Origins(
        schedule = frozendict(
            {
                Origins.folder("schedule", expert): Fingerprint(
                    digests  = frozendict({"absent.nc": "0" * 64}),
                    manifest = None
                )
            }
        )
    ).write()

    result = invoke("fetch", "swot", "--release", "0.4.0", "--variant", "expert")

    assert result.code == 1
    assert "carries no whole" in result.unwrapped


@mark.usefixtures("listing", "recorded", "shore", "threaded")
def test_fetching_under_a_release_whose_tar_holds_no_manifest_moves_nothing(
    data     : Store,
    granules : list[Granule],
    released : Releasing,
    tmp_path : Path
):
    """
    Asserts that a tar holding no `manifest.json` moves nothing under
    `--release`, since nothing records which fetch its parts were kept for,
    and that the fetch exits 1 on the part `parts.json` records.
    """
    expert = packing(data=data, released=released, tmp_path=tmp_path)[0]
    older  = tmp_path / "older"
    folder = older / expert.directory.relative_to(data.root)
    folder.mkdir(parents=True)
    older_name = granules[0].name.replace("_01.nc", "_02.nc")
    (folder / older_name).write_bytes(b"part")
    released(
        carried = {
            expert.pack: tarred(
                expert.pack,
                folder,
                directory = tmp_path / "older-tars",
                root      = older
            )
        }
    )
    Origins(
        schedule = frozendict(
            {
                Origins.folder("schedule", expert): Fingerprint(
                    digests  = frozendict({"absent.nc": "0" * 64}),
                    manifest = None
                )
            }
        )
    ).write()

    result = invoke("fetch", "swot", "--release", "0.4.0", "--variant", "expert")

    assert result.code == 1
    assert not (expert.directory / older_name).exists()


@mark.usefixtures("listing", "recorded", "shore", "threaded")
def test_fetching_under_an_earlier_release_takes_its_tar_under_its_own_manifest(
    data     : Store,
    granules : list[Granule],
    released : Releasing,
    tmp_path : Path
):
    """
    Asserts that a fetch under `--release` takes a tar recording a manifest
    this code's fetch does not as the whole directory under that manifest,
    emptying the directory it replaces, and exits 0 checking no part
    `parts.json` records, since those are this code's parts.
    """
    expert = packing(data=data, released=released, tmp_path=tmp_path)[0]
    older  = tmp_path / "older"
    folder = older / expert.directory.relative_to(data.root)
    folder.mkdir(parents=True)
    Store.manifest(folder).write_text(expert.manifest.replace("50000", "20000"))
    older_name = granules[0].name
    (folder / older_name).write_bytes(b"part")
    released(
        carried = {
            expert.pack: tarred(
                expert.pack,
                folder,
                directory = tmp_path / "older-tars",
                root      = older
            )
        }
    )
    Origins(
        schedule = frozendict(
            {
                Origins.folder("schedule", expert): Fingerprint(
                    digests  = frozendict({"absent.nc": "0" * 64}),
                    manifest = None
                )
            }
        )
    ).write()

    expert.directory.mkdir(exist_ok=True, parents=True)
    (expert.directory / "stale.nc").write_bytes(b"part")

    result = invoke("fetch", "swot", "--release", "0.4.0", "--variant", "expert")

    assert result.code == 0
    assert "Seeded 1 Level 2 Expert pass" in result.unwrapped
    assert sorted(path.name for path in expert.directory.iterdir()) == [
        older_name, "manifest.json"
    ]
    assert not Store.matches(expert.directory, expert)


@mark.parametrize(
    "command",
    [param(("swot",), id="swot"), param(("gauges", "NWLON_8418150"), id="gauges")]
)
@mark.usefixtures("clone", "data", "fetching")
def test_fetching_under_a_release_matching_no_release_refuses_once(
    command : tuple[str, ...],
    fp      : FakeProcess
):
    """
    Asserts that a fetch under `--release` naming a tag that matches no
    published release prints one failure line naming the tag and why, and
    exits 1 having asked `gh` for that release alone and read no part.
    """
    fp.register(
        ["gh", "release", "view", "9.9.9", fp.any()],
        returncode = 1,
        stderr     = "release not found"
    )
    result = invoke("fetch", command[0], "--release", "9.9.9", *command[1:])

    assert (
        result.code, result.unwrapped,
        result.reported.count("Failed")
    ) == (1, "", 1)
    assert (
        "9.9.9 names no release to seed from, since gh answered release not found "
        "· gh release list"
    ) in result.reported
    assert fp.call_count(["gh", fp.any()]) == 1


@mark.parametrize("carried", [True, False], ids=["carried", "not carried"])
@mark.usefixtures("clone", "fetching")
def test_fetching_gauges_under_release_seeds_the_noaa_months_and_fetches_nothing(
    answering : Answering,
    carried   : bool,
    catalog   : Catalog,
    data      : Store,
    released  : Releasing,
    tmp_path  : Path
):
    """
    Asserts that a fetch of gauges under `--release` seeds each month the
    release holds for a NOAA station lacking it and asks NOAA for nothing,
    exiting 0, and exits 1 where that release carries no tar of the NOAA
    stations.
    """
    station = catalog.series("NWLON_8418150")[0]
    saved_levels(
        answering,
        whole_month(2025, 4),
        station,
        ("2025-04-01 00:00", 1.0, "v")
    )
    pack = Pack.COOPS if carried else Pack.ERDDAP
    tar  = tarred(pack, station.directory, directory=tmp_path, root=data.root)
    rmtree(station.directory)
    released(carried={pack: tar}, others={pack: tar}, skipped=("1.1.0",))
    result = invoke("fetch", "gauges", "--release", "0.4.0", "NWLON_8418150")

    assert (
        result.code,
        station.ranges.held == [whole_month(2025, 4)],
        "from release 0.4.0" in result.unwrapped
    ) == (
        int(not carried),
        carried, carried
    )


@mark.usefixtures("data", "release")
def test_fetching_the_tides_closes_on_the_database_and_each_station_s_years(
    monkeypatch: MonkeyPatch
):
    """
    Asserts that `tidemark fetch tides` fetches the tidal database and the
    predictions of Fort Point and Seavey Island, the stations the default
    head reads, closing on `Fetched` where either wrote something and
    on `Kept` where neither did, GoMOFS writing no hour, each after the
    notice that the seed took nothing from a repository that has published
    no release.
    """
    asked, wrote = MagicMock(side_effect=[1, 0, 0, 0]), iter([True, False])
    monkeypatch.setattr(GomofsNowcasts, "fetch", lambda self, looks: 0)

    def cut(self: TidalDatabase, refresh: bool) -> bool:
        self.path.parent.mkdir(exist_ok=True, parents=True)
        DataFrame({"longitude": [-70.7]}).write_parquet(self.path)

        return next(wrote)

    monkeypatch.setattr(TidalDatabase, "fetch", cut)
    monkeypatch.setattr(CoopsPredictions, "fetch", lambda self: asked(self.station))

    fetched, kept = invoke("fetch", "tides"), invoke("fetch", "tides")

    assert (fetched.code, kept.code) == (0, 0)
    assert [
        search(r"carries coops-predictions\.tar\.zst (\w+)", run.unwrapped)[1]
        for run in (fetched, kept)
    ] == ["Fetched", "Kept"]
    assert [each.args for each in asked.call_args_list] == [
        ("8419870",),
        ("8423898",)
    ] * 2


@mark.usefixtures("data")
def test_a_tides_refresh_reads_no_release(
    monkeypatch : MonkeyPatch,
    released    : Releasing
):
    """
    Asserts that `tidemark fetch tides --refresh` seeds no prediction from a
    release, as the pull before a pack runs it.
    """
    def cut(self: TidalDatabase, refresh: bool) -> bool:
        self.path.parent.mkdir(exist_ok=True, parents=True)
        DataFrame({"longitude": [-70.7]}).write_parquet(self.path)

        return False

    released()
    monkeypatch.setattr(TidalDatabase, "fetch", cut)
    monkeypatch.setattr(CoopsPredictions, "fetch", lambda self: 0)
    monkeypatch.setattr(GomofsNowcasts, "fetch", lambda self, looks: 0)

    assert (invoke("fetch", "tides", "--refresh").code, list(released.calls)) == (0, [])


def fetches(
    expert     : str = closing(Variant.EXPERT, fetched=2, samples=12),
    unsmoothed : str = closing(
        fetched = 2,
        samples = 24,
        variant = Variant.UNSMOOTHED
    ),
    seeded     : tuple[Variant, ...] = (Variant.EXPERT, Variant.UNSMOOTHED)
) -> str:
    """
    Writes what a fetch of both Level 2 files prints, as `CliRun.unwrapped`
    reads it: the notice of each file `seeded` names, why its seed seeded no
    pass, then the closing of the Expert file, then that of the Unsmoothed
    file, each a first fetch of both passes unless a case names another,
    then the page that explains the passes and the task that reads them
    next.
    """
    return (
        "^"
        + "".join(f"{escape(unseeded(variant))} " for variant in seeded)
        + f"{expert} {unsmoothed} "
        + r"Read tidemark\.fyi/data/swot Next mise run data:schedule$"
    )


@mark.usefixtures("data")
def test_a_heads_setting_changes_the_stations_the_tides_fetch_predicts(
    monkeypatch: MonkeyPatch
):
    """
    Asserts that a `--heads` given to `tidemark fetch tides` replaces the
    default head, so the fetch asks for the predictions of the stations the
    given head reads and none of the default head's.
    """
    asked = MagicMock(return_value=0)
    monkeypatch.setattr(GomofsNowcasts, "fetch", lambda self, looks: 0)

    def cut(self: TidalDatabase, refresh: bool) -> bool:
        self.path.parent.mkdir(exist_ok=True, parents=True)
        DataFrame({"longitude": [-70.7]}).write_parquet(self.path)

        return False

    monkeypatch.setattr(TidalDatabase, "fetch", cut)
    monkeypatch.setattr(CoopsPredictions, "fetch", lambda self: asked(self.station))

    fetched = invoke(
        "fetch",
        "tides",
        "--heads",
        '{NWLON_8418150 = {source = "noaa", station = "8418230"}}'
    )

    assert fetched.code == 0
    assert [each.args for each in asked.call_args_list] == [("8418150",), ("8418230",)]


@mark.parametrize(
    "arguments, missing",
    [
        param(["--scored-anchors", "NWLON_0000000"], ["NWLON_0000000"], id="anchor"),
        param(["--spread-gauges", "NWLON_0000000"], ["NWLON_0000000"], id="spread"),
        param(
            ["--heads", '{NWLON_0000000 = {source = "gomofs"}}'],
            ["NWLON_0000000"],
            id = "head"
        ),
        param(
            [
                "--heads", '{NWLON_0000001 = {source = "gomofs"}}', "--scored-anchors",
                "NWLON_0000000", "--spread-gauges", "NWLON_0000001"
            ],
            ["NWLON_0000001", "NWLON_0000000"],
            id = "a head also scored"
        )
    ]
)
def test_a_tides_fetch_names_each_unlisted_gomofs_gauge_once_before_fetching(
    arguments   : list[str],
    catalog     : Catalog,
    data        : Store,
    missing     : list[str],
    monkeypatch : MonkeyPatch,
    release     : Releasing
):
    """
    Asserts that an unlisted GoMOFS gauge stops the fetch before any release
    is read or file written. Each missing gauge appears once, in request
    order, above the gauges the station catalog lists.
    """
    fetched = Mock()
    for source in (TidalDatabase, CoopsPredictions, GomofsNowcasts):
        monkeypatch.setattr(source, "fetch", fetched)

    result   = invoke("fetch", "tides", *arguments)
    failures = " ".join(
        f"Failed ▌ {name} not in the station catalog · mise run data:fetch:tides"
        for name in missing
    )

    assert result.code == 1
    assert result.reported == f"{failures} Gauges {' '.join(catalog.stations[KEY])}"
    assert not release.calls
    fetched.assert_not_called()
    assert not any(data.root.iterdir())


@mark.usefixtures("scheduled")
def test_a_gomofs_head_fetches_its_gauge_s_levels_around_the_schedule_s_looks(
    monkeypatch: MonkeyPatch
):
    """
    Asserts that a `--heads` naming a head read from GoMOFS has `tidemark
    fetch tides` fetch GoMOFS's levels around that gauge first and then
    around each other gauge the sweep scores, over the looks the shipped
    schedule lists, and close on `Fetched` beside a row for the gauge.
    """
    asked = []
    monkeypatch.setattr(
        GomofsNowcasts,
        "fetch",
        lambda self, looks: asked.append((self.station, looks)) or 2
    )

    fetched = invoke(
        "fetch",
        "tides",
        "--heads",
        '{NWLON_8413320 = {source = "gomofs"}}'
    )

    assert (fetched.code, fetched.output.split()[0]) == (0, "Fetched")
    assert asked == [
        (station, "looks")
        for station in (
            "NWLON_8413320", "NWLON_8410140", "NWLON_8411060",
            "NWLON_8418150", "NWLON_8419870", "Hohonu_tide_Bath_ME",
            "Hohonu_tide_Machias_radar", "Hohonu_tide_Machias_ultrasonic"
        )
    ]
    assert "NWLON_8413320" in fetched.output


@mark.usefixtures("scheduled")
def test_tides_without_gomofs_gauges_still_fetch_the_database_and_predictions(
    monkeypatch: MonkeyPatch
):
    """
    Asserts that a sweep scoring no gauges with only a NOAA head still
    fetches the tidal database and each station's predictions, without
    reading the pass schedule or asking GoMOFS for a water level.
    """
    asked, schedule, nowcasts = [], Mock(), Mock()
    config = PipelineConfig(scored_anchors=[], spread_gauges=[])
    monkeypatch.setattr(fetch, "PipelineConfig", lambda: config)
    monkeypatch.setattr(Schedule, "shipped", schedule)
    monkeypatch.setattr(GomofsNowcasts, "fetch", nowcasts)
    monkeypatch.setattr(
        CoopsPredictions,
        "fetch",
        lambda self: asked.append(self.station) or 1
    )

    fetched = invoke("fetch", "tides", "--refresh")

    assert fetched.code == 0
    assert "nodes.parquet" in fetched.output
    assert asked == ["8419870", "8423898"]
    schedule.assert_not_called()
    nowcasts.assert_not_called()


@mark.parametrize(
    "flag, setting",
    [
        param("--reach-m", "reach_m", id="reach"),
        param("--unsmoothed-reach-m", "unsmoothed_reach_m", id="unsmoothed reach")
    ]
)
@mark.usefixtures("data")
def test_a_reach_setting_changes_the_box_the_tides_fetch_cuts(
    flag        : str,
    monkeypatch : MonkeyPatch,
    setting     : str
):
    """
    Asserts that a `--reach-m` or an `--unsmoothed-reach-m` given alone to
    `tidemark fetch tides` sets the box the tidal database is cut to, as the
    run's own settings do.
    """
    boxes = []
    monkeypatch.setattr(GomofsNowcasts, "fetch", lambda self, looks: 0)

    def cut(self: TidalDatabase, refresh: bool) -> bool:
        boxes.append(self.box)
        self.path.parent.mkdir(exist_ok=True, parents=True)
        DataFrame({"longitude": [-70.7]}).write_parquet(self.path)

        return False

    monkeypatch.setattr(TidalDatabase, "fetch", cut)
    monkeypatch.setattr(CoopsPredictions, "fetch", lambda self: 0)

    assert invoke("fetch", "tides", flag, "90000").code == 0
    assert boxes == [TidalDatabase.over(config=PipelineConfig(**{setting: 90000})).box]


@mark.usefixtures("data")
def test_a_tides_fetch_the_server_refuses_names_the_task(monkeypatch: MonkeyPatch):
    """
    Asserts that `tidemark fetch tides` exits 1 naming the task to run again
    where a server refuses the request.
    """
    monkeypatch.setattr(
        TidalDatabase,
        "fetch",
        MagicMock(side_effect=HTTPError("503 Server Error"))
    )
    refused = invoke("fetch", "tides")

    assert refused.code == 1
    assert refused.reported.endswith("· mise run data:fetch:tides")


@mark.parametrize(
    "error",
    [
        param(Truncated("cut short"), id="cut short"),
        param(Misdated("holds another instant"), id="another instant")
    ]
)
@mark.usefixtures("scheduled")
def test_a_tides_fetch_gomofs_refuses_names_the_task(
    error       : Exception,
    monkeypatch : MonkeyPatch
):
    """
    Asserts that `tidemark fetch tides` exits 1 naming the task to run again
    where a GoMOFS answer stays cut short past the last retry or a GoMOFS
    file holds another instant than its name reads.
    """
    monkeypatch.setattr(GomofsNowcasts, "fetch", MagicMock(side_effect=error))

    refused = invoke(
        "fetch",
        "tides",
        "--heads",
        '{NWLON_8413320 = {source = "gomofs"}}'
    )

    assert refused.code == 1
    assert refused.reported.endswith("· mise run data:fetch:tides")
