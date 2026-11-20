"""
Pins the `checks` step of the tide fit, covering the record length it sets
for each low-cost gauge whose fit it measures against NOAA's constants,
and the `modeled` step, covering the fitted tide less the FES tide at each
gauge.
"""

from datetime import UTC, datetime
from math     import sqrt
from polars   import DataFrame
from pytest   import MonkeyPatch, approx
from types    import SimpleNamespace

from tidemark.analysis.tides         import steps
from tidemark.sources.gauges.catalog import Catalog
from tidemark.sources.gauges.ranges  import Extent

FORE   = "Hohonu_tide_Fore_River_Portland_ME"
GMRI   = "Hohonu_tide_GMRI_Pier_Portland_ME"
JORDAN = "Hohonu_tide_Jordans_Pier_ME"
NOAA   = "NWLON_8418150"


def test_each_gauge_is_as_long_as_the_days_its_series_holds_among_its_passes(
    catalog     : Catalog,
    monkeypatch : MonkeyPatch
):
    """
    Asserts that `checks` sets each low-cost gauge's record as the days its
    series holds between its first pass and its last, both ends included,
    leaving out an anchor, a gauge the lab drops, a gauge whose series
    holds no day among its passes, and a gauge whose series the fetch did
    not keep.
    """
    asked: list[dict[str, int]] = []
    shown = SimpleNamespace(
        references = DataFrame(),
        shortened  = lambda lengths: asked.append(lengths) or DataFrame()
    )
    monkeypatch.setattr(steps, "gathered", lambda gauges, read: [read(shown)])
    heights = DataFrame(
        {
            "station" : [FORE, FORE, FORE, GMRI, GMRI, JORDAN, NOAA, NOAA],
            "time"    : [
                datetime(2025, 1, 1, 15, tzinfo=UTC),
                datetime(2025, 1, 5, 2, tzinfo=UTC),
                datetime(2025, 1, 10, 23, tzinfo=UTC),
                datetime(2025, 1, 4, 12, tzinfo=UTC),
                datetime(2025, 1, 20, 12, tzinfo=UTC),
                datetime(2025, 3, 1, 12, tzinfo=UTC),
                datetime(2025, 1, 1, 12, tzinfo=UTC),
                datetime(2025, 2, 1, 12, tzinfo=UTC)
            ]
        }
    )
    held = {
        FORE   : (datetime(2025, 1, 3, tzinfo=UTC), datetime(2025, 2, 1, tzinfo=UTC)),
        GMRI   : (datetime(2025, 1, 1, tzinfo=UTC), datetime(2025, 2, 1, tzinfo=UTC)),
        JORDAN : (datetime(2025, 4, 1, tzinfo=UTC), datetime(2025, 5, 1, tzinfo=UTC)),
        NOAA   : (datetime(2020, 1, 1, tzinfo=UTC), datetime(2026, 1, 1, tzinfo=UTC))
    }
    kept = [
        SimpleNamespace(
            paths  = [object()],
            record = SimpleNamespace(
                ranges  = SimpleNamespace(extent=Extent(first=first, last=last)),
                station = station
            )
        )
        for station, (first, last) in held.items()
    ]

    steps.checks(
        harmonics = SimpleNamespace(years=lambda station: []),
        heights   = heights,
        ratings   = SimpleNamespace(dropped=[GMRI]),
        series    = kept,
        stations  = catalog.stations
    )

    assert asked == [{FORE: 8}]


def test_each_gauge_sets_its_fitted_tide_against_the_fes_tide_at_its_passes():
    """
    Asserts that `modeled` gives each gauge the mean and the standard
    deviation over its passes of the fitted tide less the FES tide, leaving
    out each pass no tide was fit at and each gauge left with one pass.
    """
    traces = DataFrame(
        {
            "station"     : [FORE, FORE, FORE, GMRI, GMRI, NOAA],
            "tide_fes"    : [0.5, -0.5, 0.2, 0.1, 0.3, 0.0],
            "tide_navd88" : [0.7, -0.4, None, 0.4, None, 0.1]
        }
    )

    assert steps.modeled(traces).rows() == [
        (FORE, approx(sqrt(0.005)), approx(0.15), 2)
    ]
