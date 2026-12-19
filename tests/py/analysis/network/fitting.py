"""
Pins the passes the network fit keeps and the tables it computes from them,
covering the anchors that fix the zero point, the passes a screen or a
damaged period removes, and the folds that hold each anchor out with the
sensors at its place.
"""

from datetime     import datetime, timedelta
from numpy.random import default_rng
from polars       import DataFrame, col, concat, lit
from pytest       import approx, fixture

from tidemark.analysis.geodesy.geoid   import GeoidGrid
from tidemark.analysis.network.fitting import Fitting

PASSES = 30


@fixture(scope="module")
def tables() -> tuple[DataFrame, DataFrame, DataFrame, DataFrame]:
    """
    Builds the stations, pairs, rows, and residuals of three gauges, `A` and
    `B` anchors and `C` a target, over 30 passes whose heights sit a pass's
    offset above the gauge's level, with the last pass at `C` screened and
    the one before it in a damaged period.
    """
    rng      = default_rng(11)
    stations = DataFrame(
        {
            "anchor"  : [True, True, False],
            "name"    : ["Harbor", "Harbor Two", "Brook"],
            "station" : ["A", "B", "C"]
        }
    )
    pairs, rows = [], []

    for index in range(PASSES):
        offset = rng.normal(0, 0.05)

        for station, level in zip("ABC", (0.0, 0.0, 1.0), strict=True):
            keys = {
                "cycle_number" : index,
                "pass_number"  : 1,
                "product"      : "l3",
                "station"      : station
            }
            pairs.append(
                {
                    **keys,
                    "height_navd88_2010" : level + offset,
                    "residual"           : offset,
                    "spread"             : 0.02,
                    "tide_error"         : None,
                    "time"               : datetime(2026, 1, 1) + timedelta(days=index)
                }
            )
            rows.append(
                {
                    **keys,
                    "cross_track"       : 20.0 + 10 * "ABC".index(station),
                    "damaged"           : station == "C" and index == PASSES - 2,
                    "distance_to_water" : 0.0,
                    "screened"          : station == "C" and index == PASSES - 1
                }
            )

    residuals = DataFrame({"level_sigma": [0.01, 0.01], "station": ["A", "B"]})

    return stations, DataFrame(pairs), DataFrame(rows), residuals


@fixture(scope="module")
def fitting(tables: tuple[DataFrame, ...]) -> Fitting:
    """
    Reads the passes of the three gauges, the anchors measured against zero.
    """
    stations, pairs, rows, residuals = tables

    return Fitting.read(
        pairs      = pairs,
        references = Fitting.anchored(stations),
        residuals  = residuals,
        rows       = rows,
        stations   = stations
    )


def test_a_fit_over_no_kept_pass_holds_no_row(tables: tuple[DataFrame, ...]):
    """
    Asserts the fits and the folds come back empty where every pass is
    screened, rather than failing on the fit of no pass.
    """
    stations, pairs, rows, residuals = tables
    nothing = Fitting.read(
        pairs      = pairs,
        references = Fitting.anchored(stations),
        residuals  = residuals,
        rows       = rows.with_columns(screened=True),
        stations   = stations
    )

    assert nothing.fits(resamples=5, seed=1).is_empty()
    assert nothing.folds(resamples=5, seed=1).is_empty()


def test_a_fold_reads_its_baseline_over_the_passes_it_rests_on(
    tables: tuple[DataFrame, ...]
):
    """
    Asserts an anchor's baseline reads only the passes another gauge outside
    its fold crosses, leaving out the 40 passes it crosses alone, whose
    heights sit 5 m above.
    """
    stations, pairs, rows, residuals = tables

    def alone(frame: DataFrame, **columns: float) -> DataFrame:
        """
        Repeats the first pass at `A` over 40 further cycles.
        """
        first = frame.filter(col("station") == "A").head(1)

        return concat(
            [
                frame,
                *(
                    first.with_columns(
                        cycle_number = lit(
                            PASSES + index,
                            frame.schema["cycle_number"]
                        ),
                        **columns
                    )
                    for index in range(40)
                )
            ]
        )

    folds = Fitting.read(
        pairs      = alone(pairs, height_navd88_2010=5.0),
        references = Fitting.anchored(stations),
        residuals  = residuals,
        rows       = alone(rows),
        stations   = stations
    ).folds(resamples=5, seed=1)

    assert abs(folds.filter(col("station") == "A")["baseline_difference"].item()) < 0.5


def test_a_screened_or_damaged_pass_is_left_out(fitting: Fitting):
    """
    Asserts the target keeps 28 of its 30 passes, the screened and the
    damaged one left out, and each anchor keeps all of its own.
    """
    counts = (
        fitting.passes.group_by("station")
               .len()
               .sort("station")
    )

    assert counts["len"].to_list() == [PASSES, PASSES, PASSES - 2]


def test_only_an_anchor_is_measured_against_a_reference(tables: tuple[DataFrame, ...]):
    """
    Asserts each anchor reads zero as its reference and the target holds
    none.
    """
    references = Fitting.anchored(tables[0])

    assert references["station"].to_list() == ["A", "B"]
    assert references["elevation"].to_list() == [0.0, 0.0]


def test_the_baseline_takes_each_gauges_median_residual(fitting: Fitting):
    """
    Asserts the baseline holds one row per gauge, the passes each rests
    on counted.
    """
    baseline = fitting.baseline(resamples=20, seed=1).sort("station")

    assert baseline["passes"].to_list() == [PASSES, PASSES, PASSES - 2]


def test_the_fit_reads_each_pass_at_its_gauges_level_and_error():
    """
    Asserts a kept pass reads its height raised by its distance to water,
    its error the spread and the tide's error added in quadrature, and an
    anchor's prior the median of its gauge's level sigmas, the geoid's where
    none is held.
    """
    stations = DataFrame(
        {"anchor": [True, True], "name": ["Harbor", "Cove"], "station": ["A", "B"]}
    )
    pairs = DataFrame(
        {
            "cycle_number"       : [1, 1],
            "height_navd88_2010" : [1.0, 2.0],
            "pass_number"        : [1, 1],
            "product"            : ["l3", "l3"],
            "residual"           : [0.0, 0.0],
            "spread"             : [0.04, 0.04],
            "station"            : ["A", "B"],
            "tide_error"         : [0.03, None],
            "time"               : [datetime(2026, 1, 1)] * 2
        }
    )
    rows = DataFrame(
        {
            "cross_track"       : [10.0, 20.0],
            "cycle_number"      : [1, 1],
            "damaged"           : [False, False],
            "distance_to_water" : [0.5, 0.0],
            "pass_number"       : [1, 1],
            "product"           : ["l3", "l3"],
            "screened"          : [False, False],
            "station"           : ["A", "B"]
        }
    )
    read = Fitting.read(
        pairs      = pairs,
        references = Fitting.anchored(stations),
        residuals  = DataFrame(
            {"level_sigma": [0.01, 0.02, 0.5], "station": ["A", "A", "A"]}
        ),
        rows     = rows,
        stations = stations
    )

    assert read.passes["level"].to_list() == approx([1.5, 2.0])
    assert read.passes["scale"].to_list() == approx([0.05, 0.04])
    assert read.priors.sort("station")["sigma"].to_list() == approx(
        [0.02, GeoidGrid.SIGMA]
    )


def test_the_folds_hold_out_only_the_gauges_with_a_reference(fitting: Fitting):
    """
    Asserts the folds hold each anchor out against zero, the target having
    no reference, and the difference is the held-out elevation less it.
    """
    folds = fitting.folds(resamples=20, seed=1)

    assert set(folds["station"]) <= {"A", "B"}
    assert folds["role"].unique().to_list() == ["anchor"]
    assert folds["difference"].to_list() == approx(
        (folds["elevation"] - folds["reference"]).to_list()
    )
    assert folds.select(col("baseline_difference").is_not_null().all()).item()


def test_the_network_splits_a_changed_gauge_into_eras_from_pass_times():
    """
    Asserts `Fitting.network` forwards pass instants so `Network.system`
    assigns separate era elevations across a shipped sensor raise.
    """
    ultra    = "Hohonu_tide_Machias_ultrasonic"
    stations = DataFrame(
        {
            "anchor"  : [True, True, False],
            "name"    : ["Eastport", "Cutler", "Machias"],
            "station" : ["A", "B", ultra]
        }
    )
    instants = [datetime(2024, 9, 20) + timedelta(days=step) for step in range(5)] + [
        datetime(2024, 10, 10) + timedelta(days=step) for step in range(5)
    ]
    pairs, rows = [], []

    for index, instant in enumerate(instants):
        for station, across in zip(("A", "B", ultra), (-30.0, 30.0, 10.0), strict=True):
            keys = {
                "cycle_number" : index,
                "pass_number"  : 1,
                "product"      : "l3",
                "station"      : station
            }
            level = 0.0 if station != ultra else 4.1 if index < 5 else 5.1
            pairs.append(
                {
                    **keys,
                    "height_navd88_2010" : level,
                    "residual"           : 0.0,
                    "spread"             : 0.01,
                    "tide_error"         : None,
                    "time"               : instant
                }
            )
            rows.append(
                {
                    **keys,
                    "cross_track"       : across,
                    "damaged"           : False,
                    "distance_to_water" : 0.0,
                    "screened"          : False
                }
            )

    read = Fitting.read(
        pairs      = DataFrame(pairs),
        references = Fitting.anchored(stations),
        residuals  = DataFrame({"level_sigma": [0.01, 0.01], "station": ["A", "B"]}),
        rows       = DataFrame(rows),
        stations   = stations
    )
    fitted = read.fits(resamples=5, seed=1).filter(col("station") == ultra).row(
        0,
        named = True
    )

    assert read.network.system.eras == [("A", 0), ("B", 0), (ultra, 0), (ultra, 1)]
    assert fitted["elevation"] == approx(5.1, abs=0.01)
    assert fitted["passes"] == 5


def test_the_places_name_each_gauge_by_its_catalog_name(fitting: Fitting):
    """
    Asserts the places map each gauge to its catalog name, so gauges sharing
    a name are held out together.
    """
    assert dict(fitting.places) == {"A": "Harbor", "B": "Harbor Two", "C": "Brook"}
