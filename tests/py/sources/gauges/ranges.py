"""
Pins the ranges a gauge's directory keeps, covering the name a range writes
from the instants it covers, the instants it refuses, which range covers
another, the calendar months a NOAA fetch asks for up to now, how many
readings a file recording no bounds holds, which ranges a directory takes
from another, and the one series file a directory's ranges are written into,
meaning what its footer records, how its columns are encoded, and that it
reads, bit for bit, as the ranges it was written from.
"""

from collections.abc import Mapping, Sequence
from common.series   import damaged, tampered, utc, whole_month
from common.services import Answering, erddap_readings, erddap_series
from datetime        import datetime, timedelta
from io              import BytesIO
from itertools       import count
from pathlib         import Path
from polars          import Boolean, DataFrame, Datetime, Expr, Float32, Float64, Int32, List, Series, String, col
from polars          import datetime_range, lit, read_parquet, scan_parquet
from polars.testing  import assert_frame_equal
from pyarrow         import Table, array
from pyarrow.parquet import read_metadata, write_table
from pydantic        import ValidationError
from pydantic_core   import to_json
from pytest          import MonkeyPatch, mark, param, raises
from shutil          import copy
from struct          import pack, unpack
from typing          import Literal

from tidemark.sources.gauges.frames  import Instant
from tidemark.sources.gauges.ranges  import AirRanges, CoopsRanges, ErddapRanges, Extent, Range, Ranges, UsgsRanges
from tidemark.sources.gauges.ranges  import written
from tidemark.sources.gauges.schemas import ErddapRecord
from tidemark.sources.gauges.series  import ErddapRequest
from tidemark.sources.storage.store  import Evidence, Replacement

JUNE_1 = Range(end=utc(2025, 6, 2), start=utc(2025, 6, 1))
"""
The first day of June 2025, which the first three readings of `VARIED`
fall on.
"""

JUNE_2_ON = Range(end=utc(2025, 6, 4), start=utc(2025, 6, 1, 12))
"""
A range fetched after `JUNE_1`, reaching back into its second half, which
the last three readings of `VARIED` fall inside.
"""

VARIED = DataFrame(
    {
        "gage_feet"        : [
            -0.0,
            unpack("<d", pack("<Q", 0x7FF8000000000001))[0],
            5e-324, None
        ],
        "navd88_meters"    : [0.1 + 0.2, float("nan"), 1.7976931348623157e308, -1.25],
        "qartod_qc_rollup" : [1, None, 4, 9],
        "time"             : [
            utc(2025, 6, 1, 0, 0, 0, 1),
            utc(2025, 6, 1, 18),
            utc(2025, 6, 1, 18),
            utc(2025, 6, 3, 23, 59, 59, 999_999)
        ],
        "usgs_qualifiers"  : [["ICE", "e"], None, [], ["ICE"]],
        "verified"         : [True, None, False, True]
    },
    schema = {
        "gage_feet"        : Float64,
        "navd88_meters"    : Float64,
        "qartod_qc_rollup" : Int32,
        "time"             : Instant,
        "usgs_qualifiers"  : List(String),
        "verified"         : Boolean
    }
)
"""
Four readings, two at the same instant and two a microsecond from a whole
second. The values include negative zero, a NaN carrying a payload, the
smallest positive and largest finite 64-bit floats, the rounded sum
`0.1 + 0.2`, and nulls in the height, flag, and qualifier columns.
"""


def bits(readings: DataFrame) -> DataFrame:
    """
    Reads every 64-bit float of `readings` as the 8 bytes holding it,
    written in hexadecimal, which tell a negative zero from zero and one NaN
    from another, beside every other column as it stands.
    """
    return readings.with_columns(
        col(Float64).map_elements(
            lambda value: pack("<d", value).hex(),
            return_dtype = String
        )
    )


def encoded(readings: DataFrame, *, statistics: bool = True) -> bytes:
    """
    Writes `readings` as the bytes of a Parquet file, its footer recording
    the smallest and the largest value of each column where `statistics`
    says so.
    """
    buffer = BytesIO()
    readings.write_parquet(buffer, statistics=statistics)

    return buffer.getvalue()


def twice_timed(readings: DataFrame) -> bytes:
    """
    Writes `readings` as the bytes of a Parquet file whose schema names its
    `time` column twice, each holding the same instants.
    """
    table  = readings.to_arrow()
    buffer = BytesIO()
    write_table(
        Table.from_arrays(
            [*table.columns, table.column("time")],
            names = [*table.column_names, "time"]
        ),
        buffer
    )

    return buffer.getvalue()


def held_as(
    ranges     : Ranges,
    readings   : Mapping[Range, DataFrame],
    **recorded : object
):
    """
    Keeps each frame of `readings` as the answer to its range among
    `ranges`, in the order given, each in a file of its own whose footer
    records `recorded`.
    """
    ranges.directory.mkdir(exist_ok=True, parents=True)

    for covered, answer in readings.items():
        written(ranges.unfinished(covered), answer, **recorded)
        ranges.keep(covered)


def kept(covered: Range, ranges: UsgsRanges, readings: Mapping[datetime, datetime]):
    """
    Keeps, as the range `covered` among `ranges`, one reading at each
    instant `readings` names, each beside the instant USGS last modified it.
    """
    DataFrame(
        {
            "gage_feet"     : [0.0] * len(readings),
            "last_modified" : [*readings.values()],
            "navd88_meters" : [0.0] * len(readings),
            "time"          : [*readings]
        },
        schema = {
            "gage_feet"     : Float64,
            "last_modified" : Instant,
            "navd88_meters" : Float64,
            "time"          : Instant
        }
    ).write_parquet(ranges.unfinished(covered))
    ranges.keep(covered)


def levels(minutes: Sequence[int], *, raised: float = 0.0) -> DataFrame:
    """
    Builds one reading each of `minutes` after midnight UTC on the first of
    June 2025, its elevation the minute in millimeters plus `raised`, so two
    answers to one instant differ wherever `raised` does.
    """
    return DataFrame(
        {
            "navd88_meters": [each / 1000 + raised for each in minutes],
            "time": [utc(2025, 6, 1) + timedelta(minutes=each) for each in minutes]
        },
        schema = {"navd88_meters": Float64, "time": Instant}
    )


def minutes(since: int, until: int) -> Range:
    """
    Covers the minutes from `since` up to `until` after midnight UTC on the
    first of June 2025.
    """
    midnight = utc(2025, 6, 1)

    return Range(
        end   = midnight + timedelta(minutes=until),
        start = midnight + timedelta(minutes=since)
    )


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


def noons(modified: Mapping[int, int]) -> dict[datetime, datetime]:
    """
    Places one reading at noon UTC on each day of June 2025 that `modified`
    names, beside the first instant of the day of June that USGS last
    modified it on.
    """
    return {utc(2025, 6, day, 12): utc(2025, 6, last) for day, last in modified.items()}


def ordered(ranges: Ranges, wanted: Range | None = None) -> DataFrame:
    """
    Reads what `ranges` hold, inside `wanted` where it is given, in time
    order, two readings at one instant in the order they came, each float as
    `bits` writes it.
    """
    return bits(
        readings = (
            ranges.scanned(wanted)
                  .sort("time", maintain_order=True)
                  .collect()
        )
    )


def test_a_join_keeps_what_each_answer_recorded_and_names_none_for_one_that_did_not(
    tmp_path: Path
):
    """
    Asserts that joining an ERDDAP gauge's ranges records, under the range
    they become, what each one's own footer recorded beside its span, and
    its span alone for one held from before any footer recorded a query,
    that joining that range again keeps each of them in one list, and that a
    range no join covers keeps its own record.
    """
    ranges  = ErddapRanges(directory=tmp_path)
    request = ErddapRequest(
        dataset   = "Hohonu_tide_Bath_ME",
        variables = ["navd88_meters", "time"]
    )
    whole                 = Range(end=utc(2025, 6, 1), start=Range.epoch)
    legacy, second, third = (minutes(0, 1440), minutes(600, 2880), minutes(2880, 4320))
    held_as(ranges, {whole: levels([-1440])}, retrieved="2025-06-01T00:00:00Z")
    held_as(ranges, {legacy: levels([0, 600])})
    held_as(ranges, {second: levels([600, 2000])}, retrieved="2025-06-03T00:00:00Z")
    ranges.join(minutes(0, 2880), request)

    answers = [
        {"range": legacy.span},
        {"range": second.span, "retrieved": "2025-06-03T00:00:00Z"}
    ]

    assert ranges.recorded == {
        minutes(0, 2880) : {"answers": answers},
        whole            : {"retrieved": "2025-06-01T00:00:00Z"}
    }

    held_as(ranges, {third: levels([3000])}, retrieved="2025-06-04T00:00:00Z")
    ranges.join(minutes(0, 4320), request)

    assert ranges.recorded == {
        minutes(0, 4320) : {
            "answers": [
                *answers,
                {"range": third.span, "retrieved": "2025-06-04T00:00:00Z"}
            ]
        },
        whole            : {"retrieved": "2025-06-01T00:00:00Z"}
    }


def test_a_join_records_the_ranges_it_covers_as_one_range(tmp_path: Path):
    """
    Asserts that joining an ERDDAP gauge's ranges records every range the
    join covers as one range in the series file's footer, beside each range
    it does not cover, keeps each reading no later range answered again
    under the columns the request asks for, and leaves no range in a file of
    its own.
    """
    ranges  = ErddapRanges(directory=tmp_path)
    request = ErddapRequest(
        dataset   = "Hohonu_tide_Bath_ME",
        variables = ["navd88_meters", "time"]
    )
    whole = Range(end=utc(2025, 6, 1), start=Range.epoch)
    held_as(
        ranges   = ranges,
        readings = {
            whole              : levels([-1440]),
            minutes(0, 1440)   : levels([0, 600]),
            minutes(600, 2880) : levels([600, 2000], raised=0.5)
        }
    )
    ranges.join(minutes(0, 2880), request)

    assert (ranges.held, ranges.loose) == ([whole, minutes(0, 2880)], [])
    assert read_parquet(ranges.series).columns == ["navd88_meters", "time"]
    assert_frame_equal(
        ordered(ranges).select("navd88_meters", "time"),
        bits(
            levels([-1440, 0]).vstack(levels([600, 2000], raised=0.5))
        )
    )


@mark.parametrize(
    "later, kept",
    [
        param([minutes(0, 60)], [1], id="one across it"),
        param([minutes(0, 30), minutes(30, 60)], [1, 2], id="two across it"),
        param([minutes(30, 60), minutes(0, 40)], [1, 2], id="two out of order"),
        param([minutes(0, 29), minutes(30, 60)], [0, 1, 2], id="two apart"),
        param([minutes(0, 59)], [0, 1], id="one ending inside it"),
        param([minutes(1, 60)], [0, 1], id="one starting inside it"),
        param([], [0], id="none after it")
    ]
)
def test_a_record_leaves_out_an_answer_only_where_later_ones_cover_it_whole(
    kept  : list[int],
    later : list[Range]
):
    """
    Asserts that a range's record leaves out an answer to its first hour
    only where the answers after it cover every instant of that hour, keeps
    what the range itself recorded, and reads back as the answers it kept.
    """
    answers = [
        (covered, {"retrieved": f"{order}"})
        for order, covered in enumerate([minutes(0, 60), *later])
    ]
    record = ErddapRanges.credited(answers, {"query": {"dataset": "bath"}})

    assert ErddapRanges.answers(minutes(0, 90), record) == [
        (minutes(0, 90), {"query": {"dataset": "bath"}}),
        *(answers[order] for order in kept)
    ]


@mark.parametrize(
    "unit, count",
    [
        param("ms", 1_748_736_000_001, id="to the millisecond"),
        param("us", 1_748_736_000_000_001, id="to the microsecond"),
        param("ns", 1_748_736_000_000_000_001, id="to the nanosecond"),
        param("ms", -11_663_308_799_999, id="to the millisecond in 1600"),
        param("us", -11_663_308_799_999_999, id="to the microsecond in 1600")
    ]
)
def test_a_series_file_keeps_each_instant_in_the_unit_it_was_timed_in(
    count    : int,
    tmp_path : Path,
    unit     : Literal["ms", "us", "ns"]
):
    """
    Asserts that a range timed in one unit reads back from the series file
    as the same count of that unit since 1970, one past a whole second.
    """
    ranges = Ranges(directory=tmp_path)
    timed  = DataFrame({"time": [count]}).cast(Datetime(unit, "UTC"))
    held_as(ranges, {Range(end=utc(2025, 7, 1), start=utc(1600, 1, 1)): timed})
    ranges.consolidate()

    assert_frame_equal(read_parquet(ranges.series), timed)


@mark.parametrize("unit", ["ms", "us"])
def test_a_reading_before_1677_combines_with_one_counted_in_nanoseconds(
    tmp_path : Path,
    unit     : Literal["ms", "us"]
):
    """
    Asserts that a directory holding a reading of 1600, which no 64-bit
    count of nanoseconds reaches, beside one of June 2025 counted in
    nanoseconds, a whole number of microseconds, reads and consolidates both
    at the instants they hold.
    """
    ranges   = Ranges(directory=tmp_path)
    instants = [utc(1600, 6, 1), utc(2025, 6, 1, 0, 0, 0, 7)]

    for covered, instant, kept_in in (
        (Range(end=utc(1601, 1, 1), start=utc(1600, 1, 1)), instants[0], unit),
        (JUNE_1, instants[1], "ns")
    ):
        held_as(
            ranges   = ranges,
            readings = {
                covered: DataFrame({"time": [instant]}).with_columns(
                    col("time").dt.cast_time_unit(kept_in)
                )
            }
        )

    assert ranges.scanned().collect()["time"].to_list() == instants

    ranges.consolidate()

    assert_frame_equal(
        read_parquet(ranges.series),
        DataFrame({"time": instants}, schema={"time": Instant})
    )


@mark.parametrize(
    "early, combines",
    [
        param(utc(2025, 5, 1), True, id="beside one a nanosecond count reaches"),
        param(utc(1600, 6, 1), False, id="beside one no nanosecond count reaches")
    ]
)
def test_a_reading_timed_to_the_nanosecond_is_never_rounded(
    combines : bool,
    early    : datetime,
    tmp_path : Path
):
    """
    Asserts that a reading a nanosecond past midnight keeps that nanosecond
    beside one timed to the microsecond, and that a directory holding it
    beside a reading of 1600, which no one unit holds with it, refuses to
    consolidate and keeps both ranges in their own files.
    """
    ranges  = Ranges(directory=tmp_path)
    covered = Range(end=utc(2025, 6, 1), start=utc(1600, 1, 1))
    exact   = 1_748_736_000_000_000_001
    held_as(
        ranges   = ranges,
        readings = {
            covered : DataFrame({"time": [early]}, schema={"time": Instant}),
            JUNE_1  : DataFrame({"time": [exact]}).cast(Datetime("ns", "UTC"))
        }
    )

    if combines:
        ranges.consolidate()

        assert read_parquet(ranges.series)["time"].to_physical()[-1] == exact
        return

    with raises(ValueError, match="no unit holds both"):
        ranges.consolidate()

    assert (ranges.loose, ranges.series.is_file()) == ([covered, JUNE_1], False)
    assert len([*tmp_path.iterdir()]) == 2


@mark.parametrize(
    "unit, scale",
    [param("ms", 1_000_000, id="milliseconds"), param("us", 1_000, id="microseconds")]
)
@mark.parametrize("sign", [param(-1, id="earliest"), param(1, id="latest")])
@mark.parametrize("outside", [param(0, id="at the limit"), param(1, id="past it")])
def test_a_series_keeps_nanoseconds_up_to_the_last_instant_they_can_hold(
    outside  : int,
    scale    : int,
    sign     : int,
    tmp_path : Path,
    unit     : Literal["ms", "us"]
):
    """
    Pins the last whole millisecond and microsecond that fit in a signed
    64-bit count of nanoseconds on either side of the epoch, beside a
    reading that would lose a nanosecond in either coarser unit.
    """
    ranges = Ranges(directory=tmp_path)
    tick   = sign * ((2**63 - 1) // scale + outside)
    edge   = Range(
        end   = utc(1678 if sign < 0 else 2263, 1, 1),
        start = utc(1677 if sign < 0 else 2262, 1, 1)
    )
    exact = 1_748_736_000_000_000_001
    held_as(
        ranges   = ranges,
        readings = {
            edge   : DataFrame({"time": [tick]}).cast(Datetime(unit, "UTC")),
            JUNE_1 : DataFrame({"time": [exact]}).cast(Datetime("ns", "UTC"))
        }
    )

    if outside:
        with raises(ValueError, match="no unit holds both"):
            ranges.consolidate()
        return

    ranges.consolidate()

    assert read_parquet(ranges.series)["time"].to_physical().to_list() == sorted(
        [tick * scale, exact]
    )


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


def test_a_patch_leaves_out_each_reading_no_held_range_covers(
    answering : Answering,
    tmp_path  : Path
):
    """
    Asserts that patching a span reaching a day past the one range an ERDDAP
    gauge holds writes the reading inside that range alone, though the
    answer holds one on each day, and holds no further range for the other.
    """
    ranges = ErddapRanges(directory=tmp_path)
    span   = Range(end=utc(2025, 6, 3), start=utc(2025, 6, 1))
    held_as(ranges, {JUNE_1: erddap_readings([0.2], [0])})
    answering(ErddapRecord, erddap_series([0.25, 0.3], [0, 1440]))

    assert ranges.patch(
        provenance = {},
        request    = ErddapRequest(
            dataset   = "Hohonu_tide_Bath_ME",
            variables = ["navd88_meters", "time"]
        ),
        span = span
    ) == (2, [span])
    assert ranges.held == [JUNE_1]
    assert_frame_equal(read_parquet(ranges.series), erddap_readings([0.25], [0]))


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


def test_a_range_writes_its_instants_as_the_interval_a_usgs_query_reads():
    """
    Asserts that a range writes its two instants in RFC 3339, to the second
    in UTC, joined by the slash the USGS Water Data API reads an interval
    by.
    """
    covered = Range(end=utc(2010, 10, 5, 5), start=utc(2007, 10, 1, 5))

    assert covered.interval == "2007-10-01T05:00:00+00:00/2010-10-05T05:00:00+00:00"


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


def test_a_reading_before_a_boundary_inside_its_millisecond_stays_in_its_own_range(
    tmp_path: Path
):
    """
    Asserts that a reading timed to the millisecond stays in the range
    ending half a millisecond after it once the range starting there is
    consolidated beside it, and reads inside the earlier range alone.
    """
    ranges         = ErddapRanges(directory=tmp_path)
    boundary       = utc(2025, 6, 1, 12, 0, 0, 500)
    earlier, later = (
        Range(end=boundary, start=utc(2025, 6, 1)),
        Range(end=utc(2025, 6, 2), start=boundary)
    )

    for covered, answer in (
        (earlier, erddap_readings([1.0], [720])),
        (later, erddap_readings([2.0], [721]))
    ):
        held_as(ranges, {covered: answer})
        ranges.consolidate()

    assert [
        ranges.scanned(wanted).collect()["navd88_meters"].to_list()
        for wanted in (None, earlier, later)
    ] == [[1.0, 2.0], [1.0], [2.0]]


@mark.parametrize(
    "unit, instants, inside",
    [
        param("ms", [0, 1, 2, 3], [1, 2], id="to the millisecond"),
        param("us", [499, 500, 2499, 2500], [500, 2499], id="to the microsecond")
    ]
)
def test_a_range_bounded_inside_a_millisecond_holds_its_start_and_not_its_end(
    inside   : list[int],
    instants : list[int],
    unit     : Literal["ms", "us"]
):
    """
    Asserts that a range from 500 microseconds up to 2,500 past the epoch
    holds each reading at or after its start and before its end, and no
    other, whichever unit the readings are timed in.
    """
    covered = Range(
        end   = Range.epoch + timedelta(microseconds=2500),
        start = Range.epoch + timedelta(microseconds=500)
    )
    readings = DataFrame({"time": instants}).cast(Datetime(unit, "UTC"))

    assert (
        readings.filter(covered.within)["time"]
                .to_physical()
                .to_list()
    ) == inside


def test_a_seed_that_cannot_retire_a_loose_file_keeps_the_original_directory(
    monkeypatch : MonkeyPatch,
    tmp_path    : Path
):
    """
    Asserts that a failure removing a station's loose month leaves its
    series file and the release intact, even after writing the new series.
    """
    mine, theirs = (Ranges(directory=tmp_path / side) for side in ("mine", "theirs"))
    held_as(mine, {APRIL: levels([-60 * 1440])})
    mine.consolidate()
    held_as(mine, {MAY: levels([-1])})
    held_as(theirs, {JUNE: levels([0])})
    original = {path: path.read_bytes() for path in [*mine.files, *theirs.files]}
    remove   = Path.unlink

    def locked(path: Path, *, missing_ok: bool = False):
        """
        Refuses to remove the station's loose month from its directory.
        """
        if path.name == MAY.name and path.parent.name == mine.directory.name:
            raise PermissionError("month in use")
        remove(path, missing_ok=missing_ok)

    with monkeypatch.context() as patch, raises(PermissionError, match="month in use"):
        patch.setattr(Path, "unlink", locked)
        mine.take(theirs)

    assert {path: path.read_bytes() for path in tmp_path.rglob("*.parquet")} == original


def test_a_series_file_delta_encodes_time_and_dictionary_encodes_all_but_a_boolean(
    tmp_path: Path
):
    """
    Asserts that a series file is written in groups of 65,536 rows, every
    column compressed with zstd beside a page index, its time column delta
    encoded and not dictionary encoded, and every other column dictionary
    encoded, a list's values and the range of each reading of a USGS gauge
    among them, but a boolean one, which Parquet keeps no dictionary for,
    with no column byte stream split.
    """
    ranges = UsgsRanges(directory=tmp_path)
    held_as(
        ranges   = ranges,
        readings = {
            Range.whole(utc(2026, 1, 1)): levels(range(70_000)).with_columns(
                last_modified   = col("time") + timedelta(minutes=8),
                usgs_qualifiers = lit(["ICE", "e"]),
                verified        = col("navd88_meters") < 35
            )
        }
    )

    ranges.consolidate()
    footer = read_metadata(ranges.series)
    groups = [footer.row_group(group) for group in range(footer.num_row_groups)]
    chunks = [
        group.column(column)
        for group in groups
        for column in range(footer.num_columns)
    ]

    assert [group.num_rows for group in groups] == [65_536, 4_464]
    assert {
        (chunk.compression, chunk.has_column_index, chunk.has_offset_index)
        for chunk in chunks
    } == {("ZSTD", True, True)}
    assert {
        (
            chunk.path_in_schema,
            "DELTA_BINARY_PACKED" in chunk.encodings,
            "RLE_DICTIONARY" in chunk.encodings,
            "BYTE_STREAM_SPLIT" in chunk.encodings
        )
        for chunk in chunks
    } == {
        ("last_modified", False, True, False),
        ("navd88_meters", False, True, False),
        ("range", False, True, False),
        ("time", True, False, False),
        ("usgs_qualifiers.list.element", False, True, False),
        ("verified", False, False, False)
    }
    assert {
        encoding
        for chunk in chunks
        if chunk.path_in_schema == "verified"
        for encoding in chunk.encodings
    } == {"PLAIN", "RLE"}


def test_a_series_file_recording_a_span_with_a_fraction_of_zero_reads_every_reading(
    tmp_path: Path
):
    """
    Asserts that a gauge's own series file recording its second range by a
    span carrying a fraction of a second of zero reads both ranges and every
    reading, up to the newest, whereas `readable` refuses that file as one a
    release holds.
    """
    ranges = Ranges(directory=tmp_path)
    second = Range(end=utc(2025, 6, 3), start=utc(2025, 6, 2))
    written(
        ranges.series,
        levels([0, 60 * 24]),
        ranges = {JUNE_1.span: {}, second.span.replace("Z--", ".000000Z--"): {}}
    )

    assert (
        ranges.held,
        ranges.scanned().collect().height,
        ranges.newest(col("time")),
        Ranges.readable(ranges.series)
    ) == ([JUNE_1, second], 2, utc(2025, 6, 2), False)


FETCHES: list[tuple[Range, DataFrame]] = [
    (minutes(0, 2880), levels([0, 600, 1500, 2000])),
    (minutes(1440, 4320), levels([1500, 3000], raised=0.5)),
    (minutes(600, 1500), levels([700], raised=0.75)),
    (minutes(0, 2880), levels([0, 700], raised=0.25)),
    (minutes(0, 5760), levels([100, 5000], raised=1.0))
]
"""
Five answers in the order a gauge fetched them, the first two days of June
2025, a range reaching back into the second of them, a range the first
covers, the first asked for again, and a range covering every other.
"""


@mark.parametrize(
    "consolidated",
    [
        param({0, 1, 2, 3, 4}, id="after every fetch"),
        param({1}, id="after the second"),
        param({2}, id="after the third"),
        param({4}, id="after the last")
    ]
)
def test_a_directory_reads_the_same_however_often_its_ranges_are_consolidated(
    consolidated : set[int],
    tmp_path     : Path
):
    """
    Asserts that after each of `FETCHES`, a directory consolidated after the
    fetches a case names holds the ranges and reads, bit for bit, whole and
    inside three windows, the readings a directory keeping a range to a file
    holds and reads.
    """
    loose, joined = (Ranges(directory=tmp_path / name) for name in ("loose", "joined"))

    for order, (covered, answer) in enumerate(FETCHES):
        for ranges in (loose, joined):
            held_as(ranges, {covered: answer})

        if order in consolidated:
            joined.consolidate()

        assert joined.lasting == loose.held

        for wanted in (
            None,
            minutes(0, 1440),
            minutes(1440, 2880),
            minutes(2000, 6000)
        ):
            assert_frame_equal(ordered(joined, wanted), ordered(loose, wanted))


def test_a_series_file_records_what_the_footer_of_each_range_recorded(tmp_path: Path):
    """
    Asserts that the footer of a series file records each range by its
    span beside what the footer of that range's answer recorded, its query,
    the instant it was retrieved, and its provenance, nothing for a range
    whose answer recorded none, and the same for each once a later range is
    written in, under the `tidemark` key alone.
    """
    ranges   = Ranges(directory=tmp_path)
    recorded = {
        "retrieved" : "2025-06-10T13:45:00Z",
        "query"     : {"begin_date": "20250601 00:00", "station": "8418150"},
        "revision"  : {"commit": "0" * 40, "dirty": False}
    }
    held_as(ranges, {JUNE_1: levels([0])}, **recorded)
    held_as(ranges, {JUNE_2_ON: levels([2000])})

    ranges.consolidate()
    held_as(ranges, {minutes(4320, 5760): levels([5000])}, **recorded | {"query": {}})
    ranges.consolidate()

    assert read_metadata(ranges.series).metadata.keys() == {b"tidemark"}
    assert Ranges.footer(ranges.series) == {
        "ranges": {
            JUNE_1.span              : recorded,
            minutes(4320, 5760).span : recorded | {"query": {}},
            JUNE_2_ON.span           : {}
        }
    }
    assert ranges.recorded == {
        JUNE_1              : recorded,
        minutes(4320, 5760) : recorded | {"query": {}},
        JUNE_2_ON           : {}
    }


@mark.parametrize(
    "answers, extent",
    [
        param(
            {whole_month(2025, 5): levels([]), whole_month(2025, 6): levels([0])},
            Extent(first=utc(2025, 6, 1), last=utc(2025, 6, 1), rows=1),
            id = "beside a month holding one"
        ),
        param({whole_month(2025, 5): levels([])}, Extent(), id="alone")
    ]
)
def test_a_range_holding_no_reading_stays_held_in_the_series_file(
    answers  : dict[Range, DataFrame],
    extent   : Extent,
    tmp_path : Path
):
    """
    Asserts that a month whose answer holds no reading is still held once
    its directory is consolidated, so a rerun counts it as held, and adds no
    reading to the extent.
    """
    ranges = AirRanges(directory=tmp_path)
    held_as(ranges, answers)

    ranges.consolidate()

    assert (ranges.files, ranges.held, ranges.extent) == (
        [ranges.series],
        [*answers],
        extent
    )
    assert ranges.scanned().collect().height == extent.rows


@mark.parametrize(
    "span, covered",
    [
        param(
            "20260826T103000Z--20260927T134500.250000Z",
            Range(
                end   = utc(2026, 9, 27, 13, 45, 0, 250_000),
                start = utc(2026, 8, 26, 10, 30)
            ),
            id = "to the microsecond"
        ),
        param("20260927T134500Z--20260826T103000Z", None, id="reversed"),
        param("series", None, id="no instants"),
        param(
            "20260826T103000.000000Z--20260927T134500Z",
            None,
            id = "a fraction of a second of zero"
        )
    ]
)
def test_a_range_reads_back_from_the_span_a_footer_records_it_by(
    covered : Range | None,
    span    : str
):
    """
    Asserts that a range reads back from the span it writes, to the
    microsecond, and that a span joining no two instants in order, or
    writing an instant another way than a range writes it, reads as no
    range.
    """
    assert Range.from_span(span) == covered
    assert covered is None or covered.span == span


@mark.parametrize(
    "name, taken",
    [
        param(
            "20250602T000000Z--20250603T000000Z.parquet",
            2,
            id = "as a range names it"
        ),
        param(
            "20250602T000000.000000Z--20250603T000000Z.parquet",
            0,
            id = "a fraction of a second of zero"
        ),
        param(
            "20250602T000000.000Z--20250603T000000Z.parquet",
            0,
            id = "a fraction of a second of zero in three digits"
        ),
        param("20250603T000000Z--20250602T000000Z.parquet", 0, id="reversed")
    ]
)
def test_a_gauge_takes_no_range_from_a_directory_holding_a_range_file_no_range_names(
    name     : str,
    taken    : int,
    tmp_path : Path
):
    """
    Asserts that a gauge takes the ranges a directory keeps in files of
    their own only where a range names every such file, and otherwise takes
    none, though a range names the other file, leaves each file in place,
    and keeps what it held, so a seed refusing the directory readies none of
    its own.
    """
    mine, theirs = (Ranges(directory=tmp_path / side) for side in ("mine", "theirs"))
    mine.directory.mkdir()
    theirs.directory.mkdir()
    written(mine.series, levels([0]), ranges={JUNE_1.span: {}})
    levels([60 * 24]).write_parquet(theirs.directory / name)
    levels([60 * 48]).write_parquet(
        theirs.directory / Range(end=utc(2025, 6, 4), start=utc(2025, 6, 3)).name
    )

    assert (mine.takes(theirs), mine.take(theirs)) == (bool(taken), taken)
    assert ((theirs.directory / name).is_file(), len(mine.held)) == (
        not taken,
        1 + taken
    )


@mark.parametrize(
    "files",
    [
        param({}, id="no file"),
        param(
            {
                "20250602T000000Z--20250603T000000Z.parquet": encoded(
                    readings = levels([60 * 24])
                )[:-8]
            },
            id = "a range file cut short"
        ),
        param(
            {
                "20250602T000000Z--20250603T000000Z.parquet": encoded(
                    readings = levels([60 * 24]).drop("time")
                )
            },
            id = "a range file holding no time"
        ),
        param(
            {
                "20250602T000000Z--20250603T000000Z.parquet": encoded(
                    readings = levels([]).drop("time")
                )
            },
            id = "a range file holding no time and no group of rows"
        ),
        param(
            {
                "20250602T000000Z--20250603T000000Z.parquet": damaged(
                    encoded(levels([60 * 24]))
                )
            },
            id = "a range file whose time pages are damaged under a whole footer"
        ),
        param(
            {
                "20250602T000000Z--20250603T000000Z.parquet": tampered(
                    levels([60 * 24])
                )
            },
            id = "a range file whose time page decodes but fails its checksum"
        ),
        param(
            {
                "20250602T000000Z--20250603T000000Z.parquet" : encoded(
                    readings = levels([60 * 24])
                ),
                "20250603T000000Z--20250604T000000Z.parquet" : encoded(
                    readings = levels([60 * 48]).with_columns(
                        col("time").dt.replace_time_zone(None)
                    )
                )
            },
            id = "a range file holding time in no time zone beside one in UTC"
        ),
        param(
            {
                "20250602T000000Z--20250603T000000Z.parquet" : encoded(
                    readings = levels([60 * 24])
                ),
                "20250603T000000Z--20250604T000000Z.parquet" : encoded(
                    readings = levels([60 * 48]).with_columns(
                        col("time").dt.convert_time_zone("America/New_York")
                    )
                )
            },
            id = "a range file holding time in America/New_York beside one in UTC"
        ),
        param(
            {
                "20250602T000000Z--20250603T000000Z.parquet": encoded(
                    readings = levels([60 * 24]).with_columns(
                        col("time").dt.convert_time_zone("Etc/UTC")
                    )
                )
            },
            id = "a range file holding time in Etc/UTC"
        ),
        param(
            {
                "20250602T000000Z--20250603T000000Z.parquet": twice_timed(
                    readings = levels([60 * 24])
                )
            },
            id = "a range file naming time twice"
        ),
        param(
            {
                "20250602T000000Z--20250603T000000Z.parquet": encoded(
                    readings = levels([60 * 24]).with_columns(
                        time = lit(2**62).cast(Instant)
                    )
                )
            },
            id = "a range file timed past the last year a datetime holds"
        ),
        param(
            {
                "20250602T000000Z--20250603T000000Z.parquet": encoded(
                    readings = levels([60 * 24]).with_columns(
                        time = lit(2**62).cast(Instant)
                    ),
                    statistics = False
                )
            },
            id = "a range file timed past that year under a footer recording no bounds"
        )
    ]
)
def test_a_gauge_takes_no_range_from_a_directory_holding_no_range_it_reads(
    files    : Mapping[str, bytes],
    tmp_path : Path
):
    """
    Asserts that a gauge takes no range from a directory holding none, or
    holding a range file whose footer reads as no Parquet, whose schema
    names no one `time` column in UTC whether or not it holds a group of
    rows, whose footer records an instant no `datetime` holds, or whose
    readings do not decode or fail their checksum under a footer that reads,
    leaves each file in place, and keeps what it held, so a seed refusing
    the directory empties none of its own.
    """
    mine, theirs = (Ranges(directory=tmp_path / side) for side in ("mine", "theirs"))
    mine.directory.mkdir()
    theirs.directory.mkdir()
    written(mine.series, levels([0]), ranges={JUNE_1.span: {}})
    for name, data in files.items():
        (theirs.directory / name).write_bytes(data)

    assert (mine.takes(theirs), mine.take(theirs)) == (False, 0)
    assert ({path.name for path in theirs.directory.iterdir()}, mine.held) == (
        set(files),
        [JUNE_1]
    )


@mark.parametrize("metadata", [b"{", b"null", b"[]"])
def test_a_gauge_refuses_a_range_with_unreadable_provenance(
    metadata : bytes,
    tmp_path : Path
):
    """
    Asserts that a legacy range whose provenance cannot be recorded in the
    series footer prevents a seed from moving any range.
    """
    mine, theirs = (Ranges(directory=tmp_path / side) for side in ("mine", "theirs"))
    mine.directory.mkdir()
    held_as(theirs, {JUNE_1: levels([0])})
    write_table(
        levels([1440]).to_arrow().replace_schema_metadata({b"tidemark": metadata}),
        theirs.directory / JUNE_2_ON.name
    )

    assert (mine.takes(theirs), mine.take(theirs)) == (False, 0)
    assert (mine.held, theirs.held) == ([], [JUNE_1, JUNE_2_ON])


@mark.parametrize(
    "joined",
    [param(False, id="to files"), param(True, id="in a series file")]
)
@mark.parametrize(
    "column, gauge, taken",
    [
        param(
            lit(utc(2025, 6, 2)).cast(Datetime("us")).alias("last_modified"),
            UsgsRanges,
            False,
            id = "a USGS modification in no time zone"
        ),
        param(
            lit(utc(2025, 6, 2)).cast(Datetime("ms", "UTC")).alias("last_modified"),
            UsgsRanges,
            True,
            id = "a USGS modification to the millisecond"
        ),
        param(
            lit(utc(2025, 6, 2).date()).alias("last_modified"),
            UsgsRanges,
            False,
            id = "a USGS modification as a date"
        ),
        param(
            lit("v").alias("verified"),
            Ranges,
            False,
            id = "a NOAA verification as a string"
        ),
        param(
            lit(True).alias("stnd_meters"),
            Ranges,
            False,
            id = "an elevation as a boolean"
        ),
        param(
            lit(1).cast(Int32).alias("stnd_meters"),
            Ranges,
            False,
            id = "an elevation as an integer"
        ),
        param(
            lit(1.0).cast(Float32).alias("stnd_meters"),
            Ranges,
            True,
            id = "an elevation as a 32-bit float"
        ),
        param(
            lit(True).alias("qartod_qc_rollup"),
            Ranges,
            False,
            id = "a flag as a boolean"
        ),
        param(
            lit([True]).alias("usgs_qualifiers"),
            UsgsRanges,
            False,
            id = "USGS qualifiers as booleans"
        ),
        param(
            lit(1).cast(Int32).alias("qartod_qc_rollup"),
            Ranges,
            True,
            id = "a flag as a 32-bit integer"
        )
    ]
)
def test_a_gauge_takes_a_range_only_where_each_column_reads_as_the_series_declares_it(
    column   : Expr,
    gauge    : type[Ranges],
    joined   : bool,
    taken    : bool,
    tmp_path : Path
):
    """
    Asserts that a gauge takes no range from a directory holding a column
    of another type than its series declares, whether the directory keeps
    a range to a file or a series file, leaving that directory and its own
    readings as they stood, and takes one whose column holds the declared
    type at another width or in another unit.
    """
    mine, theirs = (gauge(directory=tmp_path / side) for side in ("mine", "theirs"))
    base         = (
        levels([0]).with_columns(
            gage_feet     = lit(1.0, Float64),
            last_modified = lit(utc(2025, 6, 2), Instant)
        )
        if gauge is UsgsRanges else levels([0])
    )
    held_as(mine, {JUNE_2_ON: levels([1440])})
    held_as(theirs, {JUNE_1: base.with_columns(column)})

    if joined:
        theirs.consolidate()

    released = Ranges(directory=theirs.directory)

    assert (mine.takes(released), mine.take(released)) == (taken, int(taken))
    assert (theirs.extent.rows, mine.scanned().collect().height) == (
        1 - taken,
        1 + taken
    )


@mark.parametrize(
    "joined",
    [param(False, id="to files"), param(True, id="in a series file")]
)
@mark.parametrize(
    "gauge, readings",
    [
        param(
            UsgsRanges,
            DataFrame(
                {"last_modified": [utc(2025, 6, 2)], "time": [utc(2025, 6, 1)]},
                schema = {"last_modified": Instant, "time": Instant}
            ),
            id = "USGS missing both elevations"
        ),
        param(
            UsgsRanges,
            DataFrame(
                {
                    "last_modified" : [utc(2025, 6, 2)],
                    "navd88_meters" : [0.5],
                    "time"          : [utc(2025, 6, 1)]
                },
                schema = {
                    "last_modified" : Instant,
                    "navd88_meters" : Float64,
                    "time"          : Instant
                }
            ),
            id = "USGS missing gage height"
        ),
        param(
            UsgsRanges,
            DataFrame(
                {
                    "gage_feet"     : [1.5],
                    "last_modified" : [utc(2025, 6, 2)],
                    "time"          : [utc(2025, 6, 1)]
                },
                schema = {
                    "gage_feet"     : Float64,
                    "last_modified" : Instant,
                    "time"          : Instant
                }
            ),
            id = "USGS missing NAVD 88 elevation"
        ),
        param(
            UsgsRanges,
            DataFrame(
                {
                    "gage_feet"     : [1.5],
                    "navd88_meters" : [0.5],
                    "time"          : [utc(2025, 6, 1)]
                },
                schema = {
                    "gage_feet"     : Float64,
                    "navd88_meters" : Float64,
                    "time"          : Instant
                }
            ),
            id = "USGS missing modification time"
        ),
        param(
            CoopsRanges,
            DataFrame(
                {"time": [utc(2025, 6, 1)], "verified": [True]},
                schema = {"time": Instant, "verified": Boolean}
            ),
            id = "NOAA missing station datum elevation"
        ),
        param(
            AirRanges,
            DataFrame({"time": [utc(2025, 6, 1)]}, schema={"time": Instant}),
            id = "air missing air temperature"
        ),
        param(
            ErddapRanges,
            DataFrame({"time": [utc(2025, 6, 1)]}, schema={"time": Instant}),
            id = "ERDDAP missing elevation"
        ),
        param(
            Ranges,
            DataFrame({"time": [utc(2025, 6, 1)]}, schema={"time": Instant}),
            id = "base ranges missing any elevation"
        )
    ]
)
def test_a_gauge_takes_no_range_missing_an_expected_measurement_column(
    gauge    : type[Ranges],
    joined   : bool,
    readings : DataFrame,
    tmp_path : Path
):
    """
    Asserts that a gauge takes no range from a directory whose range file
    or series file omits an expected measurement column, such as a USGS
    seed carrying timestamps, modification dates, and range spans without
    elevations, leaving both directories as they stood.
    """
    mine, theirs = (gauge(directory=tmp_path / side) for side in ("mine", "theirs"))
    own          = DataFrame(
        {
            "air_celsius"   : [12.0],
            "gage_feet"     : [2.0],
            "last_modified" : [utc(2025, 6, 3)],
            "navd88_meters" : [0.75],
            "stnd_meters"   : [1.25],
            "time"          : [utc(2025, 6, 2)],
            "verified"      : [True]
        },
        schema = {
            "air_celsius"   : Float64,
            "gage_feet"     : Float64,
            "last_modified" : Instant,
            "navd88_meters" : Float64,
            "stnd_meters"   : Float64,
            "time"          : Instant,
            "verified"      : Boolean
        }
    )
    held_as(mine, {JUNE_2_ON: own})
    held_as(theirs, {JUNE_1: readings})

    if joined:
        theirs.consolidate()

    released = Ranges(directory=theirs.directory)

    assert (mine.takes(released), mine.take(released)) == (False, 0)
    assert (theirs.held, mine.held, mine.scanned().collect().height) == (
        [JUNE_1],
        [JUNE_2_ON],
        1
    )


@mark.parametrize(
    "joined",
    [param(False, id="to files"), param(True, id="in a series file")]
)
@mark.parametrize(
    "instant",
    [
        param(lit(2**62).cast(Instant), id="past the last year"),
        param(lit(-2**62).cast(Instant), id="before the first year"),
        param(
            lit(2**60).cast(Datetime("ms", "UTC")),
            id = "past the last year to the millisecond"
        ),
        param(
            lit(datetime.max).dt.replace_time_zone("UTC"),
            id = "in the last day of the last year"
        )
    ]
)
def test_a_usgs_gauge_takes_no_range_modified_at_an_instant_no_datetime_holds(
    instant  : Expr,
    joined   : bool,
    tmp_path : Path
):
    """
    Asserts that a USGS gauge takes no range from a directory holding a
    reading modified at an instant no `datetime` holds, or at one in the
    last day `datetime` holds, which no later day follows, whether the
    directory keeps a range to a file or a series file, leaves the directory
    as it stood, and still reads the newest modification it held.
    """
    mine, theirs = (
        UsgsRanges(directory=tmp_path / side) for side in ("mine", "theirs")
    )
    mine.directory.mkdir()
    kept(JUNE_2_ON, mine, noons({2: 3}))
    held_as(
        ranges   = theirs,
        readings = {
            JUNE_1: levels([0]).with_columns(
                gage_feet     = lit(1.0, Float64),
                last_modified = instant
            )
        }
    )

    if joined:
        theirs.consolidate()

    released = Ranges(directory=theirs.directory)

    assert (mine.takes(released), mine.take(released)) == (False, 0)
    assert (theirs.held, mine.held, mine.newest(col("last_modified"))) == (
        [JUNE_1],
        [JUNE_2_ON],
        utc(2025, 6, 3)
    )


@mark.parametrize("fraction", [param(0, id="whole"), param(500, id="fractional")])
@mark.parametrize("unit", ["ms", "us"])
def test_a_read_of_a_window_skips_each_group_of_rows_outside_it(
    fraction : int,
    tmp_path : Path,
    unit     : Literal["ms", "us"]
):
    """
    Asserts that reading a window decodes no group of rows outside it,
    whether the series file holds its instants to the millisecond, as the
    ERDDAP answers, or to the microsecond, and whether the window opens and
    closes on a whole millisecond or half a millisecond past one, since the
    window reads whole beside an earlier group whose pages do not decode.
    """
    ranges  = Ranges(directory=tmp_path)
    covered = Range(end=utc(2025, 9, 1), start=utc(2025, 6, 1))
    window  = Range(
        end   = utc(2025, 8, 31, 0, 0, 0, fraction),
        start = utc(2025, 8, 1, 0, 0, 0, fraction)
    )
    readings = DataFrame(
        {
            "time": datetime_range(
                covered.start,
                covered.end,
                "1m",
                closed    = "left",
                eager     = True,
                time_unit = unit
            )
        }
    )
    written(ranges.series, readings, ranges={covered.span: {}})
    ranges.series.write_bytes(damaged(ranges.series.read_bytes()))

    assert read_metadata(ranges.series).num_row_groups == 3
    assert ranges.scanned(window).collect()["time"].to_list() == (
        readings.filter(window.within)["time"].to_list()
    )


def test_a_series_file_scans_whole_and_over_30_days_as_its_months_read(tmp_path: Path):
    """
    Asserts that Polars scans a station's series file, whole and over a
    30-day window, as the readings the station's months held a month to a
    file, in time order, and that the directory reads the window the same
    from the series file.
    """
    ranges = Ranges(directory=tmp_path)
    held_as(
        ranges   = ranges,
        readings = {
            covered: DataFrame(
                {
                    "time": datetime_range(
                        covered.start,
                        covered.end,
                        "1h",
                        closed    = "left",
                        eager     = True,
                        time_unit = "us"
                    )
                }
            ).select(navd88_meters=col("time").dt.epoch("s") / 86_400, time="time")
            for covered in map(whole_month, [2025] * 4, (3, 4, 5, 6))
        }
    )
    window        = Range(end=utc(2025, 5, 16), start=utc(2025, 4, 16))
    whole, inside = ranges.scanned().collect(), ranges.scanned(window).collect()

    ranges.consolidate()
    series = scan_parquet(ranges.series)

    assert (whole.height, inside.height) == (122 * 24, 30 * 24)
    assert_frame_equal(series.collect(), whole.select(series.collect_schema().names()))
    assert_frame_equal(
        series.filter(window.within).collect(),
        inside.select(series.collect_schema().names())
    )
    assert_frame_equal(ranges.scanned().collect(), whole)
    assert_frame_equal(ranges.scanned(window).collect(), inside)


def test_a_series_keeps_microseconds_beside_a_millisecond_range(tmp_path: Path):
    """
    Asserts that a range timed to the millisecond leaves the instant of a
    reading timed to the microsecond intact, both on disk and in a query
    starting at that instant.
    """
    ranges = Ranges(directory=tmp_path)
    first  = VARIED.head(1).select("time", "navd88_meters")
    wanted = Range(end=JUNE_1.end, start=first["time"].item())
    held_as(ranges, {JUNE_1: first, JUNE_2_ON: erddap_readings([1.0], [1440])})

    assert ranges.scanned(wanted).collect()["time"].to_list() == [wanted.start]

    ranges.consolidate()

    assert read_parquet(ranges.series)["time"].to_list() == [wanted.start, JUNE_1.end]
    assert ranges.scanned(wanted).collect()["time"].to_list() == [wanted.start]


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


def test_a_usgs_gauge_takes_no_range_a_series_file_records_by_a_span_no_range_writes(
    tmp_path: Path
):
    """
    Asserts that a USGS gauge takes no range from a directory whose series
    file records the second of its two ranges, and names it for a reading,
    by a span carrying a fraction of a second of zero, which no range
    writes, and leaves that file in place, since a gauge holding a series
    file of its own would otherwise hold the range without its reading.
    """
    mine, theirs = (
        UsgsRanges(directory=tmp_path / side) for side in ("mine", "theirs")
    )
    mine.directory.mkdir()
    theirs.directory.mkdir()
    own = Range(end=utc(2025, 6, 6), start=utc(2025, 6, 5))
    kept(own, mine, noons({5: 6}))
    mine.consolidate()
    padded = Range(end=utc(2025, 6, 3), start=utc(2025, 6, 2)).span.replace(
        "Z--",
        ".000000Z--"
    )
    written(
        theirs.series,
        levels([0, 60 * 24]).with_columns(range=Series([JUNE_1.span, padded])),
        ranges = {JUNE_1.span: {}, padded: {}}
    )

    assert mine.take(Ranges(directory=theirs.directory)) == 0
    assert (mine.held, theirs.series.is_file()) == ([own], True)


@mark.parametrize(
    "held, own, expected",
    [
        param(
            Range(end=utc(2025, 6, 6), start=utc(2025, 6, 2)),
            {5: 6},
            {1: 3, 2: 3, 5: 6},
            id = "the earlier of two"
        ),
        param(
            Range(end=utc(2025, 6, 3), start=utc(2025, 6, 1)),
            {1: 2},
            {1: 2, 2: 5, 4: 5},
            id = "the later of two"
        )
    ]
)
@mark.parametrize(
    "joined",
    [param(False, id="from files"), param(True, id="from a file")]
)
def test_a_usgs_gauge_takes_the_readings_of_a_range_and_of_no_other(
    expected : dict[int, int],
    held     : Range,
    joined   : bool,
    own      : dict[int, int],
    tmp_path : Path
):
    """
    Asserts that a USGS gauge taking one of two ranges another directory
    holds, the later reaching back into the earlier and revising a reading
    of it, takes every reading of that range and none of the other, whether
    the other directory keeps a range to a file or both in its series file,
    into one series file naming the range of each reading.
    """
    mine, theirs = (
        UsgsRanges(directory=tmp_path / side) for side in ("mine", "theirs")
    )
    mine.directory.mkdir()
    theirs.directory.mkdir()
    kept(held, mine, noons(own))
    kept(Range(end=utc(2025, 6, 3), start=utc(2025, 6, 1)), theirs, noons({1: 3, 2: 3}))
    kept(Range(end=utc(2025, 6, 5), start=utc(2025, 6, 2)), theirs, noons({2: 5, 4: 5}))

    if joined:
        theirs.consolidate()

    assert mine.take(Ranges(directory=theirs.directory)) == 1

    taken = ordered(mine).select("time", "last_modified")

    assert (mine.files, taken.height) == ([mine.series], len(expected))
    assert dict(taken.rows()) == noons(expected)
    assert UsgsRanges.readable(mine.series)


@mark.parametrize(
    "appended",
    [
        param(False, id="naming no range"),
        param(True, id="naming the range written into it last alone")
    ]
)
@mark.parametrize(
    "held, expected",
    [
        param([], {}, id="none held"),
        param(
            [Range(end=utc(2025, 6, 3), start=utc(2025, 6, 1))],
            {1: 2},
            id = "one held"
        )
    ]
)
def test_a_usgs_gauge_takes_no_range_of_a_series_file_leaving_a_reading_unnamed(
    appended : bool,
    expected : dict[int, int],
    held     : list[Range],
    tmp_path : Path
):
    """
    Asserts that a USGS gauge takes no range from a directory whose series
    file holds a reading whose range it does not name, whether the file has
    no `range` column or names only the range written into it last, neither
    a range that file records nor the one kept beside it in a file of its
    own, and leaves both files in place, so the gauge holds the ranges and
    the readings it held before, whether it held none or one covering a
    range the file records.
    """
    mine, theirs = (
        UsgsRanges(directory=tmp_path / side) for side in ("mine", "theirs")
    )
    mine.directory.mkdir()
    theirs.directory.mkdir()
    kept(Range(end=utc(2025, 6, 3), start=utc(2025, 6, 1)), theirs, noons({1: 3, 2: 3}))
    kept(Range(end=utc(2025, 6, 5), start=utc(2025, 6, 2)), theirs, noons({2: 5, 4: 5}))
    theirs.consolidate()
    written(
        tmp_path / "unnamed.parquet",
        read_parquet(theirs.series).drop("range"),
        **Ranges.footer(theirs.series)
    )
    (tmp_path / "unnamed.parquet").replace(theirs.series)

    if appended:
        kept(Range(end=utc(2025, 6, 6), start=utc(2025, 6, 3)), theirs, noons({3: 6}))
        theirs.consolidate()

    alone = Range(end=utc(2025, 6, 7), start=utc(2025, 6, 6))
    kept(alone, theirs, noons({6: 7}))
    copy(theirs.series, tmp_path / "recorded.parquet")

    for covered in held:
        kept(covered, mine, noons({1: 2}))

    assert mine.take(Ranges(directory=theirs.directory)) == 0
    assert (mine.held, theirs.loose, theirs.series.read_bytes()) == (
        held,
        [alone],
        (tmp_path / "recorded.parquet").read_bytes()
    )
    assert ordered(mine).select("time", "last_modified").rows() == [
        *noons(expected).items()
    ]


@mark.parametrize(
    "readings, usable",
    [
        param(
            levels([0, 1]).with_columns(range=lit(JUNE_1.span)),
            True,
            id = "its range for every reading"
        ),
        param(levels([]).with_columns(range=lit(JUNE_1.span)), True, id="no reading"),
        param(
            levels([0, 1]).with_columns(range=Series([JUNE_1.span, None])),
            False,
            id = "no range for one reading"
        ),
        param(
            levels([0, 1]).with_columns(range=Series([JUNE_1.span, JUNE_2_ON.span])),
            False,
            id = "a range its footer does not record"
        ),
        param(levels([0, 1]), False, id="no column naming a range"),
        param(
            levels([0, 1]).with_columns(range=Series([[JUNE_1.span]] * 2)),
            False,
            id = "a list holding its range for every reading"
        ),
        param(
            levels([0, 1]).with_columns(range=Series([{"span": JUNE_1.span}] * 2)),
            False,
            id = "a record holding its range for every reading"
        )
    ]
)
def test_a_usgs_series_file_reads_as_one_only_where_it_names_the_range_of_each_reading(
    readings : DataFrame,
    tmp_path : Path,
    usable   : bool
):
    """
    Asserts that a file whose footer records one range reads as a series
    file whatever its columns, and as the series file of a USGS gauge
    only where its `range` column names that range, as a string, for every
    reading it holds.
    """
    written(tmp_path / Ranges.name, readings, ranges={JUNE_1.span: {}})

    assert (
        Ranges.readable(tmp_path / Ranges.name),
        UsgsRanges.readable(tmp_path / Ranges.name)
    ) == (True, usable)


def test_a_usgs_series_file_keeps_every_reading_of_every_range(tmp_path: Path):
    """
    Asserts that a USGS gauge's series file keeps the reading a range held
    beside the revision of it a later range covering that range holds,
    records both ranges, and still finds the day USGS modified a reading
    on since.
    """
    ranges         = UsgsRanges(directory=tmp_path)
    first, revised = (
        Range(end=utc(2025, 6, 2), start=utc(2025, 6, 1)),
        Range(end=utc(2025, 6, 3), start=utc(2025, 6, 1))
    )

    for covered, modified in ((first, utc(2025, 6, 2)), (revised, utc(2025, 6, 3))):
        kept(covered, ranges, {utc(2025, 6, 1, 12): modified})
        ranges.consolidate()

    assert (ranges.held, ranges.files) == ([first, revised], [ranges.series])
    assert read_parquet(ranges.series)["last_modified"].to_list() == [
        utc(2025, 6, 2),
        utc(2025, 6, 3)
    ]
    assert ranges.changed([revised], utc(2025, 6, 2)) == [first]


def test_a_usgs_series_file_naming_its_range_column_twice_reads_as_no_usgs_series(
    tmp_path: Path
):
    """
    Asserts that a file naming its range for every reading in two columns
    both called `range` reads as a series file but not a USGS gauge's,
    rather than stopping on the `DuplicateError` `polars` raises reading
    its schema.
    """
    path  = tmp_path / Ranges.name
    spans = array([JUNE_1.span])
    write_table(
        Table.from_arrays(
            [levels([0]).to_arrow()["time"], spans, spans],
            names = ["time", UsgsRanges.member, UsgsRanges.member]
        ).replace_schema_metadata(
            {"tidemark": to_json({"ranges": {JUNE_1.span: {}}}).decode()}
        ),
        path
    )

    assert (Ranges.readable(path), UsgsRanges.readable(path)) == (True, False)


def test_a_usgs_series_file_recording_a_span_with_a_fraction_of_zero_consolidates_whole(
    tmp_path: Path
):
    """
    Asserts that a USGS gauge's own series file naming its second range by
    a span carrying a fraction of a second of zero, in its footer and its
    `range` column alike, names that range by the span the range writes in
    both once a later range is consolidated into it, so the file still reads
    as a USGS gauge's series file.
    """
    ranges        = UsgsRanges(directory=tmp_path)
    second, third = (
        Range(end=utc(2025, 6, day + 1), start=utc(2025, 6, day)) for day in (2, 3)
    )
    spans = [JUNE_1.span, second.span.replace("Z--", ".000000Z--")]
    held  = noons({1: 2, 2: 3})
    written(
        ranges.series,
        DataFrame(
            {"last_modified": [*held.values()], "range": spans, "time": [*held]},
            schema = {"last_modified": Instant, "range": String, "time": Instant}
        ),
        ranges = dict.fromkeys(spans, {})
    )
    kept(third, ranges, noons({3: 4}))
    ranges.consolidate()
    canonical = [JUNE_1.span, second.span, third.span]

    assert (
        read_parquet(ranges.series)[UsgsRanges.member].to_list(),
        [*Ranges.footer(ranges.series)["ranges"]],
        UsgsRanges.readable(ranges.series)
    ) == (canonical, canonical, True)


def test_a_usgs_series_file_whose_range_column_does_not_decode_reads_as_no_usgs_series(
    tmp_path: Path
):
    """
    Asserts that a file naming its range for every reading reads as the
    series file of a USGS gauge until the bytes holding its `range` column
    are overwritten, its footer left in place, and then as a series file but
    not a USGS gauge's, rather than stopping on the `ComputeError` `polars`
    raises decoding that column.
    """
    path = tmp_path / Ranges.name
    written(
        path,
        levels([0, 1]).with_columns(range=lit(JUNE_1.span)),
        ranges = {JUNE_1.span: {}}
    )
    footer = read_metadata(path)
    chunk  = footer.row_group(0).column(footer.schema.names.index(UsgsRanges.member))
    start  = chunk.dictionary_page_offset
    whole  = bytearray(path.read_bytes())
    usable = UsgsRanges.readable(path)
    whole[start:start + chunk.total_compressed_size] = (
        b"\xff" * chunk.total_compressed_size
    )
    path.write_bytes(whole)

    assert (usable, Ranges.readable(path), UsgsRanges.readable(path)) == (
        True, True, False
    )


@mark.parametrize(
    "kind, rows",
    [param(Ranges, 4, id="replacing"), param(UsgsRanges, 6, id="keeping")]
)
def test_a_series_file_reads_bit_for_bit_as_the_ranges_written_into_it(
    kind     : type[Ranges],
    rows     : int,
    tmp_path : Path
):
    """
    Asserts that a directory reads the same readings, to the bit of every
    float and the microsecond of every instant, in the same order and under
    the same types, whole and inside each range, once its ranges are written
    into the series file as while each sat in a file of its own, where a
    later range replaces the readings an earlier one holds inside it and
    where it replaces none.
    """
    ranges = kind(directory=tmp_path)
    held_as(ranges, {JUNE_1: VARIED.head(3), JUNE_2_ON: VARIED.tail(3).reverse()})
    loose = {wanted: ordered(ranges, wanted) for wanted in (None, JUNE_1, JUNE_2_ON)}

    ranges.consolidate()

    assert (ranges.loose, loose[None].height) == ([], rows)

    for wanted, expected in loose.items():
        assert_frame_equal(ordered(ranges, wanted), expected)


@mark.parametrize(
    "compression",
    [param("snappy", id="snappy"), param("zstd", id="zstd")]
)
def test_an_erddap_range_held_with_either_codec_is_written_into_the_series_file_as_zstd(
    compression : Literal["snappy", "zstd"],
    tmp_path    : Path
):
    """
    Asserts that consolidating an ERDDAP gauge's ranges writes a range held
    compressed with Snappy, as the NERACOOS ERDDAP answers, and one held
    compressed with zstd already, into the series file with zstd alone,
    holding every value and column type the range held, and leaves the range
    no file of its own.
    """
    readings = erddap_readings([0.2, -0.0], [0, 6], qartod_qc_rollup=[1, 4])
    covered  = Range.whole(utc(2025, 6, 3))
    ranges   = ErddapRanges(directory=tmp_path)
    readings.write_parquet(tmp_path / covered.name, compression=compression)

    ranges.consolidate()
    footer = read_metadata(ranges.series)

    assert {
        footer.row_group(0).column(column).compression
        for column in range(footer.num_columns)
    } == {"ZSTD"}
    assert (ranges.files, ranges.held) == ([ranges.series], [covered])
    assert_frame_equal(bits(read_parquet(ranges.series)), bits(readings))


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


def test_consolidating_a_directory_keeping_no_range_in_a_file_of_its_own_writes_nothing(
    tmp_path: Path
):
    """
    Asserts that consolidating a directory holding no range writes no series
    file, and that consolidating one whose ranges the series file already
    holds leaves that file as it stands, so a fetch adding nothing changes
    no file a pin reads.
    """
    ranges = Ranges(directory=tmp_path)
    ranges.consolidate()

    assert ranges.files == []

    held_as(ranges, {JUNE_1: levels([0])})
    ranges.consolidate()
    written_once = ranges.series.stat()
    ranges.consolidate()

    assert [path.name for path in tmp_path.iterdir()] == ["series.parquet"]
    assert (ranges.series.stat().st_ino, ranges.series.stat().st_mtime_ns) == (
        written_once.st_ino, written_once.st_mtime_ns
    )


@mark.parametrize(
    "joined",
    [param(False, id="loose file alone"), param(True, id="beside a valid series file")]
)
@mark.parametrize(
    "instants",
    [
        param([utc(2025, 3, 1), utc(2025, 3, 31, 23, 54)], id="before range"),
        param([utc(2025, 4, 1), utc(2025, 5, 1)], id="at range end"),
        param([utc(2025, 4, 1), None], id="null time")
    ]
)
def test_taking_a_loose_replacing_file_with_an_out_of_range_reading_is_refused(
    instants : list[datetime | None],
    joined   : bool,
    tmp_path : Path
):
    """
    Asserts that a loose replacing range file holding a reading outside its
    filename range, such as an April file holding March readings, a reading
    at its exclusive end, or a null timestamp, is refused whether it sits
    alone or beside a valid series file, leaving both directories untouched.
    """
    mine, theirs = (
        CoopsRanges(directory=tmp_path / side) for side in ("mine", "theirs")
    )
    own = DataFrame(
        {
            "stnd_meters" : [1.0],
            "time"        : [utc(2025, 3, 1)],
            "verified"    : [True]
        },
        schema = {"stnd_meters": Float64, "time": Instant, "verified": Boolean}
    )
    held_as(mine, {whole_month(2025, 3): own})
    theirs.directory.mkdir()

    if joined:
        written(
            theirs.series,
            DataFrame(
                {
                    "stnd_meters" : [1.0],
                    "time"        : [utc(2025, 5, 1)],
                    "verified"    : [True]
                },
                schema = {"stnd_meters": Float64, "time": Instant, "verified": Boolean}
            ),
            ranges = {MAY.span: {}}
        )

    written(
        theirs.directory / APRIL.name,
        DataFrame(
            {
                "stnd_meters" : [1.0] * len(instants),
                "time"        : instants,
                "verified"    : [True] * len(instants)
            },
            schema = {"stnd_meters": Float64, "time": Instant, "verified": Boolean}
        )
    )

    assert (mine.takes(theirs), mine.take(theirs)) == (False, 0)
    assert (mine.held, theirs.loose, theirs.series.is_file()) == (
        [whole_month(2025, 3)],
        [APRIL],
        joined
    )


def test_taking_a_loose_usgs_file_with_an_earlier_reading_is_accepted(tmp_path: Path):
    """
    Asserts that a non-replacing USGS gauge still accepts a loose range file
    holding a reading taken before the range its file name records, as a
    modified-since query returns.
    """
    mine, theirs = (
        UsgsRanges(directory=tmp_path / side) for side in ("mine", "theirs")
    )
    mine.directory.mkdir()
    theirs.directory.mkdir()
    kept(JUNE_2_ON, theirs, {utc(2025, 5, 15, 12): utc(2025, 6, 2)})

    assert (mine.takes(theirs), mine.take(theirs)) == (True, 1)
    assert (mine.held, mine.scanned().collect()["time"].to_list()) == (
        [JUNE_2_ON],
        [utc(2025, 5, 15, 12)]
    )


def test_taking_a_series_file_out_of_time_order_writes_its_readings_in_order(
    tmp_path: Path
):
    """
    Asserts that a directory holding no range takes a series file whose
    readings sit out of time order by writing them in time order, under the
    record its footer held.
    """
    mine, theirs = (Ranges(directory=tmp_path / side) for side in ("mine", "theirs"))
    held_as(mine, {})
    theirs.directory.mkdir()
    written(
        theirs.series,
        levels([60, 0]),
        ranges = {JUNE.span: {"retrieved": "2025-07-02T00:00:00Z"}}
    )

    assert mine.take(theirs) == 1
    assert mine.recorded == {JUNE: {"retrieved": "2025-07-02T00:00:00Z"}}
    assert_frame_equal(read_parquet(mine.series), levels([0, 60]))


APRIL, MAY, JUNE = (whole_month(2025, month) for month in (4, 5, 6))
"""
Three calendar months of 2025, whose readings `levels` places by their
minutes before or after midnight UTC on the first of June.
"""


@mark.parametrize(
    "holding",
    [param(False, id="rename path"), param(True, id="extraction path")]
)
@mark.parametrize(
    "recorded, instants",
    [
        param([JUNE], [utc(2025, 5, 31, 23, 54), utc(2025, 6, 1)], id="before range"),
        param([JUNE], [utc(2025, 6, 1), utc(2025, 7, 1)], id="at range end"),
        param(
            [APRIL, JUNE],
            [utc(2025, 4, 1), utc(2025, 5, 15), utc(2025, 6, 1)],
            id = "in a gap between recorded ranges"
        ),
        param([JUNE], [utc(2025, 6, 1), None], id="null time")
    ]
)
def test_taking_a_series_file_with_an_out_of_range_reading_is_refused_on_either_path(
    holding  : bool,
    instants : list[datetime | None],
    recorded : list[Range],
    tmp_path : Path
):
    """
    Asserts that a chronological NOAA series file holding a reading outside
    its recorded ranges, or with a null timestamp, is refused identically
    whether taking into an empty directory that would otherwise rename it or
    into a directory holding a range that would otherwise extract from it,
    leaving both directories untouched.
    """
    mine, theirs = (
        CoopsRanges(directory=tmp_path / side) for side in ("mine", "theirs")
    )
    own = DataFrame(
        {
            "stnd_meters" : [1.0],
            "time"        : [utc(2025, 3, 1)],
            "verified"    : [True]
        },
        schema = {"stnd_meters": Float64, "time": Instant, "verified": Boolean}
    )
    held_as(mine, {whole_month(2025, 3): own} if holding else {})
    theirs.directory.mkdir()
    written(
        theirs.series,
        DataFrame(
            {
                "stnd_meters" : [1.0] * len(instants),
                "time"        : instants,
                "verified"    : [True] * len(instants)
            },
            schema = {"stnd_meters": Float64, "time": Instant, "verified": Boolean}
        ),
        ranges = {covered.span: {} for covered in recorded}
    )

    assert (mine.takes(theirs), mine.take(theirs)) == (False, 0)
    assert (mine.held, theirs.series.is_file()) == (
        [whole_month(2025, 3)] if holding else [],
        True
    )


@mark.parametrize(
    "holding",
    [param(False, id="none held"), param(True, id="some held")]
)
@mark.parametrize(
    "mine_joined",
    [
        param(0, id="to files"),
        param(1, id="to a file beside a series file"),
        param(3, id="to a series file")
    ]
)
@mark.parametrize(
    "theirs_joined",
    [
        param(0, id="from files"),
        param(1, id="from files beside a series file"),
        param(3, id="from a series file")
    ]
)
def test_taking_ranges_leaves_one_series_file_in_time_order_whatever_either_kept(
    holding       : bool,
    mine_joined   : int,
    theirs_joined : int,
    tmp_path      : Path
):
    """
    Asserts that taking another directory's ranges leaves one file alone in
    the directory, its readings in time order, holding each month and each
    reading no later range replaces, bit for bit, beside what each month's
    own footer recorded, nothing where it recorded nothing, whether either
    directory keeps its ranges a range to a file, in a series file, or both,
    into a directory holding none and into one holding a month the other
    also holds and part of a month the other holds whole.
    """
    mine, theirs = (Ranges(directory=tmp_path / side) for side in ("mine", "theirs"))
    released     = {
        "retrieved" : "2025-07-02T00:00:00Z",
        "query"     : {"station": "8418150"}
    }

    for ranges, joined, answers, recorded in (
        (
            mine, mine_joined,
            {
                APRIL             : levels([-60 * 1440], raised=0.5),
                minutes(0, 12960) : levels([0, 60], raised=0.5)
            }
            if holding else {},
            {}
        ),
        (
            theirs, theirs_joined,
            {
                APRIL : levels([-60 * 1440, -50 * 1440]),
                MAY   : levels([-20 * 1440, -1]),
                JUNE  : levels([0, 60, 20_000])
            },
            released
        )
    ):
        held_as(ranges, dict([*answers.items()][:joined]), **recorded)
        ranges.consolidate()
        held_as(ranges, dict([*answers.items()][joined:]), **recorded)

    taken = [-20 * 1440, -1, 0, 60, 20_000]

    assert mine.take(theirs) == (2 if holding else 3)
    assert [*mine.directory.iterdir()] == [mine.series]
    assert {path.name for path in tmp_path.iterdir()} == {"mine", "theirs"}
    assert mine.recorded == {
        APRIL : {} if holding else released,
        JUNE  : released,
        MAY   : released
    }
    assert_frame_equal(
        bits(read_parquet(mine.series)),
        bits(
            readings = levels([-60 * 1440], raised=0.5).vstack(levels(taken)) if holding
            else levels([-60 * 1440, -50 * 1440, *taken])
        )
    )


@mark.parametrize(
    "failing",
    [
        param(1, id="on the first range taken"),
        param(2, id="on the second range taken"),
        param(3, id="on the series file")
    ]
)
def test_taking_ranges_leaves_both_directories_as_they_stood_where_a_write_fails(
    failing     : int,
    monkeypatch : MonkeyPatch,
    tmp_path    : Path
):
    """
    Asserts that taking two months another directory's series file records
    beside one it keeps in a file of its own leaves every file of either
    directory in place, and no other file, where writing either month or the
    series file fails, so taking them again takes all three.
    """
    mine, theirs = (Ranges(directory=tmp_path / side) for side in ("mine", "theirs"))
    held_as(mine, {APRIL: levels([-60 * 1440])})
    held_as(theirs, {MAY: levels([-1]), JUNE: levels([0])})
    theirs.consolidate()
    held_as(theirs, {whole_month(2025, 7): levels([30 * 1440])})
    writes = count(1)

    def fail(path: Path, readings: DataFrame, **recorded: object):
        """
        Raises on the write `failing` counts to, and writes every other.
        """
        if next(writes) == failing:
            raise OSError("No space left on device")

        written(path, readings, **recorded)

    def stood() -> dict[Path, bytes]:
        """
        Reads every file under either directory, and any left beside them.
        """
        return {
            path: path.read_bytes() for path in tmp_path.rglob("*") if path.is_file()
        }

    trees = [stood()]

    with monkeypatch.context() as patch, raises(OSError, match="No space left"):
        patch.setattr("tidemark.sources.gauges.ranges.written", fail)
        mine.take(theirs)

    trees.append(stood())

    assert trees[0] == trees[1]
    assert mine.take(theirs) == 3
    assert (mine.files, mine.extent.rows) == ([mine.series], 4)


def test_taking_every_range_of_a_series_file_moves_the_file_whole(tmp_path: Path):
    """
    Asserts that a directory holding no series file takes every range
    another's series file records by moving that file as it stands, footer
    and all.
    """
    mine, theirs = (Ranges(directory=tmp_path / side) for side in ("mine", "theirs"))
    held_as(mine, {})
    held_as(
        query    = {"station": "8418150"},
        readings = {MAY: levels([-1]), JUNE: levels([0])},
        ranges   = theirs
    )
    theirs.consolidate()
    copy(theirs.series, tmp_path / "packed.parquet")

    assert mine.take(theirs) == 2
    assert (mine.series.read_bytes(), theirs.files) == (
        (tmp_path / "packed.parquet").read_bytes(),
        []
    )
    assert mine.recorded == dict.fromkeys(
        [MAY, JUNE],
        {"query": {"station": "8418150"}}
    )


def test_taking_no_range_still_leaves_the_ranges_held_in_one_series_file(
    tmp_path: Path
):
    """
    Asserts that a directory holding every month another does, a month to
    a file, takes none and writes its own into its series file, leaving the
    other's file in place.
    """
    mine, theirs = (Ranges(directory=tmp_path / side) for side in ("mine", "theirs"))
    held_as(mine, {MAY: levels([-1]), JUNE: levels([0])})
    held_as(theirs, {MAY: levels([-1], raised=0.5)})

    assert mine.take(theirs) == 0
    assert (mine.files, mine.held, theirs.held) == ([mine.series], [MAY, JUNE], [MAY])
    assert_frame_equal(read_parquet(mine.series), levels([-1, 0]))


def test_taking_ranges_a_footer_records_in_another_order_keeps_every_reading(
    tmp_path: Path
):
    """
    Asserts that a series file whose footer records two overlapping ranges
    in the alphabetical order of their spans, which puts the later one
    first, reads them in the order they end, and that a directory taking
    both keeps the reading inside their overlap.
    """
    mine, theirs   = (Ranges(directory=tmp_path / side) for side in ("mine", "theirs"))
    earlier, later = (
        Range(end=utc(2025, 6, 2), start=utc(2025, 6, 1, 12)),
        Range(end=utc(2025, 6, 3), start=utc(2025, 6, 1, 12, 0, 0, 500_000))
    )
    held_as(mine, {MAY: levels([-1])})
    theirs.directory.mkdir()
    written(
        theirs.series,
        levels([720, 1000, 2000]),
        ranges = dict.fromkeys(sorted([earlier.span, later.span]), {})
    )

    assert [*Ranges.footer(theirs.series)["ranges"]] == [later.span, earlier.span]
    assert [*theirs.recorded] == [earlier, later]
    assert mine.take(theirs) == 2
    assert mine.held == [MAY, earlier, later]
    assert_frame_equal(read_parquet(mine.series), levels([-1, 720, 1000, 2000]))


@mark.parametrize(
    "joined",
    [param(False, id="held in a file of its own"), param(True, id="recorded")]
)
def test_taking_a_whole_month_drops_the_part_of_it_held(joined: bool, tmp_path: Path):
    """
    Asserts that a station taking a whole month over the part of that month
    it holds keeps the month alone, whether the part sat in a file of its
    own or the series file recorded it, so its extent counts the month's
    readings once and ends on the month's newest reading rather than on a
    later one the part held.
    """
    mine, theirs = (AirRanges(directory=tmp_path / side) for side in ("mine", "theirs"))
    partial, whole = (
        levels(span).rename({"navd88_meters": "air_celsius"})
        for span in ([0, 12000], [0, 10000])
    )
    held_as(mine, {minutes(0, 12960): partial})
    held_as(theirs, {JUNE: whole})

    if joined:
        mine.consolidate()

    assert mine.take(theirs) == 1
    assert (mine.held, mine.starts, mine.extent) == (
        [JUNE],
        [JUNE.start],
        Extent(first=utc(2025, 6, 1), last=utc(2025, 6, 7, 22, 40), rows=2)
    )
    assert_frame_equal(ordered(mine).select("air_celsius", "time"), bits(whole))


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
            levels([]).write_parquet(ranges.directory / covered.name)

    assert mine.take(theirs) == 2
    assert (mine.held, theirs.held) == (
        [whole_month(2025, 4), whole_month(2025, 5), whole_month(2025, 6)],
        [whole_month(2025, 4)]
    )
