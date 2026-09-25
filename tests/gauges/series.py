"""
Pins each gauge's water level series, covering the query a fetch sends the
NERACOOS ERDDAP, where the answer lands and when a rerun sends no query,
what an empty span and a refused query leave behind, and the frame the
fetched file and a provided file make together.
"""

from collections.abc import Callable
from common.services import erddap_info, erddap_readings, erddap_refusal, erddap_series
from datetime        import date
from json            import loads as from_json
from polars          import Expr, col
from pydantic        import ValidationError
from pytest          import fixture, mark, raises
from requests        import HTTPError

from tidemark.gauges.frames   import KEY, SeriesSchema
from tidemark.gauges.schemas  import ErddapRecord
from tidemark.gauges.series   import ErddapRequest, Series, load_series
from tidemark.pipeline.config import Span
from tidemark.storage.cache   import Store


@fixture
def bath(data: Store) -> Series:
    """
    Poses the series of the Hohonu gauge at Bath over the first two days of
    June 2025, with its files under the data root `data` owns.
    """
    return Series(
        span    = Span(date(2025, 6, 1), date(2025, 6, 2)),
        station = "Hohonu_tide_Bath_ME"
    )


def test_a_fetch_of_a_second_span_leaves_the_first_in_place(
    answering : Callable,
    data      : Store
):
    """
    Asserts that fetching a gauge over a second span writes a directory
    of its own and leaves the first span's series as it was, rather than
    emptying it for the new request.
    """
    june, july = (
        Series(
            span    = Span(date(2025, month, 1), date(2025, month, 2)),
            station = "Hohonu_tide_Bath_ME"
        )
        for month in (6, 7)
    )
    answering(
        ErddapRecord,
        erddap_info(),
        erddap_series([0.259], [0]),
        erddap_info(),
        erddap_series([0.204], [0])
    )
    june.fetch()
    july.fetch()

    assert june.frame["navd88_meters"].to_list() == [0.259]
    assert july.fetched.is_file()


def test_a_fetch_of_a_span_the_erddap_holds_nothing_for_caches_an_empty_series(
    answering : Callable,
    bath      : Series
):
    """
    Asserts that a query the ERDDAP answers with no matching results caches
    an empty series carrying the columns it asked for, so the series loads
    as a frame with no rows and a rerun sends no second query.
    """
    answering(
        ErddapRecord,
        erddap_info(flagged=True),
        erddap_refusal("Your query produced no matching results. (nRows = 0)"),
        erddap_info(flagged=True)
    )

    assert bath.fetch() == (
        "Fetched 0 readings of Hohonu_tide_Bath_ME over 2025-06-01--2025-06-02"
    )
    assert bath.frame.is_empty()
    assert bath.frame.columns == SeriesSchema.columns()
    assert bath.fetch() == (
        "Kept 0 readings of Hohonu_tide_Bath_ME over 2025-06-01--2025-06-02"
    )


def test_a_fetch_whose_request_changed_fetches_again(answering: Callable, bath: Series):
    """
    Asserts that a dataset publishing a flag column it did not publish
    before changes the request, which empties the directory and fetches the
    series again rather than keeping the answer to the old request.
    """
    answering(
        ErddapRecord,
        erddap_info(),
        erddap_series([0.259], [0]),
        erddap_info(flagged=True),
        erddap_series([0.259], [0], qartod_qc_rollup=[3])
    )
    bath.fetch()

    assert bath.fetch() == (
        "Fetched 1 reading of Hohonu_tide_Bath_ME over 2025-06-01--2025-06-02"
    )
    assert bath.frame["qartod_qc_rollup"].to_list() == [3]


def test_a_fetch_writes_what_the_erddap_answered_beside_its_request(
    answering : Callable,
    bath      : Series
):
    """
    Asserts that a fetch asks the ERDDAP for the time, the water surface
    elevation, and the flag column the dataset publishes, writes the bytes
    the server answered with, and records the request in `manifest.json`,
    leaving no temporary file behind.
    """
    answer  = erddap_series([0.259, 0.204], [0, 6], qartod_qc_rollup=[1, 1])
    session = answering(ErddapRecord, erddap_info(flagged=True), answer)

    assert bath.fetch() == (
        "Fetched 2 readings of Hohonu_tide_Bath_ME over 2025-06-01--2025-06-02"
    )
    assert bath.fetched.read_bytes() == answer.content
    assert from_json((bath.directory / "manifest.json").read_text())["variables"] == [
        "navd88_meters", "qartod_qc_rollup", "time"
    ]
    assert session.calls[1]["url"].startswith(
        "https://data.neracoos.org/erddap/tabledap/Hohonu_tide_Bath_ME.parquet?"
        "navd88_meters,qartod_qc_rollup,time&"
    )
    assert sorted(path.name for path in bath.directory.iterdir()) == [
        "manifest.json", "series.parquet"
    ]


def test_a_partial_file_an_interrupted_fetch_left_is_fetched_again(
    answering : Callable,
    bath      : Series
):
    """
    Asserts that a rerun finding only the temporary file an interrupted
    fetch left beside a matching `manifest.json` fetches the series again,
    since only the renamed file counts as a finished fetch.
    """
    answering(ErddapRecord, erddap_info(), erddap_series([0.259], [0]))
    Store().prepare(
        bath.directory,
        ErddapRequest(
            dataset   = bath.station,
            span      = bath.span,
            variables = ["navd88_meters", "time"]
        )
    )
    bath.fetched.with_suffix(".part").write_bytes(b"PAR1")

    assert bath.fetch() == (
        "Fetched 1 reading of Hohonu_tide_Bath_ME over 2025-06-01--2025-06-02"
    )
    assert bath.frame["navd88_meters"].to_list() == [0.259]


def test_a_provided_file_holding_nothing_in_the_span_leaves_the_erddap_readings(
    bath: Series
):
    """
    Asserts that a provided file whose readings all fall outside the span
    replaces nothing, so every reading the ERDDAP answered with stays.
    """
    erddap_readings([0.259, 0.204], [0, 6]).write_parquet(bath.fetched, mkdir=True)
    erddap_readings([9.0], [60 * 24 * 40]).write_parquet(bath.provided, mkdir=True)

    assert bath.frame["navd88_meters"].to_list() == [0.259, 0.204]


def test_a_provided_file_replaces_the_erddap_across_a_stretch_of_its_readings(
    bath: Series
):
    """
    Asserts that the readings a provided file carries replace the ERDDAP's
    from its first reading to its last, that the ERDDAP's readings on either
    side of that stay, and that a provided reading outside the span the
    series covers is left out, including one at the instant the span ends.
    """
    erddap_readings(
        [0.1, 0.2, 0.3, 0.4, 0.5, 0.6],
        [0, 6, 12, 18, 24, 30]
    ).write_parquet(
        bath.fetched,
        mkdir = True
    )
    erddap_readings(
        [9.1, 9.2, 9.3, 9.4],
        [12, 21, 60 * 24 * 2, 60 * 24 * 40]
    ).write_parquet(
        bath.provided,
        mkdir = True
    )

    assert bath.frame["navd88_meters"].to_list() == [0.1, 0.2, 9.1, 9.2, 0.5, 0.6]


@mark.parametrize(
    "time",
    [
        col("time").dt.replace_time_zone(None),
        col("time").dt.convert_time_zone("America/New_York")
    ],
    ids = ["naive", "zoned"]
)
def test_a_provided_file_reads_each_time_as_utc(bath: Series, time: Expr):
    """
    Asserts that a provided file whose times carry no zone, or carry a zone
    other than UTC, replaces the ERDDAP's reading at the same UTC instant.
    """
    erddap_readings([0.1, 0.2, 0.3], [0, 6, 12]).write_parquet(bath.fetched, mkdir=True)
    erddap_readings([9.2], [6]).with_columns(time).write_parquet(
        bath.provided,
        mkdir = True
    )

    assert bath.frame["navd88_meters"].to_list() == [0.1, 9.2, 0.3]


def test_a_provided_file_with_a_gap_leaves_the_erddap_readings_inside_it(bath: Series):
    """
    Asserts that a provided file whose readings sit more than an hour
    apart replaces the ERDDAP's readings across each stretch alone, so the
    ERDDAP's readings between the two stretches stay.
    """
    erddap_readings(
        [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7],
        [0, 6, 12, 120, 126, 240, 246]
    ).write_parquet(
        bath.fetched,
        mkdir = True
    )
    erddap_readings([9.1, 9.2, 9.3, 9.4], [6, 12, 240, 246]).write_parquet(
        bath.provided,
        mkdir = True
    )

    assert bath.frame["navd88_meters"].to_list() == [
        0.1, 9.1, 9.2, 0.4, 0.5, 9.3, 9.4
    ]


def test_a_provided_file_without_flags_leaves_its_span_unflagged(bath: Series):
    """
    Asserts that a provided file carrying elevations alone replaces the
    ERDDAP's readings over its span with empty flags, while the readings
    outside that span keep the flags the server set.
    """
    erddap_readings(
        [0.1, 0.2, 0.3],
        [0, 6, 12],
        qartod_qc_rollup = [1, 3, 1]
    ).write_parquet(
        bath.fetched,
        mkdir = True
    )
    erddap_readings([9.2], [6]).write_parquet(bath.provided, mkdir=True)

    assert bath.frame["qartod_qc_rollup"].to_list() == [1, None, 1]


def test_a_refusal_other_than_an_empty_span_raises_and_leaves_nothing_fetched(
    answering : Callable,
    bath      : Series
):
    """
    Asserts that a query the ERDDAP refuses for any reason but an empty span
    raises the refusal, and that no file a rerun would read as a finished
    fetch is left behind.
    """
    answering(
        ErddapRecord,
        erddap_info(),
        erddap_refusal("Currently unknown datasetID=Hohonu_tide_Bath_ME")
    )

    with raises(HTTPError):
        bath.fetch()

    assert not bath.fetched.exists()


def test_a_second_fetch_of_the_same_request_sends_no_query(
    answering : Callable,
    bath      : Series
):
    """
    Asserts that a rerun whose request matches the recorded one and finds
    the file in place reads only the dataset's information table, sending
    the ERDDAP no second query for the readings.
    """
    session = answering(
        ErddapRecord,
        erddap_info(),
        erddap_series([0.259], [0]),
        erddap_info()
    )
    bath.fetch()

    assert bath.fetch() == (
        "Kept 1 reading of Hohonu_tide_Bath_ME over 2025-06-01--2025-06-02"
    )
    assert len(session.calls) == 3


@mark.parametrize(
    "attribute, expected",
    [
        ("directory", "gauges/Hohonu_tide_Bath_ME/2025-06-01--2025-06-02"),
        ("fetched", "gauges/Hohonu_tide_Bath_ME/2025-06-01--2025-06-02/series.parquet"),
        ("provided", "provided/gauges/Hohonu_tide_Bath_ME.parquet")
    ]
)
def test_a_series_sits_under_data_by_station_and_span(
    attribute : str,
    bath      : Series,
    data      : Store,
    expected  : str
):
    """
    Asserts that each station and span keeps a directory of its own under
    `data/gauges/`, and that a file the stakeholder provides sits under
    `data/provided/gauges/` named for the station alone.
    """
    assert getattr(bath, attribute) == data.root / expected


def test_a_series_drops_a_reading_the_erddap_repeats_and_keeps_one_that_differs(
    bath: Series
):
    """
    Asserts that a reading the ERDDAP answers with twice, every column
    alike, reads once, whereas two readings at one instant that differ both
    stay, since choosing between them is a later stage's decision.
    """
    erddap_readings([0.259, 0.259, 0.204, 0.21], [0, 0, 6, 6]).write_parquet(
        bath.fetched,
        mkdir = True
    )

    assert bath.frame["navd88_meters"].to_list() == [0.259, 0.204, 0.21]


def test_a_series_nobody_fetched_names_the_command_that_fetches_it(bath: Series):
    """
    Asserts that reading a series no fetch has written raises, naming the
    command and the days that fetch it.
    """
    with raises(
        FileNotFoundError,
        match = (
            "tidemark fetch gauges Hohonu_tide_Bath_ME "
            "--start 2025-06-01 --end 2025-06-02"
        )
    ):
        bath.frame


def test_a_series_reads_one_row_per_reading_in_time_order(bath: Series):
    """
    Asserts that a series reads the readings in time order whatever order
    the file holds them in, each carrying the station it was read under and
    an empty flag where the dataset publishes none.
    """
    erddap_readings([0.204, 0.259], [6, 0]).write_parquet(bath.fetched, mkdir=True)

    assert bath.frame.select(KEY, "navd88_meters", "qartod_qc_rollup").rows() == [
        ("Hohonu_tide_Bath_ME", 0.259, None),
        ("Hohonu_tide_Bath_ME", 0.204, None)
    ]


@mark.parametrize("station", ["../Hohonu_tide_Bath_ME", "Hohonu/tide"])
def test_a_series_refuses_a_station_key_that_leaves_its_directory(station: str):
    """
    Asserts that a station key carrying a path separator is refused, since
    the key names the directory under `data/gauges/` the series is written
    into and read from.
    """
    with raises(ValidationError):
        Series(span=Span(date(2025, 6, 1), date(2025, 6, 2)), station=station)


def test_a_series_reads_the_fill_value_the_server_wrote_as_an_empty_elevation(
    bath: Series
):
    """
    Asserts that an elevation the ERDDAP wrote as its `NaN` fill value reads
    as empty, the form a polars aggregation skips, while the reading and its
    flags stay in the series.
    """
    erddap_readings(
        [0.259, float("nan")],
        [0, 6],
        qartod_qc_rollup = [1, 9]
    ).write_parquet(
        bath.fetched,
        mkdir = True
    )

    assert bath.frame.select("navd88_meters", "qartod_qc_rollup").rows() == [
        (0.259, 1),
        (None, 9)
    ]


def test_load_series_reads_the_series_a_fetch_wrote(bath: Series):
    """
    Asserts that `load_series` returns the frame the series reads for the
    station and the span it names.
    """
    erddap_readings([0.259], [0]).write_parquet(bath.fetched, mkdir=True)

    assert load_series(span=bath.span, station=bath.station).equals(bath.frame)


def test_the_request_asks_the_erddap_for_every_reading_inside_the_span():
    """
    Asserts that the query names the dataset's Parquet response, the columns
    in the order the request holds them, and the span as the instants from
    midnight UTC on its first day up to midnight UTC after its last, written
    as the seconds since 1970 the server reads.
    """
    request = ErddapRequest(
        dataset   = "Hohonu_tide_Bath_ME",
        span      = Span(date(2025, 6, 1), date(2025, 6, 2)),
        variables = ["navd88_meters", "time"]
    )

    assert request.url == (
        "https://data.neracoos.org/erddap/tabledap/Hohonu_tide_Bath_ME.parquet?"
        "navd88_meters,time&time>=1748736000.0&time<1748908800.0"
    )
