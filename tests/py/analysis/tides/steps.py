"""
Pins the `checks` step of the tide fit, covering the record length it sets
for each low-cost gauge whose fit it measures against NOAA's constants, the
`modeled` step, covering the fitted tide less the FES tide at each gauge,
the `heads` step, covering the gauges whose pixels it reads and what it
hands `Heads`, and the `gomofs` step, covering the gauges it snapshots.
"""

from datetime import UTC, datetime
from math     import sqrt
from polars   import DataFrame
from pytest   import MonkeyPatch, approx
from types    import SimpleNamespace

from tidemark.analysis.matchup.frames  import TraceSchema
from tidemark.analysis.pipeline.config import Head, HeadSource, Level, PipelineConfig, Span
from tidemark.analysis.tides           import steps
from tidemark.sources.gauges.catalog   import Catalog
from tidemark.sources.gauges.ranges    import Extent

BATH   = "Hohonu_tide_Bath_ME"
FORE   = "Hohonu_tide_Fore_River_Portland_ME"
GMRI   = "Hohonu_tide_GMRI_Pier_Portland_ME"
JORDAN = "Hohonu_tide_Jordans_Pier_ME"
NOAA   = "NWLON_8418150"


def test_a_gauge_whose_samples_all_lie_over_land_has_no_fes_tide():
    """
    Asserts that the traces hold a pass whose samples all lie over the
    product's land cells with an empty FES tide, and that `modeled` reads no
    pass at a gauge every pass of which is one.
    """
    traces = DataFrame(
        {
            "cycle_number" : 1,
            "pass_number"  : range(5),
            "product"      : "l3",
            "station"      : [FORE, FORE, GMRI, GMRI, GMRI],
            "tide_fes"     : [None, None, None, 0.3, 0.4],
            "tide_navd88"  : [0.7, -0.4, 0.2, 0.4, 0.7]
        }
    )

    TraceSchema.to_schema().columns["tide_fes"].validate(traces)

    assert steps.modeled(traces).rows() == [(GMRI, approx(sqrt(0.02)), approx(0.2), 2)]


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
            "cycle_number" : 1,
            "pass_number"  : range(6),
            "product"      : "l3",
            "station"      : [FORE, FORE, FORE, GMRI, GMRI, NOAA],
            "tide_fes"     : [0.5, -0.5, 0.2, 0.1, 0.3, 0.0],
            "tide_navd88"  : [0.7, -0.4, None, 0.4, None, 0.1]
        }
    )

    assert steps.modeled(traces).rows() == [
        (FORE, approx(sqrt(0.005)), approx(0.15), 2)
    ]


def test_the_gomofs_step_snapshots_each_gauge_read_from_gomofs(data: object):
    """
    Asserts that `gomofs` snapshots GoMOFS's levels around each gauge whose
    head reads GoMOFS and then around each gauge the sweep scores, and
    around no other.
    """
    config = PipelineConfig(
        heads = {
            FORE : Head(source=HeadSource.GOMOFS),
            NOAA : Head(source=HeadSource.NOAA, station="8423898")
        },
        scored_anchors = [NOAA],
        spread_gauges  = []
    )
    stations = DataFrame(
        {
            "latitude"  : [43.6, 43.66, 43.7],
            "longitude" : [-70.3, -70.25, -70.2],
            "station"   : [FORE, NOAA, JORDAN]
        }
    )

    assert [each.record.station for each in steps.gomofs(config, stations)] == [
        FORE, NOAA
    ]


def test_the_heads_step_reads_no_sample_where_no_head_reads_a_pixel_source(
    monkeypatch: MonkeyPatch
):
    """
    Asserts that `heads` reads no sample where every head reads from NOAA,
    handing `Heads` an empty frame of pixels.
    """
    given: dict[str, object] = {}

    def stub(**arguments: object) -> SimpleNamespace:
        """
        Records what `Heads` is given and answers with the frame it reads.
        """
        given.update(arguments)

        return SimpleNamespace(frame="frame")

    def unread(*arguments: object):
        """
        Fails the test, since no sample is to be read.
        """
        raise AssertionError(arguments)

    monkeypatch.setattr(steps, "Heads", stub)

    steps.heads(
        config = PipelineConfig(
            heads = {JORDAN: Head(source=HeadSource.NOAA, station="8423898")}
        ),
        ec2015  = SimpleNamespace(record="database"),
        geoid   = SimpleNamespace(record="geoid"),
        gomofs  = [],
        heights = DataFrame(
            schema = ["station", "cycle_number", "pass_number", "product", "time"]
        ),
        predictions = [],
        samples     = SimpleNamespace(
            record = SimpleNamespace(referenced=unread),
            paths  = []
        ),
        series   = [],
        stations = DataFrame({"station": [JORDAN]})
    )

    assert given["pixels"].collect().is_empty()


def test_the_heads_step_reads_the_pixels_of_the_gauges_read_from_a_pixel_source(
    monkeypatch: MonkeyPatch
):
    """
    Asserts that `heads` reads through `Samples.referenced`, on the geoid
    its snapshot holds, the pixels of each gauge whose head reads EC2015,
    FES2022, or GoMOFS and of no gauge read from NOAA, and hands `Heads`
    the predictions, the series, and GoMOFS's levels by their stations, each
    pass's keys beside its time, one row for each pass whichever levels of
    product give it a height, and those pixels.
    """
    kept  : list[object]      = []
    given : dict[str, object] = {}
    config = PipelineConfig(
        heads = {
            JORDAN : Head(
                fitted = Span(datetime(2025, 6, 1).date(), datetime(2025, 7, 1).date()),
                source = HeadSource.EC2015
            ),
            FORE   : Head(source=HeadSource.GOMOFS),
            NOAA   : Head(source=HeadSource.NOAA, station="8423898"),
            BATH   : Head(source=HeadSource.FES)
        }
    )

    def stub(**arguments: object) -> SimpleNamespace:
        """
        Records what `Heads` is given and answers with the frame it reads.
        """
        given.update(arguments)

        return SimpleNamespace(frame="frame")

    monkeypatch.setattr(steps, "Heads", stub)

    pixels = DataFrame(
        {
            "cycle_number" : [1, 2],
            "pass_number"  : [2, 2],
            "station"      : [JORDAN, JORDAN]
        }
    )
    taken = SimpleNamespace(
        record = SimpleNamespace(
            referenced = lambda config, geoid, stations, tables: kept.extend(
                [geoid, tables, *stations["station"]]
            ) or pixels
        ),
        paths = ["samples"]
    )
    heights = DataFrame(
        {
            "cycle_number" : [1, 1, 1],
            "extra"        : [0, 0, 0],
            "pass_number"  : [2, 2, 3],
            "product"      : [Level.L2, Level.L3, Level.L2],
            "station"      : [JORDAN, JORDAN, JORDAN],
            "time"         : [datetime(2025, 8, 1, tzinfo=UTC)] * 3
        }
    )
    stations = DataFrame({"station": [JORDAN, NOAA, FORE, BATH]})

    result = steps.heads(
        config      = config,
        ec2015      = SimpleNamespace(record="database"),
        geoid       = SimpleNamespace(record="geoid"),
        gomofs      = [SimpleNamespace(record=SimpleNamespace(station=FORE))],
        heights     = heights,
        predictions = [SimpleNamespace(record=SimpleNamespace(station="8423898"))],
        samples     = taken,
        series      = [SimpleNamespace(record=SimpleNamespace(station=JORDAN))],
        stations    = stations
    )

    assert result == "frame"
    assert kept == ["geoid", ["samples"], JORDAN, FORE, BATH]
    assert given["pixels"].collect().equals(pixels)
    assert given["config"] is config
    assert given["database"] == "database"
    assert given["stations"] is stations
    assert given["passes"].columns == ["station", "cycle_number", "pass_number", "time"]
    assert given["passes"]["pass_number"].sort().to_list() == [2, 3]
    assert list(given["predictions"]) == ["8423898"]
    assert list(given["series"]) == [JORDAN]
    assert list(given["nowcasts"]) == [FORE]
