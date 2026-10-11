"""
Holds the helpers a test saving part of a gauge's series calls, `saved`
for a range the NERACOOS ERDDAP answered with and `saved_levels` for a
month NOAA's CO-OPS Data API answered with, beside `Held`, the type of the
function the `held` fixture returns.
"""

from collections.abc import Callable, Sequence
from common.services import Answering, CoopsReading, coops_levels
from datetime        import UTC, datetime
from polars          import DataFrame

from tidemark.gauges.schemas import CoopsLevels
from tidemark.gauges.series  import CoopsSeries, ErddapRequest, Range, Series
from tidemark.storage.store  import Store

type Held = Callable[..., list[CoopsSeries]]


def saved(
    series    : Series,
    *,
    covered   : Range         = Range.whole(datetime(2025, 6, 3, tzinfo=UTC)),
    readings  : DataFrame,
    variables : Sequence[str] = ("navd88_meters", "time")
):
    """
    Saves `readings` as the answer to `covered`, beside the `manifest.json`
    a fetch asking for `variables` would record, which are the columns of
    the unflagged dataset `erddap_info` builds unless a case names others.
    """
    Store().prepare(
        series.directory,
        ErddapRequest(dataset=series.station, variables=list(variables))
    )
    readings.write_parquet(series.directory / covered.name)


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
