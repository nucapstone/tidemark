"""
Defines the fixtures the gauge tests share, meaning `bath`, the series
of the Hohonu gauge at Bath, `june`, the span its readings fall inside,
`measured`, which answers what a NOAA station without a NAVD 88 tie asks to
measure its offset, `stocked`, which saves one reading of that series, and
`vendor`, which hands a case each vendor the station catalog declares.
"""

from common.series   import saved, utc
from common.services import Answering, coops_sheet, erddap_readings, vdatum_answer
from datetime        import date
from pytest          import FixtureRequest, fixture

from tidemark.analysis.geodesy.schemas import NgsMarks, VdatumConversion
from tidemark.analysis.pipeline.config import Span
from tidemark.sources.gauges.ranges    import Range
from tidemark.sources.gauges.schemas   import CoopsSheet
from tidemark.sources.gauges.series    import ErddapSeries
from tidemark.sources.gauges.vendors   import Vendor
from tidemark.sources.storage.store    import Store


@fixture
def bath(clone: Store) -> ErddapSeries:
    """
    Poses the series of the Hohonu gauge at Bath, with its files under the
    data root `clone` makes a git clone, whose revision a fetch records.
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
def measured(answering: Answering, request: FixtureRequest):
    """
    Answers the requests a NOAA station whose datum table lists no NAVD 88
    sends to measure its offset with a bench mark sheet listing no mark, no
    NGS mark, and VDatum's offset at Bar Harbor, or the answer a case names
    for VDatum through an indirect parameter, so a case about anything else
    reads the station as VDatum places it.
    """
    answering(CoopsSheet, coops_sheet())
    answering(NgsMarks)
    answering(VdatumConversion, getattr(request, "param", vdatum_answer()))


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


@fixture(params=Vendor.known().values(), ids=list(Vendor.known()))
def vendor(request: FixtureRequest) -> Vendor:
    """
    Hands a case each vendor `Vendor.known` declares, one case per vendor,
    named for its prefix.
    """
    return request.param
