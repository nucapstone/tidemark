"""
Pins each gauge's water level series, covering the range a fetch asks
the NERACOOS ERDDAP for from what the gauge holds, the ranges it joins on
disk, the columns it asks for, where each answer lands and which ranges it
replaces, what an empty range, a refused query, and an answer that is not
Parquet leave behind, the months a NOAA station asks NOAA's CO-OPS Data API
for and what each one saves, and the frame the saved ranges and a provided
file make together.
"""

from collections.abc import Callable
from common.series   import saved, saved_levels
from common.services import Admissions, Answered, Answering, CoopsReading, HOURLY, PRELIMINARY, VERIFIED
from common.services import coops_inventory, coops_levels, coops_means, erddap_info, erddap_nothing, erddap_readings
from common.services import erddap_refusal, erddap_series, erddap_tally
from datetime        import UTC, date, datetime, timedelta
from json            import dumps
from operator        import attrgetter
from pathlib         import Path
from polars          import DataFrame, Expr, col, read_parquet, read_parquet_metadata
from pyarrow         import ArrowInvalid
from pyarrow.parquet import read_metadata
from pydantic        import ValidationError
from pydantic_core   import from_json
from pytest          import FixtureRequest, fixture, mark, param, raises
from requests        import HTTPError
from subprocess      import check_output
from time_machine    import TimeMachineFixture
from urllib.parse    import unquote

from tidemark.gauges.frames   import KEY, SeriesSchema
from tidemark.gauges.schemas  import CoopsInventory, CoopsLevels, ErddapRecord
from tidemark.gauges.series   import CoopsRequest, CoopsSeries, ErddapRequest, ErddapSeries, Extent, Range, Series
from tidemark.gauges.series   import Tally
from tidemark.geodesy.datums  import Datum
from tidemark.pipeline.config import Span
from tidemark.storage.store   import Store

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


@fixture
def bath(data: Store) -> ErddapSeries:
    """
    Poses the series of the Hohonu gauge at Bath, with its files under the
    data root `data` owns.
    """
    return ErddapSeries(station="Hohonu_tide_Bath_ME")


@fixture
def portland(clone: Store, paced: Admissions, request: FixtureRequest) -> CoopsSeries:
    """
    Poses the series of the NOAA station at Portland, read on NAVD 88 a
    quarter meter above its station datum and mean lower low water half a
    meter above it, with its files under the data root `clone` makes a git
    clone and every Data API request it sends admitted at once by `paced`,
    retired on the date a case names through an indirect parameter and
    operating otherwise.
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
def frozen(time_machine: TimeMachineFixture) -> datetime:
    """
    Pins the instant every fetch runs at to 13:45 UTC on 2025-06-10, after
    every range a case saves and less than 30 days after the readings
    `erddap_readings` builds, so two fetches land in the same second.
    """
    instant = datetime(2025, 6, 10, 13, 45, tzinfo=UTC)
    time_machine.move_to(instant, tick=False)

    return instant


@fixture(scope="module")
def june() -> Span:
    """
    Poses the first two days of June 2025, which every reading
    `erddap_readings` builds from a few minutes falls inside.
    """
    return Span(date(2025, 6, 1), date(2025, 6, 2))


@mark.parametrize(
    "covered",
    [
        Range.whole(datetime(2025, 6, 3, tzinfo=UTC)),
        Range(
            end   = datetime(2025, 6, 2, tzinfo=UTC),
            start = datetime(2025, 5, 3, 0, 0, 1, tzinfo=UTC)
        )
    ],
    ids = ["after a range of 30 days", "under 30 days of shorter ranges"]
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
    session = answering(
        ErddapRecord,
        *tallied(erddap_readings([0.2, 0.3], [0, 6]), utc(2025, 6, 1)),
        erddap_series([0.2, 0.3], [0, 6])
    )
    bath.fetch()

    assert len(session.calls) == 5
    assert [
        "orderByCount" in call["url"] or "orderByMean" in call["url"]
        for call in session.calls
    ] == [True, True, True, True, False]
    assert '"time/1month"' in unquote(session.calls[0]["url"])
    assert '"time/1day"' in unquote(session.calls[2]["url"])
    assert session.calls[4]["url"].endswith("&time>=1748736000.0")
    assert bath.ranges.held == [covered, Range(end=frozen, start=utc(2025, 6, 1))]


def tallied(held: DataFrame, month: datetime) -> list[Answered]:
    """
    Builds the tallies an ERDDAP holding `held` answers a rerun with, the
    count and the mean of every month and then of every day from `month` on,
    the first month whose tally differs from the gauge's own.
    """
    return [*erddap_tally(held), *erddap_tally(held, "1day", month)]


def test_a_dataset_the_erddap_holds_no_reading_for_keeps_the_gauges_readings(
    answering : Answering,
    bath      : ErddapSeries
):
    """
    Asserts that a gauge whose dataset the ERDDAP now answers every tally
    and query of with no reading reads each of its own days as differing,
    asks for them, and keeps every reading it holds, since an empty answer
    would read as their removal.
    """
    saved(bath, readings=erddap_readings([0.2], [0]))
    session = answering(
        ErddapRecord,
        erddap_nothing(),
        erddap_nothing(),
        erddap_nothing()
    )

    assert bath.fetch().startswith("Kept the readings of Hohonu_tide_Bath_ME in place")
    assert len(session.calls) == 3
    assert bath.ranges.held == [Range.whole(utc(2025, 6, 3))]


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
    for hour in range(30):
        saved(
            series  = bath,
            covered = Range(
                end   = utc(2025, 6, 1) + timedelta(hours=hour + 1),
                start = utc(2025, 6, 1) + timedelta(hours=hour)
            ),
            readings = erddap_readings([hour / 100], [60 * hour])
        )
    held = erddap_readings(
        [hour / 100 for hour in range(31)],
        [60 * hour for hour in range(31)]
    )
    session = answering(
        ErddapRecord,
        erddap_info(),
        *tallied(held, utc(2025, 6, 1)),
        erddap_series(
            [hour / 100 for hour in range(24, 31)],
            [60 * hour for hour in range(24, 31)]
        )
    )
    bath.fetch()
    joined = Range(end=utc(2025, 6, 2, 6), start=utc(2025, 6, 1))

    assert session.calls[5]["url"].endswith("&time>=1748822400.0")
    assert bath.ranges.held == [joined, Range(end=frozen, start=utc(2025, 6, 2))]
    assert read_parquet(bath.directory / joined.name).columns == [
        "navd88_meters", "time"
    ]
    assert bath.frame(june)["navd88_meters"].to_list() == [hour / 100 for hour in range(
        31
    )]


def test_a_fetch_joins_shorter_ranges_on_disk_once_they_span_30_days(
    answering : Answering,
    bath      : ErddapSeries,
    frozen    : datetime
):
    """
    Asserts that a fetch of a gauge whose ranges shorter than 30 days span
    exactly 30 days together joins them into one range on disk, keeping the
    readings of each, and then asks for the readings from the first day the
    ERDDAP's tally finds differing, the day after the newest one held.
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
    held    = erddap_readings([0.1, 0.2, 0.3], [-60 * 24 * 30, -60 * 24, 0])
    session = answering(
        ErddapRecord,
        erddap_info(),
        *tallied(held, utc(2025, 6, 1)),
        erddap_series([0.3], [0])
    )
    bath.fetch()

    assert session.calls[5]["url"].endswith("&time>=1748736000.0")
    assert bath.ranges.held == [
        Range(end=utc(2025, 6, 1), start=utc(2025, 5, 2)),
        Range(end=frozen, start=utc(2025, 6, 1))
    ]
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
        *tallied(held, utc(2025, 6, 1)),
        erddap_series([0.35], [60 * 48]),
        *erddap_tally(held)
    )

    assert bath.fetch() == (
        "Fetched 2 readings of Hohonu_tide_Bath_ME, holding readings from "
        "2025-06-01 to 2025-06-02"
    )
    assert bath.fetch() == (
        "Fetched 1 reading of Hohonu_tide_Bath_ME, holding readings from "
        "2025-06-01 to 2025-06-03"
    )
    assert bath.fetch() == (
        "Found nothing new for Hohonu_tide_Bath_ME, holding readings from "
        "2025-06-01 to 2025-06-03"
    )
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
    1970-01-01 to now, writes the bytes the server answered with under the
    name of that range, and records the request in `manifest.json`, leaving
    no temporary file behind.
    """
    answer  = erddap_series([0.259, 0.204], [0, 6], qartod_qc_rollup=[1, 1])
    session = answering(ErddapRecord, erddap_info(flagged=True), answer)
    bath.fetch()
    covered = Range.whole(frozen)

    assert bath.ranges.held == [covered]
    assert (bath.directory / covered.name).read_bytes() == answer.content
    assert from_json((bath.directory / "manifest.json").read_text()) == {
        "dataset"   : "Hohonu_tide_Bath_ME",
        "variables" : ["navd88_meters", "qartod_qc_rollup", "time"]
    }
    assert session.calls[1]["url"].startswith(
        "https://data.neracoos.org/erddap/tabledap/Hohonu_tide_Bath_ME.parquet?"
        "navd88_meters,qartod_qc_rollup,time&time<"
    )
    assert session.calls[1]["url"].endswith("&time>=0.0")
    assert sorted(path.name for path in bath.directory.iterdir()) == [
        covered.name, "manifest.json"
    ]


def test_a_fetch_of_a_gauge_that_stopped_reporting_asks_for_its_tallies_alone(
    answering : Answering,
    bath      : ErddapSeries
):
    """
    Asserts that a fetch of a gauge whose newest reading was taken 40 days
    ago, and whose readings the ERDDAP holds unchanged, asks for the tally
    of each month and for no reading, without asking which columns the
    dataset publishes, and keeps every range in place.
    """
    readings = erddap_readings([0.2], [-60 * 24 * 40])
    saved(bath, readings=readings)
    session = answering(ErddapRecord, *erddap_tally(readings))
    bath.fetch()

    assert [call["url"].rsplit("&", 1)[-1] for call in session.calls] == [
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
    session = answering(ErddapRecord, erddap_info(), erddap_series([0.2], [0]))
    bath.fetch()

    assert session.calls[1]["url"].endswith("&time>=0.0")
    assert bath.ranges.held == [Range.whole(frozen)]


def test_a_fetch_removes_each_range_one_fetched_after_it_covers(
    answering : Answering,
    bath      : ErddapSeries,
    frozen    : datetime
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
    saved(bath, readings=erddap_readings([0.2], [0]))
    answering(
        ErddapRecord,
        *tallied(erddap_readings([0.2, 0.3], [0, 6]), utc(2025, 6, 1)),
        erddap_series([0.2, 0.3], [0, 6])
    )
    bath.fetch()

    assert bath.ranges.held == [
        Range.whole(utc(2025, 6, 3)),
        Range(end=frozen, start=utc(2025, 6, 1))
    ]


def test_a_fetch_saving_a_range_under_the_name_one_already_takes_keeps_it(
    answering : Answering,
    bath      : ErddapSeries,
    frozen    : datetime
):
    """
    Asserts that a fetch asking for the range the gauge's newest one already
    covers, as a second fetch in the same second does once the ERDDAP has
    revised that day's reading, saves its answer under that range's name
    rather than removing the file as a range it replaced.
    """
    covered = Range(end=frozen, start=utc(2025, 6, 1))
    saved(bath, covered=covered, readings=erddap_readings([0.2], [0]))
    answering(
        ErddapRecord,
        *tallied(erddap_readings([0.25], [0]), utc(2025, 6, 1)),
        erddap_series([0.25], [0])
    )
    bath.fetch()

    assert bath.ranges.held == [covered]
    assert bath.frame(
        Span(date(2025, 6, 1), date(2025, 6, 1))
    )["navd88_meters"].to_list() == [0.25]


def test_a_fetch_that_stopped_after_its_manifest_counts_as_holding_nothing(
    answering : Answering,
    bath      : ErddapSeries,
    june      : Span
):
    """
    Asserts that a fetch of a gauge whose directory holds only its
    `manifest.json` and the temporary file an interrupted fetch left asks
    for the whole series, since only a renamed file counts as a range the
    gauge holds.
    """
    saved(bath, readings=erddap_readings([0.2], [0]))
    interrupted = bath.directory / bath.ranges.held[0].name
    interrupted.rename(interrupted.with_name(f"{interrupted.name}.part"))
    session = answering(ErddapRecord, erddap_info(), erddap_series())
    bath.fetch()

    assert session.calls[1]["url"].endswith("&time>=0.0")
    assert not any(bath.directory.glob("*.part"))
    assert bath.frame(june)["navd88_meters"].to_list() == [0.259]


@mark.usefixtures("frozen")
def test_a_fetch_whose_refusal_the_columns_do_not_explain_raises_and_keeps_its_ranges(
    answering : Answering,
    bath      : ErddapSeries
):
    """
    Asserts that a fetch refused once it has asked which columns the dataset
    publishes, and found the ones `manifest.json` records, raises the
    refusal without sending the refused query again and leaves every range
    the gauge holds in place.
    """
    saved(bath, readings=erddap_readings([0.2], [0]))
    session = answering(
        ErddapRecord,
        erddap_refusal("Query error: the dataset could not be read"),
        erddap_info()
    )

    with raises(HTTPError):
        bath.fetch()

    assert len(session.calls) == 2
    assert bath.ranges.held == [Range.whole(utc(2025, 6, 3))]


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
        variables = ("navd88_meters", "qartod_qc_rollup", "time")
    )
    session = answering(
        ErddapRecord,
        erddap_refusal('Query error: Unrecognized variable="qartod_qc_rollup"'),
        erddap_info(),
        erddap_series([0.2], [0])
    )
    bath.fetch()

    assert session.calls[2]["url"].endswith("&time>=0.0")
    assert bath.ranges.held == [Range.whole(frozen)]
    assert from_json((bath.directory / "manifest.json").read_text())["variables"] == [
        "navd88_meters", "time"
    ]


@mark.usefixtures("frozen")
def test_a_join_under_the_name_a_range_already_takes_keeps_that_file(
    answering : Answering,
    bath      : ErddapSeries,
    june      : Span
):
    """
    Asserts that a join whose range the newest of the ranges it joins
    already takes writes the joined readings under that range's name, rather
    than removing the file as one of the ranges it replaced.
    """
    for hour in range(29):
        saved(
            series  = bath,
            covered = Range(
                end   = utc(2025, 6, 1) + timedelta(hours=hour + 1),
                start = utc(2025, 6, 1) + timedelta(hours=hour)
            ),
            readings = erddap_readings([9.0], [60 * hour])
        )
    joined = Range(end=utc(2025, 6, 2, 6), start=utc(2025, 6, 1))
    saved(
        covered  = joined,
        series   = bath,
        readings = erddap_readings(
            [hour / 100 for hour in range(30)],
            [60 * hour for hour in range(30)]
        )
    )
    held = erddap_readings(
        [hour / 100 for hour in range(30)],
        [60 * hour for hour in range(30)]
    )
    answering(ErddapRecord, erddap_info(), *erddap_tally(held))
    bath.fetch()

    assert bath.ranges.held == [joined]
    assert bath.frame(june)["navd88_meters"].to_list() == [hour / 100 for hour in range(
        30
    )]

    with raises(ValueError, match="a span ends on or after the day it starts"):
        bath.frame(Span(date(2025, 6, 2), date(2025, 6, 1)))


def test_a_join_of_a_dataset_publishing_other_columns_fetches_the_whole_series(
    answering : Answering,
    bath      : ErddapSeries,
    frozen    : datetime
):
    """
    Asserts that a fetch due to join its ranges, of a dataset that now
    publishes a flag column `manifest.json` does not record, empties the
    directory and asks for the whole series with the new column, rather than
    keeping ranges that carry other columns than the newest.
    """
    saved(
        series   = bath,
        covered  = Range(end=utc(2025, 5, 3), start=utc(2025, 5, 2)),
        readings = erddap_readings([0.1], [-60 * 24 * 30])
    )
    saved(
        series   = bath,
        covered  = Range(end=utc(2025, 6, 2), start=utc(2025, 6, 1)),
        readings = erddap_readings([0.2], [0])
    )
    session = answering(
        ErddapRecord,
        erddap_info(flagged=True),
        erddap_series([0.2], [0], qartod_qc_rollup=[3])
    )
    bath.fetch()

    assert session.calls[1]["url"].endswith("&time>=0.0")
    assert bath.ranges.held == [Range.whole(frozen)]
    assert from_json((bath.directory / "manifest.json").read_text())["variables"] == [
        "navd88_meters", "qartod_qc_rollup", "time"
    ]


def test_a_month_opening_at_now_is_left_out_and_the_running_one_ends_at_now():
    """
    Asserts that the months a NOAA station asks for leave out one opening at
    the instant they are built, which an inventory listing a reading at that
    instant would name, and end the running month at that instant.
    """
    now = utc(2025, 6, 1)

    assert Range.monthly([utc(2025, 5, 1), now], now=now) == [whole_month(2025, 5)]
    assert Range.monthly([utc(2025, 5, 1)], now=utc(2025, 5, 20)) == [
        Range(end=utc(2025, 5, 20), start=utc(2025, 5, 1))
    ]


def test_a_noaa_fetch_asking_for_no_month_says_it_found_nothing_new(
    answering : Answering,
    portland  : CoopsSeries
):
    """
    Asserts that a fetch handed no month asks the Data API for nothing and
    says the station has nothing new, naming the days it holds readings
    over.
    """
    saved_levels(
        answering,
        whole_month(2025, 3),
        portland,
        ("2025-03-31 23:54", 0.2, "v")
    )
    answering(CoopsLevels, coops_means())

    assert portland.save([]) == (
        "Found nothing new for NWLON_8418150, holding readings from 2025-03-31 to "
        "2025-03-31"
    )


def test_a_noaa_fetch_refused_partway_keeps_each_month_saved_before(
    answering : Answering,
    portland  : CoopsSeries
):
    """
    Asserts that a fetch the Data API refuses on its second month raises
    with the first month already saved as a range, so the next fetch asks
    again from the newest reading held.
    """
    answering(
        CoopsLevels,
        coops_levels(("2025-05-01 00:00", 0.2, "v")),
        Answered(status_code=403, text='{"message":"Forbidden"}')
    )

    with raises(HTTPError, match="403"):
        portland.save([whole_month(2025, 5), whole_month(2025, 6)])

    assert portland.ranges.held == [whole_month(2025, 5)]


def test_a_noaa_fetch_saves_each_month_it_asks_for_once_the_pace_admits_it(
    answering : Answering,
    paced     : Admissions,
    portland  : CoopsSeries
):
    """
    Asserts that a fetch asks the Data API for each month in turn, each
    request waiting on the limiter first, saves each answer as a range of
    its own, an empty month among them, counts every reading it fetched, and
    then records the verified monthly means the Data API gives, which the
    station's directory keeps beside its manifest and its months.
    """
    answering(
        CoopsLevels,
        coops_levels(("2025-03-01 00:00", 0.2, "v"), ("2025-03-01 00:06", 0.25, "v")),
        coops_levels(),
        coops_levels(("2025-05-01 00:00", 0.3, "p")),
        coops_means((2025, 3, 0.225))
    )

    assert portland.save(
        [whole_month(2025, 3), whole_month(2025, 4), whole_month(2025, 5)]
    ) == (
        "Fetched 3 readings of NWLON_8418150, holding readings from 2025-03-01 to "
        "2025-05-01"
    )
    assert portland.ranges.held == [
        whole_month(2025, 3),
        whole_month(2025, 4),
        whole_month(2025, 5)
    ]
    assert paced.acquired == ["CoopsLevels"] * 4
    assert read_parquet(portland.checked).rows() == [(0.225, utc(2025, 3, 1))]
    assert portland.kept == [
        portland.directory / "manifest.json",
        portland.checked,
        *portland.ranges.files
    ]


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
    portland.save([whole_month(2025, 6)])

    assert read_parquet(portland.directory / whole_month(2025, 6).name).select(
        "coops_outliers_or_inferred",
        "coops_flat_tolerance",
        "coops_rate_of_change",
        "coops_height_limit"
    ).row(0) == (3, 1, 0, 1)


def test_a_noaa_month_records_how_it_was_fetched_in_its_footer(
    answering : Answering,
    clone     : Store,
    frozen    : datetime,
    portland  : CoopsSeries
):
    """
    Asserts that a month's footer records, under its `tidemark` key, the
    instant it was retrieved, the query, the datum heights the catalog
    keeps for the station, and the commit checked out, and that the file is
    written with zstd and the time column delta encoded.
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


@mark.parametrize(
    "time",
    [
        col("time").dt.replace_time_zone(None),
        col("time").dt.convert_time_zone("America/New_York")
    ],
    ids = ["naive", "zoned"]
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
    erddap_readings([9.2], [6]).with_columns(time).write_parquet(
        bath.provided.path,
        mkdir = True
    )

    assert bath.frame(june)["navd88_meters"].to_list() == [0.1, 9.2, 0.3]


@mark.parametrize(
    "last, lacking, gap",
    [
        param(
            "2025-06-30 23:54",
            [4, 6],
            "NWLON_8418150 lacks 2025-04, 2025-06",
            id = "two months"
        ),
        param("2025-03-31 23:54", [], None, id="none")
    ]
)
def test_a_noaa_station_lacks_each_month_its_inventory_lists_that_it_holds_no_range_of(
    answering : Answering,
    gap       : str | None,
    lacking   : list[int],
    last      : str,
    portland  : CoopsSeries
):
    """
    Asserts that the months a station lacks are every month the inventory
    lists six-minute water levels in that the station's directory holds no
    range of, an empty month held as much as a full one, and that the line
    a publish prints names each of them, or that none is printed where the
    station lacks nothing.
    """
    saved_levels(answering, whole_month(2025, 3), portland, *VERIFIED_EDGES)
    saved_levels(answering, whole_month(2025, 5), portland)
    answering(
        CoopsInventory,
        *[coops_inventory((VERIFIED, "2025-03-01 00:00", last))] * 2
    )

    assert (portland.lacking, portland.gap) == (
        [utc(2025, month, 1) for month in lacking],
        gap
    )


def test_a_patch_the_erddap_answers_with_no_reading_leaves_the_day_as_it_was(
    answering : Answering,
    bath      : ErddapSeries,
    june      : Span
):
    """
    Asserts that a day before the newest one whose tally differs, but whose
    readings the ERDDAP then answers with none, keeps the readings the gauge
    holds for it, since an empty answer would read as their removal.
    """
    saved(bath, readings=erddap_readings([0.2, 0.3], [0, 60 * 24]))
    answering(
        ErddapRecord,
        *tallied(erddap_readings([0.25, 0.3], [0, 60 * 24]), utc(2025, 6, 1)),
        erddap_nothing()
    )

    assert bath.fetch().startswith("Kept the readings of Hohonu_tide_Bath_ME in place")
    assert bath.frame(june)["navd88_meters"].to_list() == [0.2, 0.3]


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
    erddap_readings([9.0], [60 * 24 * 40]).write_parquet(bath.provided.path, mkdir=True)

    assert bath.frame(june)["navd88_meters"].to_list() == [0.259, 0.204]


def test_a_provided_file_replaces_a_noaa_stations_converted_readings(
    answering : Answering,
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
    erddap_readings([9.1, 9.2], [0, 6]).write_parquet(
        portland.provided.path,
        mkdir = True
    )

    assert portland.frame(Span(date(2025, 6, 1), date(2025, 6, 2))).select(
        "navd88_meters",
        "stnd_meters"
    ).rows() == [(9.1, None), (9.2, None), (1.7 - 0.25, 1.7)]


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
    erddap_readings(
        [9.1, 9.2, 9.3, 9.4],
        [12, 21, 60 * 24 * 2, 60 * 24 * 40]
    ).write_parquet(
        bath.provided.path,
        mkdir = True
    )

    assert bath.frame(june)["navd88_meters"].to_list() == [0.1, 0.2, 9.1, 9.2, 0.5, 0.6]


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
    erddap_readings([9.2, 9.5], [6, 24]).write_parquet(bath.provided.path, mkdir=True)

    assert bath.frame(june)["navd88_meters"].to_list() == [0.1, 9.2, 9.5, 0.6]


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
    erddap_readings([9.1, 9.2, 9.3, 9.4], [6, 12, 240, 246]).write_parquet(
        bath.provided.path,
        mkdir = True
    )

    assert bath.frame(june)["navd88_meters"].to_list() == [
        0.1, 9.1, 9.2, 0.4, 0.5, 9.3, 9.4
    ]


@mark.parametrize("station", ["../Hohonu_tide_Bath_ME", "Hohonu/tide"])
def test_a_series_refuses_a_station_key_that_leaves_its_directory(station: str):
    """
    Asserts that a station key carrying a path separator is refused, since
    the key names the directory under `data/gauges/` the series is written
    into and read from.
    """
    with raises(ValidationError):
        Series(station=station)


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
    erddap_readings([9.2], [6]).write_parquet(bath.provided.path, mkdir=True)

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
    erddap_readings([9.0, 9.2], [-6, 6]).write_parquet(bath.provided.path, mkdir=True)

    assert bath.frame(june)["navd88_meters"].to_list() == [9.2, 0.3]


def test_a_range_is_named_for_the_instants_it_covers_in_basic_iso_8601():
    """
    Asserts that a range's file name joins its two instants in the basic
    format of ISO 8601 with a double hyphen, and that the name reads back as
    the same range.
    """
    covered = Range(end=utc(2026, 9, 27, 13, 45), start=utc(2026, 8, 26, 10, 30))

    assert covered.name == "20260826T103000Z--20260927T134500Z.parquet"
    assert Range.from_path(Path(covered.name)) == covered


def test_a_range_refuses_an_instant_without_a_time_zone():
    """
    Asserts that a range refuses an instant carrying no time zone, since its
    file name writes every instant as UTC.
    """
    with raises(ValidationError):
        Range(end=datetime(2025, 6, 3), start=utc(2025, 6, 1))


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

    assert bath.fetch() == "Fetched 0 readings of Hohonu_tide_Bath_ME, holding none"
    assert bath.frame(june).is_empty()
    assert bath.frame(june).columns == SeriesSchema.columns()


def test_a_refresh_fetches_the_whole_series_and_removes_every_range_it_held(
    answering : Answering,
    bath      : ErddapSeries,
    frozen    : datetime
):
    """
    Asserts that a refresh asks for the whole series whatever the gauge
    holds, and removes each range it held once the answer is saved.
    """
    saved(
        series   = bath,
        covered  = Range(end=utc(2025, 6, 3), start=utc(2025, 6, 1)),
        readings = erddap_readings([0.2], [0])
    )
    session = answering(ErddapRecord, erddap_info(), erddap_series())
    bath.fetch(refresh=True)

    assert session.calls[1]["url"].endswith("&time>=0.0")
    assert bath.ranges.held == [Range.whole(frozen)]


def test_a_refresh_the_erddap_answers_with_no_reading_keeps_the_gauges_readings(
    answering : Answering,
    bath      : ErddapSeries
):
    """
    Asserts that a fetch under `refresh` the ERDDAP answers with no reading,
    of a gauge holding readings, keeps every range the gauge holds and says
    so, naming 1970-01-01, the instant the whole series is asked from.
    """
    saved(bath, readings=erddap_readings([0.2], [0]))
    answering(ErddapRecord, erddap_info(), erddap_nothing())

    assert bath.fetch(refresh=True) == (
        "Kept the readings of Hohonu_tide_Bath_ME in place, since the ERDDAP "
        "answered with none from 1970-01-01 00:00 UTC on, holding readings from "
        "2025-06-01 to 2025-06-01"
    )
    assert bath.ranges.held == [Range.whole(utc(2025, 6, 3))]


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
    "held, changed",
    [
        ([0.25, 0.3], [0, 60 * 24]),
        ([0.2, 0.21, 0.3], [0, 6, 60 * 24])
    ],
    ids = ["a reading the ERDDAP revised", "a reading that reached the ERDDAP late"]
)
def test_a_day_whose_tally_changed_before_the_newest_is_patched_into_its_file(
    answering : Answering,
    bath      : ErddapSeries,
    changed   : list[int],
    held      : list[float],
    june      : Span
):
    """
    Asserts that a day before the newest one held whose tally the ERDDAP
    now answers differently, by a revised reading or by one that reached it
    late, is asked for alone and written into the file already holding it,
    with no range of its own, and that the gauge then reads that day as the
    ERDDAP answers it.
    """
    saved(bath, readings=erddap_readings([0.2, 0.3], [0, 60 * 24]))
    session = answering(
        ErddapRecord,
        *tallied(erddap_readings(held, changed), utc(2025, 6, 1)),
        erddap_series(held[:-1], changed[:-1])
    )

    assert bath.fetch().startswith(f"Fetched {len(held) - 1} ")
    assert session.calls[4]["url"].endswith("&time>=1748736000.0")
    assert "time<1748822400.0" in session.calls[4]["url"]
    assert bath.ranges.held == [Range.whole(utc(2025, 6, 3))]
    assert bath.frame(june)["navd88_meters"].to_list() == held
    assert not any(bath.directory.glob("*.part"))


@mark.usefixtures("frozen")
def test_an_answer_holding_no_reading_leaves_the_readings_a_gauge_holds_in_place(
    answering : Answering,
    bath      : ErddapSeries
):
    """
    Asserts that a fetch the ERDDAP answers with no reading, where its tally
    of the day counted one more than the gauge holds, keeps every range the
    gauge holds, leaves no temporary file behind, and says so.
    """
    saved(bath, readings=erddap_readings([0.2], [0]))
    answering(
        ErddapRecord,
        *tallied(erddap_readings([0.2, 0.3], [0, 6]), utc(2025, 6, 1)),
        erddap_nothing()
    )

    assert bath.fetch() == (
        "Kept the readings of Hohonu_tide_Bath_ME in place, since the ERDDAP "
        "answered with none from 2025-06-01 00:00 UTC on, holding readings from "
        "2025-06-01 to 2025-06-01"
    )
    assert sorted(path.name for path in bath.directory.iterdir()) == [
        Range.whole(utc(2025, 6, 3)).name,
        "manifest.json"
    ]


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


def test_a_series_leaves_out_every_file_whose_name_a_fetch_does_not_write(
    bath: ErddapSeries
):
    """
    Asserts that the ranges a gauge holds leave out the copy of a range
    macOS writes under a name opening on `._`, a duplicate named with a
    trailing number, a name whose end falls before its start, and any other
    name, reading only the range a fetch saved.
    """
    covered = Range(end=utc(2025, 6, 3), start=utc(2025, 6, 1))
    saved(bath, covered=covered, readings=erddap_readings([0.2], [0]))

    for name in [
        f"._{covered.name}",
        covered.name.replace(".parquet", " 2.parquet"),
        "20250603T000000Z--20250601T000000Z.parquet", "readings.parquet"
    ]:
        (bath.directory / name).write_bytes(b"")

    assert bath.ranges.held == [covered]


@mark.parametrize(
    "start, end, covered",
    [
        ((2025, 6, 1), (2025, 6, 3), True),
        ((2025, 6, 1, 6), (2025, 6, 2), True),
        ((2025, 5, 31), (2025, 6, 3), False),
        ((2025, 6, 2), (2025, 6, 4), False)
    ],
    ids = ["itself", "inside", "earlier", "later"]
)
def test_a_range_covers_another_only_where_it_covers_every_instant_of_it(
    covered : bool,
    end     : tuple[int, ...],
    start   : tuple[int, ...]
):
    """
    Asserts that the range from 2025-06-01 up to 2025-06-03 covers another
    only where that one starts no earlier and ends no later.
    """
    assert Range(end=utc(2025, 6, 3), start=utc(2025, 6, 1)).covers(
        Range(end=utc(*end), start=utc(*start))
    ) is covered


@mark.parametrize("end", [(2025, 6, 1), (2025, 5, 31)], ids=["at", "before"])
def test_a_range_refuses_an_end_at_or_before_its_start(end: tuple[int, ...]):
    """
    Asserts that a range ending at or before the instant it starts is
    refused, since it covers no instant.
    """
    with raises(ValidationError, match="a range ends after the instant it starts"):
        Range(end=utc(*end), start=utc(2025, 6, 1))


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


def test_a_series_opens_no_range_outside_the_span(bath: ErddapSeries, june: Span):
    """
    Asserts that a range the span does not reach is never read, so a file
    under its name that is not Parquet leaves the series over the span as
    the ranges reaching into it make it.
    """
    saved(bath, readings=erddap_readings([0.2], [0]))
    (
        bath.directory / Range(end=utc(2025, 7, 3), start=utc(2025, 7, 1)).name
    ).write_bytes(b"<html>Bad Gateway</html>")

    assert bath.frame(june)["navd88_meters"].to_list() == [0.2]


def test_a_series_reads_a_span_no_range_reaches_as_no_reading(bath: ErddapSeries):
    """
    Asserts that a span after every range the gauge holds reads as a frame
    with no rows, carrying every column the schema declares.
    """
    saved(bath, readings=erddap_readings([0.2], [0]))
    later = bath.frame(Span(date(2025, 7, 1), date(2025, 7, 2)))

    assert later.is_empty()
    assert later.columns == SeriesSchema.columns()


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
    session = answering(
        CoopsInventory,
        coops_inventory(
            (VERIFIED, "2025-01-15 06:00", "2025-02-28 23:54"),
            (VERIFIED, "2025-04-01 00:00", "2025-04-30 23:54"),
            (HOURLY, "1990-01-01 00:00", "2025-04-30 23:00")
        )
    )

    assert portland.months() == [
        whole_month(2025, 1),
        whole_month(2025, 2),
        whole_month(2025, 4)
    ]
    assert session.calls == [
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
    "refresh, recorded",
    [
        (True, CoopsRequest(station="8418150")),
        (False, CoopsRequest(datum=Datum.NAVD, station="8418150"))
    ],
    ids = ["refresh", "another datum"]
)
@mark.usefixtures("frozen")
def test_a_noaa_station_asks_for_every_month_under_refresh_or_another_request(
    answering : Answering,
    portland  : CoopsSeries,
    recorded  : CoopsRequest,
    refresh   : bool
):
    """
    Asserts that a station holding its newest month asks for every month its
    inventory lists under `refresh`, and where its `manifest.json` records
    a request on another datum, such as an earlier fetch on NAVD 88, rather
    than for the newest month alone.
    """
    saved_levels(
        answering,
        whole_month(2025, 4),
        portland,
        ("2025-04-30 23:54", 0.2, "v")
    )
    Store().prepare(portland.directory, recorded)
    answering(
        CoopsInventory,
        coops_inventory((VERIFIED, "2025-03-01 00:00", "2025-04-30 23:54"))
    )

    assert portland.months(refresh=refresh) == [
        whole_month(2025, 3),
        whole_month(2025, 4)
    ]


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


def test_a_series_refuses_a_span_ending_before_it_starts(bath: ErddapSeries):
    """
    Asserts that reading a series over a span whose last day falls before
    its first raises, naming the rule it breaks.
    """
    saved(bath, readings=erddap_readings([0.2], [0]))

    with raises(ValueError, match="a span ends on or after the day it starts"):
        bath.frame(Span(date(2025, 6, 2), date(2025, 6, 1)))


@mark.parametrize(
    "datum, elevation, empty",
    [
        (Datum.MLLW, "mllw_meters", "navd88_meters"),
        (Datum.NAVD, "navd88_meters", "mllw_meters")
    ]
)
def test_a_noaa_series_reads_its_heights_on_the_datum_the_catalog_names(
    answering : Answering,
    datum     : Datum,
    elevation : str,
    empty     : str,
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
        (1.5, 1.5 - {Datum.MLLW: 0.5, Datum.NAVD: 0.25}[datum], 0.004, True),
        (None, None, 0.004, False)
    ]
    assert loaded[empty].null_count() == 2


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


@mark.usefixtures("paced")
def test_a_noaa_station_reads_the_mean_sea_level_of_each_verified_month(
    answering: Answering
):
    """
    Asserts that the verified monthly means are asked for as the
    `monthly_mean` product on the station datum, from 1970-01-01 to now, and
    read as each month's mean sea level, with none read where the Data API
    holds no month.
    """
    session = answering(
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
    assert session.calls[0]["params"] | {"end_date": "now"} == {
        "application" : "tidemark",
        "begin_date"  : "19700101",
        "datum"       : "STND",
        "end_date"    : "now",
        "format"      : "csv",
        "product"     : "monthly_mean",
        "station"     : "8418150",
        "time_zone"   : "gmt",
        "units"       : "metric"
    }


@mark.parametrize(
    "held, stretches, recorded, means, portland, asked",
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
@mark.usefixtures("frozen")
def test_a_noaa_rerun_asks_for_the_months_noaa_added_verified_or_revised_since(
    answering : Answering,
    asked     : list[int],
    held      : dict[int, list[CoopsReading]],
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
    for month, readings in held.items():
        saved_levels(answering, whole_month(2025, month), portland, *readings)

    if recorded is not None:
        answering(CoopsLevels, coops_means(*recorded))
        portland.record()

    answering(CoopsInventory, coops_inventory(*stretches))
    answering(CoopsLevels, coops_means(*means))

    assert CoopsSeries.model_validate(portland.model_dump()).months() == [
        Range(
            end   = min(whole_month(2025, month).end, utc(2025, 6, 10, 13, 45)),
            start = utc(2025, month, 1)
        )
        for month in asked
    ]


@mark.parametrize(
    "rewritten",
    [
        lambda text: dumps(from_json(text), separators=(",", ":")),
        lambda text: f"{text}\n"
    ],
    ids = ["compact", "trailing newline"]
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

    saved_levels(answering, whole_month(2025, 4), portland, *VERIFIED_EDGES)

    assert portland.ranges.held == [whole_month(2025, 3), whole_month(2025, 4)]


@mark.usefixtures("frozen")
def test_an_erddap_gauge_whose_manifest_reads_as_its_request_keeps_its_ranges(
    answering : Answering,
    bath      : ErddapSeries
):
    """
    Asserts that a gauge whose `manifest.json` records its request in other
    text asks the ERDDAP for its tallies alone and keeps every range it
    holds.
    """
    saved(bath, readings=erddap_readings([0.2], [0]))
    manifest = Store.manifest(bath.directory)
    manifest.write_text(manifest.read_text().replace("\n", "") + "\n", encoding="utf-8")
    answering(ErddapRecord, *erddap_tally(erddap_readings([0.2], [0])))

    assert bath.fetch().startswith("Found nothing new for Hohonu_tide_Bath_ME")
    assert bath.ranges.held == [Range.whole(utc(2025, 6, 3))]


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
        Answered(content=b"<html>Bad Gateway</html>")
    )

    with raises(ArrowInvalid):
        bath.fetch()

    assert bath.ranges.held == []


def test_an_extent_counts_the_rows_of_a_file_recording_no_bounds(tmp_path: Path):
    """
    Asserts that a file whose footer records no smallest or largest time
    adds its rows to the extent but no instant.
    """
    erddap_readings([0.2], [0]).write_parquet(
        tmp_path / "unbounded.parquet",
        statistics = False
    )

    assert Extent.read(tmp_path / "unbounded.parquet") == Extent(
        first = None,
        last  = None,
        rows  = 1
    )


def test_consecutive_days_whose_tallies_changed_are_patched_as_one_run(
    answering : Answering,
    bath      : ErddapSeries
):
    """
    Asserts that two consecutive days before the newest one held whose
    tallies the ERDDAP now answers differently are asked for in one query
    and written into the file holding them, leaving the range after them,
    which covers none of those days, as it was.
    """
    saved(bath, readings=erddap_readings([0.2, 0.3], [0, 60 * 24]))
    saved(
        series   = bath,
        covered  = Range(end=utc(2025, 6, 4), start=utc(2025, 6, 3)),
        readings = erddap_readings([0.4], [60 * 48])
    )
    session = answering(
        ErddapRecord,
        *tallied(
            held  = erddap_readings([0.25, 0.35, 0.4], [0, 60 * 24, 60 * 48]),
            month = utc(2025, 6, 1)
        ),
        erddap_series([0.25, 0.35], [0, 60 * 24])
    )

    assert bath.fetch().startswith("Fetched 2 readings")
    assert len(session.calls) == 5
    assert "time<1748908800.0" in session.calls[4]["url"]
    assert bath.ranges.held == [
        Range.whole(utc(2025, 6, 3)),
        Range(end=utc(2025, 6, 4), start=utc(2025, 6, 3))
    ]
    assert bath.frame(
        Span(date(2025, 6, 1), date(2025, 6, 3))
    )["navd88_meters"].to_list() == [
        0.25, 0.35, 0.4
    ]


@mark.parametrize(
    "answer",
    [
        Answered(text="Error: The supported Datum values are: MHHW, MHW, MLLW"),
        Answered(status_code=400, text="Bad Request")
    ],
    ids = ["an error line", "a refusal"]
)
def test_a_noaa_month_answered_with_an_error_raises_and_saves_nothing(
    answer    : Answered,
    answering : Answering,
    portland  : CoopsSeries
):
    """
    Asserts that a month the Data API refuses, or answers with an error line
    other than the one saying it found no reading, raises an `HTTPError`
    naming what it answered and leaves no range behind.
    """
    answering(CoopsLevels, answer)

    with raises(HTTPError):
        portland.save([whole_month(2025, 6)])

    assert portland.ranges.held == []


@mark.parametrize(
    "covered, end",
    [
        param(
            Range(
                end   = datetime(2025, 4, 1, tzinfo=UTC),
                start = datetime(2025, 3, 1, tzinfo=UTC)
            ),
            "20250331 23:59",
            id = "a whole month"
        ),
        param(
            Range(
                end   = datetime(2025, 6, 10, 13, 45, 30, tzinfo=UTC),
                start = datetime(2025, 6, 1, tzinfo=UTC)
            ),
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


def utc(*parts: int) -> datetime:
    """
    Builds the UTC instant `parts` names, from the year down.
    """
    return datetime(*parts, tzinfo=UTC)


def whole_month(*parts: int) -> Range:
    """
    Covers the calendar month `parts` names by its year and its number, from
    its first instant up to the next month's.
    """
    start = utc(*parts, 1)

    return Range(end=(start + timedelta(days=31)).replace(day=1), start=start)
