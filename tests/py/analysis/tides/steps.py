"""
Pins the `checks` step of the tide fit, covering the record length it sets
for each low-cost gauge whose fit it measures against NOAA's constants, the
`heads` step, covering the gauges whose pixels it reads and what it hands
`Heads`, and the `gomofs` step, covering the gauges it snapshots.
"""

from datetime import UTC, datetime
from polars   import DataFrame, LazyFrame, col
from pytest   import MonkeyPatch, approx
from types    import SimpleNamespace

from tidemark.analysis.pipeline.config import Head, HeadSource, PipelineConfig, Span
from tidemark.analysis.tides           import steps
from tidemark.sources.gauges.catalog   import Catalog
from tidemark.sources.gauges.ranges    import Extent

BATH   = "Hohonu_tide_Bath_ME"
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


def test_the_heads_step_reads_the_pixels_of_the_gauges_read_from_a_pixel_source(
    monkeypatch: MonkeyPatch
):
    """
    Asserts that `heads` keeps the pixels of each gauge whose head reads
    EC2015, FES2022, or GoMOFS and of no gauge read from NOAA, and hands
    `Heads` the predictions, the series, and GoMOFS's levels by their
    stations, each pass's keys beside its time, and the pixels in the order
    the `heights` step reads them, moved onto NAVD 88 through the frame
    change and the geoid, whose stand-in here adds 28 m.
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

    pixels = LazyFrame(
        {
            "cycle_number"     : [2, 1],
            "height_ellipsoid" : [-28.0, -27.5],
            "latitude"         : [43.6, 43.6],
            "longitude"        : [-70.2, -70.2],
            "pass_number"      : [2, 2],
            "station"          : [JORDAN, JORDAN],
            "time"             : [datetime(2025, 8, 1, tzinfo=UTC)] * 2
        }
    )
    taken = SimpleNamespace(
        record = SimpleNamespace(
            taken = lambda config, stations, paths: kept.extend(
                stations["station"]
            ) or pixels
        ),
        paths = []
    )
    geoid = SimpleNamespace(
        record = SimpleNamespace(
            to_navd88 = lambda frame: frame.with_columns(
                height_navd88 = col("height_nad83") + 28.0
            )
        )
    )
    heights = DataFrame(
        {
            "cycle_number" : [1],
            "extra"        : [0],
            "pass_number"  : [2],
            "station"      : [JORDAN],
            "time"         : [datetime(2025, 8, 1, tzinfo=UTC)]
        }
    )
    stations = DataFrame({"station": [JORDAN, NOAA, FORE, BATH]})

    result = steps.heads(
        config      = config,
        ec2015      = SimpleNamespace(record="database"),
        geoid       = geoid,
        gomofs      = [SimpleNamespace(record=SimpleNamespace(station=FORE))],
        heights     = heights,
        predictions = [SimpleNamespace(record=SimpleNamespace(station="8423898"))],
        samples     = taken,
        series      = [SimpleNamespace(record=SimpleNamespace(station=JORDAN))],
        stations    = stations
    )

    assert result == "frame"
    assert kept == [JORDAN, FORE, BATH]
    assert given["pixels"].select(
        "cycle_number",
        moved = col("height_navd88") - col("frame_shift") - col("height_ellipsoid")
    ).collect().rows() == [(1, approx(28.0)), (2, approx(28.0))]
    assert given["config"] is config
    assert given["database"] == "database"
    assert given["stations"] is stations
    assert given["passes"].columns == ["station", "cycle_number", "pass_number", "time"]
    assert list(given["predictions"]) == ["8423898"]
    assert list(given["series"]) == [JORDAN]
    assert list(given["nowcasts"]) == [FORE]
