"""
Holds the helpers a test posing part of a gauge's series calls, `utc` and
`whole_month` for the instants and the months a case names, `fresh` for the
months a NOAA fetch asks for that a station holds none of, `saved` for a
range the NERACOOS ERDDAP answered with, `saved_levels` for a month NOAA's
CO-OPS Data API answered with, `saved_air` for a month of a station's air
temperature it answered with, `pinned_through` for the pin a record keeps
of a series, `damaged` for a Parquet file whose `time` pages do not decode
under a footer that reads, and `tampered` for one whose `time` pages decode
but fail their checksum.
"""

from collections.abc import Sequence
from common.services import Answering, CoopsReading, coops_air, coops_levels
from datetime        import UTC, datetime, timedelta
from io              import BytesIO
from polars          import DataFrame
from pyarrow.parquet import read_metadata, write_table

from tidemark.sources.gauges.ranges  import Range
from tidemark.sources.gauges.schemas import CoopsLevels
from tidemark.sources.gauges.series  import CoopsSeries, ErddapRequest, Month, Series
from tidemark.sources.storage.store  import Pinned, Store


def damaged(whole: bytes) -> bytes:
    """
    Overwrites with `0xff` the last four bytes of the pages the `time`
    column of the Parquet file `whole` holds in its first group of rows,
    leaving its footer whole, so the footer reads while those pages decode
    to no reading.
    """
    spoiled = bytearray(whole)
    end     = timed(whole)
    spoiled[end - 4:end] = b"\xff" * 4

    return bytes(spoiled)


def fresh(*covered: Range) -> list[Month]:
    """
    Builds the month a NOAA fetch asks for covering each of `covered`, held
    by no range of the station and revised by nothing.
    """
    return [Month(covered=each) for each in covered]


def pinned_through(*parts: int) -> Pinned:
    """
    Builds a pin standing in for one a record keeps, whose newest reading
    falls at the UTC instant `parts` names and whose digests match none.
    """
    return Pinned(
        columns = frozendict(),
        digest  = "0" * 64,
        rows    = 0,
        through = utc(*parts)
    )


def saved_air(
    answering : Answering,
    covered   : Range,
    series    : CoopsSeries,
    *readings : tuple[str, float | None]
):
    """
    Saves `readings` as the Data API's answer to `covered` among the months
    of air temperature `series` holds, through the request the station's air
    temperature is asked with.
    """
    answering(CoopsLevels, coops_air(*readings))
    series.air.ranges.prepare(series.air.request)
    series.air.ranges.keep(
        series.asked(Month(air=True, covered=covered), series.provenance).covered
    )


def saved_levels(
    answering : Answering,
    covered   : Range,
    series    : CoopsSeries,
    *readings : CoopsReading
):
    """
    Saves `readings` as the Data API's answer to `covered` among the ranges
    of `series`, through the request the series asks every month with.
    """
    answering(CoopsLevels, coops_levels(*readings))
    series.ranges.prepare(series.request)
    series.ranges.keep(series.asked(Month(covered=covered), series.provenance).covered)


def tampered(readings: DataFrame) -> bytes:
    """
    Writes `readings` as the bytes of a Parquet file whose pages record
    their checksums, uncompressed and without a dictionary, and flips the
    lowest bit of the last byte of the pages its `time` column holds in its
    first group of rows, so every page decodes, the newest instant moved,
    while that page no longer matches its checksum.
    """
    buffer = BytesIO()
    write_table(
        readings.to_arrow(),
        buffer,
        compression         = "none",
        use_dictionary      = False,
        write_page_checksum = True
    )
    whole   = buffer.getvalue()
    spoiled = bytearray(whole)
    spoiled[timed(whole) - 1] ^= 1

    return bytes(spoiled)


def timed(whole: bytes) -> int:
    """
    Locates the byte after the pages the `time` column of the Parquet file
    `whole` holds in its first group of rows.
    """
    footer = read_metadata(BytesIO(whole))
    chunk  = footer.row_group(0).column(footer.schema.names.index("time"))

    return (chunk.dictionary_page_offset or chunk.data_page_offset) + (
        chunk.total_compressed_size
    )


def utc(*parts: int) -> datetime:
    """
    Builds the UTC instant `parts` names, from the year down.
    """
    return datetime(*parts, tzinfo=UTC)


def whole_month(*parts: int) -> Range:
    """
    Builds the range covering the calendar month `parts` names by its year
    and its number, from its first instant up to the next month's.
    """
    start = utc(*parts, 1)

    return Range(end=(start + timedelta(days=31)).replace(day=1), start=start)


def saved(
    series    : Series,
    *,
    covered   : Range         = Range.whole(utc(2025, 6, 3)),
    readings  : DataFrame,
    variables : Sequence[str] = ("navd88_meters", "time")
):
    """
    Saves `readings` as the answer to `covered`, beside the `manifest.json`
    a fetch asking for `variables` would record, which are the columns of
    the unflagged dataset `erddap_info` builds unless a case names others.
    """
    Store.prepare(
        series.directory,
        ErddapRequest(dataset=series.station, variables=list(variables))
    )
    readings.write_parquet(series.directory / covered.name)
