"""
Holds the helpers a test posing part of a gauge's series calls, `utc` and
`whole_month` for the instants and the months a case names, `saved` for a
range the NERACOOS ERDDAP answered with, `saved_levels` for a month NOAA's
CO-OPS Data API answered with, `vacated` and `requested` for stations as a
fresh clone or another request leaves them, beside `Held`, the type of the
function the `held` fixture returns.
"""

from collections.abc import Callable, Sequence
from common.services import Answering, CoopsReading, coops_levels
from datetime        import UTC, datetime, timedelta
from pathlib         import Path
from polars          import DataFrame
from shutil          import move

from tidemark.gauges.ranges  import Range
from tidemark.gauges.schemas import CoopsLevels
from tidemark.gauges.series  import CoopsRequest, CoopsSeries, ErddapRequest, Series
from tidemark.geodesy.datums import Datum
from tidemark.storage.store  import Store

type Held = Callable[..., list[CoopsSeries]]


def requested(datum: Datum, *stations: CoopsSeries):
    """
    Records in the `manifest.json` of each of `stations` its request on
    `datum`, which empties a directory recording another request.
    """
    for series in stations:
        Store.prepare(
            series.directory,
            CoopsRequest(datum=datum, station=series.coops_id)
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
    series.fetched(covered)


def utc(*parts: int) -> datetime:
    """
    Builds the UTC instant `parts` names, from the year down.
    """
    return datetime(*parts, tzinfo=UTC)


def vacated(aside: Path, *stations: Series):
    """
    Moves the directory of each of `stations` under `aside`, so each holds
    nothing, as on a fresh clone.
    """
    for series in stations:
        move(series.directory, aside / series.station)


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
