"""
Pins the `warming` step of the air temperature fit, covering the pairs it
reads, the gauges it leaves out, the station whose air temperature each pair
reads, and the passes it measures each error at.
"""

from common.series import utc
from polars        import DataFrame, String
from pytest        import MonkeyPatch, approx, mark, param
from types         import SimpleNamespace

from tidemark.analysis.pipeline.config    import PipelineConfig
from tidemark.analysis.temperature        import steps
from tidemark.analysis.temperature.fits   import Warming
from tidemark.analysis.temperature.frames import CorrectionSchema, SensitivitySchema, SizeSchema
from tidemark.sources.gauges.frames       import KEY

BATH       = "Hohonu_tide_Bath_ME"
CUTLER     = "NWLON_8411060"
DROPPED    = "Hohonu_tide_Scarborough_ME"
PORTLAND   = "NWLON_8418150"
RADAR      = "Hohonu_tide_Machias_radar"
ULTRASONIC = "Hohonu_tide_Machias_ultrasonic"

STATIONS = DataFrame(
    {
        "anchor"    : [False, True, False, True, False, False],
        "latitude"  : [43.9, 44.6, 43.6, 43.7, 44.7, 44.7],
        "longitude" : [-69.8, -67.2, -70.3, -70.2, -67.5, -67.5],
        "sensor"    : [None, "acoustic", None, "microwave", "radar", "ultrasonic"],
        KEY         : [BATH, CUTLER, DROPPED, PORTLAND, RADAR, ULTRASONIC]
    },
    schema_overrides = {"sensor": String}
)


class Coops(SimpleNamespace):
    """
    Stands in for a NOAA station's series.
    """


def held(station: str, *, air: bool = True) -> SimpleNamespace:
    """
    Stands in for the snapshot of `station`'s series, a NOAA station's where
    its key opens on `NWLON`, its air temperature held where `air` is true.
    """
    return SimpleNamespace(
        paths  = [station],
        record = (Coops if station.startswith("NWLON") else SimpleNamespace)(
            air = SimpleNamespace(
                ranges = SimpleNamespace(held=[station] if air else [])
            ),
            station = station
        )
    )


def test_a_pair_the_pairing_gives_none_for_adds_no_rows(monkeypatch: MonkeyPatch):
    """
    Asserts that `warming` leaves out each table's rows for a gauge whose
    pairing `Warming.between` gives as `None`, and measures no sizes for it.
    """
    tables, _, sampled = warmed(
        monkeypatch = monkeypatch,
        skipped     = (BATH,),
        stations    = (BATH, CUTLER, DROPPED, PORTLAND, RADAR, ULTRASONIC)
    )

    assert [frame[KEY][0] for frame in tables["sensitivity"]] == [
        ULTRASONIC, RADAR, ULTRASONIC
    ]
    assert [utc(2025, 6, 5)] not in sampled


def test_the_step_pairs_machias_and_each_kept_gauge_with_its_nearest_station(
    monkeypatch: MonkeyPatch
):
    """
    Asserts that `warming` pairs the Machias ultrasonic gauge with the radar
    beside Cutler's air temperature, and each kept low-cost gauge, the radar
    among them, with its nearest station holding air, leaving out the gauge
    the lab drops, and measures each pairing's sizes at its own gauge's
    passes.
    """
    tables, pairs, sampled = warmed(
        monkeypatch = monkeypatch,
        stations    = (BATH, CUTLER, DROPPED, PORTLAND, RADAR, ULTRASONIC)
    )

    assert [(pair[KEY], pair["reference"], pair["air_station"]) for pair in pairs] == [
        (ULTRASONIC, RADAR, CUTLER),
        (BATH, PORTLAND, PORTLAND),
        (RADAR, CUTLER, CUTLER),
        (ULTRASONIC, CUTLER, CUTLER)
    ]
    assert pairs[0]["reference_distance_m"] == approx(0)
    assert sampled == [
        [utc(2025, 6, 2), utc(2025, 6, 4)],
        [utc(2025, 6, 5)],
        [utc(2025, 6, 3)],
        [utc(2025, 6, 2), utc(2025, 6, 4)]
    ]
    assert [
        frame.select(KEY, "reference", "sensor").row(0)
        for frame in tables["sensitivity"]
    ] == [
        (ULTRASONIC, RADAR, "ultrasonic"),
        (BATH, PORTLAND, None),
        (RADAR, CUTLER, "radar"),
        (ULTRASONIC, CUTLER, "ultrasonic")
    ]


@mark.parametrize(
    "stations, air",
    [
        param((CUTLER, PORTLAND), True, id="no low-cost series"),
        param((BATH, RADAR, ULTRASONIC), True, id="no NOAA series"),
        param((BATH, CUTLER, RADAR, ULTRASONIC), False, id="no air temperature")
    ]
)
def test_each_table_is_empty_where_the_fetch_kept_too_little(
    air         : bool,
    monkeypatch : MonkeyPatch,
    stations    : tuple[str, ...]
):
    """
    Asserts that `warming` reads no pair and stacks no rows where the fetch
    kept no low-cost series, no NOAA station's series, or no station's air
    temperature.
    """
    tables, pairs, _ = warmed(monkeypatch, stations, air=air)

    assert pairs == []
    assert tables == {"correction": [], "sensitivity": [], "sizes": []}


def warmed(
    monkeypatch : MonkeyPatch,
    stations    : tuple[str, ...],
    *,
    air         : bool            = True,
    skipped     : tuple[str, ...] = ()
) -> tuple[dict, list[dict], list[list]]:
    """
    Runs `warming` over the series of `stations`, each NOAA station's air
    temperature held where `air` is true, with `Warming.between` standing
    in for a pairing whose tables each name the pair, and giving `None` for
    each gauge `skipped` names.

    Returns:
        The tables, each pair `between` read, and the pass instants each
        pairing measured its sizes at.
    """
    pairs   : list[dict] = []
    sampled : list[list] = []

    def between(cls: type, config: PipelineConfig, held: dict, pair: dict) -> object:
        """
        Records `pair` and stands in for its pairing.
        """
        pairs.append(pair)
        named = {"reference": pair["reference"], KEY: pair[KEY]}

        return None if pair[KEY] in skipped else SimpleNamespace(
            correction  = lambda config: DataFrame(named),
            sensitivity = lambda config: DataFrame(named | {"term": "air"}),
            sizes   = lambda passes: sampled.append(list(passes)) or DataFrame(named),
            station = pair[KEY]
        )

    monkeypatch.setattr(steps, "CoopsSeries", Coops)
    monkeypatch.setattr(Warming, "between", classmethod(between))
    for schema in (CorrectionSchema, SensitivitySchema, SizeSchema):
        monkeypatch.setattr(
            schema,
            "stacked",
            classmethod(lambda cls, frames: list(frames))
        )

    tables = steps.warming(
        config  = PipelineConfig(),
        heights = DataFrame(
            {
                "cycle_number" : [1, 1, 1, 1, 1],
                "pass_number"  : [1, 1, 2, 3, 4],
                "product"      : ["l2", "l3", "l2", "l2", "l2"],
                KEY            : [ULTRASONIC, ULTRASONIC, RADAR, ULTRASONIC, BATH],
                "time"         : [
                    utc(2025, 6, 2),
                    utc(2025, 6, 2),
                    utc(2025, 6, 3),
                    utc(2025, 6, 4),
                    utc(2025, 6, 5)
                ]
            }
        ),
        ratings  = SimpleNamespace(dropped=[DROPPED]),
        series   = [held(station, air=air) for station in stations],
        stations = STATIONS
    )

    return tables, pairs, sampled
