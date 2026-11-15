"""
Pins the ranges a gauge's directory keeps, covering the name a range writes
from the instants it covers, the instants it refuses, which range covers
another, the calendar months a NOAA fetch asks for up to now, how many
readings a file recording no bounds holds, and which ranges a directory
takes from another.
"""

from collections.abc import Mapping
from common.series   import saved, utc, whole_month
from common.services import erddap_readings
from datetime        import datetime, timedelta
from io              import BytesIO
from pathlib         import Path
from polars          import DataFrame, col, read_parquet
from polars.testing  import assert_frame_equal
from pydantic        import ValidationError
from pytest          import mark, param, raises
from typing          import Literal

from tidemark.sources.gauges.frames import Instant
from tidemark.sources.gauges.ranges import Extent, Range, Ranges, UsgsRanges
from tidemark.sources.gauges.series import ErddapRequest, ErddapSeries
from tidemark.sources.storage.store import Evidence, Replacement


def kept(covered: Range, ranges: UsgsRanges, readings: Mapping[datetime, datetime]):
    """
    Keeps, as the range `covered` among `ranges`, one reading at each
    instant `readings` names, each beside the instant USGS last modified it.
    """
    DataFrame(
        {"last_modified": [*readings.values()], "time": [*readings]},
        schema = {"last_modified": Instant, "time": Instant}
    ).write_parquet(ranges.unfinished(covered))
    ranges.keep(covered)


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


@mark.parametrize(
    "end",
    [param((2025, 6, 1), id="at"), param((2025, 5, 31), id="before")]
)
def test_a_range_refuses_an_end_at_or_before_its_start(end: tuple[int, ...]):
    """
    Asserts that a range ending at or before the instant it starts is
    refused, since it covers no instant.
    """
    with raises(ValidationError, match="a range ends after the instant it starts"):
        Range(end=utc(*end), start=utc(2025, 6, 1))


@mark.parametrize(
    "start, end, covered",
    [
        param((2025, 6, 1), (2025, 6, 3), True, id="itself"),
        param((2025, 6, 1, 6), (2025, 6, 2), True, id="inside"),
        param((2025, 5, 31), (2025, 6, 3), False, id="earlier"),
        param((2025, 6, 2), (2025, 6, 4), False, id="later")
    ]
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


def test_a_range_replaced_once_revised_records_its_span_and_its_evidence():
    """
    Asserts that a range a fetch replaced records the two instants its file
    name joins, without the suffix, beside the instant of the fetch and the
    evidence of the revision, naming no file it removed.
    """
    covered = Range(end=utc(2025, 6, 3), start=utc(2025, 6, 2))

    assert covered.revised(Evidence.TALLY, utc(2025, 6, 10)) == Replacement(
        evidence = Evidence.TALLY,
        fetched  = utc(2025, 6, 10),
        revised  = "20250602T000000Z--20250603T000000Z"
    )


@mark.parametrize(
    "start, end, expected",
    [
        param(
            utc(2025, 1, 1),
            utc(2025, 1, 4),
            [
                Range(end=utc(2025, 1, 3), start=utc(2025, 1, 1)),
                Range(end=utc(2025, 1, 4), start=utc(2025, 1, 3))
            ],
            id = "a shorter last range"
        ),
        param(
            utc(2025, 1, 1),
            utc(2025, 1, 3),
            [Range(end=utc(2025, 1, 3), start=utc(2025, 1, 1))],
            id = "one whole range"
        ),
        param(utc(2025, 1, 3), utc(2025, 1, 3), [], id="no instant"),
        param(utc(2025, 1, 4), utc(2025, 1, 3), [], id="a reversed span")
    ]
)
def test_a_span_splits_into_ranges_none_longer_than_the_longest(
    end      : datetime,
    expected : list[Range],
    start    : datetime
):
    """
    Asserts that the instants from a start up to an end split into
    consecutive ranges none longer than the longest given, the last one
    ending at the end, and into none where the end falls at or before the
    start.
    """
    assert Range.spanning(end=end, longest=timedelta(days=2), start=start) == expected


def test_a_range_writes_its_instants_as_the_interval_a_usgs_query_reads():
    """
    Asserts that a range writes its two instants in RFC 3339, to the second
    in UTC, joined by the slash the USGS Water Data API reads an interval
    by.
    """
    covered = Range(end=utc(2010, 10, 5, 5), start=utc(2007, 10, 1, 5))

    assert covered.interval == "2007-10-01T05:00:00+00:00/2010-10-05T05:00:00+00:00"


@mark.parametrize(
    "compression, rewritten",
    [param("snappy", True, id="snappy"), param("zstd", False, id="zstd")]
)
def test_an_erddap_range_held_compressed_otherwise_is_written_again_with_zstd(
    bath        : ErddapSeries,
    compression : Literal["snappy", "zstd"],
    rewritten   : bool
):
    """
    Asserts that compressing an ERDDAP gauge's ranges writes a range held
    compressed with any codec but zstd again with zstd alone, holding the
    same readings, and leaves a range already compressed with zstd as it
    stands.
    """
    readings = erddap_readings([0.2, -0.0], [0, 6])
    held     = BytesIO()
    saved(bath, readings=readings)
    readings.write_parquet(held, compression=compression)
    path = bath.directory / Range.whole(utc(2025, 6, 3)).name
    path.write_bytes(held.getvalue())

    bath.ranges.compress(ErddapRequest.recorded(bath.directory))

    assert (bath.ranges.codecs(path), path.read_bytes() != held.getvalue()) == (
        {"ZSTD"},
        rewritten
    )
    assert_frame_equal(read_parquet(path), readings)


def test_a_usgs_gauge_keeps_a_range_a_later_one_covers(tmp_path: Path):
    """
    Asserts that a USGS gauge's directory keeps a range that a range fetched
    after it covers entirely, since the later one holds only the readings
    USGS modified since, and reads the newest modification either holds, and
    none before it holds a range.
    """
    ranges = UsgsRanges(directory=tmp_path)

    assert ranges.newest(col("last_modified")) is None

    for covered, modified in [
        (Range(end=utc(2025, 6, 2), start=utc(2025, 6, 1)), utc(2025, 6, 2)),
        (Range(end=utc(2025, 6, 3), start=utc(2025, 6, 1)), utc(2025, 6, 3))
    ]:
        kept(covered, ranges, {utc(2025, 6, 1, 12): modified})

    assert len(ranges.held) == 2
    assert ranges.newest(col("last_modified")) == utc(2025, 6, 3)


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


@mark.parametrize(
    "first, last, held, new",
    [
        param(None, None, None, 0, id="no reading"),
        param(utc(2025, 6, 1), utc(2025, 6, 3), None, 1, id="none held"),
        param(utc(2025, 6, 1), utc(2025, 6, 3), utc(2025, 6, 2), 1, id="past"),
        param(utc(2025, 6, 1), utc(2025, 6, 3), utc(2025, 6, 3), 0, id="at")
    ]
)
def test_an_extent_counts_as_new_where_it_holds_a_reading_past_the_newest_held(
    first : datetime | None,
    held  : datetime | None,
    last  : datetime | None,
    new   : int
):
    """
    Asserts that files count as one range new to a gauge where they hold
    a reading past the newest the gauge held, or any reading where it held
    none, and as none where they hold no reading or none past it.
    """
    assert Extent(first=first, last=last, rows=int(last is not None)).past(held) == new


@mark.parametrize(
    "since, runs",
    [
        param(
            utc(2025, 6, 2),
            [
                Range(end=utc(2025, 6, 3), start=utc(2025, 6, 1)),
                Range(end=utc(2025, 6, 6), start=utc(2025, 6, 5))
            ],
            id = "two runs"
        ),
        param(utc(2025, 6, 9), [], id = "none modified since"),
        param(utc(2025, 6, 8), [], id = "none modified after")
    ]
)
def test_a_usgs_gauge_finds_each_run_of_days_holding_a_reading_modified_since(
    runs     : list[Range],
    since    : datetime,
    tmp_path : Path
):
    """
    Asserts that a USGS gauge finds, among the ranges it is given, each run
    of consecutive days holding a reading USGS modified after an instant,
    and none where USGS modified none since, or where it is given no range.
    """
    ranges  = UsgsRanges(directory=tmp_path)
    covered = Range(end=utc(2025, 6, 7), start=utc(2025, 6, 1))
    kept(
        covered  = covered,
        ranges   = ranges,
        readings = {
            utc(2025, 6, 1, 6) : utc(2025, 6, 8),
            utc(2025, 6, 2, 6) : utc(2025, 6, 8),
            utc(2025, 6, 3, 6) : utc(2025, 6, 1),
            utc(2025, 6, 5, 6) : utc(2025, 6, 8)
        }
    )

    assert (ranges.changed([covered], since), ranges.changed([], since)) == (runs, [])


def test_taking_ranges_moves_each_one_no_held_range_covers_and_drops_what_it_covers(
    tmp_path: Path
):
    """
    Asserts that taking another directory's ranges moves in each one no
    range held covers, as a month the station lacks or a whole month beside
    the part of it held, leaves where it sat each one a held range covers,
    and then removes each held range a range moved in covers.
    """
    mine, theirs = Ranges(directory=tmp_path / "mine"), Ranges(
        directory = tmp_path / "theirs"
    )
    partial = Range(end=utc(2025, 6, 10), start=utc(2025, 6, 1))

    for ranges, held in (
        (mine, [whole_month(2025, 4), partial]),
        (theirs, [whole_month(2025, 4), whole_month(2025, 5), whole_month(2025, 6)])
    ):
        ranges.directory.mkdir()
        for covered in held:
            (ranges.directory / covered.name).touch()

    assert mine.take(theirs) == 2
    assert (mine.held, theirs.held) == (
        [whole_month(2025, 4), whole_month(2025, 5), whole_month(2025, 6)],
        [whole_month(2025, 4)]
    )
