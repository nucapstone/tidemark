"""
Pins the `warming` step of the air temperature fit, covering the series it
reads, the days it reads them over, the station whose air temperature it
reads, and the passes it measures the error at.
"""

from common.series import utc
from datetime      import date
from polars        import DataFrame
from pytest        import MonkeyPatch, mark, param, raises
from types         import SimpleNamespace

from tidemark.analysis.matchup.changes  import Changes
from tidemark.analysis.pipeline.config  import PipelineConfig, Span
from tidemark.analysis.temperature      import steps
from tidemark.analysis.temperature.fits import Warming
from tidemark.sources.gauges.ranges     import Extent

CUTLER     = "NWLON_8411060"
RADAR      = "Hohonu_tide_Machias_radar"
ULTRASONIC = "Hohonu_tide_Machias_ultrasonic"


def held(
    read    : list[tuple[str, object]],
    station : str,
    *,
    air     : bool = True
) -> SimpleNamespace:
    """
    Stands in for the snapshot of `station`'s series held from 1 June to
    30 June 2025, its air temperature held where `air` says so, whose reads
    append the station and the span to `read`.
    """
    return SimpleNamespace(
        paths  = [station],
        record = SimpleNamespace(
            air = SimpleNamespace(
                frame  = lambda: read.append((station, "air")) or station,
                ranges = SimpleNamespace(held=[station] if air else [])
            ),
            frame  = lambda span: read.append((station, span)) or station,
            ranges = SimpleNamespace(
                extent = Extent(first=utc(2025, 6, 1), last=utc(2025, 6, 30, 23))
            ),
            station = station
        )
    )


@mark.parametrize(
    "stations, air",
    [
        param((CUTLER, RADAR), True, id="no ultrasonic series"),
        param((RADAR, ULTRASONIC), True, id="no Cutler series"),
        param((CUTLER, RADAR, ULTRASONIC), False, id="no air temperature")
    ]
)
def test_each_table_is_empty_where_the_fetch_kept_too_little(
    air         : bool,
    monkeypatch : MonkeyPatch,
    stations    : tuple[str, ...]
):
    """
    Asserts that `warming` returns each table empty and reads nothing where
    the fetch kept either Machias series, Cutler's series, or Cutler's air
    temperature not at all.
    """
    read: list[tuple[str, object]] = []
    monkeypatch.setattr(steps, "CoopsSeries", SimpleNamespace)

    warmed = steps.warming(
        config  = PipelineConfig(),
        heights = DataFrame({"station": [], "time": []}),
        series  = [held(read, station, air=air) for station in stations]
    )

    assert {table: frame.height for table, frame in warmed.items()} == {
        "correction"  : 0,
        "sensitivity" : 0,
        "sizes"       : 0
    }
    assert read == []


def test_an_air_station_that_is_no_noaa_station_is_refused():
    """
    Asserts that `warming` raises where the series filed under Cutler's
    key is not a NOAA station's, since only a NOAA station holds air
    temperature.
    """
    read: list[tuple[str, object]] = []

    with raises(TypeError, match="no NOAA station"):
        steps.warming(
            config  = PipelineConfig(),
            heights = DataFrame({"station": [], "time": []}),
            series  = [held(read, station) for station in (CUTLER, RADAR, ULTRASONIC)]
        )


def test_the_step_differences_machias_over_its_days_beside_cutler_and_its_passes(
    monkeypatch: MonkeyPatch
):
    """
    Asserts that `warming` reads both Machias series over the days the
    ultrasonic series holds, reads Cutler's air temperature, and measures
    the sizes at the passes over the ultrasonic gauge alone.
    """
    read    : list[tuple[str, object]] = []
    sampled : list[list]               = []
    paired  : list[dict]               = []
    stand_in = SimpleNamespace(
        correction  = lambda config: "correction",
        sensitivity = lambda config: "sensitivity",
        sizes       = lambda passes: sampled.append(list(passes)) or "sizes",
        station     = ULTRASONIC
    )
    monkeypatch.setattr(steps, "CoopsSeries", SimpleNamespace)
    monkeypatch.setattr(
        Warming,
        "paired_from",
        classmethod(lambda cls, **given: paired.append(given) or stand_in)
    )
    heights = DataFrame(
        {
            "station" : [ULTRASONIC, RADAR, ULTRASONIC],
            "time"    : [utc(2025, 6, 2), utc(2025, 6, 3), utc(2025, 6, 4)]
        }
    )

    warmed = steps.warming(
        config  = PipelineConfig(),
        heights = heights,
        series  = [held(read, station) for station in (CUTLER, RADAR, ULTRASONIC)]
    )
    span = Span(date(2025, 6, 1), date(2025, 6, 30))

    assert sorted(read, key=str) == sorted(
        [(CUTLER, "air"), (RADAR, span), (ULTRASONIC, span)],
        key = str
    )
    assert paired == [
        {
            "air"        : CUTLER,
            "changes"    : Changes.shipped().touching(ULTRASONIC, RADAR),
            "config"     : PipelineConfig(),
            "reference"  : RADAR,
            "ultrasonic" : ULTRASONIC
        }
    ]
    assert sampled == [[utc(2025, 6, 2), utc(2025, 6, 4)]]
    assert warmed == {
        "correction"  : "correction",
        "sensitivity" : "sensitivity",
        "sizes"       : "sizes"
    }
