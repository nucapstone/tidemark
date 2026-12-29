"""


Pins each gauge's water level series, covering the range a fetch asks
the NERACOOS ERDDAP for from what the gauge holds, the ranges it joins on
disk, the columns it asks for, where each answer lands and which ranges it
replaces, what an empty range, a refused query, and an answer that is not
Parquet leave behind, the months a NOAA station asks NOAA's CO-OPS Data API
for, what each one saves, and the order its answers are kept in whatever
order they land, the windows and the reruns a USGS gauge asks the USGS Water
Data API for, the revisions each source records, the seed a release gives,
and the frame the saved ranges and a provided file make together.
"""


from collections.abc    import Callable, Mapping, Sequence
from common.series      import damaged, fresh, saved, saved_air, saved_levels, utc, whole_month
from common.services    import AIR, Answering, CAMP_ELLIS, CoopsReading, FLAGGED, HOURLY, PRELIMINARY, UsgsReading
from common.services    import VERIFIED, coops_air, coops_inventory, coops_levels, coops_means, erddap_info
from common.services    import erddap_nothing, erddap_readings, erddap_refusal, erddap_series, erddap_tally, reply
from common.services    import usgs_feature, usgs_page, usgs_series
from concurrent.futures import ThreadPoolExecutor
from datetime           import date, datetime, timedelta
from functools          import partial
from json               import dumps
from math               import nan
from operator           import attrgetter, methodcaller
from pathlib            import Path
from polars             import DataFrame, Expr, col, duration, read_parquet, read_parquet_metadata
from polars.testing     import assert_frame_equal
from pyarrow            import ArrowInvalid
from pyarrow.parquet    import read_metadata
from pydantic           import ValidationError
from pydantic_core      import from_json
from pytest             import FixtureRequest, MonkeyPatch, Subtests, approx, fixture, mark, param, raises
from requests           import HTTPError, Response
from subprocess         import check_output
from threading          import Event
from time_machine       import TimeMachineFixture
from unittest.mock      import Mock, call
from urllib.parse       import unquote

from tidemark.analysis.geodesy.datums   import Datum
from tidemark.analysis.pipeline.config  import Span
from tidemark.site.citations.licenses   import Licensing
from tidemark.site.identity.terminal    import Item, Status
from tidemark.sources.gauges.catalog    import Catalog
from tidemark.sources.gauges.exceptions import Unreferenced
from tidemark.sources.gauges.frames     import KEY, MeansSchema, SeriesSchema
from tidemark.sources.gauges.ranges     import Extent, Range, Ranges, Tally, UsgsRanges, written
from tidemark.sources.gauges.schemas    import CoopsInventory, CoopsLevels, ErddapRecord, UsgsLocation, UsgsPage
from tidemark.sources.gauges.schemas    import UsgsTimeSeries
from tidemark.sources.gauges.series     import CoopsRequest, CoopsSeries, ErddapRequest, ErddapSeries, Fetch, Month
from tidemark.sources.gauges.series     import Series, UsgsSeries
from tidemark.sources.services.schemas  import Fetched
from tidemark.sources.storage.store     import Evidence, Pinned, Replacements, Store

pytestmark = mark.reads()
# `VERIFIED_EDGES` and `PRELIMINARY_EDGES` hold the first and the last reading
# of March 2025 and of April 2025, one verified and one preliminary.
PRELIMINARY_EDGES: list[CoopsReading] = [
    ("2025-04-01 00:00", 1.0, "p"),
    ("2025-04-30 23:54", 1.0, "p")
]
VERIFIED_EDGES: list[CoopsReading] = [
    ("2025-03-01 00:00", 1.0, "v"),
    ("2025-03-31 23:54", 1.0, "v")
]
# `GARDINER_JUNE` holds a provisional reading at Gardiner at midnight on each of
# the first three days of June 2025, each modified eight minutes after it.
GARDINER_JUNE: list[UsgsReading] = [
    (
        f"2025-06-0{day}T00:00:00+00:00",
        3.0 + day / 10,
        "Provisional", None,
        f"2025-06-0{day}T00:08:00+00:00"
    )
    for day in (1, 2, 3)
]
GRADED = {
    "navd88_meters_qartod_rate_of_change_test" : [1, 2],
    "navd88_meters_qartod_spike_test"          : [1, 2],
    "qartod_qc_rollup": [1, 2]
}


@fixture
def frozen(time_machine: TimeMachineFixture) -> datetime:
    """
    Pins the instant every fetch runs at to 13:45 UTC on 2025-06-10, after
    every reading a case saves and less than 30 days after the readings
    `erddap_readings` builds, so two fetches land in the same second.
    """
    instant = utc(2025, 6, 10, 13, 45)
    time_machine.move_to(instant, tick=False)

    return instant


@fixture
def portland(clone: Store, request: FixtureRequest) -> CoopsSeries:
    """
    Poses the series of the NOAA station at Portland, read on NAVD 88 a
    quarter meter above its station datum and mean lower low water half a
    meter above it, with its files under the data root `clone` makes a git
    clone, retired on the date a case names through an indirect parameter
    and operating otherwise.
    """
    return CoopsSeries(
        coops_id       = "8418150",
        datum          = Datum.NAVD,
        datum_accepted = "2003-04-17",
        datum_epoch    = "1983-2001",
        mllw_stnd_m    = 0.5,
        navd88_stnd_m  = 0.25,
        retired        = getattr(request, "param", None),
        station        = "NWLON_8418150"
    )


@fixture
def scattered(bath: ErddapSeries) -> Range:
    """
    Saves two readings of Bath, at midnight on 2025-05-02 and on 2025-05-31,
    each the answer to a range of the one day it falls on, which span 30
    days together.

    Returns:
        The range joining those two.
    """
    saved(
        series   = bath,
        covered  = Range(end=utc(2025, 5, 3), start=utc(2025, 5, 2)),
        readings = erddap_readings([0.1], [-60 * 24 * 30])
    )
    saved(
        series   = bath,
        covered  = Range(end=utc(2025, 6, 1), start=utc(2025, 5, 31)),
        readings = erddap_readings([0.2], [-60 * 24])
    )

    return Range(end=utc(2025, 6, 1), start=utc(2025, 5, 2))


@mark.parametrize(
    "covered",
    [
        param(Range.whole(utc(2025, 6, 3)), id="after a range of 30 days"),
        param(
            Range(end=utc(2025, 6, 2), start=utc(2025, 5, 3, 0, 0, 1)),
            id = "under 30 days of shorter ranges"
        )
    ]
)
def test_a_fetch_asks_for_the_days_whose_tallies_differ_from_the_gauges(
    answering : Answering,
    bath      : ErddapSeries,
    covered   : Range,
    frozen    : datetime
):
    """
    Asserts that a fetch of a gauge whose newest reading was taken at
    midnight on 2025-06-01 asks the ERDDAP to tally every month and then
    every day of June, the one month that differs, and asks for the readings
    from the first day that differs to now, where the ranges shorter than
    30 days it saved since the newest one spanning 30 days or more span
    a second less than 30 days together, without asking which columns the
    dataset publishes.
    """
    saved(bath, covered=covered, readings=erddap_readings([0.2], [0]))
    answering(
        ErddapRecord,
        *tallied(erddap_readings([0.2, 0.3], [0, 6])),
        erddap_series([0.2, 0.3], [0, 6])
    )
    bath.fetch()

    assert [
        "orderByCount" in call["url"] or "orderByMean" in call["url"]
        for call in answering.calls(ErddapRecord)
    ] == [True, True, True, True, False]
    assert '"time/1month"' in unquote(answering.calls(ErddapRecord)[0]["url"])
    assert '"time/1day"' in unquote(answering.calls(ErddapRecord)[2]["url"])
    assert answering.calls(ErddapRecord)[4]["url"].endswith("&time>=1748736000.0")
    assert bath.ranges.held == [covered, Range(end=frozen, start=utc(2025, 6, 1))]


def codecs(path: Path) -> set[str]:
    """
    Reads the codec of every column chunk the Parquet file at `path` holds,
    as its footer names each, such as `ZSTD` or `SNAPPY`.
    """
    footer = read_metadata(path)

    return {
        footer.row_group(group).column(column).compression
        for group in range(footer.num_row_groups)
        for column in range(footer.num_columns)
    }


def erddap_record(
    covered : Range,
    now     : datetime,
    series  : ErddapSeries
) -> dict[str, object]:
    """
    Builds what the footer of an answer to `covered`, fetched for `series`
    at `now`, records of the query, the instant, and the code fetching it.
    """
    return {
        "retrieved" : f"{now:%Y-%m-%dT%H:%M:%S}Z",
        "revision"  : series.provenance["revision"],
        "query"     : {
            "dataset"   : series.station,
            "time<"     : f"{covered.end:%Y-%m-%dT%H:%M:%S}+00:00",
            "time>="    : f"{covered.start:%Y-%m-%dT%H:%M:%S}+00:00",
            "variables" : "navd88_meters,time"
        }
    }


def fetched_once(
    answering : Answering,
    built     : Callable[..., UsgsSeries],
    *readings : UsgsReading
) -> UsgsSeries:
    """
    Fetches the USGS series `built` builds whole once, its record beginning
    on 2025-06-01 and the API answering with `readings` on one page, as a
    rerun then finds it.

    Returns:
        The series that fetch read.
    """
    answering(UsgsTimeSeries, usgs_series("2025-06-01T00:00:00+00:00"))
    answering(UsgsPage, usgs_page(*readings))
    series = built()
    series.fetch()

    return series


def furnished(series: Series, *, readings: DataFrame):
    """
    Writes `readings` as the file the stakeholder provides for `series`.
    """
    readings.write_parquet(series.provided.path, mkdir=True)


def hourly(series: Series, *, levels: Sequence[float]):
    """
    Saves each of `levels` as the one reading of a range of its own, an hour
    long, the first from midnight on 2025-06-01.
    """
    for hour, level in enumerate(levels):
        start = utc(2025, 6, 1) + timedelta(hours=hour)
        saved(
            series   = series,
            covered  = Range(end=start + timedelta(hours=1), start=start),
            readings = erddap_readings([level], [60 * hour])
        )


def tallied(held: DataFrame) -> list[Response]:
    """
    Builds the tallies an ERDDAP holding `held` answers a rerun with, the
    count and the mean of every month and then of every day from June 2025
    on, the first month whose tally differs from the gauge's own.
    """
    return [
        *erddap_tally(held),
        *erddap_tally(held.filter(col("time") >= utc(2025, 6, 1)), Tally.DAY)
    ]


@mark.parametrize(
    "refresh",
    [param(False, id="a rerun"), param(True, id="a refresh")]
)
@mark.usefixtures("frozen")
def test_a_dataset_the_erddap_holds_no_reading_for_keeps_the_gauges_readings(
    answering : Answering,
    bath      : ErddapSeries,
    refresh   : bool
):
    """
    Asserts that a gauge holding a reading on each of the first three days
    of June, whose dataset the ERDDAP now answers every tally and query of
    with no reading, reads no day as differing, since a day the ERDDAP no
    longer serves is no correction, asks only for the tally of each month
    and, under `refresh`, the whole series, keeps every reading it holds,
    and records none of those days as revised.
    """
    covered = Range.whole(utc(2025, 6, 5))
    saved(
        covered  = covered,
        series   = bath,
        readings = erddap_readings([0.2, 0.3, 0.5], [0, 60 * 24, 60 * 48])
    )
    answers = [
        *([erddap_info()] if refresh else []),
        erddap_nothing(),
        *([erddap_nothing()] if refresh else [])
    ]
    answering(ErddapRecord, *answers)
    fetched = bath.fetch(refresh=refresh)

    assert (fetched.added, fetched.new, fetched.revised, fetched.extent.days) == (
        0, 0, 0,
        ("2025-06-01", "2025-06-03")
    )
    assert len(answering.calls(ErddapRecord)) == len(answers)
    assert sum(
        "orderByCount" in call["url"] for call in answering.calls(ErddapRecord)
    ) == 1
    assert bath.ranges.held == [covered]
    assert Replacements.read(bath.directory).root == []


@mark.parametrize(
    "refresh",
    [param(False, id="a rerun"), param(True, id="a refresh")]
)
def test_a_fetch_keeps_the_readings_of_a_day_the_erddap_stopped_answering(
    answering : Answering,
    bath      : ErddapSeries,
    frozen    : datetime,
    refresh   : bool
):
    """
    Asserts that a gauge holding a reading on each of the first three days
    of June, whose ERDDAP answers the first and the third day as it did, the
    second with no reading, and a fourth day with one, on a rerun or under
    `refresh` alike, keeps the reading of the second day beside the new one
    and counts only the readings the ERDDAP answered as added.
    """
    saved(
        series   = bath,
        covered  = Range.whole(utc(2025, 6, 5)),
        readings = erddap_readings([0.2, 0.3, 0.5], [0, 60 * 24, 60 * 48])
    )
    minutes = [0, 60 * 48, 60 * 72]
    answering(
        ErddapRecord,
        *[erddap_info()] if refresh else [],
        *tallied(erddap_readings([0.2, 0.5, 0.7], minutes)),
        erddap_series(*([0.2, 0.5, 0.7], minutes) if refresh else ([0.7], minutes[2:]))
    )

    assert bath.fetch(refresh=refresh).added == (3 if refresh else 1)
    assert (
        bath.ranges.scanned(Range.whole(frozen)).collect()["navd88_meters"]
        .sort()
        .to_list()
    ) == [
        0.2, 0.3, 0.5, 0.7
    ]


def test_a_dataset_publishing_other_columns_and_no_reading_keeps_every_reading(
    answering : Answering,
    bath      : ErddapSeries,
    frozen    : datetime
):
    """
    Asserts that a refresh of a gauge holding a reading on each of the
    first three days of June, whose dataset now publishes a flag column
    `manifest.json` does not record and whose answer holds no reading, keeps
    all three readings and counts none as added.
    """
    saved(
        series   = bath,
        covered  = Range.whole(utc(2025, 6, 5)),
        readings = erddap_readings([0.2, 0.3, 0.5], [0, 60 * 24, 60 * 48])
    )
    answering(ErddapRecord, erddap_info(flagged=True), erddap_nothing())

    assert bath.fetch(refresh=True).added == 0
    assert (
        bath.ranges.scanned(Range.whole(frozen)).collect()["navd88_meters"]
        .sort()
        .to_list()
    ) == [0.2, 0.3, 0.5]


def test_a_dataset_publishing_other_columns_keeps_the_readings_of_a_day_it_omits(
    answering : Answering,
    bath      : ErddapSeries,
    frozen    : datetime
):
    """
    Asserts that a refresh of a gauge holding a reading on each of the
    first three days of June, whose dataset now publishes a flag column
    `manifest.json` does not record and whose answer omits the second day,
    keeps the reading of the second day beside the answered ones, leaves the
    flag column empty there, and counts only the answered readings as added.
    """
    saved(
        series   = bath,
        covered  = Range.whole(utc(2025, 6, 5)),
        readings = erddap_readings([0.2, 0.3, 0.5], [0, 60 * 24, 60 * 48])
    )
    answering(
        ErddapRecord,
        erddap_info(flagged=True),
        erddap_series([0.2, 0.5], [0, 60 * 48], qartod_qc_rollup=[3, 1])
    )
    assert bath.fetch(refresh=True).added == 2

    kept = (
        bath.ranges.scanned(Range.whole(frozen))
            .collect()
            .sort("time")
    )

    assert kept["navd88_meters"].to_list() == [0.2, 0.3, 0.5]
    assert kept["qartod_qc_rollup"].to_list() == [3, None, 1]


def test_a_dataset_publishing_other_columns_keeps_the_record_of_a_day_it_omits(
    answering : Answering,
    bath      : ErddapSeries,
    frozen    : datetime
):
    """
    Asserts that a refresh under another request, which empties the
    directory before its answer lands, still records the query a day its
    answer omits was first fetched with.
    """
    answering(
        ErddapRecord,
        erddap_info(),
        erddap_series([0.2, 0.3], [0, 60 * 24])
    )
    bath.fetch()
    whole = Range.whole(frozen)
    first = erddap_record(whole, frozen, bath)
    answering(
        ErddapRecord,
        erddap_info(flagged=True),
        erddap_series([0.2], [0], qartod_qc_rollup=[3])
    )
    bath.fetch(refresh=True)
    day    = Range(end=utc(2025, 6, 3), start=utc(2025, 6, 2))
    record = bath.ranges.recorded[whole]

    assert record["query"]["variables"] == "navd88_meters,qartod_qc_rollup,time"
    assert record["answers"] == [{"range": day.span} | first]


def test_a_fetch_counts_the_days_before_the_newest_ones_reaching_past_it_as_revised(
    answering : Answering,
    bath      : ErddapSeries,
    frozen    : datetime
):
    """
    Asserts that a run of days whose tallies differ reaching from before
    the day of the newest reading held to past it is saved as a range of its
    own, counted as new, and records its days before that day as revised,
    whereas the day of the newest reading itself, whose spike flag the next
    reading changes, stays out of the replacements.
    """
    saved(
        series   = bath,
        covered  = Range.whole(utc(2025, 6, 5)),
        readings = erddap_readings([0.2, 0.3, 0.5], [0, 60 * 24, 60 * 48])
    )
    answering(
        ErddapRecord,
        *tallied(
            held = erddap_readings(
                [0.2, 0.35, 0.55, 0.7],
                [0, 60 * 24, 60 * 48, 60 * 72]
            )
        ),
        erddap_series([0.35, 0.55, 0.7], [60 * 24, 60 * 48, 60 * 72])
    )

    fetched = bath.fetch()

    assert (fetched.added, fetched.new, fetched.revised) == (3, 1, 1)
    assert Replacements.read(bath.directory).root == [
        Range(end=utc(2025, 6, 3), start=utc(2025, 6, 2)).revised(
            Evidence.TALLY,
            frozen
        )
    ]


def test_a_fetch_joins_30_shorter_ranges_on_disk_before_asking_for_the_rest(
    answering : Answering,
    bath      : ErddapSeries,
    frozen    : datetime,
    june      : Span
):
    """
    Asserts that a fetch of a gauge holding 30 ranges shorter than 30 days,
    one for each hour from midnight on 2025-06-01, joins them into one range
    on disk carrying the columns `manifest.json` records, asking the ERDDAP
    only which columns the dataset publishes, and then asks for the readings
    from the first day whose tally differs, which holds the one reading the
    ERDDAP has added since.
    """
    levels  = [hour / 100 for hour in range(31)]
    minutes = [60 * hour for hour in range(31)]
    hourly(bath, levels=levels[:30])
    answering(
        ErddapRecord,
        erddap_info(),
        *tallied(erddap_readings(levels, minutes)),
        erddap_series(levels[24:], minutes[24:])
    )
    bath.fetch()
    joined = Range(end=utc(2025, 6, 2, 6), start=utc(2025, 6, 1))

    assert answering.calls(ErddapRecord)[5]["url"].endswith("&time>=1748822400.0")
    assert bath.ranges.held == [joined, Range(end=frozen, start=utc(2025, 6, 2))]
    assert read_parquet(bath.ranges.series).columns == ["navd88_meters", "time"]
    assert bath.frame(june)["navd88_meters"].to_list() == levels


def test_a_fetch_joins_shorter_ranges_on_disk_once_they_span_30_days(
    answering : Answering,
    bath      : ErddapSeries,
    frozen    : datetime,
    scattered : Range
):
    """
    Asserts that a fetch of a gauge whose ranges shorter than 30 days span
    exactly 30 days together joins them into one range on disk, keeping the
    readings of each, and then asks for the readings from the first day the
    ERDDAP's tally finds differing, the day after the newest one held.
    """
    answering(
        ErddapRecord,
        erddap_info(),
        *tallied(erddap_readings([0.1, 0.2, 0.3], [-60 * 24 * 30, -60 * 24, 0])),
        erddap_series([0.3], [0])
    )
    bath.fetch()

    assert answering.calls(ErddapRecord)[5]["url"].endswith("&time>=1748736000.0")
    assert bath.ranges.held == [scattered, Range(end=frozen, start=utc(2025, 6, 1))]
    assert bath.frame(
        Span(date(2025, 5, 2), date(2025, 6, 1))
    )["navd88_meters"].to_list() == [0.1, 0.2, 0.3]


def test_a_fetch_names_how_many_readings_it_fetched_and_the_days_the_gauge_holds(
    answering : Answering,
    bath      : ErddapSeries,
    frozen    : datetime
):
    """
    Asserts that the line a fetch returns counts the readings it fetched in
    the singular or the plural, beside the days of the first and the newest
    reading the gauge holds, that a fetch landing in the same second as the
    whole series keeps both, the later one read in place of the earlier, and
    that a fetch whose tallies all agree says it found nothing new.
    """
    held = erddap_readings([0.2, 0.3, 0.35], [0, 60 * 24, 60 * 48])
    answering(
        ErddapRecord,
        erddap_info(),
        erddap_series([0.2, 0.3], [0, 60 * 24]),
        *tallied(held),
        erddap_series([0.35], [60 * 48]),
        *erddap_tally(held)
    )

    assert [
        (fetched.added, fetched.extent.days)
        for fetched in (bath.fetch(), bath.fetch(), bath.fetch())
    ] == [
        (2, ("2025-06-01", "2025-06-02")),
        (1, ("2025-06-01", "2025-06-03")),
        (0, ("2025-06-01", "2025-06-03"))
    ]
    assert bath.ranges.held == [
        Range.whole(frozen),
        Range(end=frozen, start=utc(2025, 6, 3))
    ]


def test_a_fetch_of_a_gauge_holding_nothing_asks_for_its_whole_series(
    answering : Answering,
    bath      : ErddapSeries,
    frozen    : datetime
):
    """
    Asserts that a gauge holding no range asks the ERDDAP for the time, the
    water surface elevation, and the flag column the dataset publishes from
    1970-01-01 to now, writes the readings the server answered with into
    the gauge's series file, recorded as that range and compressed with zstd
    alone, holding every value and column type it answered with, counted as
    one range new to the gauge, and records the request in `manifest.json`,
    leaving no temporary file and no file of the range's own behind.
    """
    answer = erddap_series([0.259, 0.204], [0, 6], qartod_qc_rollup=[1, 1])
    answering(ErddapRecord, erddap_info(flagged=True), answer)
    fetched = bath.fetch()
    covered = Range.whole(frozen)

    assert (fetched.new, fetched.revised) == (1, 0)
    assert (bath.ranges.held, codecs(bath.ranges.series)) == ([covered], {"ZSTD"})
    assert_frame_equal(read_parquet(bath.ranges.series), read_parquet(answer.content))
    assert from_json((bath.directory / "manifest.json").read_text()) == {
        "dataset"   : "Hohonu_tide_Bath_ME",
        "variables" : ["navd88_meters", "qartod_qc_rollup", "time"]
    }
    assert answering.calls(ErddapRecord)[1]["url"].startswith(
        "https://data.neracoos.org/erddap/tabledap/Hohonu_tide_Bath_ME.parquet?"
        "navd88_meters,qartod_qc_rollup,time&time<"
    )
    assert answering.calls(ErddapRecord)[1]["url"].endswith("&time>=0.0")
    assert sorted(path.name for path in bath.directory.iterdir()) == [
        "manifest.json", "series.parquet"
    ]


def test_a_fetch_of_a_gauge_that_stopped_reporting_asks_for_its_tallies_alone(
    answering : Answering,
    bath      : ErddapSeries
):
    """
    Asserts that a fetch of a gauge whose newest reading was taken 40 days
    before 2025-06-01, and whose readings the ERDDAP holds unchanged, asks
    for the tally of each month and for no reading, without asking which
    columns the dataset publishes, and keeps every range in place.
    """
    readings = erddap_readings([0.2], [-60 * 24 * 40])
    saved(bath, readings=readings)
    answering(ErddapRecord, *erddap_tally(readings))
    bath.fetch()

    assert [call["url"].rsplit("&", 1)[-1] for call in answering.calls(
        ErddapRecord
    )] == [
        Tally.MONTH.filter("orderByCount"),
        Tally.MONTH.filter("orderByMean")
    ]
    assert bath.ranges.held == [Range.whole(utc(2025, 6, 3))]


def test_a_fetch_of_a_gauge_whose_ranges_hold_no_reading_asks_for_its_whole_series(
    answering : Answering,
    bath      : ErddapSeries,
    frozen    : datetime
):
    """
    Asserts that a fetch of a gauge whose only range holds no reading, as
    an empty answer leaves it, asks for the whole series again and replaces
    that range with it.
    """
    saved(
        series   = bath,
        covered  = Range(end=utc(2025, 6, 3), start=utc(2025, 6, 1)),
        readings = SeriesSchema.empty().select("navd88_meters", "time")
    )
    answering(ErddapRecord, erddap_info(), erddap_series([0.2], [0]))
    bath.fetch()

    assert answering.calls(ErddapRecord)[1]["url"].endswith("&time>=0.0")
    assert bath.ranges.held == [Range.whole(frozen)]


def test_a_fetch_patches_the_days_it_revised_and_saves_the_days_after_as_a_range(
    answering : Answering,
    bath      : ErddapSeries,
    frozen    : datetime
):
    """
    Asserts that a fetch whose tallies find two days apart that the ERDDAP
    revised before the newest one held, and a day after it, writes each
    of the first two into the series file and saves the readings from
    the third to now as a range of its own, counting the readings of all
    three, the range as new, and the two days as revised, which the gauge's
    replacements record on the evidence of their tallies.
    """
    saved(
        series   = bath,
        covered  = Range.whole(utc(2025, 6, 5)),
        readings = erddap_readings([0.2, 0.3, 0.5, 0.7], [0, 60 * 24, 60 * 48, 60 * 72])
    )
    answering(
        ErddapRecord,
        *tallied(
            held = erddap_readings(
                [0.25, 0.3, 0.55, 0.7, 0.9],
                [0, 60 * 24, 60 * 48, 60 * 72, 60 * 96]
            )
        ),
        erddap_series([0.25], [0]),
        erddap_series([0.55], [60 * 48]),
        erddap_series([0.9], [60 * 96])
    )

    fetched = bath.fetch()

    assert (
        fetched.added, fetched.new, fetched.revised, fetched.extent.days
    ) == (3, 1, 2, ("2025-06-01", "2025-06-05"))
    assert bath.ranges.held == [
        Range.whole(utc(2025, 6, 5)),
        Range(end=frozen, start=utc(2025, 6, 5))
    ]
    assert bath.frame(
        Span(date(2025, 6, 1), date(2025, 6, 5))
    )["navd88_meters"].to_list() == [0.25, 0.3, 0.55, 0.7, 0.9]
    assert Replacements.read(bath.directory).root == [
        Range(end=utc(2025, 6, 2), start=utc(2025, 6, 1)).revised(
            Evidence.TALLY,
            frozen
        ),
        Range(end=utc(2025, 6, 4), start=utc(2025, 6, 3)).revised(
            Evidence.TALLY,
            frozen
        )
    ]


def test_a_fetch_records_only_the_days_before_the_newest_ones_the_erddap_answers(
    answering : Answering,
    bath      : ErddapSeries
):
    """
    Asserts that a run of days reaching past the newest reading held leaves
    out of the replacements a day before it that the ERDDAP answers with no
    reading, which keeps its stored readings.
    """
    saved(
        series   = bath,
        covered  = Range.whole(utc(2025, 6, 5)),
        readings = erddap_readings([0.2, 0.3, 0.5], [0, 60 * 24, 60 * 48])
    )
    answering(
        ErddapRecord,
        *tallied(
            held = erddap_readings(
                [0.2, 0.35, 0.55, 0.7],
                [0, 60 * 24, 60 * 48, 60 * 72]
            )
        ),
        erddap_series([0.55, 0.7], [60 * 48, 60 * 72])
    )

    fetched = bath.fetch()

    assert (fetched.added, fetched.new, fetched.revised) == (2, 1, 0)
    assert Replacements.read(bath.directory).root == []


def test_a_fetch_removes_each_range_one_fetched_after_it_covers(
    answering : Answering,
    bath      : ErddapSeries,
    frozen    : datetime,
    stocked   : Range
):
    """
    Asserts that a fetch removes a range the gauge's whole series covers and
    was fetched after, such as a range an interrupted fetch left in place,
    even where the range the fetch asked for covers none of it.
    """
    saved(
        series   = bath,
        covered  = Range(end=utc(2025, 5, 2), start=utc(2025, 5, 1)),
        readings = erddap_readings([0.1], [-60 * 24 * 31])
    )
    answering(
        ErddapRecord,
        *tallied(erddap_readings([0.2, 0.3], [0, 6])),
        erddap_series([0.2, 0.3], [0, 6])
    )
    bath.fetch()

    assert bath.ranges.held == [stocked, Range(end=frozen, start=utc(2025, 6, 1))]


def test_a_fetch_saves_the_days_past_the_newest_reading_from_where_the_ranges_end(
    answering : Answering,
    bath      : ErddapSeries,
    frozen    : datetime
):
    """
    Asserts that a fetch of a gauge silent for days before its newest
    readings saves them as a range starting where the newest range held
    ends, so a reading the ERDDAP receives late for the silent days is later
    written into that range rather than fetched and lost.
    """
    saved(bath, readings=erddap_readings([0.2], [0]))
    answering(
        ErddapRecord,
        *tallied(erddap_readings([0.2, 0.5], [0, 60 * 96])),
        erddap_series([0.5], [60 * 96])
    )
    bath.fetch()

    assert answering.calls(ErddapRecord)[4]["url"].endswith("&time>=1748908800.0")

    answering(
        ErddapRecord,
        *tallied(erddap_readings([0.2, 0.4, 0.5], [0, 60 * 72, 60 * 96])),
        erddap_series([0.4], [60 * 72])
    )
    bath.fetch()

    assert bath.ranges.held == [
        Range.whole(utc(2025, 6, 3)),
        Range(end=frozen, start=utc(2025, 6, 3))
    ]
    assert bath.frame(
        Span(date(2025, 6, 1), date(2025, 6, 5))
    )["navd88_meters"].to_list() == [0.2, 0.4, 0.5]


def test_a_fetch_saves_the_days_past_the_newest_reading_once_across_a_silent_day(
    answering : Answering,
    bath      : ErddapSeries,
    frozen    : datetime
):
    """
    Asserts that days past the newest reading held that a silent day splits
    into two runs are asked for once, as one range from the first of them to
    now, rather than the second run being fetched again.
    """
    saved(bath, readings=erddap_readings([0.2], [0]))
    answering(
        ErddapRecord,
        *tallied(erddap_readings([0.2, 0.3, 0.4], [0, 60 * 24, 60 * 72])),
        erddap_series([0.3, 0.4], [60 * 24, 60 * 72])
    )

    assert bath.fetch().added == 2
    assert len(answering.calls(ErddapRecord)) == 5
    assert bath.ranges.held == [
        Range.whole(utc(2025, 6, 3)),
        Range(end=frozen, start=utc(2025, 6, 2))
    ]


def test_a_fetch_saving_a_range_under_the_name_one_already_takes_keeps_it(
    answering : Answering,
    bath      : ErddapSeries,
    frozen    : datetime
):
    """
    Asserts that a fetch asking for the range the gauge's newest one already
    covers, as a second fetch in the same second does once the ERDDAP has
    revised that day's reading, keeps the revised reading under the same
    range in the series file.
    """
    covered = Range(end=frozen, start=utc(2025, 6, 1))
    saved(bath, covered=covered, readings=erddap_readings([0.2], [0]))
    answering(
        ErddapRecord,
        *tallied(erddap_readings([0.25], [0])),
        erddap_series([0.25], [0])
    )
    bath.fetch()

    assert bath.ranges.held == [covered]
    assert bath.frame(
        Span(date(2025, 6, 1), date(2025, 6, 1))
    )["navd88_meters"].to_list() == [0.25]


@mark.usefixtures("frozen")
def test_a_fetch_whose_refusal_the_columns_do_not_explain_raises_and_keeps_its_ranges(
    answering : Answering,
    bath      : ErddapSeries,
    stocked   : Range
):
    """
    Asserts that a fetch whose first tally the ERDDAP refuses, and which
    then asks which columns the dataset publishes and finds the ones
    `manifest.json` records, raises the refusal without sending the refused
    query again and leaves every range the gauge holds in place.
    """
    answering(
        ErddapRecord,
        erddap_refusal("Query error: the dataset could not be read"),
        erddap_info()
    )

    with raises(HTTPError):
        bath.fetch()

    assert len(answering.calls(ErddapRecord)) == 2
    assert bath.ranges.held == [stocked]


@mark.usefixtures("frozen")
def test_a_fetch_refused_after_a_join_asks_which_columns_the_dataset_publishes_once(
    answering : Answering,
    bath      : ErddapSeries,
    scattered : Range
):
    """
    Asserts that a fetch which joins the range due on disk, asking the
    ERDDAP which columns the dataset publishes, and then has its query
    for the readings refused raises the refusal without asking that again,
    leaving the original windows unchanged.
    """
    answering(
        ErddapRecord,
        erddap_info(),
        *tallied(erddap_readings([0.1, 0.2, 0.3], [-60 * 24 * 30, -60 * 24, 0])),
        erddap_refusal("Query error: the dataset could not be read")
    )

    before = bath.fingerprint
    assert before.digests
    with raises(HTTPError):
        bath.fetch()

    assert ["/info/" in call["url"] for call in answering.calls(ErddapRecord)] == [
        True, False, False, False, False, False
    ]
    assert bath.fingerprint == before
    assert scattered not in bath.ranges.held


def test_a_fetch_that_stopped_after_its_manifest_counts_as_holding_nothing(
    answering : Answering,
    bath      : ErddapSeries,
    june      : Span,
    stocked   : Range
):
    """
    Asserts that a fetch of a gauge whose directory holds only its
    `manifest.json` and the temporary file an interrupted fetch left asks
    for the whole series, since only a renamed file counts as a range the
    gauge holds.
    """
    interrupted = bath.directory / stocked.name
    interrupted.rename(interrupted.with_name(f"{interrupted.name}.part"))
    answering(ErddapRecord, erddap_info(), erddap_series())
    bath.fetch()

    assert answering.calls(ErddapRecord)[1]["url"].endswith("&time>=0.0")
    assert list(bath.directory.glob("*.part")) == []
    assert bath.frame(june)["navd88_meters"].to_list() == [0.259]


@mark.usefixtures("frozen")
def test_a_join_under_the_name_a_range_already_takes_keeps_that_file(
    answering : Answering,
    bath      : ErddapSeries,
    june      : Span
):
    """
    Asserts that a join whose range the newest of the ranges it joins
    already covers keeps the joined readings under that range in the series
    file.
    """
    hourly(bath, levels=[9.0] * 29)
    joined = Range(end=utc(2025, 6, 2, 6), start=utc(2025, 6, 1))
    levels = [hour / 100 for hour in range(30)]
    held   = erddap_readings(levels, [60 * hour for hour in range(30)])
    saved(covered=joined, readings=held, series=bath)
    answering(ErddapRecord, erddap_info(), *erddap_tally(held))
    bath.fetch()

    assert bath.ranges.held == [joined]
    assert bath.frame(june)["navd88_meters"].to_list() == levels


@mark.parametrize(
    "refresh",
    [param(False, id="a join"), param(True, id="a refresh")]
)
@mark.usefixtures("scattered")
def test_a_dataset_publishing_other_columns_is_fetched_whole_on_a_join_or_refresh(
    answering : Answering,
    bath      : ErddapSeries,
    frozen    : datetime,
    refresh   : bool
):
    """
    Asserts that a fetch due to join its ranges, or one under `refresh`,
    of a dataset that now publishes a flag column `manifest.json` does not
    record, empties the directory and asks for the whole series with the
    new column, asking for no tally and recording nothing as revised, rather
    than keeping ranges that carry other columns than the newest.
    """
    answering(
        ErddapRecord,
        erddap_info(flagged=True),
        erddap_series([0.2], [0], qartod_qc_rollup=[3])
    )
    fetched = bath.fetch(refresh=refresh)

    assert len(answering.calls(ErddapRecord)) == 2
    assert answering.calls(ErddapRecord)[1]["url"].endswith("&time>=0.0")
    assert bath.ranges.held == [Range.whole(frozen)]
    assert (fetched.revised, Replacements.read(bath.directory).root) == (0, [])
    assert from_json((bath.directory / "manifest.json").read_text())["variables"] == [
        "navd88_meters", "qartod_qc_rollup", "time"
    ]


def test_a_fetch_whose_columns_the_erddap_refuses_asks_for_the_whole_series_again(
    answering : Answering,
    bath      : ErddapSeries,
    frozen    : datetime
):
    """
    Asserts that a fetch whose query for the columns `manifest.json` records
    is refused, by a dataset that stopped publishing its flag column, asks
    which columns the dataset publishes now and then for the whole series
    with those, recording them in `manifest.json`.
    """
    saved(
        series    = bath,
        readings  = erddap_readings([0.2], [0], qartod_qc_rollup=[1]),
        variables = FLAGGED
    )
    answering(
        ErddapRecord,
        erddap_refusal('Query error: Unrecognized variable="qartod_qc_rollup"'),
        erddap_info(),
        erddap_series([0.2], [0])
    )
    bath.fetch()

    assert answering.calls(ErddapRecord)[2]["url"].endswith("&time>=0.0")
    assert bath.ranges.held == [Range.whole(frozen)]
    assert from_json((bath.directory / "manifest.json").read_text())["variables"] == [
        "navd88_meters", "time"
    ]


def test_a_fetch_writes_a_range_held_in_a_file_of_its_own_into_the_series_file(
    answering : Answering,
    bath      : ErddapSeries
):
    """
    Asserts that a fetch of a gauge holding a range in a file of its own,
    compressed with Snappy as the NERACOOS ERDDAP answers, with no day due,
    writes that range into the series file with zstd alone, holding the same
    readings and still held as the same range, removes the range's own file,
    and asks the ERDDAP for its tallies and for no reading.
    """
    readings = erddap_readings([0.2], [-60 * 24 * 40])
    covered  = Range.whole(utc(2025, 6, 3))
    saved(bath, readings=readings)
    readings.write_parquet(bath.directory / covered.name, compression="snappy")
    answering(ErddapRecord, *erddap_tally(readings))
    bath.fetch()

    assert (bath.ranges.held, bath.ranges.files, codecs(bath.ranges.series)) == (
        [covered],
        [bath.ranges.series],
        {"ZSTD"}
    )
    assert_frame_equal(read_parquet(bath.ranges.series), readings)
    assert [call["url"].rsplit("&", 1)[-1] for call in answering.calls(
        ErddapRecord
    )] == [
        Tally.MONTH.filter("orderByCount"),
        Tally.MONTH.filter("orderByMean")
    ]


@mark.usefixtures("in_turn")
def test_a_noaa_fetch_asking_for_no_month_says_it_found_nothing_new(
    answering : Answering,
    portland  : CoopsSeries
):
    """
    Asserts that a fetch handed no month asks the Data API for the monthly
    means alone and says the station has nothing new, naming the days it
    holds readings over.
    """
    saved_levels(
        answering,
        whole_month(2025, 3),
        portland,
        ("2025-03-31 23:54", 0.2, "v")
    )
    answering(CoopsLevels, coops_means())

    fetched = portland.save([])

    assert (fetched.added, fetched.extent.days) == (0, ("2025-03-31", "2025-03-31"))
    assert [call["params"]["product"] for call in answering.calls(
        CoopsLevels
    )] == ["monthly_mean"]


def test_a_noaa_air_month_holding_no_reading_is_saved_as_an_empty_month(
    answering : Answering,
    portland  : CoopsSeries
):
    """
    Asserts that a month of air temperature the Data API answers with the
    line saying it found no reading saves an empty month carrying every
    column a month of air temperature carries.
    """
    saved_air(answering, whole_month(2025, 6), portland)
    written = read_parquet(portland.air.directory / whole_month(2025, 6).name)

    assert written.is_empty()
    assert written.columns == portland.air.request.columns


@mark.usefixtures("in_turn")
def test_a_noaa_fetch_records_each_revised_month_it_kept(
    answering : Answering,
    frozen    : datetime,
    portland  : CoopsSeries
):
    """
    Asserts that a fetch keeping a month NOAA verified since and two months
    the station lacked counts two new and one revised, and records the
    revised month among the station's replacements at the instant of the
    fetch.
    """
    saved_levels(
        answering,
        whole_month(2025, 4),
        portland,
        ("2025-04-01 00:00", 0.2, "p")
    )
    answering(
        CoopsLevels,
        coops_levels(("2025-04-01 00:00", 0.2, "v")),
        coops_levels(("2025-05-01 00:00", 0.3, "p")),
        coops_levels(("2025-06-01 00:00", 0.4, "p")),
        coops_means()
    )

    fetched = portland.save(
        [
            Month(
                covered  = whole_month(2025, 4),
                evidence = Evidence.VERIFIED,
                held     = True
            ),
            *fresh(whole_month(2025, 5), whole_month(2025, 6))
        ]
    )

    assert (fetched.new, fetched.revised) == (2, 1)
    assert Replacements.read(portland.directory).root == [
        whole_month(2025, 4).revised(Evidence.VERIFIED, frozen)
    ]


@mark.usefixtures("in_turn")
def test_a_noaa_fetch_records_no_revised_month_it_set_aside(
    answering : Answering,
    portland  : CoopsSeries
):
    """
    Asserts that a month NOAA revised whose answer holds no reading, where
    the station holds readings in it, is set aside rather than kept, so the
    fetch counts it as neither new nor revised and records no replacement.
    """
    saved_levels(answering, whole_month(2025, 4), portland, *PRELIMINARY_EDGES)
    answering(CoopsLevels, coops_levels(), coops_means())

    fetched = portland.save(
        [Month(covered=whole_month(2025, 4), evidence=Evidence.MEAN, held=True)]
    )

    assert (fetched.added, fetched.new, fetched.revised) == (0, 0, 0)
    assert not Store.revisions(portland.directory).exists()


@mark.usefixtures("in_turn")
def test_a_noaa_fetch_refused_after_a_revised_month_keeps_the_previous_ledger(
    answering : Answering,
    frozen    : datetime,
    portland  : CoopsSeries
):
    """
    Asserts that a month the Data API refuses after a month NOAA revised
    raises without publishing a partial set of revisions.
    """
    answering(
        CoopsLevels,
        coops_levels(("2025-04-01 00:00", 0.2, "v")),
        reply(status_code=403, text='{"message":"Forbidden"}')
    )
    months = [
        Month(covered=whole_month(2025, 4), evidence=Evidence.MEAN, held=True),
        *fresh(whole_month(2025, 5))
    ]

    with raises(HTTPError, match="403"):
        portland.save(months)

    assert Replacements.read(portland.directory).root == []


@mark.usefixtures("in_turn")
def test_a_noaa_fetch_refused_partway_publishes_no_partial_result(
    answering : Answering,
    portland  : CoopsSeries
):
    """
    Asserts that a fetch the Data API refuses on its second month raises
    without publishing either the first month or the third.
    """
    answering(
        CoopsLevels,
        coops_levels(("2025-05-01 00:00", 0.2, "v")),
        reply(status_code=403, text='{"message":"Forbidden"}'),
        coops_levels(("2025-07-01 00:00", 0.3, "v"))
    )
    months = [whole_month(2025, 5), whole_month(2025, 6), whole_month(2025, 7)]

    with raises(HTTPError, match="403"):
        portland.save(fresh(*months))

    assert not portland.ranges.held


@mark.usefixtures("in_turn")
def test_a_noaa_fetch_saves_each_month_it_asks_for(
    answering : Answering,
    portland  : CoopsSeries
):
    """
    Asserts that a fetch asks the Data API for each month in turn, saves
    each answer as a range of its own, an empty month among them, counts
    every reading it fetched, and then records the verified monthly means
    the Data API gives.
    """
    answering(
        CoopsLevels,
        coops_levels(("2025-03-01 00:00", 0.2, "v"), ("2025-03-01 00:06", 0.25, "v")),
        coops_levels(),
        coops_levels(("2025-05-01 00:00", 0.3, "p")),
        coops_means((2025, 3, 0.225))
    )

    months  = [whole_month(2025, 3), whole_month(2025, 4), whole_month(2025, 5)]
    fetched = portland.save(fresh(*months))

    assert (fetched.added, fetched.extent.days) == (3, ("2025-03-01", "2025-05-01"))
    assert portland.ranges.held == [
        whole_month(2025, 3),
        whole_month(2025, 4),
        whole_month(2025, 5)
    ]
    assert len(answering.calls(CoopsLevels)) == 4
    assert read_parquet(portland.means_file).rows() == [(0.225, utc(2025, 3, 1))]


@mark.usefixtures("in_turn")
def test_a_noaa_fetch_writes_each_month_held_in_a_file_of_its_own_into_a_series_file(
    answering : Answering,
    portland  : CoopsSeries
):
    """
    Asserts that a fetch of a station holding a month of water levels and
    a month of air temperature, each in a file of its own, writes each into
    a series file, one for the water levels and one in the `air` directory,
    leaving no month in a file of its own, and that the station then holds
    the same months, reads the same frames, and takes the same pin as while
    each month sat in a file of its own.
    """
    saved_levels(answering, whole_month(2025, 3), portland, *VERIFIED_EDGES)
    saved_air(answering, whole_month(2025, 3), portland, ("2025-03-01 00:00", 2.0))
    answering(CoopsLevels, coops_means())
    march = Span(date(2025, 3, 1), date(2025, 3, 31))
    held  = (portland.frame(march), portland.air.frame(), portland.pinned)

    portland.save([])

    assert {str(path.relative_to(portland.directory)) for path in portland.files} == {
        "air/manifest.json", "air/series.parquet", "manifest.json",
        "means.parquet", "series.parquet"
    }
    assert (portland.ranges.held, portland.air.ranges.held) == (
        [whole_month(2025, 3)],
        [whole_month(2025, 3)]
    )
    assert_frame_equal(portland.frame(march), held[0])
    assert_frame_equal(portland.air.frame(), held[1])
    assert portland.pinned == held[2]


@mark.usefixtures("in_turn")
def test_a_noaa_fetch_writes_its_monthly_means_encoded_as_its_series_file(
    answering : Answering,
    portland  : CoopsSeries
):
    """
    Asserts that the monthly means a fetch records hold the two columns
    `MeansSchema` declares under its types, compressed with zstd beside a
    page index, the months delta encoded, the levels dictionary encoded, and
    neither byte stream split, and read back as the Data API gave them.
    """
    levels = [(2025, month, 0.225 + month / 7) for month in range(1, 13)]
    saved_levels(answering, whole_month(2025, 3), portland, *VERIFIED_EDGES)
    answering(CoopsLevels, coops_means(*levels))
    portland.save([])
    group = read_metadata(portland.means_file).row_group(0)

    assert {
        (
            chunk.path_in_schema, chunk.compression,
            chunk.has_column_index and chunk.has_offset_index,
            "DELTA_BINARY_PACKED" in chunk.encodings,
            "RLE_DICTIONARY" in chunk.encodings,
            "BYTE_STREAM_SPLIT" in chunk.encodings
        )
        for chunk in map(group.column, range(group.num_columns))
    } == {
        ("msl", "ZSTD", True, False, True, False),
        ("time", "ZSTD", True, True, False, False)
    }
    assert read_parquet(portland.means_file).schema == MeansSchema.empty().schema
    assert portland.recorded.select("time", "msl").rows() == [
        (utc(year, month, 1), msl) for year, month, msl in levels
    ]


def test_a_noaa_fetch_keeps_its_months_oldest_first_whatever_order_they_land_in(
    answering   : Answering,
    monkeypatch : MonkeyPatch,
    portland    : CoopsSeries
):
    """
    Asserts that a fetch sending two months at once keeps the older first
    where the newer one's answer lands first, holding both once it ends and
    counting every reading either holds.
    """
    may, june            = whole_month(2025, 5), whole_month(2025, 6)
    asking               = CoopsSeries.asked
    keeping              = Ranges.keep
    newer                = Event()
    landed : list[Range] = []
    kept   : list[Range] = []

    def asked(
        self       : CoopsSeries,
        month      : Month,
        provenance : Mapping[str, object]
    ) -> Month:
        """
        Holds May's request until June's answer has landed, then records
        each month as its answer lands.
        """
        if month.covered == may:
            newer.wait(10)

        try:
            return asking(self, month, provenance)
        finally:
            landed.append(month.covered)
            if month.covered == june:
                newer.set()

    def keep(self: Ranges, asked: Range) -> Extent | None:
        """
        Records each month as it is kept.
        """
        kept.append(asked)

        return keeping(self, asked)

    answering(
        CoopsLevels,
        coops_levels(("2025-06-01 00:00", 0.3, "v")),
        coops_levels(("2025-05-01 00:00", 0.2, "v")),
        coops_means()
    )
    monkeypatch.setattr(CoopsSeries, "asked", asked)
    monkeypatch.setattr(Ranges, "keep", keep)

    assert portland.save(fresh(may, june)).added == 2
    assert (
        landed, kept, portland.ranges.held
    ) == ([june, may], [may, june], [may, june])


def test_a_noaa_fetch_under_another_water_level_request_keeps_the_air_temperatures_held(
    answering : Answering,
    portland  : CoopsSeries
):
    """
    Asserts that a fetch of a station whose water levels record another
    request than they are fetched with replaces its water levels and keeps
    the month of air temperature its `air` directory held under the request
    its air temperatures are fetched with.
    """
    saved_levels(
        answering,
        whole_month(2025, 4),
        portland,
        ("2025-04-01 00:00", 1.0, "v")
    )
    saved_air(answering, whole_month(2025, 4), portland, ("2025-04-01 00:00", 5.0))
    Store.manifest(portland.directory).write_text('{"station": "other"}')
    answering(CoopsLevels, coops_levels(("2025-06-01 00:00", 0.3, "v")), coops_means())
    portland.save(fresh(whole_month(2025, 6)))

    assert (portland.ranges.held, portland.air.ranges.held) == (
        [whole_month(2025, 6)],
        [whole_month(2025, 4)]
    )


@mark.parametrize(
    "time",
    [
        param(col("time").dt.replace_time_zone(None), id="naive"),
        param(col("time").dt.convert_time_zone("America/New_York"), id="zoned")
    ]
)
def test_a_provided_file_reads_each_time_as_utc(
    bath : ErddapSeries,
    june : Span,
    time : Expr
):
    """
    Asserts that a provided file whose times carry no zone, or carry a zone
    other than UTC, replaces the ERDDAP's reading at the same UTC instant.
    """
    saved(
        series   = bath,
        readings = erddap_readings([0.1, 0.2, 0.3], [0, 6, 12])
    )
    furnished(bath, readings=erddap_readings([9.2], [6]).with_columns(time))

    assert bath.frame(june)["navd88_meters"].to_list() == [0.1, 9.2, 0.3]


@mark.parametrize(
    "last, held",
    [
        param(
            "2025-06-30 23:54",
            {
                3 : True,
                4 : False,
                5 : True,
                6 : False
            },
            id = "two lacking"
        ),
        param("2025-03-31 23:54", {3: True}, id="none lacking")
    ]
)
def test_a_noaa_station_holds_each_month_its_directory_holds_a_range_of(
    answering : Answering,
    held      : dict[int, bool],
    last      : str,
    portland  : CoopsSeries
):
    """
    Asserts that each month the inventory lists six-minute water levels
    in reads as held where the station's directory holds a range of it, an
    empty month as much as a full one, and as lacking otherwise.
    """
    saved_levels(answering, whole_month(2025, 3), portland, *VERIFIED_EDGES)
    saved_levels(answering, whole_month(2025, 5), portland)
    answering(CoopsInventory, coops_inventory((VERIFIED, "2025-03-01 00:00", last)))
    answering(CoopsLevels, coops_means())

    assert {
        month.covered.start.month: month.held
        for month in portland.months(refresh=True)
    } == held


@mark.usefixtures("frozen")
def test_a_noaa_station_reads_the_mean_sea_level_of_each_verified_month(
    answering: Answering
):
    """
    Asserts that the verified monthly means are asked for as the
    `monthly_mean` product on the station datum, from 1970-01-01 to now, and
    read as each month's mean sea level, with none read where the Data API
    holds no month.
    """
    answering(
        CoopsLevels,
        coops_means((2025, 1, 4.163), (2025, 2, 4.12)),
        coops_means()
    )
    request = CoopsRequest(station="8418150")

    assert request.means().rows() == [
        (4.163, utc(2025, 1, 1)),
        (4.12, utc(2025, 2, 1))
    ]
    assert request.means().is_empty()
    assert answering.calls(CoopsLevels)[0]["params"] == {
        "application" : "tidemark",
        "begin_date"  : "19700101",
        "datum"       : "STND",
        "end_date"    : "20250610",
        "format"      : "csv",
        "product"     : "monthly_mean",
        "station"     : "8418150",
        "time_zone"   : "gmt",
        "units"       : "metric"
    }


@mark.usefixtures("in_turn")
def test_a_noaa_month_reads_each_flag_into_its_own_column(
    answering : Answering,
    portland  : CoopsSeries
):
    """
    Asserts that the four flags of a reading land in the columns the Data
    API's header orders them in, the count of outlying samples first, then
    the flat tolerance, the rate of change, and the height limit.
    """
    answering(
        CoopsLevels,
        coops_levels(("2025-06-01 00:00", 1.5, "p"), flags="3,1,0,1"),
        coops_means()
    )
    portland.save(fresh(whole_month(2025, 6)))

    assert read_parquet(portland.ranges.series).select(
        "coops_outliers_or_inferred",
        "coops_flat_tolerance",
        "coops_rate_of_change",
        "coops_height_limit"
    ).row(0) == (3, 1, 0, 1)


def test_a_noaa_month_asked_for_again_replaces_the_one_held(
    answering : Answering,
    portland  : CoopsSeries
):
    """
    Asserts that a month CO-OPS has verified since it was saved replaces the
    preliminary readings of the same month, and that a running month asked
    for again up to a later instant replaces the range it held before.
    """
    saved_levels(
        answering,
        whole_month(2025, 5),
        portland,
        ("2025-05-31 23:54", 0.2, "p")
    )
    saved_levels(
        answering,
        Range(end=utc(2025, 6, 1, 12), start=utc(2025, 6, 1)),
        portland,
        ("2025-06-01 00:00", 0.3, "p")
    )
    saved_levels(
        answering,
        whole_month(2025, 5),
        portland,
        ("2025-05-31 23:54", 0.21, "v")
    )
    saved_levels(
        answering,
        Range(end=utc(2025, 6, 2), start=utc(2025, 6, 1)),
        portland,
        ("2025-06-01 00:00", 0.3, "p"),
        ("2025-06-01 12:00", 0.4, "p")
    )

    assert portland.ranges.held == [
        whole_month(2025, 5),
        Range(end=utc(2025, 6, 2), start=utc(2025, 6, 1))
    ]
    assert portland.frame(Span(date(2025, 5, 31), date(2025, 6, 1))).select(
        "stnd_meters",
        "verified"
    ).rows() == [(0.21, True), (0.3, False), (0.4, False)]


def test_a_noaa_month_holding_no_reading_is_saved_as_an_empty_series(
    answering : Answering,
    portland  : CoopsSeries
):
    """
    Asserts that a month the Data API answers with the line saying it found
    no reading saves an empty series carrying every column a month carries.
    """
    saved_levels(answering, whole_month(2025, 6), portland)
    written = read_parquet(portland.directory / whole_month(2025, 6).name)

    assert written.is_empty()
    assert written.columns == portland.request.columns


@mark.parametrize(
    "attribute, expected",
    [
        ("directory", "gauges/Hohonu_tide_Bath_ME"),
        ("provided.path", "provided/gauges/Hohonu_tide_Bath_ME.parquet")
    ]
)
def test_a_series_sits_under_data_by_station(
    attribute : str,
    bath      : ErddapSeries,
    data      : Store,
    expected  : str
):
    """
    Asserts that each gauge keeps one directory under `data/gauges/`, and
    that a file the stakeholder provides sits under `data/provided/gauges/`
    named for the station alone.
    """
    assert attrgetter(attribute)(bath) == data.root / expected


@mark.usefixtures("frozen")
def test_a_tally_the_erddap_answers_with_a_page_raises_naming_it(
    answering : Answering,
    bath      : ErddapSeries,
    stocked   : Range
):
    """
    Asserts that a tally the ERDDAP answers with a page in place of its CSV
    table, as a server's front end can with a 200, raises `HTTPError`, the
    error `tidemark fetch gauges` names the gauge on, naming the address
    and the page, once the information table still names the columns
    `manifest.json` records, and keeps every range the gauge holds.
    """
    answering(
        ErddapRecord,
        reply(text="<html>Down for maintenance</html>"),
        erddap_info()
    )

    with raises(HTTPError, match="answered <html>Down for maintenance</html>"):
        bath.fetch()

    assert ["/info/" in call["url"] for call in answering.calls(ErddapRecord)] == [
        False, True
    ]
    assert bath.ranges.held == [stocked]


def test_a_noaa_month_records_how_it_was_fetched_in_its_footer(
    answering : Answering,
    clone     : Store,
    frozen    : datetime,
    portland  : CoopsSeries
):
    """
    Asserts that a month's footer records, under its `tidemark` key, the
    instant it was retrieved, the query, the datum heights the catalog keeps
    for the station, and the commit checked out, that the file is written
    with zstd and the time column delta encoded, and that the footer of the
    station's series file records the same for the month once the month is
    written into it.
    """
    saved_levels(
        answering,
        whole_month(2025, 6),
        portland,
        ("2025-06-01 00:00", 1.5, "v")
    )
    path   = portland.directory / whole_month(2025, 6).name
    footer = from_json(read_parquet_metadata(path)["tidemark"])
    time   = read_metadata(path).row_group(0).column(0)

    assert footer["retrieved"] == f"{frozen:%Y-%m-%dT%H:%M:%SZ}"
    assert footer["query"] == portland.request.query(whole_month(2025, 6))
    assert footer["datums"] == {
        "datum_accepted" : "2003-04-17",
        "datum_epoch"    : "1983-2001",
        "mllw_stnd_m"    : 0.5,
        "navd88_stnd_m"  : 0.25
    }
    assert footer["revision"]["commit"] == check_output(
        ["git", "rev-parse", "HEAD"],
        cwd  = clone.root.parent,
        text = True
    ).strip()
    assert (time.compression, "DELTA_BINARY_PACKED" in time.encodings) == ("ZSTD", True)

    portland.ranges.consolidate()

    assert portland.ranges.recorded == {whole_month(2025, 6): footer}


def test_a_noaa_series_keeps_every_row_its_months_hold(
    answering : Answering,
    portland  : CoopsSeries
):
    """
    Asserts that a NOAA station's series reads every row its months hold, a
    repeated one included, since the Data API answers each instant once and
    only a series read from the ERDDAP drops a repeat.
    """
    saved_levels(
        answering,
        whole_month(2025, 6),
        portland,
        ("2025-06-01 00:00", 1.0, "v"),
        ("2025-06-01 00:00", 1.0, "v")
    )

    assert portland.frame(Span(date(2025, 6, 1), date(2025, 6, 1))).height == 2


def test_a_noaa_station_holding_no_air_temperature_lags(
    answering : Answering,
    portland  : CoopsSeries
):
    """
    Asserts that a station holding water levels current at an instant still
    lags it where its `air` directory records no request, so a release seeds
    its air temperature.
    """
    saved_levels(answering, whole_month(2025, 3), portland, *VERIFIED_EDGES)

    assert portland.lags(utc(2025, 3, 31, 23, 54)) is True


@mark.parametrize("station", ["..", ".", "../Hohonu_tide_Bath_ME", "Hohonu/tide"])
def test_a_series_refuses_a_station_key_that_leaves_its_directory(station: str):
    """
    Asserts that a station key carrying a path separator or opening on a
    dot is refused, since the key names the directory under `data/gauges/`
    the series is written into and read from, and either key can name
    `data/gauges/` itself or a directory outside it, as `.` and `..` do,
    rather than one of its own.
    """
    with raises(ValidationError):
        Series(station=station)


def test_a_noaa_station_holding_no_air_temperature_raises_naming_the_fetch(
    portland: CoopsSeries
):
    """
    Asserts that reading the air temperature of a station holding none
    raises, naming the command that fetches it.
    """
    with raises(FileNotFoundError, match="tidemark fetch gauges NWLON_8418150"):
        portland.air.frame()


def test_a_noaa_station_keeps_its_manifest_its_months_and_its_means(
    answering : Answering,
    portland  : CoopsSeries
):
    """
    Asserts that a NOAA station packs its `manifest.json`, its
    `revisions.json`, the series file holding its months, and the monthly
    means a fetch recorded, and nothing else its directory holds.
    """
    saved_levels(answering, whole_month(2025, 3), portland, *VERIFIED_EDGES)
    portland.ranges.consolidate()
    (portland.directory / "notes.txt").touch()
    portland.means_file.touch()
    Store.revisions(portland.directory).touch()

    assert sorted(path.name for path in portland.files) == [
        "manifest.json", "means.parquet", "revisions.json", "series.parquet"
    ]


def test_a_noaa_station_packs_its_air_temperature_beside_its_water_levels(
    answering : Answering,
    portland  : CoopsSeries
):
    """
    Asserts that a NOAA station packs the `manifest.json` of its `air`
    directory and each month of air temperature it holds, beside its own
    files, a month kept in a file of its own among them.
    """
    saved_levels(answering, whole_month(2025, 3), portland, *VERIFIED_EDGES)
    saved_air(answering, whole_month(2025, 3), portland, ("2025-03-01 00:00", 2.0))

    assert {str(path.relative_to(portland.directory)) for path in portland.files} == {
        "air/manifest.json",
        "manifest.json",
        f"air/{whole_month(2025, 3).name}",
        whole_month(2025, 3).name
    }


def test_a_noaa_station_readied_for_its_request_and_holding_no_month_lags(
    portland: CoopsSeries
):
    """
    Asserts that a NOAA station lags an instant where a fetch readied its
    directory for the series' request and then saved no month, as where
    every request it sent failed.
    """
    portland.ranges.prepare(portland.request)

    assert portland.lags(utc(2025, 5, 1)) is True


def test_a_noaa_station_readies_its_directory_before_any_gauge_has_one(
    portland: CoopsSeries
):
    """
    Asserts that readying a station where the directory holding every
    gauge is not there yet records the station's request and makes no `air`
    directory.
    """
    assert not portland.directory.parent.exists()

    portland.prepare()

    assert Store.matches(portland.directory, portland.request)
    assert not portland.air.directory.exists()


def test_a_noaa_stations_air_temperature_reads_as_one_frame_keyed_by_station(
    answering : Answering,
    portland  : CoopsSeries
):
    """
    Asserts that a station's air temperature reads as one frame ordered
    by time across its months, keyed by the station, a reading of a month
    fetched again read as the later fetch answered it.
    """
    saved_air(answering, whole_month(2025, 4), portland, ("2025-04-01 00:00", 5.0))
    saved_air(answering, whole_month(2025, 3), portland, ("2025-03-01 00:00", 2.0))
    saved_air(answering, whole_month(2025, 3), portland, ("2025-03-01 00:00", 2.5))

    assert (
        portland.air.frame()
                .select(KEY, "time", "air_celsius")
                .rows()
    ) == [
        ("NWLON_8418150", utc(2025, 3, 1), 2.5),
        ("NWLON_8418150", utc(2025, 4, 1), 5.0)
    ]


def test_a_patch_records_its_query_beside_what_the_range_it_revises_recorded(
    answering : Answering,
    bath      : ErddapSeries,
    frozen    : datetime
):
    """
    Asserts that revising the first of two days a range holds keeps what
    that range recorded, nothing here, and adds the query, the instant, and
    the commit the day was fetched with, beside that day alone, that a range
    holding none of it keeps its record as it stood, and that revising the
    same day again leaves one record of it.
    """
    day         = Range(end=utc(2025, 6, 2), start=utc(2025, 6, 1))
    first, last = (
        Range.whole(utc(2025, 6, 3)),
        Range(end=utc(2025, 6, 4), start=utc(2025, 6, 3))
    )
    saved(bath, readings=erddap_readings([0.2, 0.3], [0, 60 * 24]))
    saved(
        covered  = last,
        series   = bath,
        readings = erddap_readings([0.5], [60 * 48])
    )

    for level in (0.25, 0.35):
        answering(
            ErddapRecord,
            *tallied(erddap_readings([level, 0.3, 0.5], [0, 60 * 24, 60 * 48])),
            erddap_series([level], [0])
        )
        bath.fetch()

        assert bath.ranges.recorded == {
            first : {
                "answers": [{"range": day.span} | erddap_record(day, frozen, bath)]
            },
            last  : {}
        }


def test_a_patch_the_erddap_answers_with_no_parquet_raises_and_leaves_the_day(
    answering : Answering,
    bath      : ErddapSeries,
    june      : Span
):
    """
    Asserts that a day before the newest one whose tally differs, but whose
    readings the ERDDAP then answers with a page that is not Parquet, raises
    `ArrowInvalid`, the error `tidemark fetch gauges` names the gauge on,
    keeping the readings the gauge holds for it and leaving no temporary
    file behind.
    """
    saved(bath, readings=erddap_readings([0.2, 0.3], [0, 60 * 24]))
    answering(
        ErddapRecord,
        *tallied(erddap_readings([0.25, 0.3], [0, 60 * 24])),
        reply(content=b"<html>Bad Gateway</html>")
    )

    with raises(ArrowInvalid):
        bath.fetch()

    assert bath.frame(june)["navd88_meters"].to_list() == [0.2, 0.3]
    assert list(bath.directory.glob("*.part")) == []


@mark.parametrize(
    "revised, changed",
    [
        param([0.25, 0.3], [0, 60 * 24], id="a reading the ERDDAP revised"),
        param(
            [0.2, 0.21, 0.3],
            [0, 6, 60 * 24],
            id = "a reading that reached the ERDDAP late"
        )
    ]
)
def test_a_day_whose_tally_changed_before_the_newest_is_patched_into_its_file(
    answering : Answering,
    bath      : ErddapSeries,
    changed   : list[int],
    revised   : list[float],
    june      : Span
):
    """
    Asserts that a day before the newest one held whose tally the ERDDAP
    now answers differently, by a revised reading or by one that reached it
    late, is requested alone and written into the series file, with no range
    of its own, and that the gauge then reads that day as the ERDDAP answers
    it.
    """
    saved(bath, readings=erddap_readings([0.2, 0.3], [0, 60 * 24]))
    answering(
        ErddapRecord,
        *tallied(erddap_readings(revised, changed)),
        erddap_series(revised[:-1], changed[:-1])
    )

    assert bath.fetch().added == len(revised) - 1
    assert answering.calls(ErddapRecord)[4]["url"].endswith("&time>=1748736000.0")
    assert "time<1748822400.0" in answering.calls(ErddapRecord)[4]["url"]
    assert bath.ranges.held == [Range.whole(utc(2025, 6, 3))]
    assert bath.frame(june)["navd88_meters"].to_list() == revised
    assert list(bath.directory.glob("*.part")) == []


@mark.parametrize(
    "flag",
    [param(None, id="a flag set since"), param(1, id="a flag changed since")]
)
def test_a_day_whose_flag_the_erddap_revised_is_patched_into_its_file(
    answering : Answering,
    bath      : ErddapSeries,
    flag      : int | None,
    june      : Span
):
    """
    Asserts that a day before the newest one held whose readings the ERDDAP
    now answers with the same elevations under another QARTOD flag, where
    the gauge holds no flag for them or another one, is asked for alone, as
    the mean of the flag column each tally takes differs, and written into
    the series file.
    """
    saved(
        series   = bath,
        readings = erddap_readings(
            [0.2, 0.3],
            [0, 60 * 24],
            qartod_qc_rollup = [flag, 1]
        ),
        variables = FLAGGED
    )
    answering(
        ErddapRecord,
        *tallied(erddap_readings([0.2, 0.3], [0, 60 * 24], qartod_qc_rollup=[3, 1])),
        erddap_series([0.2], [0], qartod_qc_rollup=[3])
    )

    assert bath.fetch().added == 1
    assert len(answering.calls(ErddapRecord)) == 5
    assert bath.frame(june)["qartod_qc_rollup"].to_list() == [3, 1]


def test_a_patch_the_erddap_answers_with_no_reading_leaves_the_day_as_it_was(
    answering : Answering,
    bath      : ErddapSeries,
    june      : Span
):
    """
    Asserts that a day before the newest one whose tally differs, but whose
    readings the ERDDAP then answers with none, keeps the readings the gauge
    holds for it, since an empty answer would read as their removal, and
    counts and records no day as revised.
    """
    saved(bath, readings=erddap_readings([0.2, 0.3], [0, 60 * 24]))
    answering(
        ErddapRecord,
        *tallied(erddap_readings([0.25, 0.3], [0, 60 * 24])),
        erddap_nothing()
    )
    fetched = bath.fetch()

    assert (fetched.added, fetched.revised) == (0, 0)
    assert not Store.revisions(bath.directory).exists()
    assert bath.frame(june)["navd88_meters"].to_list() == [0.2, 0.3]


@mark.usefixtures("frozen")
def test_an_answer_holding_no_reading_leaves_the_readings_a_gauge_holds_in_place(
    answering : Answering,
    bath      : ErddapSeries,
    stocked   : Range
):
    """
    Asserts that a fetch the ERDDAP answers with no reading, where its tally
    of the day counted one more than the gauge holds, keeps every range the
    gauge holds, leaves no temporary file behind, and says so.
    """
    answering(
        ErddapRecord,
        *tallied(erddap_readings([0.2, 0.3], [0, 6])),
        erddap_nothing()
    )

    fetched = bath.fetch()

    assert (fetched.added, fetched.extent.days) == (0, ("2025-06-01", "2025-06-01"))
    assert bath.ranges.held == [stocked]
    assert sorted(path.name for path in bath.directory.iterdir()) == [
        "manifest.json", "series.parquet"
    ]


def test_a_provided_file_holding_nothing_in_the_span_leaves_the_erddap_readings(
    bath : ErddapSeries,
    june : Span
):
    """
    Asserts that a provided file whose readings all fall outside the span
    replaces nothing, so every reading the ERDDAP answered with stays.
    """
    saved(
        series   = bath,
        readings = erddap_readings([0.259, 0.204], [0, 6])
    )
    furnished(bath, readings=erddap_readings([9.0], [60 * 24 * 40]))

    assert bath.frame(june)["navd88_meters"].to_list() == [0.259, 0.204]


def test_a_provided_file_replaces_a_noaa_stations_converted_readings(
    answering : Answering,
    june      : Span,
    portland  : CoopsSeries
):
    """
    Asserts that the readings a provided file carries for a NOAA station
    replace the station's across their stretch, keeping the file's own
    elevation above NAVD 88, while every reading outside it is read off its
    height above the station datum.
    """
    saved_levels(
        answering,
        whole_month(2025, 6),
        portland,
        ("2025-06-01 00:00", 1.5, "v"),
        ("2025-06-01 00:06", 1.6, "v"),
        ("2025-06-02 00:00", 1.7, "v")
    )
    furnished(portland, readings=erddap_readings([9.1, 9.2], [0, 6]))

    assert portland.frame(june).select(
        "navd88_meters",
        "stnd_meters"
    ).rows() == [(9.1, None), (9.2, None), (1.7 - 0.25, 1.7)]


@mark.parametrize(
    ("levels", "new", "revised"),
    [
        param(
            {
                0 : 0.25,
                1 : 0.3,
                2 : 0.5,
                3 : 0.7
            },
            1,
            [Range(end=utc(2025, 6, 2), start=utc(2025, 6, 1))],
            id = "a day revised"
        ),
        param(
            {0: 0.25, 1: 0.3, 2: 0.5},
            0,
            [Range(end=utc(2025, 6, 2), start=utc(2025, 6, 1))],
            id = "a day revised with nothing new"
        ),
        param(
            {
                0 : 0.2,
                1 : 0.35,
                2 : 0.55,
                3 : 0.7
            },
            1,
            [Range(end=utc(2025, 6, 3), start=utc(2025, 6, 2))],
            id = "days revised up to the newest"
        ),
        param(
            {0: 0.2, 2: 0.5, 3: 0.7},
            1,
            [],
            id = "a day the ERDDAP no longer answers"
        ),
        param(
            {
                0 : 0.2,
                1 : 0.3,
                2 : 0.5,
                3 : 0.7
            },
            1,
            [],
            id = "every day held"
        )
    ]
)
def test_a_refresh_records_each_day_before_the_newest_whose_tally_changed(
    answering : Answering,
    bath      : ErddapSeries,
    frozen    : datetime,
    levels    : dict[int, float],
    new       : int,
    revised   : list[Range]
):
    """
    Asserts that a refresh of a gauge holding a reading on each of the first
    three days of June, the ERDDAP answering with the reading of each day
    `levels` names, compares the ERDDAP's tallies with its own and then
    asks for the whole series, removes each range it held once the answer
    is saved, and records as revised each day before the newest reading's
    day whose tally changed, whereas a day whose tally held, the newest
    reading's own day, a day the ERDDAP added after it, and a day it no
    longer answers, whose reading the gauge keeps, stay out.
    """
    saved(
        series   = bath,
        covered  = Range(end=utc(2025, 6, 5), start=utc(2025, 6, 1)),
        readings = erddap_readings([0.2, 0.3, 0.5], [0, 60 * 24, 60 * 48])
    )
    minutes = [60 * 24 * day for day in levels]
    answering(
        ErddapRecord,
        erddap_info(),
        *tallied(erddap_readings([*levels.values()], minutes)),
        erddap_series([*levels.values()], minutes)
    )

    fetched = bath.fetch(refresh=True)

    assert answering.calls(ErddapRecord)[-1]["url"].endswith("&time>=0.0")
    assert bath.ranges.held == [Range.whole(frozen)]
    assert (fetched.added, fetched.new, fetched.revised) == (
        len(levels),
        new,
        len(revised)
    )
    assert Replacements.read(bath.directory).root == [
        each.revised(Evidence.TALLY, frozen) for each in revised
    ]


def test_a_provided_file_replaces_the_erddap_across_a_stretch_of_its_readings(
    bath : ErddapSeries,
    june : Span
):
    """
    Asserts that the readings a provided file carries replace the ERDDAP's
    from its first reading to its last, that the ERDDAP's readings on either
    side of that stay, and that a provided reading outside the span the
    series covers is left out, including one at the instant the span ends.
    """
    saved(
        series   = bath,
        readings = erddap_readings(
            [0.1, 0.2, 0.3, 0.4, 0.5, 0.6],
            [0, 6, 12, 18, 24, 30]
        )
    )
    furnished(
        series   = bath,
        readings = erddap_readings(
            [9.1, 9.2, 9.3, 9.4],
            [12, 21, 60 * 24 * 2, 60 * 24 * 40]
        )
    )

    assert bath.frame(june)["navd88_meters"].to_list() == [0.1, 0.2, 9.1, 9.2, 0.5, 0.6]


@mark.parametrize(
    "name",
    [
        param("._20250601T000000Z--20250603T000000Z.parquet", id="a macos copy"),
        param(
            "20250601T000000Z--20250603T000000Z 2.parquet",
            id = "a numbered duplicate"
        ),
        param(
            "20250603T000000Z--20250601T000000Z.parquet",
            id = "an end before its start"
        ),
        param("readings.parquet", id="another name")
    ]
)
def test_a_series_leaves_out_every_file_whose_name_a_fetch_does_not_write(
    bath : ErddapSeries,
    name : str
):
    """
    Asserts that the ranges a gauge holds leave out a file whose name a
    fetch does not write, whether the copy of a range macOS writes under a
    name opening on `._`, a duplicate named with a trailing number, a name
    whose end falls before its start, or any other name, reading only the
    range a fetch saved.
    """
    covered = Range(end=utc(2025, 6, 3), start=utc(2025, 6, 1))
    saved(bath, covered=covered, readings=erddap_readings([0.2], [0]))
    (bath.directory / name).write_bytes(b"")

    assert bath.ranges.held == [covered]


@mark.usefixtures("stocked")
def test_a_series_opens_no_range_outside_the_span(bath: ErddapSeries, june: Span):
    """
    Asserts that a range the span does not reach is never read, so a file
    under its name that is not Parquet leaves the series over the span as
    the ranges reaching into it make it.
    """
    (
        bath.directory / Range(end=utc(2025, 7, 3), start=utc(2025, 7, 1)).name
    ).write_bytes(b"<html>Bad Gateway</html>")

    assert bath.frame(june)["navd88_meters"].to_list() == [0.2]


@mark.usefixtures("stocked")
def test_a_series_reads_a_span_no_range_reaches_as_no_reading(bath: ErddapSeries):
    """
    Asserts that a span after every range the gauge holds reads as a frame
    with no rows, carrying every column the schema declares.
    """
    later = bath.frame(Span(date(2025, 7, 1), date(2025, 7, 2)))

    assert later.is_empty()
    assert later.columns == SeriesSchema.columns()


def test_a_provided_file_replaces_the_erddap_across_two_ranges_it_spans(
    bath : ErddapSeries,
    june : Span
):
    """
    Asserts that a stretch of a provided file reaching across the instant
    where one saved range gives way to the next replaces the ERDDAP's
    readings from both, while the readings outside the stretch stay.
    """
    saved(
        series   = bath,
        covered  = Range.whole(utc(2025, 6, 1, 0, 15)),
        readings = erddap_readings([0.1, 0.2, 0.3], [0, 6, 12])
    )
    saved(
        series   = bath,
        covered  = Range(end=utc(2025, 6, 3), start=utc(2025, 6, 1, 0, 15)),
        readings = erddap_readings([0.4, 0.5, 0.6], [18, 24, 30])
    )
    furnished(bath, readings=erddap_readings([9.2, 9.5], [6, 24]))

    assert bath.frame(june)["navd88_meters"].to_list() == [0.1, 9.2, 9.5, 0.6]


@mark.usefixtures("frozen")
def test_a_noaa_station_holding_nothing_asks_for_every_month_its_inventory_lists(
    answering : Answering,
    portland  : CoopsSeries
):
    """
    Asserts that a station holding no reading asks the inventory for its
    stretches as XML and then for every month a stretch of six-minute
    water levels touches, each gap left out and every other kind of reading
    ignored.
    """
    answering(
        CoopsInventory,
        coops_inventory(
            (VERIFIED, "2025-01-15 06:00", "2025-02-28 23:54"),
            (VERIFIED, "2025-04-01 00:00", "2025-04-30 23:54"),
            (HOURLY, "1990-01-01 00:00", "2025-04-30 23:00")
        )
    )

    assert portland.months() == fresh(
        whole_month(2025, 1),
        whole_month(2025, 2),
        whole_month(2025, 4)
    )
    assert answering.calls(CoopsInventory) == [
        {
            "timeout" : 60,
            "url"     : (
                "https://opendap.co-ops.nos.noaa.gov/axis/webservices/datainventory"
                "/response.jsp"
            ),
            "params": {"format": "xml", "stationId": "8418150"}
        }
    ]


@mark.parametrize(
    "refresh, datum, held",
    [
        param(True, Datum.STND, (False, True), id="refresh"),
        param(False, Datum.NAVD, (False, False), id="another datum")
    ]
)
@mark.usefixtures("frozen")
def test_a_noaa_station_asks_for_every_month_under_refresh_or_another_request(
    answering : Answering,
    datum     : Datum,
    held      : tuple[bool, bool],
    portland  : CoopsSeries,
    refresh   : bool
):
    """
    Asserts that a station holding its newest month asks for every month its
    inventory lists under `refresh`, and where its `manifest.json` records
    a request on another datum, such as an earlier fetch on NAVD 88, rather
    than for the newest month alone, naming no evidence of a revision and
    reading no month of water levels as held where the request differs.
    """
    saved_levels(
        answering,
        whole_month(2025, 4),
        portland,
        ("2025-04-30 23:54", 0.2, "v")
    )
    Store.manifest(portland.directory).write_text(
        CoopsRequest(datum=datum, station="8418150").manifest,
        encoding = "utf-8"
    )
    answering(
        CoopsInventory,
        coops_inventory((VERIFIED, "2025-03-01 00:00", "2025-04-30 23:54"))
    )
    answering(CoopsLevels, coops_means((2025, 4, 0.2)))

    assert portland.ranges.held == [whole_month(2025, 4)]
    assert [
        (month.covered, month.held, month.evidence)
        for month in portland.months(refresh=refresh)
    ] == [(whole_month(2025, 3), held[0], None), (whole_month(2025, 4), held[1], None)]


def test_a_provided_file_with_a_gap_leaves_the_erddap_readings_inside_it(
    bath : ErddapSeries,
    june : Span
):
    """
    Asserts that a provided file whose readings sit more than an hour
    apart replaces the ERDDAP's readings across each stretch alone, so the
    ERDDAP's readings between the two stretches stay.
    """
    saved(
        series   = bath,
        readings = erddap_readings(
            [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7],
            [0, 6, 12, 120, 126, 240, 246]
        )
    )
    furnished(bath, readings=erddap_readings([9.1, 9.2, 9.3, 9.4], [6, 12, 240, 246]))

    assert bath.frame(june)["navd88_meters"].to_list() == [
        0.1, 9.1, 9.2, 0.4, 0.5, 9.3, 9.4
    ]


def test_a_provided_file_without_flags_leaves_its_span_unflagged(
    bath : ErddapSeries,
    june : Span
):
    """
    Asserts that a provided file carrying elevations alone replaces the
    ERDDAP's readings over its span with empty flags, while the readings
    outside that span keep the flags the server set.
    """
    saved(
        series   = bath,
        readings = erddap_readings(
            [0.1, 0.2, 0.3],
            [0, 6, 12],
            qartod_qc_rollup = [1, 3, 1]
        )
    )
    furnished(bath, readings=erddap_readings([9.2], [6]))

    assert bath.frame(june)["qartod_qc_rollup"].to_list() == [1, None, 1]


def test_a_provided_stretch_reaching_past_the_span_replaces_the_erddap_up_to_its_start(
    bath : ErddapSeries,
    june : Span
):
    """
    Asserts that a stretch of a provided file beginning before the span
    replaces the ERDDAP's readings from the span's first instant, though the
    provided reading before the span is itself left out.
    """
    saved(
        series   = bath,
        readings = erddap_readings([0.1, 0.2, 0.3], [0, 6, 12])
    )
    furnished(bath, readings=erddap_readings([9.0, 9.2], [-6, 6]))

    assert bath.frame(june)["navd88_meters"].to_list() == [9.2, 0.3]


def test_a_range_the_erddap_holds_nothing_for_is_saved_as_an_empty_series(
    answering : Answering,
    bath      : ErddapSeries,
    june      : Span
):
    """
    Asserts that a query the ERDDAP answers with no matching results saves
    an empty series carrying the columns it asked for, so the series loads
    as a frame with no rows and every column the schema declares.
    """
    answering(
        ErddapRecord,
        erddap_info(flagged=True),
        erddap_nothing()
    )

    assert (fetched := bath.fetch()).added == 0
    assert fetched.extent.days == ("", "")

    loaded = bath.frame(june)

    assert loaded.is_empty()
    assert loaded.columns == SeriesSchema.columns()


def test_a_refresh_records_only_the_days_the_erddap_answers(
    answering : Answering,
    bath      : ErddapSeries,
    frozen    : datetime
):
    """
    Asserts that a refresh of a gauge holding a reading on each of the first
    three days of June, the ERDDAP tallying a changed reading on each of the
    first two days and a reading on a fourth but answering the first, the
    third, and the fourth, records as revised the first day alone, and keeps
    the reading of the second day.
    """
    saved(
        series   = bath,
        covered  = Range(end=utc(2025, 6, 5), start=utc(2025, 6, 1)),
        readings = erddap_readings([0.2, 0.3, 0.5], [0, 60 * 24, 60 * 48])
    )
    answering(
        ErddapRecord,
        erddap_info(),
        *tallied(
            held = erddap_readings(
                [0.25, 0.35, 0.5, 0.7],
                [60 * 24 * day for day in range(4)]
            )
        ),
        erddap_series([0.25, 0.5, 0.7], [0, 60 * 24 * 2, 60 * 24 * 3])
    )

    assert bath.fetch(refresh=True).revised == 1
    assert Replacements.read(bath.directory).root == [
        Range(end=utc(2025, 6, 2), start=utc(2025, 6, 1)).revised(
            Evidence.TALLY,
            frozen
        )
    ]
    assert bath.ranges.scanned(
        Range.whole(frozen)
    ).collect()["navd88_meters"].to_list() == [
        0.25, 0.3, 0.5, 0.7
    ]


def test_a_refresh_records_where_each_day_the_erddap_omits_came_from(
    answering    : Answering,
    bath         : ErddapSeries,
    frozen       : datetime,
    time_machine : TimeMachineFixture
):
    """
    Asserts that a refresh whose answer omits a day the gauge holds records
    its own query beside that day, naming no query for it, since the range
    it was held in recorded none, and that a second refresh omitting it
    too names the day alone, and not the first refresh, which answered no
    reading of it.
    """
    saved(
        series   = bath,
        covered  = Range.whole(utc(2025, 6, 5)),
        readings = erddap_readings([0.2, 0.3, 0.5], [0, 60 * 24, 60 * 48])
    )
    omitted = Range(end=utc(2025, 6, 3), start=utc(2025, 6, 2))

    for now in (frozen, frozen + timedelta(days=1)):
        time_machine.move_to(now, tick=False)
        answering(
            ErddapRecord,
            erddap_info(),
            *tallied(erddap_readings([0.2, 0.5], [0, 60 * 48])),
            erddap_series([0.2, 0.5], [0, 60 * 48])
        )
        bath.fetch(refresh=True)
        whole = Range.whole(now)

        assert bath.ranges.recorded == {
            whole: erddap_record(whole, now, bath) | {
                "answers": [{"range": omitted.span}]
            }
        }
        assert read_parquet(bath.ranges.series)["navd88_meters"].to_list() == [
            0.2, 0.3, 0.5
        ]


def test_a_refresh_replaces_every_reading_of_a_day_the_erddap_still_answers(
    answering : Answering,
    bath      : ErddapSeries,
    frozen    : datetime
):
    """
    Asserts that a refresh of a gauge holding a reading on each of the first
    three days of June, whose ERDDAP answers the first day with one reading
    six minutes later, the second with no reading, and the third as it did,
    keeps the reading of the second day and none the first day held.
    """
    saved(
        series   = bath,
        covered  = Range.whole(utc(2025, 6, 5)),
        readings = erddap_readings([0.2, 0.3, 0.5], [0, 60 * 24, 60 * 48])
    )
    minutes = [6, 60 * 48]
    answering(
        ErddapRecord,
        erddap_info(),
        *tallied(erddap_readings([0.25, 0.5], minutes)),
        erddap_series([0.25, 0.5], minutes)
    )

    bath.fetch(refresh=True)

    assert (
        bath.ranges.scanned(Range.whole(frozen)).collect()["navd88_meters"]
        .sort()
        .to_list()
    ) == [
        0.25, 0.3, 0.5
    ]


@mark.parametrize(
    "times, levels, kept",
    [
        param(
            [0, 6, 12],
            [0.1, 0.2, 0.3],
            [(0, 0.1), (6, 0.2), (12, 0.3)],
            id = "no shared instant"
        ),
        param(
            [6, 0, 6, 12],
            [0.2, 0.1, 0.2, 0.3],
            [(0, 0.1), (6, 0.2), (12, 0.3)],
            id = "a copy apart"
        ),
        param(
            [0, 0, 0, 6],
            [0.1, 0.1, 0.1, 0.2],
            [(0, 0.1), (6, 0.2)],
            id = "three copies"
        ),
        param(
            [0, 0, 0, 6],
            [0.1, 0.4, 0.1, 0.2],
            [(0, 0.1), (0, 0.4), (6, 0.2)],
            id = "a copy beside a change"
        ),
        param(
            [6, 0, 6],
            [0.4, 0.1, 0.2],
            [(0, 0.1), (6, 0.4), (6, 0.2)],
            id = "a change out of order"
        ),
        param([0, 0, 6], [None, None, 0.2], [(0, None), (6, 0.2)], id="null copies"),
        param([0, 0, 6], [nan, nan, 0.2], [(0, nan), (6, 0.2)], id="nan copies"),
        param([0, 0], [None, nan], [(0, None), (0, nan)], id="null beside nan")
    ]
)
def test_an_erddap_series_keeps_the_first_of_each_copy_in_time(
    bath   : ErddapSeries,
    kept   : list[tuple[int, float | None]],
    levels : list[float | None],
    times  : list[int]
):
    """
    Asserts that `ErddapSeries.distinct` leaves out each later copy of a
    reading, every column alike with a null or a NaN matching its own kind,
    and orders the rest by time, flagged as sorted, two readings at one
    instant that differ kept in the order they came.
    """
    readings = bath.distinct(DataFrame({"navd88_meters": levels, "time": times}))

    assert_frame_equal(
        readings,
        DataFrame(kept, orient="row", schema=["time", "navd88_meters"]),
        check_column_order = False
    )
    assert readings.flags["time"]["SORTED_ASC"]


@mark.parametrize(
    "datum, elevation, empty, height",
    [
        param(Datum.MLLW, "mllw_meters", "navd88_meters", 1.0, id="mllw"),
        param(Datum.NAVD, "navd88_meters", "mllw_meters", 1.25, id="navd 88")
    ]
)
def test_a_noaa_series_reads_its_heights_on_the_datum_the_catalog_names(
    answering : Answering,
    datum     : Datum,
    elevation : str,
    empty     : str,
    height    : float,
    portland  : CoopsSeries
):
    """
    Asserts that each month holds its heights above the station datum, with
    the sigma and the four flags beside them, a missing height read as empty
    and the quality level read as whether NOAA has verified it, and that the
    series reads each height on the datum the catalog names for the station
    as that height less the datum's height above the station datum, with the
    column for the other datum empty.
    """
    station = portland.model_copy(update={"datum": datum})
    saved_levels(
        answering,
        whole_month(2025, 6),
        station,
        ("2025-06-01 00:00", 1.5, "v"),
        ("2025-06-01 00:06", None, "p")
    )
    loaded = station.frame(Span(date(2025, 6, 1), date(2025, 6, 1)))

    assert read_parquet(station.directory / whole_month(2025, 6).name).columns == [
        "time", "stnd_meters", "sigma_meters", "coops_outliers_or_inferred",
        "coops_flat_tolerance", "coops_rate_of_change", "coops_height_limit", "verified"
    ]
    assert loaded.select(
        "stnd_meters",
        elevation,
        "sigma_meters",
        "verified"
    ).rows() == [
        (1.5, height, 0.004, True),
        (None, None, 0.004, False)
    ]
    assert loaded[empty].null_count() == 2


@mark.parametrize(
    "update, heights",
    [
        param({}, {Datum.NAVD: 0.25}, id="tied"),
        param(
            {"datum": Datum.MLLW, "navd88_offset_m": -1.821, "navd88_stnd_m": None},
            {Datum.MLLW: 0.5, Datum.NAVD: 2.321},
            id = "through its offset"
        ),
        param(
            {
                "datum"           : Datum.MLLW,
                "mllw_stnd_m"     : None,
                "navd88_offset_m" : -1.821,
                "navd88_stnd_m"   : None
            },
            {Datum.MLLW: None},
            id = "no height for its datum"
        )
    ]
)
def test_a_noaa_series_reads_navd_88_through_its_offset_where_the_catalog_measures_one(
    heights  : dict[Datum, float | None],
    portland : CoopsSeries,
    update   : dict[str, object]
):
    """
    Asserts that a station tied to NAVD 88 reads NAVD 88 alone, that one the
    catalog measures a NAVD 88 offset for reads NAVD 88 as well, its datum's
    height above the station datum less the offset, and that one whose
    catalog row keeps no height for its datum reads NAVD 88 as empty as that
    datum rather than raising.
    """
    assert portland.model_copy(update=update).heights == approx(heights)


@mark.usefixtures("stocked")
def test_a_series_refuses_a_span_ending_before_it_starts(bath: ErddapSeries):
    """
    Asserts that reading a series over a span whose last day falls before
    its first raises, naming the rule it breaks.
    """
    with raises(ValueError, match="a span ends on or after the day it starts"):
        bath.frame(Span(date(2025, 6, 2), date(2025, 6, 1)))


def test_a_refusal_other_than_an_empty_range_raises_and_leaves_no_range(
    answering : Answering,
    bath      : ErddapSeries
):
    """
    Asserts that a query the ERDDAP refuses for any reason but an empty
    range raises the refusal, and that no file a later fetch would read as a
    range the gauge holds is left behind.
    """
    answering(
        ErddapRecord,
        erddap_info(),
        erddap_refusal("Currently unknown datasetID=Hohonu_tide_Bath_ME")
    )

    with raises(HTTPError):
        bath.fetch()

    assert bath.ranges.held == []


@mark.parametrize(
    "holding, stretches, recorded, means, portland, asked",
    [
        param(
            {3: VERIFIED_EDGES},
            [(VERIFIED, "2025-03-01 00:00", "2025-03-31 23:54")],
            [(2025, 3, 1.0)],
            [(2025, 3, 1.0)],
            None,
            [],
            id = "nothing new"
        ),
        param(
            {3: VERIFIED_EDGES, 4: [("2025-04-01 00:00", 1.0, "p")]},
            [
                (VERIFIED, "2025-03-01 00:00", "2025-03-31 23:54"),
                (PRELIMINARY, "2025-04-01 00:00", "2025-04-30 23:54")
            ],
            [(2025, 3, 1.0)],
            [(2025, 3, 1.0)],
            date(2025, 6, 5),
            [4],
            id = "a month held in part at a retired station"
        ),
        param(
            {3: VERIFIED_EDGES, 4: PRELIMINARY_EDGES},
            [(VERIFIED, "2025-03-01 00:00", "2025-04-30 23:54")],
            None,
            [(2025, 3, 1.0), (2025, 4, 1.0)],
            None,
            [4],
            id = "a month noaa verified since with no means recorded"
        ),
        param(
            {
                3 : VERIFIED_EDGES,
                4 : [("2025-04-01 00:00", 1.0, "v"), ("2025-04-30 23:54", 1.0, "v")]
            },
            [(VERIFIED, "2025-03-01 00:00", "2025-04-30 23:54")],
            [(2025, 3, 1.0)],
            [(2025, 3, 1.0), (2025, 4, 1.0)],
            None,
            [4],
            id = "a verified mean the recorded means lack"
        ),
        param(
            {3: VERIFIED_EDGES},
            [
                (VERIFIED, "2025-03-01 00:00", "2025-03-31 23:54"),
                (PRELIMINARY, "2025-03-01 00:00", "2025-06-10 13:42")
            ],
            [(2025, 3, 1.0)],
            [(2025, 3, 1.0)],
            date(2025, 6, 5),
            [4, 5, 6],
            id = "the tail"
        ),
        param(
            {
                3 : VERIFIED_EDGES,
                5 : [("2025-05-01 00:00", 1.0, "v"), ("2025-05-31 23:54", 1.0, "v")]
            },
            [(VERIFIED, "2025-03-01 00:00", "2025-05-31 23:54")],
            None,
            [(2025, 3, 1.0), (2025, 5, 1.0)],
            None,
            [4],
            id = "a month missing before the newest reading"
        ),
        param(
            {3: VERIFIED_EDGES, 4: PRELIMINARY_EDGES},
            [(VERIFIED, "2025-03-01 00:00", "2025-04-30 23:54")],
            [(2025, 3, 1.0)],
            [(2025, 3, 1.0), (2025, 4, 1.0)],
            None,
            [4],
            id = "a month noaa verified since"
        ),
        param(
            {4: PRELIMINARY_EDGES},
            [(VERIFIED, "2025-04-01 00:00", "2025-04-30 23:54")],
            None,
            [(2025, 4, 1.0)],
            None,
            [4],
            id = "a month noaa verified since at a station holding none verified"
        ),
        param(
            {
                3: [
                    ("2025-03-01 00:00", 1.0, "p"),
                    ("2025-03-02 00:00", 1.0, "v"),
                    ("2025-03-31 23:54", 1.0, "v")
                ]
            },
            [
                (VERIFIED, "2025-03-02 00:00", "2025-03-31 23:54"),
                (PRELIMINARY, "2025-03-01 00:00", "2025-03-01 00:00")
            ],
            [(2025, 3, 1.0)],
            [(2025, 3, 1.0)],
            None,
            [],
            id = "a preliminary edge noaa never verifies"
        ),
        param(
            {3: VERIFIED_EDGES},
            [(VERIFIED, "2025-03-01 00:00", "2025-03-31 23:54")],
            [(2025, 3, 1.0)],
            [(2025, 3, 1.003)],
            None,
            [3],
            id = "a month noaa revised"
        ),
        param(
            {3: VERIFIED_EDGES},
            [(VERIFIED, "2025-03-01 00:00", "2025-03-31 23:54")],
            None,
            [(2025, 3, 1.015)],
            None,
            [],
            id = "means no fetch has recorded"
        ),
        param(
            {3: VERIFIED_EDGES, 4: PRELIMINARY_EDGES},
            [
                (VERIFIED, "2025-03-01 00:00", "2025-03-31 23:54"),
                (PRELIMINARY, "2025-04-01 00:00", "2025-04-30 23:54")
            ],
            [(2025, 3, 1.0)],
            [(2025, 3, 1.0)],
            None,
            [4],
            id = "a preliminary month at an operating station"
        ),
        param(
            {3: VERIFIED_EDGES, 4: PRELIMINARY_EDGES},
            [
                (VERIFIED, "2025-03-01 00:00", "2025-03-31 23:54"),
                (PRELIMINARY, "2025-04-01 00:00", "2025-04-30 23:54")
            ],
            [(2025, 3, 1.0)],
            [(2025, 3, 1.0)],
            date(2025, 6, 5),
            [],
            id = "a preliminary month at a retired station"
        )
    ],
    indirect = ["portland"]
)
def test_a_noaa_rerun_asks_for_the_months_noaa_added_verified_or_revised_since(
    answering : Answering,
    asked     : list[int],
    frozen    : datetime,
    holding   : dict[int, list[CoopsReading]],
    means     : list[tuple[int, int, float]],
    portland  : CoopsSeries,
    recorded  : list[tuple[int, int, float]] | None,
    stretches : list[tuple[str, str, str]]
):
    """
    Asserts that a station holding the months of 2025 `held` names, each
    month's readings as given, beside the monthly means a fetch recorded
    where `recorded` names any, asks only for each month of that year the
    inventory lists that is past its newest reading, missing, verified by
    NOAA since, given another verified monthly mean than the one recorded,
    or holding a reading past the newest verified one while NOAA operates
    the station, up to now for the month still running.
    """
    for month, readings in holding.items():
        saved_levels(answering, whole_month(2025, month), portland, *readings)

    if recorded is not None:
        answering(CoopsLevels, coops_means(*recorded))
        portland.record()

    answering(CoopsInventory, coops_inventory(*stretches))
    answering(CoopsLevels, coops_means(*means))

    assert [
        month.covered
        for month in CoopsSeries.model_validate(portland.model_dump()).months()
    ] == [
        Range(
            end   = min(whole_month(2025, month).end, frozen),
            start = utc(2025, month, 1)
        )
        for month in asked
    ]


@mark.parametrize(
    "holding, stretches, means, refresh, shown",
    [
        param(
            {3: VERIFIED_EDGES, 4: PRELIMINARY_EDGES},
            [(VERIFIED, "2025-03-01 00:00", "2025-04-30 23:54")],
            [(2025, 3, 1.0), (2025, 4, 1.0)],
            False,
            [(4, True, Evidence.VERIFIED)],
            id = "verified since"
        ),
        param(
            {3: VERIFIED_EDGES},
            [(VERIFIED, "2025-03-01 00:00", "2025-03-31 23:54")],
            [(2025, 3, 1.003)],
            False,
            [(3, True, Evidence.MEAN)],
            id = "mean revised"
        ),
        param(
            {3: VERIFIED_EDGES},
            [(VERIFIED, "2025-03-01 00:00", "2025-04-30 23:54")],
            [(2025, 3, 1.0), (2025, 4, 1.0)],
            False,
            [(4, False, None)],
            id = "lacking"
        ),
        param(
            {3: VERIFIED_EDGES, 4: PRELIMINARY_EDGES},
            [(VERIFIED, "2025-03-01 00:00", "2025-04-30 23:54")],
            [(2025, 3, 1.0), (2025, 4, 1.0)],
            True,
            [(3, True, None), (4, True, Evidence.VERIFIED)],
            id = "refresh"
        )
    ]
)
@mark.usefixtures("frozen")
def test_a_noaa_month_names_what_shows_noaa_revised_the_readings_held(
    answering : Answering,
    holding   : dict[int, list[CoopsReading]],
    means     : list[tuple[int, int, float]],
    portland  : CoopsSeries,
    refresh   : bool,
    shown     : list[tuple[int, bool, Evidence | None]],
    stretches : list[tuple[str, str, str]]
):
    """
    Asserts that each month a rerun asks for reads as held where the station
    holds a range of it, and names `Evidence.VERIFIED` where NOAA verified
    it since and `Evidence.MEAN` where its verified monthly mean changed
    since March's was recorded, under `refresh` as well, whereas a month the
    station lacks names none.
    """
    for month, readings in holding.items():
        saved_levels(answering, whole_month(2025, month), portland, *readings)

    answering(CoopsLevels, coops_means((2025, 3, 1.0)))
    portland.record()
    answering(CoopsInventory, coops_inventory(*stretches))
    answering(CoopsLevels, coops_means(*means))

    assert [
        (month.covered.start.month, month.held, month.evidence)
        for month in CoopsSeries.model_validate(portland.model_dump()).months(
            refresh = refresh
        )
    ] == shown


@mark.parametrize(
    "rewritten",
    [
        param(
            lambda text: dumps(from_json(text), separators=(",", ":")),
            id = "compact"
        ),
        param(lambda text: f"{text}\n", id="trailing newline")
    ]
)
@mark.usefixtures("frozen")
def test_a_noaa_station_whose_manifest_reads_as_its_request_keeps_its_months(
    answering : Answering,
    portland  : CoopsSeries,
    rewritten : Callable[[str], str]
):
    """
    Asserts that a station whose `manifest.json` records its request in
    other text, such as compact JSON or with a trailing newline, asks for
    nothing new and keeps every month it holds once a fetch saves another.
    """
    saved_levels(answering, whole_month(2025, 3), portland, *VERIFIED_EDGES)
    manifest = Store.manifest(portland.directory)
    manifest.write_text(rewritten(manifest.read_text()), encoding="utf-8")
    answering(
        CoopsInventory,
        coops_inventory((VERIFIED, "2025-03-01 00:00", "2025-03-31 23:54"))
    )
    answering(CoopsLevels, coops_means((2025, 3, 1.0)))

    assert portland.months() == []

    saved_levels(
        answering,
        whole_month(2025, 4),
        portland,
        ("2025-04-01 00:00", 1.0, "v")
    )

    assert portland.ranges.held == [whole_month(2025, 3), whole_month(2025, 4)]


@mark.usefixtures("frozen")
def test_an_erddap_gauge_whose_manifest_reads_as_its_request_keeps_its_ranges(
    answering : Answering,
    bath      : ErddapSeries,
    stocked   : Range
):
    """
    Asserts that a gauge whose `manifest.json` records its request in other
    text asks the ERDDAP for its tallies alone and keeps every range it
    holds.
    """
    manifest = Store.manifest(bath.directory)
    manifest.write_text(manifest.read_text().replace("\n", "") + "\n", encoding="utf-8")
    answering(ErddapRecord, *erddap_tally(erddap_readings([0.2], [0])))

    assert bath.fetch().added == 0
    assert bath.ranges.held == [stocked]


def test_a_seed_from_a_release_recording_another_request_takes_nothing(
    answering : Answering,
    portland  : CoopsSeries,
    tmp_path  : Path
):
    """
    Asserts that a release whose `manifest.json` for the station records
    another request than the station is fetched with seeds no month and
    leaves the station's directory as it was.
    """
    saved_levels(
        answering,
        whole_month(2025, 4),
        portland,
        ("2025-04-01 00:00", 1.0, "v")
    )
    manifest = Store.manifest(portland.directory)
    manifest.write_text(manifest.read_text().replace('"stnd"', '"mllw"'))
    staged = tmp_path / "staged" / "gauges"
    staged.mkdir(parents=True)
    portland.directory.rename(staged / portland.station)

    assert portland.seed(tmp_path / "staged") == 0
    assert not portland.directory.exists()


@mark.parametrize(
    "spelled",
    [
        param(
            lambda span: span.replace("Z--", ".000000Z--"),
            id = "a fraction of a second of zero"
        ),
        param(
            lambda span: span.replace("Z--", ".000Z--"),
            id = "a fraction of a second of zero in three digits"
        ),
        param(lambda span: "--".join(reversed(span.split("--"))), id="reversed")
    ]
)
def test_a_seed_from_a_usgs_release_holding_a_range_file_no_range_names_keeps_the_gauge(
    answering : Answering,
    gardiner  : Callable[..., UsgsSeries],
    spelled   : Callable[[str], str],
    tmp_path  : Path
):
    """
    Asserts that a USGS gauge recording another gage datum than its
    monitoring location now gives takes no range from a release holding
    its range in a file whose name joins two instants as no range names its
    file, though the release records the request the gauge is fetched with,
    and keeps every file of its directory as it was.
    """
    released = fetched_once(answering, partial(gardiner, altitude=-0.8), *GARDINER_JUNE)
    released.ranges.series.rename(
        released.directory / f"{spelled(released.ranges.held[0].span)}.parquet"
    )
    staged = tmp_path / "staged" / "gauges"
    staged.mkdir(parents=True)
    released.directory.rename(staged / released.station)
    held   = fetched_once(answering, gardiner, GARDINER_JUNE[0])
    files  = {path.name: path.read_bytes() for path in held.directory.iterdir()}
    series = gardiner(altitude=-0.8)

    assert series.seed(tmp_path / "staged") == 0
    assert files.keys() >= {Ranges.name, Store.manifest(held.directory).name}
    assert {
        path.name: path.read_bytes() for path in series.directory.iterdir()
    } == files


@mark.parametrize(
    "kept",
    [
        param(lambda readings: {}, id="its manifest alone"),
        param(
            lambda readings: {readings.held[0].name: readings.series.read_bytes()[:-8]},
            id = "a range file cut short"
        ),
        param(
            lambda readings: {
                readings.held[0].name: damaged(readings.series.read_bytes())
            },
            id = "a range file whose time pages are damaged under a whole footer"
        )
    ]
)
def test_a_seed_from_a_usgs_release_holding_no_range_it_reads_keeps_the_gauge(
    answering : Answering,
    gardiner  : Callable[..., UsgsSeries],
    kept      : Callable[[Ranges], Mapping[str, bytes]],
    tmp_path  : Path
):
    """
    Asserts that a USGS gauge recording another gage datum than its
    monitoring location now gives takes no range from a release recording
    the request it is fetched with but holding no range for it, its range in
    a file cut short, or its range in a file whose readings do not decode,
    and keeps every file of its directory as it was.
    """
    released = fetched_once(answering, partial(gardiner, altitude=-0.8), *GARDINER_JUNE)
    for name, data in kept(released.ranges).items():
        (released.directory / name).write_bytes(data)
    released.ranges.series.unlink()
    staged = tmp_path / "staged" / "gauges"
    staged.mkdir(parents=True)
    released.directory.rename(staged / released.station)
    held    = fetched_once(answering, gardiner, GARDINER_JUNE[0])
    holding = {path.name: path.read_bytes() for path in held.directory.iterdir()}
    series  = gardiner(altitude=-0.8)

    assert series.seed(tmp_path / "staged") == 0
    assert holding.keys() >= {Ranges.name, Store.manifest(held.directory).name}
    assert {
        path.name: path.read_bytes() for path in series.directory.iterdir()
    } == holding


def test_a_seed_from_a_usgs_release_leaving_a_reading_unnamed_keeps_what_the_gauge_held(
    answering : Answering,
    gardiner  : Callable[..., UsgsSeries],
    tmp_path  : Path
):
    """
    Asserts that a USGS gauge recording another gage datum than its
    monitoring location now gives takes no range from a release whose series
    file names no range for its readings, though the release records the
    request the gauge is fetched with, and keeps every file of its directory
    as it was, so the readings it held stay until a fetch replaces them.
    """
    released = fetched_once(answering, partial(gardiner, altitude=-0.8), *GARDINER_JUNE)
    written(
        tmp_path / Ranges.name,
        read_parquet(released.ranges.series).drop(UsgsRanges.member),
        **Ranges.footer(released.ranges.series)
    )
    (tmp_path / Ranges.name).replace(released.ranges.series)
    staged = tmp_path / "staged" / "gauges"
    staged.mkdir(parents=True)
    released.directory.rename(staged / released.station)
    held   = fetched_once(answering, gardiner, GARDINER_JUNE[0])
    files  = {path.name: path.read_bytes() for path in held.directory.iterdir()}
    series = gardiner(altitude=-0.8)

    assert series.seed(tmp_path / "staged") == 0
    assert files.keys() >= {Ranges.name, Store.manifest(held.directory).name}
    assert {
        path.name: path.read_bytes() for path in series.directory.iterdir()
    } == files


def test_a_seed_into_a_station_recording_another_request_takes_the_releases_months(
    answering : Answering,
    portland  : CoopsSeries,
    tmp_path  : Path
):
    """
    Asserts that a station whose own `manifest.json` records another request
    than it is fetched with is emptied and takes every month of a release
    recording the request it is fetched with, beside that request.
    """
    saved_levels(
        answering,
        whole_month(2025, 4),
        portland,
        ("2025-04-01 00:00", 1.0, "v")
    )
    staged = tmp_path / "staged" / "gauges"
    staged.mkdir(parents=True)
    portland.directory.rename(staged / portland.station)
    saved_levels(
        answering,
        whole_month(2025, 5),
        portland,
        ("2025-05-01 00:00", 1.0, "v")
    )
    manifest = Store.manifest(portland.directory)
    manifest.write_text(manifest.read_text().replace('"stnd"', '"mllw"'))

    assert portland.seed(tmp_path / "staged") == 1
    assert (
        portland.ranges.held,
        Store.matches(portland.directory, portland.request)
    ) == (
        [whole_month(2025, 4)],
        True
    )


def test_a_seed_records_each_replacement_the_release_records_beside_the_stations_own(
    answering : Answering,
    portland  : CoopsSeries,
    tmp_path  : Path
):
    """
    Asserts that a seed adds to the station's replacements each one the
    release records that the station does not, in the order each was
    fetched, keeping the station's own.
    """
    released = whole_month(2025, 4).revised(Evidence.VERIFIED, utc(2025, 6, 2))
    own      = whole_month(2025, 3).revised(Evidence.MEAN, utc(2025, 6, 9))
    saved_levels(
        answering,
        whole_month(2025, 4),
        portland,
        ("2025-04-01 00:00", 1.0, "v")
    )
    Replacements.record(portland.directory, [released])
    staged = tmp_path / "staged" / "gauges"
    staged.mkdir(parents=True)
    portland.directory.rename(staged / portland.station)
    saved_levels(answering, whole_month(2025, 3), portland, *VERIFIED_EDGES)
    Replacements.record(portland.directory, [own])

    portland.seed(tmp_path / "staged")

    assert Replacements.read(portland.directory).root == [released, own]


@mark.parametrize(
    "answer, named",
    [
        param(
            reply(text="Error: The supported Datum values are: MHHW, MHW, MLLW"),
            "answered Error: The supported Datum values",
            id = "an error line"
        ),
        param(
            reply(status_code=400, text="Bad Request"),
            "400 Client Error: Bad Request for url:",
            id = "a refusal"
        )
    ]
)
@mark.usefixtures("in_turn")
def test_a_noaa_month_answered_with_an_error_raises_and_saves_nothing(
    answer    : Response,
    answering : Answering,
    named     : str,
    portland  : CoopsSeries
):
    """
    Asserts that a month the Data API refuses, or answers with an error line
    other than the one saying it found no reading, raises an `HTTPError`
    naming what it answered and leaves no range behind.
    """
    answering(CoopsLevels, answer)

    with raises(HTTPError, match=named) as refused:
        portland.save(fresh(whole_month(2025, 6)))

    assert CoopsLevels.service in str(refused.value)
    assert portland.ranges.held == []


@mark.parametrize(
    "covered, end",
    [
        param(whole_month(2025, 3), "20250331 23:59", id="a whole month"),
        param(
            Range(end=utc(2025, 6, 10, 13, 45, 30), start=utc(2025, 6, 1)),
            "20250610 13:45",
            id = "a running month"
        )
    ]
)
def test_a_noaa_query_asks_for_every_reading_of_its_range(covered: Range, end: str):
    """
    Asserts that a month is asked for as the six-minute `water_level`
    product in meters and GMT, as CSV, on the station datum, from its first
    minute through the last minute before its end.
    """
    assert CoopsRequest(station="8418150").query(covered) == {
        "application" : "tidemark",
        "begin_date"  : f"{covered.start:%Y%m%d} 00:00",
        "datum"       : "STND",
        "end_date"    : end,
        "format"      : "csv",
        "product"     : "water_level",
        "station"     : "8418150",
        "time_zone"   : "gmt",
        "units"       : "metric"
    }


def test_a_seed_takes_each_air_month_a_release_holds_and_the_station_lacks(
    answering : Answering,
    portland  : CoopsSeries,
    tmp_path  : Path
):
    """
    Asserts that a seed takes each month of air temperature the release
    holds that the station's `air` directory lacks, beside its water levels,
    and none from a release recording another request for it.
    """
    saved_levels(
        answering,
        whole_month(2025, 4),
        portland,
        ("2025-04-01 00:00", 1.0, "v")
    )
    saved_air(answering, whole_month(2025, 4), portland, ("2025-04-01 00:00", 5.0))
    staged = tmp_path / "staged" / "gauges"
    staged.mkdir(parents=True)
    portland.directory.rename(staged / portland.station)
    saved_levels(
        answering,
        whole_month(2025, 5),
        portland,
        ("2025-05-01 00:00", 1.0, "v")
    )
    saved_air(answering, whole_month(2025, 5), portland, ("2025-05-01 00:00", 9.0))

    assert portland.seed(tmp_path / "staged") == 2
    assert portland.air.ranges.held == [whole_month(2025, 4), whole_month(2025, 5)]
    assert portland.air.ranges.files == [portland.air.ranges.series]

    manifest = Store.manifest(staged / portland.station / "air")
    manifest.parent.mkdir(exist_ok=True, parents=True)
    manifest.write_text('{"station": "other"}')

    assert portland.air.seed(tmp_path / "staged", portland.store) == 0


@mark.parametrize(
    "portland, months, other, instant, lags",
    [
        param(None, [], False, utc(2025, 5, 1), True, id="holding nothing"),
        param(None, [3], True, utc(2025, 3, 1), True, id="another request"),
        param(None, [3], False, utc(2025, 4, 1), True, id="behind"),
        param(None, [3], False, utc(2025, 3, 31, 23, 54), False, id="current"),
        param(date(2025, 4, 1), [3], False, utc(2025, 5, 1), False, id="retired")
    ],
    indirect = ["portland"]
)
def test_a_noaa_station_lags_an_instant_where_it_holds_nothing_new_enough(
    answering : Answering,
    instant   : datetime,
    lags      : bool,
    months    : list[int],
    other     : bool,
    portland  : CoopsSeries
):
    """
    Asserts that a NOAA station lags an instant where it holds no reading,
    records another request than it is fetched with, or is one NOAA still
    operates whose newest reading falls before it, while a retired station
    holding its series never does.
    """
    for month in months:
        saved_levels(answering, whole_month(2025, month), portland, *VERIFIED_EDGES)
    if other:
        manifest = Store.manifest(portland.directory)
        manifest.write_text(manifest.read_text().replace('"stnd"', '"mllw"'))
    portland.air.ranges.prepare(portland.air.request)

    assert portland.lags(instant) is lags


def test_a_seed_takes_each_range_a_usgs_release_holds_and_a_rerun_catches_up(
    answering : Answering,
    gardiner  : Callable[..., UsgsSeries],
    tmp_path  : Path
):
    """
    Asserts that a USGS gauge holding nothing takes each range the unpacked
    release holds under the request it is fetched with, beside the release's
    replacements, so the fetch after it asks only for the readings USGS
    modified since the newest modification the release holds.
    """
    released = Range(end=utc(2025, 6, 2), start=utc(2025, 6, 1)).revised(
        Evidence.MODIFIED,
        utc(2025, 6, 5)
    )
    held = fetched_once(answering, gardiner, *GARDINER_JUNE)
    Replacements.record(held.directory, [released])
    staged = tmp_path / "staged" / "gauges"
    staged.mkdir(parents=True)
    held.directory.rename(staged / held.station)
    series = gardiner()

    assert series.seed(tmp_path / "staged") == 1
    assert Replacements.read(series.directory).root == [released]

    answering(UsgsPage, usgs_page())

    assert series.fetch().added == 0
    assert answering.calls(UsgsPage)[0]["params"]["last_modified"] == (
        "2025-06-03T00:08:00.000001+00:00/.."
    )


def test_a_seed_taking_a_noaa_stations_water_levels_keeps_the_air_temperatures_held(
    answering : Answering,
    portland  : CoopsSeries,
    tmp_path  : Path
):
    """
    Asserts that a station whose water levels record another request than
    they are fetched with takes the release's month of water levels and
    keeps the month of air temperature its `air` directory held, where the
    release records another request for its air temperatures.
    """
    saved_levels(
        answering,
        whole_month(2025, 4),
        portland,
        ("2025-04-01 00:00", 1.0, "v")
    )
    staged = tmp_path / "staged" / "gauges"
    staged.mkdir(parents=True)
    portland.directory.rename(staged / portland.station)
    released = Store.manifest(staged / portland.station / portland.air_name)
    released.parent.mkdir()
    released.write_text('{"station": "other"}')
    saved_levels(
        answering,
        whole_month(2025, 5),
        portland,
        ("2025-05-01 00:00", 1.0, "v")
    )
    saved_air(answering, whole_month(2025, 5), portland, ("2025-05-01 00:00", 9.0))
    Store.manifest(portland.directory).write_text('{"station": "other"}')

    assert portland.seed(tmp_path / "staged") == 1
    assert (portland.ranges.held, portland.air.ranges.held) == (
        [whole_month(2025, 4)],
        [whole_month(2025, 5)]
    )


@mark.parametrize(
    "kept, seed",
    [
        param(attrgetter("ranges"), CoopsSeries.seed, id="water levels"),
        param(attrgetter("air.ranges"), CoopsSeries.seed, id="air temperatures"),
        param(
            attrgetter("air.ranges"),
            lambda station, staged: station.air.seed(staged, station.store),
            id = "air temperatures alone"
        )
    ]
)
def test_a_seed_from_a_noaa_release_holding_an_unreadable_series_file_keeps_its_months(
    answering : Answering,
    kept      : Callable[[CoopsSeries], Ranges],
    portland  : CoopsSeries,
    seed      : Callable[[CoopsSeries, Path], int],
    tmp_path  : Path
):
    """
    Asserts that a NOAA station whose water levels, or whose air
    temperatures, record another request than they are fetched with keep
    the month they held where the release holds, beside a month of the same
    kind, a series file whose footer records no range, since the station
    takes none of that release's months of the kind.
    """
    saved_levels(
        answering,
        whole_month(2025, 4),
        portland,
        ("2025-04-01 00:00", 1.0, "v")
    )
    saved_air(answering, whole_month(2025, 4), portland, ("2025-04-01 00:00", 5.0))
    staged = tmp_path / "staged" / "gauges"
    staged.mkdir(parents=True)
    portland.directory.rename(staged / portland.station)
    DataFrame({"time": [utc(2025, 4, 1)]}).write_parquet(
        kept(portland.staging(staged / portland.station)).series
    )
    saved_levels(
        answering,
        whole_month(2025, 5),
        portland,
        ("2025-05-01 00:00", 1.0, "v")
    )
    saved_air(answering, whole_month(2025, 5), portland, ("2025-05-01 00:00", 9.0))
    Store.manifest(kept(portland).directory).write_text('{"station": "other"}')
    seed(portland, tmp_path / "staged")

    assert kept(portland).held == [whole_month(2025, 5)]


def test_a_series_drops_a_reading_the_erddap_repeats_and_keeps_one_that_differs(
    bath : ErddapSeries,
    june : Span
):
    """
    Asserts that a reading the ERDDAP answers with twice, every column
    alike, reads once, whereas two readings of one range at one instant
    that differ both stay, since choosing between them is a later step's
    decision.
    """
    saved(
        series   = bath,
        readings = erddap_readings([0.259, 0.259, 0.204, 0.21], [0, 0, 6, 6])
    )

    assert bath.frame(june)["navd88_meters"].to_list() == [0.259, 0.204, 0.21]


@mark.parametrize("means", [param(False, id="none held"), param(True, id="held")])
def test_a_seed_takes_each_month_a_noaa_station_lacks_and_means_it_holds_none_of(
    answering : Answering,
    means     : bool,
    portland  : CoopsSeries,
    tmp_path  : Path
):
    """
    Asserts that a seed takes from the unpacked release each month no range
    the station holds covers, a whole month in place of the part of it held
    among them, and moves the release's monthly means out of the unpacked
    release only where the station holds none.
    """
    for month in (4, 5):
        saved_levels(
            answering,
            whole_month(2025, month),
            portland,
            (f"2025-0{month}-01 00:00", 1.0, "v")
        )
    portland.means_file.write_bytes(b"release")
    staged = tmp_path / "staged" / "gauges"
    staged.mkdir(parents=True)
    portland.directory.rename(staged / portland.station)
    saved_levels(
        answering,
        Range(end=utc(2025, 5, 10), start=utc(2025, 5, 1)),
        portland,
        ("2025-05-01 00:00", 1.0, "p")
    )
    if means:
        portland.means_file.write_bytes(b"held")

    assert portland.seed(tmp_path / "staged") == 2
    assert portland.ranges.files == [portland.ranges.series]
    assert (portland.ranges.held, portland.means_file.read_bytes()) == (
        [whole_month(2025, 4), whole_month(2025, 5)],
        b"held" if means else b"release"
    )
    assert (staged / portland.station / portland.means_file.name).is_file() is means


def test_a_series_nobody_fetched_names_the_command_that_fetches_it(
    bath : ErddapSeries,
    june : Span
):
    """
    Asserts that reading a series no fetch has saved any range of raises,
    naming the command that fetches it.
    """
    with raises(
        FileNotFoundError,
        match = "tidemark fetch gauges Hohonu_tide_Bath_ME fetches"
    ):
        bath.frame(june)


def test_a_series_outside_the_erddap_pins_every_column_it_holds(bath: ErddapSeries):
    """
    Asserts that a series of a source other than the ERDDAP pins every
    column its ranges hold, flags included, as the pin of every reading read
    before the ERDDAP's codes left it.
    """
    series = Series(station=bath.station)
    saved(series, readings=erddap_readings([0.2, 0.3], [0, 6], **GRADED))

    assert series.pinned == Pinned.read(series.ranges.scanned())


def test_a_series_reads_each_instant_from_the_last_range_fetched_covering_it(
    bath : ErddapSeries,
    june : Span
):
    """
    Asserts that where a range fetched later covers an instant, the readings
    an earlier range holds there are left out, even where the later one
    holds none at that instant, as a reading the server removed between the
    two fetches leaves it, while each instant only the earlier covers stays.
    """
    saved(
        series   = bath,
        covered  = Range.whole(utc(2025, 6, 1, 0, 10)),
        readings = erddap_readings([0.1, 0.2], [0, 6])
    )
    saved(
        series   = bath,
        covered  = Range(end=utc(2025, 6, 3), start=utc(2025, 6, 1, 0, 5)),
        readings = erddap_readings([0.3], [12])
    )

    assert bath.frame(june)["navd88_meters"].to_list() == [0.1, 0.3]


def test_a_series_reads_one_row_per_reading_in_time_order(
    bath : ErddapSeries,
    june : Span
):
    """
    Asserts that a series reads the readings in time order whatever order
    the file holds them in, each carrying the station it was read under and
    an empty flag where the dataset publishes none.
    """
    saved(
        series   = bath,
        readings = erddap_readings([0.204, 0.259], [6, 0])
    )

    assert (
        bath.frame(june)
            .select(KEY, "navd88_meters", "qartod_qc_rollup")
            .rows()
    ) == [
        ("Hohonu_tide_Bath_ME", 0.259, None),
        ("Hohonu_tide_Bath_ME", 0.204, None)
    ]


@mark.parametrize(
    "added, word, status",
    [(0, "Found", Status.UNCHANGED), (3, "Fetched", Status.FINISHED)],
    ids = ["nothing new", "readings added"]
)
def test_a_fetch_names_what_it_did_and_the_row_it_lands_as(
    added  : int,
    bath   : ErddapSeries,
    status : Status,
    word   : str
):
    """
    Asserts that a fetch names itself `Fetched` where it added a reading and
    `Found` where the series held every reading already, each in its kind's
    color, and lands as a ledger row naming the gauge, the readings added,
    the ranges fetched new and replaced as revised, and the days of the
    first and the newest reading held, opening the gauge's own folder.
    """
    fetched = Fetch(
        added     = added,
        directory = bath.directory,
        extent    = Extent(first=utc(2025, 6, 1), last=utc(2025, 6, 3), rows=3),
        new       = 1,
        revised   = 2,
        station   = bath.station
    )

    assert (fetched.word, fetched.status) == (word, status)
    assert fetched.item == Item(
        count = added,
        label = "Hohonu_tide_Bath_ME",
        link  = bath.directory,
        rest  = ("1", "2", "2025-06-01", "2025-06-03")
    )


@fixture
def gardiner(
    answering : Answering,
    clone     : Store,
    frozen    : datetime,
    in_turn   : Mock
) -> Callable[..., UsgsSeries]:
    """
    Poses the series of the USGS gauge at Gardiner, with its files under
    the data root `clone` makes a git clone, fetched at the instant `frozen`
    pins, its windows sent one at a time as `in_turn` sends them.

    Returns:
        A function building the series afresh beside the monitoring location
        the API answers it with, as `usgs_feature` builds Gardiner's with
        the fields a case names changed.
    """
    def build(**feature: object) -> UsgsSeries:
        """
        Answers the series' monitoring location as `feature` changes it and
        builds the series, which reads that location again.
        """
        answering(UsgsLocation, reply(body=usgs_feature(**feature)))

        return UsgsSeries(station="USGS_tide_Gardiner_ME", usgs_id="USGS-01049505")

    return build


def test_a_series_reads_only_the_readings_inside_the_span(
    bath : ErddapSeries,
    june : Span
):
    """
    Asserts that a range reaching past the span on either side gives only
    its readings from the start of the span's first day up to the start of
    the day after its last.
    """
    saved(
        series   = bath,
        covered  = Range.whole(utc(2025, 6, 4)),
        readings = erddap_readings([0.1, 0.2, 0.3], [-6, 0, 60 * 24 * 2])
    )

    assert bath.frame(june)["navd88_meters"].to_list() == [0.2]


def test_a_series_reads_the_fill_value_the_server_wrote_as_an_empty_elevation(
    bath : ErddapSeries,
    june : Span
):
    """
    Asserts that an elevation the ERDDAP wrote as its `NaN` fill value reads
    as empty, the form a polars aggregation skips, while the reading and its
    flags stay in the series.
    """
    saved(
        series   = bath,
        readings = erddap_readings(
            [0.259, float("nan")],
            [0, 6],
            qartod_qc_rollup = [1, 9]
        )
    )

    assert (
        bath.frame(june)
            .select("navd88_meters", "qartod_qc_rollup")
            .rows()
    ) == [
        (0.259, 1),
        (None, 9)
    ]


def test_a_series_reads_the_later_fetch_wherever_two_ranges_hold_one_instant(
    bath : ErddapSeries,
    june : Span
):
    """
    Asserts that where a whole series a refresh fetched again and an older
    range it had yet to remove both hold readings at one instant, the whole
    series' readings are kept, since it ends later and so was fetched later.
    """
    saved(
        series   = bath,
        covered  = Range(end=utc(2025, 6, 1, 1), start=utc(2025, 6, 1, 0, 6)),
        readings = erddap_readings([0.2, 0.3], [6, 12])
    )
    saved(
        series   = bath,
        covered  = Range.whole(utc(2025, 6, 2)),
        readings = erddap_readings([0.1, 0.25], [0, 6])
    )

    assert bath.frame(june)["navd88_meters"].to_list() == [0.1, 0.25]


def test_a_tally_is_asked_for_as_csv_through_the_erddaps_order_by_filters():
    """
    Asserts that a tally asks for the ERDDAP's CSV response, since the
    server answers an `orderBy` filter's Parquet query with an empty body,
    and names the filter over the day or the month it tallies.
    """
    url = ErddapRequest(
        dataset   = "Hohonu_tide_Bath_ME",
        variables = ["navd88_meters", "time"]
    ).url(
        Range.whole(utc(2025, 6, 3)),
        "csv"
    )

    assert url.startswith(
        "https://data.neracoos.org/erddap/tabledap/Hohonu_tide_Bath_ME.csv?"
    )
    assert Tally.DAY.filter("orderByCount") == "orderByCount(%22time/1day%22)"
    assert Tally.MONTH.filter("orderByMean") == "orderByMean(%22time/1month%22)"
    assert [Tally.DAY.polars, Tally.MONTH.polars] == ["1d", "1mo"]


def test_a_usgs_fetch_of_a_gauge_holding_nothing_asks_for_its_whole_record_in_windows(
    answering : Answering,
    gardiner  : Callable[..., UsgsSeries],
    in_turn   : Mock
):
    """
    Asserts that a gauge holding no reading asks the API for every window
    of at most 1,100 days from the first reading its series metadata names
    up to now, every window through one pool holding them all at once,
    saves each answer as a range of its own, and holds each gage height in
    feet beside its elevation above NAVD 88, the gage height plus the gage
    datum's altitude times 0.3048.
    """
    answering(UsgsTimeSeries, usgs_series("2022-06-01T00:00:00+00:00"))
    answering(
        UsgsPage,
        usgs_page(
            (
                "2022-06-01T00:00:00+00:00", 3.9, "Approved",
                None, "2022-09-01T00:00:00+00:00"
            )
        ),
        usgs_page(
            (
                "2025-06-10T00:00:00+00:00", 4.9, "Provisional",
                None, "2025-06-10T00:08:00+00:00"
            )
        )
    )
    series  = gardiner()
    fetched = series.fetch()

    assert (fetched.added, fetched.new, fetched.revised) == (2, 2, 0)
    assert in_turn.call_args_list == [call(2)]
    assert [sent["params"]["time"] for sent in answering.calls(UsgsPage)] == [
        "2022-06-01T00:00:00+00:00/2025-06-05T00:00:00+00:00",
        "2025-06-05T00:00:00+00:00/2025-06-10T13:45:00+00:00"
    ]
    assert series.ranges.held == [
        Range(end=utc(2025, 6, 5), start=utc(2022, 6, 1)),
        Range(end=utc(2025, 6, 10, 13, 45), start=utc(2025, 6, 5))
    ]
    assert series.frame(Span(date(2022, 6, 1), date(2025, 6, 10))).select(
        "gage_feet",
        "navd88_meters"
    ).rows() == [
        (3.9, approx((3.9 - 0.9) * 0.3048)),
        (4.9, approx((4.9 - 0.9) * 0.3048))
    ]


def test_a_usgs_location_recording_no_gage_height_series_fetches_nothing(
    answering : Answering,
    gardiner  : Callable[..., UsgsSeries]
):
    """
    Asserts that a gauge whose monitoring location records no series of gage
    heights asks the API for no reading, saves no range, and says it found
    nothing new.
    """
    answering(UsgsTimeSeries, usgs_series(None))
    answering(UsgsPage)
    series  = gardiner()
    fetched = series.fetch()

    assert (fetched.added, fetched.word) == (0, "Found")
    assert series.ranges.held == []
    assert answering.calls(UsgsPage) == []


def test_a_usgs_range_records_how_it_was_fetched_in_its_footer(
    answering : Answering,
    gardiner  : Callable[..., UsgsSeries]
):
    """
    Asserts that the footer of a USGS gauge's series file records, for the
    window a whole fetch kept, the query the window was asked with, through
    the one writer a NOAA month's footer pins the rest of.
    """
    ranges = fetched_once(answering, gardiner, *GARDINER_JUNE).ranges

    assert [record["query"] for record in ranges.recorded.values()] == [
        {"time": "2025-06-01T00:00:00+00:00/2025-06-10T13:45:00+00:00"}
    ]


@mark.usefixtures("clone", "frozen", "in_turn")
def test_camp_ellis_reads_navd_88_through_its_offset_as_its_altitude_gives(
    answering : Answering,
    catalog   : Catalog
):
    """
    Asserts that the shipped catalog carries the altitude USGS records for
    Camp Ellis, whose gage datum no survey set, 0.0 ft above NAVD 88, as its
    NAVD 88 offset, and that the series reads each elevation above NAVD 88
    through that offset as the elevation its range holds.
    """
    (saco,) = catalog.series("USGS_tide_Saco_ME")
    answering(UsgsLocation, reply(body=usgs_feature(**CAMP_ELLIS)))
    fetched_once(answering, lambda: saco, *GARDINER_JUNE)

    assert saco.navd88_offset_m == CAMP_ELLIS["altitude"] * 0.3048
    assert saco.frame(Span(date(2025, 6, 1), date(2025, 6, 3)))[
        "navd88_meters"
    ].to_list() == read_parquet(saco.ranges.files)["navd88_meters"].to_list()


@mark.parametrize(
    "offset, datum",
    [
        param(None, -0.9 * 0.3048, id="none measured"),
        param(0.5, 0.5, id="measured")
    ]
)
def test_a_usgs_series_reads_navd_88_through_its_offset_where_the_catalog_measures_one(
    answering : Answering,
    datum     : float,
    gardiner  : Callable[..., UsgsSeries],
    offset    : float | None
):
    """
    Asserts that a USGS gauge the catalog measures a NAVD 88 offset for
    reads each elevation above NAVD 88 as its gage height in meters plus
    that offset, in place of the one its range holds from the altitude of
    its gage datum, 0.9 ft below NAVD 88 at Gardiner, which a gauge the
    catalog measures none for reads.
    """
    frame = (
        fetched_once(answering, gardiner, *GARDINER_JUNE)
        .model_copy(update={"navd88_offset_m": offset})
        .frame(Span(date(2025, 6, 1), date(2025, 6, 3)))
    )

    assert frame["navd88_meters"].to_list() == approx(
        (frame["gage_feet"] * 0.3048 + datum).to_list()
    )


@mark.parametrize(
    "refresh",
    [param(False, id="a changed gage datum"), param(True, id="refresh")]
)
def test_a_usgs_gauge_whose_request_changed_or_under_refresh_is_fetched_whole_again(
    answering : Answering,
    gardiner  : Callable[..., UsgsSeries],
    refresh   : bool
):
    """
    Asserts that a gauge whose monitoring location now records another gage
    datum than `manifest.json` names, and any gauge under `refresh`, asks
    for its whole record again and keeps only the ranges that fetch saves,
    so no reading converted with the old gage datum stays.
    """
    reading = (
        "2025-06-01T00:00:00+00:00", 3.0, "Provisional",
        None, "2025-06-01T00:08:00+00:00"
    )
    fetched_once(answering, gardiner, reading)
    answering(UsgsTimeSeries, usgs_series("2025-06-05T00:00:00+00:00"))
    answering(UsgsPage, usgs_page(reading))
    series = gardiner(altitude=-0.9 if refresh else -0.8)
    assert series.fetch(refresh=refresh).new == int(not refresh)
    assert "time" in answering.calls(UsgsPage)[0]["params"]
    assert series.ranges.held == [Range(
        end   = utc(2025, 6, 10, 13, 45),
        start = utc(2025, 6, 5)
    )]


@mark.parametrize(
    "feature, named",
    [
        param({"datum": "NGVD29"}, "its altitude on NGVD29", id="another datum"),
        param({"datum": None}, "its altitude on no datum", id="no datum"),
        param({"altitude": None}, "no altitude", id="no altitude")
    ]
)
@mark.parametrize(
    "read",
    [
        param(attrgetter("unsurveyed"), id="notice"),
        param(methodcaller("fetch"), id="fetch")
    ]
)
def test_a_usgs_location_off_navd88_is_refused_before_any_reading_is_asked_for(
    answering : Answering,
    feature   : dict[str, object],
    gardiner  : Callable[..., UsgsSeries],
    named     : str,
    read      : Callable[[UsgsSeries], object]
):
    """
    Asserts that a monitoring location recording its altitude on a datum
    other than NAVD 88, on none, or recording no altitude at all, raises
    naming what it records, whether its notice or its fetch reads it, before
    the API is asked for a reading.
    """
    answering(UsgsPage)

    with raises(Unreferenced, match=f"USGS-01049505 records {named}"):
        read(gardiner(**feature))

    assert answering.calls(UsgsPage) == []


@mark.parametrize(
    "feature, reason",
    [
        param({}, None, id="surveyed"),
        param(
            CAMP_ELLIS,
            "gage datum at 0.0 ft above NAVD 88, give or take 4.3 ft, interpolated "
            "from digital elevation model",
            id = "interpolated"
        ),
        param(
            {"accuracy": None, "method": None},
            "gage datum at -0.9 ft above NAVD 88, by no method named",
            id = "no accuracy or method"
        )
    ]
)
def test_a_usgs_gauge_whose_gage_datum_no_survey_set_is_named(
    answering : Answering,
    feature   : Mapping[str, object],
    gardiner  : Callable[..., UsgsSeries],
    reason    : str | None
):
    """
    Asserts that a gauge whose gage datum USGS interpolated rather than
    surveyed is named beside its altitude, the accuracy of that altitude
    where USGS records one, and the method, and that a surveyed one is not.
    """
    notice = gardiner(**feature).unsurveyed

    assert (notice and notice.reason) == reason


@mark.parametrize(
    "modified, new, revised",
    [
        param(
            [
                (
                    "2025-06-01T00:00:00+00:00", 3.15, "Approved",
                    None, "2025-06-10T12:00:00+00:00"
                )
            ],
            0,
            [Range(end=utc(2025, 6, 2), start=utc(2025, 6, 1))],
            id = "a day revised"
        ),
        param(
            [
                (
                    "2025-06-01T00:00:00+00:00", 3.15, "Approved",
                    None, "2025-06-10T12:00:00+00:00"
                ),
                (
                    "2025-06-02T00:00:00+00:00", 3.25, "Approved",
                    None, "2025-06-10T12:00:00+00:00"
                ),
                (
                    "2025-06-10T12:00:00+00:00", 3.5, "Provisional",
                    None, "2025-06-10T12:08:00+00:00"
                )
            ],
            1,
            [Range(end=utc(2025, 6, 3), start=utc(2025, 6, 1))],
            id = "a run of days revised beside a new reading"
        ),
        param(
            [
                (
                    "2025-06-03T00:00:00+00:00", 3.35, "Approved",
                    None, "2025-06-10T12:00:00+00:00"
                ),
                (
                    "2025-06-04T00:00:00+00:00", 3.4, "Provisional",
                    None, "2025-06-04T00:08:00+00:00"
                )
            ],
            1,
            [],
            id = "the newest reading's day revised"
        )
    ]
)
def test_a_usgs_rerun_records_each_day_before_the_newest_holding_a_modified_reading(
    answering : Answering,
    frozen    : datetime,
    gardiner  : Callable[..., UsgsSeries],
    modified  : list[UsgsReading],
    new       : int,
    revised   : list[Range]
):
    """
    Asserts that a rerun of a gauge holding a reading on each of the first
    three days of June, the API answering with the readings `modified`
    names, counts the range it saves new where it holds a reading past the
    newest held, and records as revised each run of days before the newest
    reading's day holding a reading USGS modified, leaving that day out.
    """
    fetched_once(answering, gardiner, *GARDINER_JUNE)
    answering(UsgsPage, usgs_page(*modified))
    series  = gardiner()
    fetched = series.fetch()

    assert (fetched.added, fetched.new, fetched.revised) == (
        len(modified),
        new,
        len(revised)
    )
    assert Replacements.read(series.directory).root == [
        each.revised(Evidence.MODIFIED, frozen) for each in revised
    ]


def test_a_usgs_refresh_records_each_day_holding_a_reading_modified_since(
    answering : Answering,
    frozen    : datetime,
    gardiner  : Callable[..., UsgsSeries]
):
    """
    Asserts that a refresh of a gauge holding a reading on each of the
    first three days of June records as revised the day whose reading USGS
    modified after the newest modification the gauge held, and no day whose
    reading USGS left as it was, counting no range new where none holds a
    reading past the newest held.
    """
    fetched_once(answering, gardiner, *GARDINER_JUNE)
    answering(UsgsTimeSeries, usgs_series("2025-06-01T00:00:00+00:00"))
    answering(
        UsgsPage,
        usgs_page(
            GARDINER_JUNE[0],
            (
                "2025-06-02T00:00:00+00:00", 3.25, "Approved",
                None, "2025-06-10T12:00:00+00:00"
            ),
            GARDINER_JUNE[2]
        )
    )
    series  = gardiner()
    fetched = series.fetch(refresh=True)

    assert (fetched.added, fetched.new, fetched.revised) == (3, 0, 1)
    assert Replacements.read(series.directory).root == [
        Range(end=utc(2025, 6, 3), start=utc(2025, 6, 2)).revised(
            Evidence.MODIFIED,
            frozen
        )
    ]


def test_a_usgs_refresh_stopping_partway_keeps_the_ranges_held(
    answering : Answering,
    gardiner  : Callable[..., UsgsSeries]
):
    """
    Asserts that a fetch under `refresh` that the API's refusal stops keeps
    every range the gauge held, so a refresh cut off partway leaves the
    gauge with the readings it had.
    """
    reading = (
        "2025-06-01T00:00:00+00:00", 3.0, "Provisional",
        None, "2025-06-01T00:08:00+00:00"
    )
    held = fetched_once(answering, gardiner, reading).ranges.held
    answering(UsgsTimeSeries, usgs_series("2025-06-01T00:00:00+00:00"))
    answering(UsgsPage, reply(status_code=400, text="Bad Request"))
    series = gardiner()

    with raises(HTTPError):
        series.fetch(refresh=True)

    assert held
    assert series.ranges.held == held


@mark.parametrize(
    "readings, altitude, lags",
    [
        param([], -0.9, True, id="holding nothing"),
        param(GARDINER_JUNE, -0.9, False, id="holding its series"),
        param(GARDINER_JUNE, -0.8, True, id="another gage datum")
    ]
)
def test_a_usgs_gauge_lags_where_it_holds_no_reading_or_another_request(
    altitude  : float,
    answering : Answering,
    gardiner  : Callable[..., UsgsSeries],
    lags      : bool,
    readings  : list[UsgsReading]
):
    """
    Asserts that a USGS gauge lags a release wherever it holds no reading
    or records another request than its monitoring location now gives, as a
    changed gage datum makes it, and otherwise never, however old its newest
    reading, since a rerun asks for every reading modified since.
    """
    if readings:
        fetched_once(answering, gardiner, *readings)

    assert gardiner(altitude=altitude).lags(utc(2026, 1, 1)) is lags


def test_a_usgs_refresh_whose_metadata_names_no_series_keeps_the_ranges_held(
    answering : Answering,
    gardiner  : Callable[..., UsgsSeries]
):
    """
    Asserts that a refresh of a gauge holding its series, where the series'
    metadata now names no first reading, saves no window, asks for no page,
    and leaves every range the gauge held in place.
    """
    held = fetched_once(answering, gardiner, *GARDINER_JUNE).ranges.held
    answering(UsgsTimeSeries, usgs_series(None))
    answering(UsgsPage)
    series = gardiner()

    assert series.fetch(refresh=True).added == 0
    assert (series.ranges.held, answering.calls(UsgsPage)) == (held, [])


def test_a_usgs_rerun_asks_for_every_reading_modified_since_the_newest_held(
    answering    : Answering,
    frozen       : datetime,
    gardiner     : Callable[..., UsgsSeries],
    time_machine : TimeMachineFixture
):
    """
    Asserts that a gauge holding readings asks across its whole record, with
    no window, for every reading USGS modified after the newest modification
    it holds, saves them as one range from the first of them, in time order
    whatever order the page answers them in, and reads each instant as USGS
    modified it last, a revised reading and its approval among them.
    """
    fetched_once(
        answering,
        gardiner,
        (
            "2025-06-01T00:00:00+00:00", 3.0, "Provisional",
            None, "2025-06-01T00:08:00.000001+00:00"
        ),
        (
            "2025-06-01T00:06:00+00:00", 3.1, "Provisional",
            None, "2025-06-01T00:14:00+00:00"
        )
    )
    time_machine.move_to(utc(2025, 6, 11), tick=False)
    answering(
        UsgsPage,
        usgs_page(
            (
                "2025-06-10T23:54:00+00:00", 4.0, "Provisional",
                None, "2025-06-11T00:02:00+00:00"
            ),
            (
                "2025-06-01T00:06:00+00:00", 3.2, "Approved",
                ["FORCEINTERPOLATION"],
                "2025-06-10T20:00:00+00:00"
            )
        )
    )
    series = gardiner()

    assert series.fetch().added == 2
    assert read_parquet(series.ranges.files[-1])["time"].is_sorted()
    assert answering.calls(UsgsPage)[0]["params"]["last_modified"] == (
        "2025-06-01T00:14:00.000001+00:00/.."
    )
    assert "time" not in answering.calls(UsgsPage)[0]["params"]
    assert series.ranges.held[-1] == Range(
        end   = utc(2025, 6, 11),
        start = utc(2025, 6, 1, 0, 6)
    )
    assert series.frame(Span(date(2025, 6, 1), date(2025, 6, 10))).select(
        "time",
        "gage_feet",
        "verified",
        "usgs_qualifiers"
    ).rows() == [
        (utc(2025, 6, 1), 3.0, False, None),
        (utc(2025, 6, 1, 0, 6), 3.2, True, ["FORCEINTERPOLATION"]),
        (utc(2025, 6, 10, 23, 54), 4.0, False, None)
    ]


def test_a_usgs_rerun_finding_no_modified_reading_saves_nothing_and_says_so(
    answering : Answering,
    gardiner  : Callable[..., UsgsSeries]
):
    """
    Asserts that a rerun the API answers with no modified reading adds no
    range and says it found nothing new.
    """
    held = fetched_once(
        answering,
        gardiner,
        (
            "2025-06-01T00:00:00+00:00", 3.0, "Provisional",
            None, "2025-06-01T00:08:00+00:00"
        )
    )
    answering(UsgsPage, usgs_page())
    series  = gardiner()
    fetched = series.fetch()

    assert (fetched.added, fetched.word) == (0, "Found")
    assert series.ranges.held == held.ranges.held
    assert not list(series.directory.glob("*.part"))


def test_a_usgs_series_holding_no_range_pins_no_reading(
    gardiner: Callable[..., UsgsSeries]
):
    """
    Asserts that a USGS series no fetch has saved a range of has no pin,
    since `distinct` reads the empty frame of its schema as no reading.
    """
    assert gardiner().pinned is None


def test_a_usgs_series_pins_a_reading_revised_in_a_second_range_as_one_row(
    answering : Answering,
    gardiner  : Callable[..., UsgsSeries]
):
    """
    Asserts that the pin of a USGS series reads a reading that one or two
    later ranges revise as one row, the revision USGS modified last.

    A revision keeping the reading's value leaves the pin as it stood, and a
    revision changing the value moves it.
    """
    series   = fetched_once(answering, gardiner, *GARDINER_JUNE)
    original = read_parquet(series.ranges.files[0]).head(1)
    pins     = [series.pinned]

    for hour, raised in ((12, 0.0), (13, 0.5)):
        (
            original.with_columns(
                col("gage_feet") + raised,
                col("last_modified") + duration(minutes=hour)
            ).write_parquet(
                series.directory
                / Range(start=utc(2025, 6, 1), end=utc(2025, 6, 1, hour)).name
            )
        )
        pins.append(series.pinned)

    assert pins[1] == pins[0] != pins[2]
    assert pins[2].rows == 3


@fixture
def in_turn(monkeypatch: MonkeyPatch) -> Mock:
    """
    Sends a NOAA station's months and a USGS gauge's windows one at a time,
    in the order they were asked for, so each answer a stand-in gives in
    turn reaches the month or the window a case poses it for.

    Returns:
        The stand-in for `Fetched.pool`, which records how many requests
        each pool it opened was asked to hold at once.
    """
    opened = Mock(side_effect=lambda requests: ThreadPoolExecutor(1))
    monkeypatch.setattr(Fetched, "pool", opened)

    return opened


@mark.parametrize(
    "through, levels",
    [
        param(None, [0.2, 0.3, 0.4], id="every-reading"),
        param(utc(2025, 6, 1, 0, 6), [0.2, 0.3], id="through-the-second"),
        param(utc(2025, 6, 1, 0, 5), [0.2], id="before-the-second")
    ]
)
def test_a_series_reads_and_pins_its_readings_up_to_its_through(
    bath    : ErddapSeries,
    june    : Span,
    levels  : list[float],
    through : datetime | None
):
    """
    Asserts that a series bounded at `through` reads into its frame, and
    pins, only the readings taken at or before it, through the newest of
    them, whereas one bounded nowhere reads and pins every reading.
    """
    saved(bath, readings=erddap_readings([0.2, 0.3, 0.4], [0, 6, 12]))
    bounded = bath.model_copy(update={"through": through})
    pinned  = bounded.pinned

    assert (
        bounded.frame(june)["navd88_meters"].to_list(),
        pinned and pinned.through
    ) == (
        levels,
        utc(2025, 6, 1, 0, 6 * (len(levels) - 1))
    )


"""


The QARTOD codes of two readings of Bath as the ERDDAP grades them at a
fetch, the newest of them not yet evaluated by the spike test or the rate
of change test.
"""


@mark.parametrize(
    "before, after, held",
    [
        param(
            {},
            {"navd88_meters_qartod_spike_test": [1, 1]},
            True,
            id = "spike-graded-good"
        ),
        param(
            {},
            {"navd88_meters_qartod_rate_of_change_test": [1, 3]},
            True,
            id = "rate-of-change-graded-suspect"
        ),
        param({}, {"qartod_qc_rollup": [1, 1]}, True, id="rollup-graded-good"),
        param(
            {"qartod_qc_rollup": [1, 1]},
            {"qartod_qc_rollup": [1, 3]},
            True,
            id = "rollup-good-to-suspect"
        ),
        param(
            {"qartod_qc_rollup": [1, 1]},
            {"qartod_qc_rollup": [1, 4]},
            False,
            id = "rollup-good-to-fail"
        ),
        param(
            {"qartod_qc_rollup": [1, 4]},
            {"qartod_qc_rollup": [1, 1]},
            False,
            id = "rollup-fail-to-good"
        ),
        param({}, {"navd88_meters": [0.2, 0.35]}, False, id="level-revised")
    ]
)
def test_an_erddap_pin_holds_through_a_regrade_no_screen_reads(
    after  : dict[str, list[object]],
    bath   : ErddapSeries,
    before : dict[str, list[object]],
    held   : bool
):
    """
    Asserts that the pin of an ERDDAP series holds where the ERDDAP grades a
    reading again without it starting or stopping failing, and changes where
    a reading starts or stops failing or its level is revised.
    """
    pins = []

    for graded in (before, after):
        saved(bath, readings=erddap_readings([0.2, 0.3], [0, 6], **GRADED | graded))
        pins.append(bath.pinned)

    assert (pins[0] == pins[1]) == held


def test_a_usgs_series_reads_a_span_no_range_reaches_as_no_reading(
    answering : Answering,
    gardiner  : Callable[..., UsgsSeries]
):
    """
    Asserts that a USGS gauge's series read over a span none of its ranges
    reaches holds no reading, rather than failing for want of the column
    each range carries.
    """
    series = fetched_once(answering, gardiner, *GARDINER_JUNE)

    assert series.frame(Span(date(2024, 1, 1), date(2024, 1, 2))).is_empty()


def test_a_usgs_tar_quotes_the_provisional_statement_beside_its_own_address(
    subtests: Subtests
):
    """
    Asserts that the declaration quotes the opening of USGS's provisional
    data statement in the producer line of the source the USGS tar credits,
    beside that statement's address, and that none of the passages quoted
    beneath the address of USGS's copyrights and credits page carries it.
    """
    source  = Licensing.shipped().sources["usgs1994"]
    opening = (
        "This information is preliminary or provisional and is subject to revision."
    )

    assert "<https://waterdata.usgs.gov/provisional-data-statement/>" in source.producer
    assert opening in source.producer

    for passage in source.quoted:
        with subtests.test(passage=passage):
            assert opening not in passage


def test_a_usgs_whole_fetch_stopping_partway_keeps_no_window(
    answering : Answering,
    gardiner  : Callable[..., UsgsSeries],
    subtests  : Subtests
):
    """
    Asserts that a fetch of a gauge's whole record that a later window's
    refusal stops keeps none of the windows answered before it, so the
    next fetch asks for the whole record again rather than for the readings
    modified since the newest one an early window holds.
    """
    reading = (
        "2022-06-01T00:00:00+00:00", 3.9, "Approved", None, "2026-09-11T00:00:00+00:00"
    )
    answering(UsgsTimeSeries, usgs_series("2022-06-01T00:00:00+00:00"))
    answering(
        UsgsPage,
        usgs_page(reading),
        reply(status_code=400, text="Bad Request")
    )

    with raises(HTTPError):
        gardiner().fetch()

    answering(UsgsTimeSeries, usgs_series("2022-06-01T00:00:00+00:00"))
    answering(UsgsPage, usgs_page(reading), usgs_page())
    series = gardiner()

    assert series.ranges.held == []
    assert series.fetch().added == 1

    for number, call in enumerate(answering.calls(UsgsPage)):
        with subtests.test(call=number):
            assert "time" in call["params"]


@mark.usefixtures("in_turn")
def test_a_noaa_air_month_reads_each_reading_and_flag_into_the_air_directory(
    answering : Answering,
    portland  : CoopsSeries
):
    """
    Asserts that a fetch saves a month of air temperature in the station's
    `air` directory, apart from its water levels, each reading's three flags
    landing in the columns the Data API's header orders them in, and counts
    its readings among those the fetch added.
    """
    answering(
        CoopsLevels,
        coops_air(
            ("2025-06-01 00:00", 15.3),
            ("2025-06-01 00:06", None),
            flags = "1,0,1"
        ),
        coops_means()
    )
    assert portland.save([Month(air=True, covered=whole_month(2025, 6))]).added == 2
    assert portland.ranges.held == []
    assert read_parquet(portland.air.ranges.series).rows() == [
        (utc(2025, 6, 1), 15.3, 1, 0, 1),
        (utc(2025, 6, 1, 0, 6), None, 1, 0, 1)
    ]
    assert answering.calls(CoopsLevels)[0]["params"]["product"] == "air_temperature"


def test_an_answer_that_is_not_parquet_raises_and_leaves_no_range(
    answering : Answering,
    bath      : ErddapSeries
):
    """
    Asserts that an answer whose bytes are not a Parquet file, such as an
    error page a proxy sends in place of the server's answer, raises before
    it is saved under a name a later fetch reads as a range.
    """
    answering(
        ErddapRecord,
        erddap_info(),
        reply(content=b"<html>Bad Gateway</html>")
    )

    with raises(ArrowInvalid):
        bath.fetch()

    assert bath.ranges.held == []


@mark.usefixtures("frozen")
def test_a_noaa_station_asks_for_its_air_temperature_after_its_water_levels(
    answering : Answering,
    portland  : CoopsSeries
):
    """
    Asserts that a station holding nothing asks for every month a stretch
    of six-minute water levels touches and then for every month a stretch of
    air temperatures touches, each marked as asking for air temperature.
    """
    answering(
        CoopsInventory,
        coops_inventory(
            (VERIFIED, "2025-04-01 00:00", "2025-04-30 23:54"),
            (AIR, "2025-03-15 00:00", "2025-05-15 00:00")
        )
    )

    assert [(month.covered, month.air) for month in portland.months()] == [
        (whole_month(2025, 4), False),
        (whole_month(2025, 3), True),
        (whole_month(2025, 4), True),
        (whole_month(2025, 5), True)
    ]


@mark.usefixtures("frozen")
def test_a_noaa_station_asks_for_each_air_month_it_lacks_or_its_newest_reaches(
    answering : Answering,
    portland  : CoopsSeries
):
    """
    Asserts that a station holding air temperature asks for each month
    of air temperature it holds none of and each reaching past its newest
    reading, and not for a month it holds whole.
    """
    saved_air(answering, whole_month(2025, 3), portland, ("2025-03-31 23:54", 4.0))
    saved_air(
        answering,
        Range(end=utc(2025, 5, 10), start=utc(2025, 5, 1)),
        portland,
        ("2025-05-09 23:54", 9.0)
    )
    answering(
        CoopsInventory,
        coops_inventory((AIR, "2025-03-01 00:00", "2025-05-15 00:00"))
    )

    assert [
        (month.covered, month.held)
        for month in portland.air.months(portland.inventory, refresh=False)
    ] == [(whole_month(2025, 4), False), (whole_month(2025, 5), True)]


@mark.parametrize(
    "refresh, other",
    [(True, False), (False, True)],
    ids = ["refresh", "another request"]
)
@mark.usefixtures("frozen")
def test_a_noaa_station_asks_for_every_air_month_under_refresh_or_another_request(
    answering : Answering,
    other     : bool,
    portland  : CoopsSeries,
    refresh   : bool
):
    """
    Asserts that under `refresh` or after a change to the water level
    request, the fetch requests every month of air temperature in the
    inventory, with none marked as held.
    """
    saved_levels(answering, whole_month(2025, 3), portland, *VERIFIED_EDGES)
    saved_air(answering, whole_month(2025, 3), portland, ("2025-03-31 23:54", 4.0))
    if other:
        manifest = Store.manifest(portland.directory)
        manifest.write_text(manifest.read_text().replace('"stnd"', '"mllw"'))
    answering(
        CoopsInventory,
        coops_inventory(
            (VERIFIED, "2025-03-01 00:00", "2025-03-31 23:54"),
            (AIR, "2025-03-01 00:00", "2025-03-31 23:54")
        )
    )

    answering(CoopsLevels, coops_means())

    assert [
        (month.covered, month.held)
        for month in portland.months(refresh=refresh)
        if month.air
    ] == [(whole_month(2025, 3), False)]


@mark.parametrize(
    "answer, expected",
    [
        param(
            erddap_series([0.1 + 0.2, -0.0], [0, 6]),
            erddap_readings([0.1 + 0.2, -0.0], [0, 6]),
            id = "two readings"
        ),
        param(erddap_nothing(), erddap_readings([0.2], [0]).clear(), id="no reading")
    ]
)
def test_an_erddap_fetch_records_its_query_and_keeps_each_reading_as_answered(
    answer    : Response,
    answering : Answering,
    bath      : ErddapSeries,
    expected  : DataFrame,
    frozen    : datetime
):
    """
    Asserts that the footer of an ERDDAP gauge's series file records, for
    the range a first fetch asked for, the dataset, the columns, and the
    instants asked for, the instant of the fetch, and the commit of the code
    that fetched it, beside every reading the ERDDAP answered, each value to
    the bit and each instant to the millisecond, or none where it answered
    none.
    """
    answering(ErddapRecord, erddap_info(), answer)
    bath.fetch()
    whole    = Range.whole(frozen)
    readings = read_parquet(bath.ranges.series)

    assert bath.ranges.files == [bath.ranges.series]
    assert bath.ranges.recorded == {whole: erddap_record(whole, frozen, bath)}
    assert readings["time"].to_list() == expected["time"].to_list()
    assert [value.hex() for value in readings["navd88_meters"]] == [
        value.hex() for value in expected["navd88_meters"]
    ]


def test_an_erddap_gauge_keeps_its_records_and_its_ranges(
    bath    : ErddapSeries,
    stocked : Range
):
    """
    Asserts that a gauge the ERDDAP serves packs its `manifest.json`, its
    `revisions.json`, and each range it holds, in a file of its own and then
    in the series file, and nothing else its directory holds.
    """
    (bath.directory / "notes.txt").touch()
    Store.revisions(bath.directory).touch()

    assert sorted(path.name for path in bath.files) == [
        stocked.name, "manifest.json", "revisions.json"
    ]

    bath.ranges.consolidate()

    assert sorted(path.name for path in bath.files) == [
        "manifest.json", "revisions.json", "series.parquet"
    ]


def test_an_erddap_series_holding_no_range_pins_no_reading(bath: ErddapSeries):
    """
    Asserts that an ERDDAP series no fetch has saved a range of has no pin,
    since `distinct` reads the empty frame of its schema as no reading.
    """
    assert bath.pinned is None


def test_an_erddap_series_pins_a_reading_stored_twice_as_it_pins_it_stored_once(
    bath: ErddapSeries
):
    """
    Asserts that the pin of an ERDDAP series is the same where a reading is
    stored twice as where it is stored once, since `distinct` keeps one.
    """
    pins = []

    for levels, minutes in (([0.2, 0.3], [0, 6]), ([0.2, 0.2, 0.3], [0, 0, 6])):
        saved(bath, readings=erddap_readings(levels, minutes))
        pins.append(bath.pinned)

    assert pins[0] == pins[1]
    assert pins[0].rows == 2


@mark.parametrize(
    ("levels", "expected", "revised"),
    [
        param(
            {1: 0.25, 2: 0.35},
            [0.25, 0.35, 0.5],
            [Range(end=utc(2025, 6, 3), start=utc(2025, 6, 1))],
            id = "both days"
        ),
        param(
            {1: 0.25},
            [0.25, 0.3, 0.5],
            [Range(end=utc(2025, 6, 2), start=utc(2025, 6, 1))],
            id = "the first day alone"
        ),
        param(
            {2: 0.35},
            [0.2, 0.35, 0.5],
            [Range(end=utc(2025, 6, 3), start=utc(2025, 6, 2))],
            id = "the second day alone"
        ),
        param(
            {1: 0.25, 3: 0.9},
            [0.25, 0.3, 0.5],
            [Range(end=utc(2025, 6, 2), start=utc(2025, 6, 1))],
            id = "a day past the range"
        ),
        param({}, [0.2, 0.3, 0.5], [], id="neither day")
    ]
)
def test_a_patch_replaces_only_the_days_the_erddap_answers(
    answering : Answering,
    bath      : ErddapSeries,
    expected  : list[float],
    frozen    : datetime,
    levels    : dict[int, float],
    revised   : list[Range]
):
    """
    Asserts that a change in the tallies of June 1 and 2 prompts one query
    for both days. The gauge replaces and records only the days the ERDDAP
    answers inside them, keeping any day it omits, any reading it answers
    for June 3 or later, and the June 3 range as they were.
    """
    saved(bath, readings=erddap_readings([0.2, 0.3], [0, 60 * 24]))
    saved(
        series   = bath,
        covered  = Range(end=utc(2025, 6, 4), start=utc(2025, 6, 3)),
        readings = erddap_readings([0.5], [60 * 48])
    )
    answering(
        ErddapRecord,
        *tallied(erddap_readings([0.25, 0.35, 0.5], [0, 60 * 24, 60 * 48])),
        erddap_series([*levels.values()], [60 * 24 * (day - 1) for day in levels])
        if levels else erddap_nothing()
    )

    fetched = bath.fetch()

    assert (
        fetched.added, fetched.new, fetched.revised
    ) == (sum(day < 3 for day in levels), 0, len(revised))
    assert len(answering.calls(ErddapRecord)) == 5
    assert "time<1748908800.0" in answering.calls(ErddapRecord)[4]["url"]
    assert bath.ranges.held == [
        Range.whole(utc(2025, 6, 3)),
        Range(end=utc(2025, 6, 4), start=utc(2025, 6, 3))
    ]
    assert bath.frame(
        Span(date(2025, 6, 1), date(2025, 6, 3))
    )["navd88_meters"].to_list() == expected
    assert Replacements.read(bath.directory).root == [
        each.revised(Evidence.TALLY, frozen) for each in revised
    ]


def test_an_omitted_day_splits_a_patch_into_two_revisions(
    answering : Answering,
    bath      : ErddapSeries,
    frozen    : datetime
):
    """
    Asserts that the gauge keeps both readings of the missing middle day
    and replaces the days on either side of it in full. A duplicate in the
    answer adds no revision of its own.
    """
    saved(
        series   = bath,
        covered  = Range.whole(utc(2025, 6, 5)),
        readings = erddap_readings(
            [0.2, 0.3, 0.31, 0.5, 0.7],
            [0, 60 * 24, 60 * 24 + 6, 60 * 48, 60 * 72]
        )
    )
    answering(
        ErddapRecord,
        *tallied(
            held = erddap_readings(
                [0.25, 0.25, 0.35, 0.55, 0.7],
                [6, 6, 60 * 24, 60 * 48 + 6, 60 * 72]
            )
        ),
        erddap_series([0.25, 0.25, 0.55], [6, 6, 60 * 48 + 6])
    )

    fetched = bath.fetch()

    assert (fetched.added, fetched.new, fetched.revised) == (3, 0, 2)
    assert bath.frame(
        Span(date(2025, 6, 1), date(2025, 6, 4))
    ).select("time", "navd88_meters").rows() == [
        (utc(2025, 6, 1, 0, 6), 0.25),
        (utc(2025, 6, 2), 0.3),
        (utc(2025, 6, 2, 0, 6), 0.31),
        (utc(2025, 6, 3, 0, 6), 0.55),
        (utc(2025, 6, 4), 0.7)
    ]
    assert Replacements.read(bath.directory).root == [
        Range(end=utc(2025, 6, 2), start=utc(2025, 6, 1)).revised(
            Evidence.TALLY,
            frozen
        ),
        Range(end=utc(2025, 6, 4), start=utc(2025, 6, 3)).revised(
            Evidence.TALLY,
            frozen
        )
    ]


def test_the_request_asks_the_erddap_for_every_reading_inside_the_range():
    """
    Asserts that the query names the dataset's Parquet response, the columns
    in the order the request holds them, and the range as the instants from
    its first up to its end, written as the seconds since 1970 the server
    reads.
    """
    request = ErddapRequest(
        dataset   = "Hohonu_tide_Bath_ME",
        variables = ["navd88_meters", "time"]
    )

    assert request.url(Range(end=utc(2025, 6, 3), start=utc(2025, 6, 1))) == (
        "https://data.neracoos.org/erddap/tabledap/Hohonu_tide_Bath_ME.parquet?"
        "navd88_meters,time&time<1748908800.0&time>=1748736000.0"
    )


def test_the_schema_names_each_column_holding_a_qartod_code():
    """
    Asserts that `SeriesSchema.flags` names the four QARTOD test columns and
    the aggregate flag, and no other column.
    """
    assert SeriesSchema.flags() == [
        "navd88_meters_qartod_flat_line_test", "navd88_meters_qartod_gross_range_test",
        "navd88_meters_qartod_rate_of_change_test", "navd88_meters_qartod_spike_test",
        "qartod_qc_rollup"
    ]
