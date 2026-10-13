"""
Defines the fixtures the gauge tests share, meaning `bath`, the series of
the Hohonu gauge at Bath, `june`, the span its readings fall inside, and
`stocked`, which saves one reading of that series.
"""

from common.series   import saved, utc
from common.services import erddap_readings
from datetime        import date
from pytest          import fixture

from tidemark.gauges.ranges   import Range
from tidemark.gauges.series   import ErddapSeries
from tidemark.pipeline.config import Span
from tidemark.storage.store   import Store


@fixture
def bath(data: Store) -> ErddapSeries:
    """
    Poses the series of the Hohonu gauge at Bath, with its files under the
    data root `data` owns.
    """
    return ErddapSeries(station="Hohonu_tide_Bath_ME")


@fixture(scope="session")
def june() -> Span:
    """
    Poses the first two days of June 2025, which every reading
    `erddap_readings` builds from a few minutes falls inside.
    """
    return Span(date(2025, 6, 1), date(2025, 6, 2))


@fixture
def stocked(bath: ErddapSeries) -> Range:
    """
    Saves one reading of Bath, at midnight on 2025-06-01, as the answer to
    its whole series up to 2025-06-03.

    Returns:
        The range that answer covers.
    """
    covered = Range.whole(utc(2025, 6, 3))
    saved(bath, covered=covered, readings=erddap_readings([0.2], [0]))

    return covered
