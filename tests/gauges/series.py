"""
Pins each gauge's water level series, covering the ranges a fetch asks the
NERACOOS ERDDAP for from what the gauge holds, where each answer lands and
which ranges it replaces, what an empty range and a refused query leave
behind, and the frame the saved ranges and a provided file make together.
"""

from collections.abc import Callable
from common.services import erddap_info, erddap_nothing, erddap_readings, erddap_refusal, erddap_series
from datetime        import UTC, date, datetime, tzinfo
from json            import loads as from_json
from pathlib         import Path
from polars          import DataFrame, Expr, col
from pydantic        import ValidationError
from pytest          import MonkeyPatch, fixture, mark, raises
from requests        import HTTPError

from tidemark.gauges.frames   import KEY, SeriesSchema
from tidemark.gauges.schemas  import ErddapRecord
from tidemark.gauges.series   import ErddapRequest, Range, Series, load_series
from tidemark.pipeline.config import Span
from tidemark.storage.cache   import Store


@fixture
def bath(data: Store) -> Series:
    """
    Poses the series of the Hohonu gauge at Bath, with its files under the
    data root `data` owns.
    """
    return Series(station="Hohonu_tide_Bath_ME")


@fixture
def frozen(monkeypatch: MonkeyPatch) -> datetime:
    """
    Pins the instant every fetch runs at to 13:45 UTC on 2025-08-01, after
    every range a case saves, so two fetches land in the same second.
    """
    instant = datetime(2025, 8, 1, 13, 45, tzinfo=UTC)

    class Frozen(datetime):
        """
        A `datetime` whose `now` returns the pinned instant.
        """

        @classmethod
        def now(cls, tz: tzinfo | None = None) -> datetime:
            """
            Gives the pinned instant, whatever zone is asked for.
            """
            return instant

    monkeypatch.setattr("tidemark.gauges.series.datetime", Frozen)

    return instant


@fixture
def june() -> Span:
    """
    Poses the first two days of June 2025, which every reading
    `erddap_readings` builds from a few minutes falls inside.
    """
    return Span(date(2025, 6, 1), date(2025, 6, 2))


def saved(
    series   : Series,
    *,
    covered  : Range = Range.whole(datetime(2025, 6, 3, tzinfo=UTC)),
    readings : DataFrame
):
    """
    Saves `readings` as the answer to `covered`, beside the `manifest.json`
    a fetch of the unflagged dataset `erddap_info` builds would record.
    """
    Store().prepare(
        series.directory,
        ErddapRequest(dataset=series.station, variables=["navd88_meters", "time"])
    )
    readings.write_parquet(series.directory / covered.name)


def test_a_fetch_asks_for_an_earlier_range_only_where_the_start_reaches_before_it(
    answering : Callable,
    bath      : Series,
    frozen    : datetime
):
    """
    Asserts that a fetch of a gauge whose ranges begin on 2025-06-01 asks
    for the days from an earlier `start` up to that instant, beside its
    newest range, and that a rerun from the same `start` asks for no earlier
    range again.
    """
    saved(
        series   = bath,
        covered  = Range(end=utc(2025, 6, 3), start=utc(2025, 6, 1)),
        readings = erddap_readings([0.2], [0])
    )
    session = answering(
        ErddapRecord,
        erddap_info(),
        erddap_nothing(),
        erddap_series([0.2], [0]),
        erddap_info(),
        erddap_series([0.2], [0])
    )
    bath.fetch(start=date(2025, 5, 1))
    bath.fetch(start=date(2025, 5, 1))

    assert session.calls[1]["url"].endswith("&time<1748736000.0&time>=1746057600.0")
    assert all(
        call["url"].endswith("&time>=1748736000.0") for call in session.calls[2::2]
    )
    assert bath.ranges == [
        Range(end=utc(2025, 6, 1), start=utc(2025, 5, 1)),
        Range(end=frozen, start=utc(2025, 6, 1))
    ]


def test_a_fetch_begins_a_new_range_three_hours_before_the_newest_reading_after_30_days(
    answering : Callable,
    bath      : Series,
    frozen    : datetime
):
    """
    Asserts that a fetch of a gauge whose newest range holds readings 30
    days past its first instant keeps that range as it stands and asks for a
    new one from three hours before the newest reading the gauge holds.
    """
    older = Range(end=utc(2025, 7, 12), start=utc(2025, 6, 1))
    saved(bath, covered=older, readings=erddap_readings([0.2, 0.3], [0, 60 * 24 * 30]))
    session = answering(ErddapRecord, erddap_info(), erddap_series([0.3, 0.4], [0, 6]))
    bath.fetch()

    assert session.calls[1]["url"].endswith("&time>=1751317200.0")
    assert bath.ranges == [older, Range(end=frozen, start=utc(2025, 6, 30, 21))]


def test_a_fetch_from_a_start_day_asks_from_the_start_of_that_day(
    answering : Callable,
    bath      : Series,
    frozen    : datetime
):
    """
    Asserts that a fetch from a start day, of a gauge holding no range, asks
    for every reading from midnight UTC on that day to now.
    """
    session = answering(ErddapRecord, erddap_info(), erddap_series([0.2], [0]))
    bath.fetch(start=date(2025, 6, 1))

    assert session.calls[1]["url"].endswith("&time>=1748736000.0")
    assert bath.ranges == [Range(end=frozen, start=utc(2025, 6, 1))]


def test_a_fetch_names_how_many_readings_it_fetched_and_the_days_the_gauge_holds(
    answering : Callable,
    bath      : Series
):
    """
    Asserts that the line a fetch returns counts the readings it fetched in
    the singular or the plural, beside the days of the first and the newest
    reading the gauge holds.
    """
    answering(
        ErddapRecord,
        erddap_info(),
        erddap_series([0.2, 0.3], [0, 60 * 24]),
        erddap_info(),
        erddap_series([0.3], [60 * 24])
    )

    assert bath.fetch() == (
        "Fetched 2 readings of Hohonu_tide_Bath_ME, holding readings from "
        "2025-06-01 to 2025-06-02"
    )
    assert bath.fetch() == (
        "Fetched 1 reading of Hohonu_tide_Bath_ME, holding readings from "
        "2025-06-01 to 2025-06-02"
    )


def test_a_fetch_of_a_dataset_publishing_other_columns_fetches_the_whole_record_again(
    answering : Callable,
    bath      : Series,
    frozen    : datetime
):
    """
    Asserts that a dataset publishing a flag column it did not publish
    before changes the request `manifest.json` records, which empties the
    directory and fetches the whole record again rather than keeping ranges
    that carry other columns than the newest.
    """
    saved(
        series   = bath,
        covered  = Range(end=utc(2025, 6, 3), start=utc(2025, 6, 1)),
        readings = erddap_readings([0.2], [0])
    )
    session = answering(
        ErddapRecord,
        erddap_info(flagged=True),
        erddap_series([0.2], [0], qartod_qc_rollup=[3])
    )
    bath.fetch()

    assert session.calls[1]["url"].endswith("&time>=0.0")
    assert bath.ranges == [Range.whole(frozen)]


def test_a_fetch_of_a_gauge_holding_nothing_asks_for_its_whole_record(
    answering : Callable,
    bath      : Series,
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

    assert bath.ranges == [covered]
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


def test_a_fetch_of_a_gauge_whose_ranges_hold_no_reading_asks_for_its_newest_again(
    answering : Callable,
    bath      : Series,
    frozen    : datetime
):
    """
    Asserts that a fetch of a gauge whose only range holds no reading, as an
    empty answer leaves it, asks for that range again from its first instant
    and replaces it.
    """
    saved(
        series   = bath,
        covered  = Range(end=utc(2025, 6, 3), start=utc(2025, 6, 1)),
        readings = SeriesSchema.empty().select("navd88_meters", "time")
    )
    answering(ErddapRecord, erddap_info(), erddap_series([0.2], [0]))
    bath.fetch()

    assert bath.ranges == [Range(end=frozen, start=utc(2025, 6, 1))]


def test_a_fetch_replaces_a_newest_range_holding_less_than_30_days(
    answering : Callable,
    bath      : Series,
    frozen    : datetime
):
    """
    Asserts that a fetch of a gauge whose newest range holds readings less
    than 30 days past its first instant asks for that range again from the
    same instant to now, and replaces its file with the answer.
    """
    older = Range(end=utc(2025, 6, 3), start=utc(2025, 6, 1))
    saved(bath, covered=older, readings=erddap_readings([0.2], [60 * 24 * 29]))
    session = answering(ErddapRecord, erddap_info(), erddap_series([0.2, 0.3], [0, 6]))
    bath.fetch()

    assert session.calls[1]["url"].endswith("&time>=1748736000.0")
    assert bath.ranges == [Range(end=frozen, start=older.start)]


def test_a_fetch_that_stopped_after_its_manifest_counts_as_holding_nothing(
    answering : Callable,
    bath      : Series,
    june      : Span
):
    """
    Asserts that a fetch of a gauge whose directory holds only its
    `manifest.json` and the temporary file an interrupted fetch left asks
    for the whole record, since only a renamed file counts as a range the
    gauge holds.
    """
    saved(bath, readings=erddap_readings([0.2], [0]))
    interrupted = bath.directory / bath.ranges[0].name
    interrupted.rename(interrupted.with_name(f"{interrupted.name}.part"))
    session = answering(ErddapRecord, erddap_info(), erddap_series([0.259], [0]))
    bath.fetch()

    assert session.calls[1]["url"].endswith("&time>=0.0")
    assert not any(bath.directory.glob("*.part"))
    assert bath.frame(june)["navd88_meters"].to_list() == [0.259]


def test_a_provided_file_holding_nothing_in_the_span_leaves_the_erddap_readings(
    bath : Series,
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
    erddap_readings([9.0], [60 * 24 * 40]).write_parquet(bath.provided, mkdir=True)

    assert bath.frame(june)["navd88_meters"].to_list() == [0.259, 0.204]


def test_a_provided_file_replaces_the_erddap_across_a_stretch_of_its_readings(
    bath : Series,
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
        bath.provided,
        mkdir = True
    )

    assert bath.frame(june)["navd88_meters"].to_list() == [0.1, 0.2, 9.1, 9.2, 0.5, 0.6]


def test_a_provided_file_replaces_the_erddap_across_two_ranges_it_spans(
    bath : Series,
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
    erddap_readings([9.2, 9.5], [6, 24]).write_parquet(bath.provided, mkdir=True)

    assert bath.frame(june)["navd88_meters"].to_list() == [0.1, 9.2, 9.5, 0.6]


def test_a_provided_file_with_a_gap_leaves_the_erddap_readings_inside_it(
    bath : Series,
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
        bath.provided,
        mkdir = True
    )

    assert bath.frame(june)["navd88_meters"].to_list() == [
        0.1, 9.1, 9.2, 0.4, 0.5, 9.3, 9.4
    ]


def test_a_provided_file_without_flags_leaves_its_span_unflagged(
    bath : Series,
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
    erddap_readings([9.2], [6]).write_parquet(bath.provided, mkdir=True)

    assert bath.frame(june)["qartod_qc_rollup"].to_list() == [1, None, 1]


@mark.parametrize(
    "time",
    [
        col("time").dt.replace_time_zone(None),
        col("time").dt.convert_time_zone("America/New_York")
    ],
    ids = ["naive", "zoned"]
)
def test_a_provided_file_reads_each_time_as_utc(bath: Series, june: Span, time: Expr):
    """
    Asserts that a provided file whose times carry no zone, or carry a zone
    other than UTC, replaces the ERDDAP's reading at the same UTC instant.
    """
    saved(
        series   = bath,
        readings = erddap_readings([0.1, 0.2, 0.3], [0, 6, 12])
    )
    erddap_readings([9.2], [6]).with_columns(time).write_parquet(
        bath.provided,
        mkdir = True
    )

    assert bath.frame(june)["navd88_meters"].to_list() == [0.1, 9.2, 0.3]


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
    answering : Callable,
    bath      : Series,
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


@mark.parametrize(
    "start, end, superseded",
    [
        ((2025, 6, 1), (2025, 6, 3), False),
        ((2025, 6, 1, 6), (2025, 6, 2), True),
        ((2025, 5, 31), (2025, 6, 3), False),
        ((2025, 6, 2), (2025, 6, 4), False)
    ],
    ids = ["itself", "inside", "earlier", "later"]
)
def test_a_range_is_superseded_only_by_another_covering_every_instant_it_covers(
    end        : tuple[int, ...],
    start      : tuple[int, ...],
    superseded : bool
):
    """
    Asserts that a range is superseded by one covering 2025-06-01 up to
    2025-06-03 only where it starts no earlier and ends no later, and never
    where it is that same range.
    """
    assert Range(end=utc(*end), start=utc(*start)).superseded(
        [Range(end=utc(2025, 6, 3), start=utc(2025, 6, 1))]
    ) is superseded


def test_a_refresh_fetches_the_whole_record_and_removes_every_range_it_held(
    answering : Callable,
    bath      : Series,
    frozen    : datetime
):
    """
    Asserts that a refresh asks for the whole record whatever the gauge
    holds, and removes each range it held once the answer is saved.
    """
    saved(
        series   = bath,
        covered  = Range(end=utc(2025, 6, 3), start=utc(2025, 6, 1)),
        readings = erddap_readings([0.2], [0])
    )
    session = answering(ErddapRecord, erddap_info(), erddap_series([0.259], [0]))
    bath.fetch(refresh=True)

    assert session.calls[1]["url"].endswith("&time>=0.0")
    assert bath.ranges == [Range.whole(frozen)]


@mark.parametrize(
    "attribute, expected",
    [
        ("directory", "gauges/Hohonu_tide_Bath_ME"),
        ("provided", "provided/gauges/Hohonu_tide_Bath_ME.parquet")
    ]
)
def test_a_series_sits_under_data_by_station(
    attribute : str,
    bath      : Series,
    data      : Store,
    expected  : str
):
    """
    Asserts that each gauge keeps one directory under `data/gauges/`, and
    that a file the stakeholder provides sits under `data/provided/gauges/`
    named for the station alone.
    """
    assert getattr(bath, attribute) == data.root / expected


def test_a_refusal_other_than_an_empty_range_raises_and_leaves_no_range(
    answering : Callable,
    bath      : Series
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

    assert bath.ranges == []


def test_a_second_fetch_in_the_same_second_keeps_the_newest_range_it_saved(
    answering : Callable,
    bath      : Series,
    frozen    : datetime
):
    """
    Asserts that a fetch landing in the same second as the one before it,
    and so saving its newest range under the name that range already takes,
    keeps the file rather than removing it as a range the fetch replaced.
    """
    saved(
        series   = bath,
        covered  = Range(end=frozen, start=utc(2025, 6, 1)),
        readings = erddap_readings([0.2], [0])
    )
    answering(ErddapRecord, erddap_info(), erddap_series([0.2], [0]))
    bath.fetch()

    assert bath.ranges == [Range(end=frozen, start=utc(2025, 6, 1))]


def test_a_series_drops_a_reading_the_erddap_repeats_and_keeps_one_that_differs(
    bath : Series,
    june : Span
):
    """
    Asserts that a reading the ERDDAP answers with twice, every column
    alike, reads once, whereas two readings of one range at one instant
    that differ both stay, since choosing between them is a later stage's
    decision.
    """
    saved(
        series   = bath,
        readings = erddap_readings([0.259, 0.259, 0.204, 0.21], [0, 0, 6, 6])
    )

    assert bath.frame(june)["navd88_meters"].to_list() == [0.259, 0.204, 0.21]


def test_a_series_keeps_the_later_fetch_wherever_two_ranges_hold_one_instant(
    bath : Series,
    june : Span
):
    """
    Asserts that where a whole record a refresh fetched again and an older
    range it had yet to remove both hold readings at one instant, the whole
    record's readings are kept, since it ends later and so was fetched
    later, while every instant only one of them holds stays.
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

    assert bath.frame(june)["navd88_meters"].to_list() == [0.1, 0.25, 0.3]


def test_a_series_nobody_fetched_names_the_command_that_fetches_it(
    bath : Series,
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


@mark.parametrize("station", ["../Hohonu_tide_Bath_ME", "Hohonu/tide"])
def test_a_series_refuses_a_station_key_that_leaves_its_directory(station: str):
    """
    Asserts that a station key carrying a path separator is refused, since
    the key names the directory under `data/gauges/` the series is written
    into and read from.
    """
    with raises(ValidationError):
        Series(station=station)


def test_a_series_reads_a_span_no_range_reaches_as_no_reading(bath: Series):
    """
    Asserts that a span after every range the gauge holds reads as a frame
    with no rows, carrying every column the schema declares.
    """
    saved(bath, readings=erddap_readings([0.2], [0]))
    later = bath.frame(Span(date(2025, 7, 1), date(2025, 7, 2)))

    assert later.is_empty()
    assert later.columns == SeriesSchema.columns()


def test_a_series_reads_no_range_outside_the_span(bath: Series, june: Span):
    """
    Asserts that a range ending before the span starts is never read, so a
    span leaves the rest of a long record on disk.
    """
    saved(
        series   = bath,
        covered  = Range.whole(utc(2025, 5, 1)),
        readings = erddap_readings([0.1], [0])
    )
    (bath.directory / Range.whole(utc(2025, 5, 1)).name).write_bytes(b"not parquet")
    saved(
        series   = bath,
        covered  = Range(end=utc(2025, 6, 3), start=utc(2025, 5, 1)),
        readings = erddap_readings([0.2], [6])
    )

    assert bath.frame(june)["navd88_meters"].to_list() == [0.2]


def test_a_series_reads_one_row_per_reading_in_time_order(bath: Series, june: Span):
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


def test_a_series_reads_only_the_readings_inside_the_span(bath: Series, june: Span):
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
    bath : Series,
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


def test_a_series_refuses_a_span_ending_before_it_starts(bath: Series):
    """
    Asserts that reading a series over a span whose last day falls before
    its first raises, naming the rule it breaks.
    """
    saved(bath, readings=erddap_readings([0.2], [0]))

    with raises(ValueError, match="a span ends on or after the day it starts"):
        bath.frame(Span(date(2025, 6, 2), date(2025, 6, 1)))


def test_load_series_reads_the_series_a_fetch_saved(bath: Series, june: Span):
    """
    Asserts that `load_series` returns the frame the series reads for the
    station and the span it names.
    """
    saved(
        series   = bath,
        readings = erddap_readings([0.259], [0])
    )

    assert load_series(span=june, station=bath.station).equals(bath.frame(june))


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

