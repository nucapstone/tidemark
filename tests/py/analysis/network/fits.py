"""
Pins the network fit, covering the elevations, offsets, and tilts it
recovers from heights built from known ones, the gauge it marks where no
anchor reaches it, the bad pass it will not follow, and the elevation it
reads at each gauge held out.
"""

from numpy        import isnan
from numpy.random import default_rng
from polars       import DataFrame, col
from pytest       import approx, fixture

from tidemark.analysis.network.fits import Network

ANCHORS    = ("A", "B")
ELEVATIONS = {
    "A" : 1.0,
    "B" : -0.5,
    "C" : 2.0,
    "D" : 0.3,
    "E" : 4.0,
    "F" : -1.2
}


@fixture(scope="module")
def network() -> Network:
    """
    Builds a network of six gauges over 60 passes, `A` and `B` anchors
    and `F` crossing passes none of the others do, each level the gauge's
    elevation plus its pass's offset and tilt and a little noise, with one
    pass at `C` far off.
    """
    rng  = default_rng(7)
    rows = []

    for index in range(60):
        offset, tilt = rng.normal(0, 0.05), rng.normal(0, 0.002)

        for station in "ABCDE":
            cross = float(rng.uniform(10, 60) * rng.choice([-1, 1]))
            rows.append(
                {
                    "cross_track"  : cross,
                    "cycle_number" : index // 10,
                    "pass_number"  : index % 10,
                    "scale"        : 0.01,
                    "level": ELEVATIONS[station] + offset + tilt * cross + rng.normal(
                        0,
                        0.01
                    ),
                    "station": station
                }
            )

    for index in range(5):
        rows.append(
            {
                "cross_track"  : 20.0,
                "cycle_number" : 9,
                "level"        : ELEVATIONS["F"],
                "pass_number"  : 100 + index,
                "scale"        : 0.01,
                "station"      : "F"
            }
        )

    frame = DataFrame(rows).with_columns(
        level = col("level") + (
            (col("station") == "C") & (col("cycle_number") == 3) & (col(
                "pass_number"
            ) == 4)
        ).cast(float) * 5
    )
    priors = DataFrame(
        {
            "station"   : list(ANCHORS),
            "elevation" : [ELEVATIONS[one] for one in ANCHORS],
            "anchor"    : True,
            "sigma"     : 0.01
        }
    )

    return Network(priors=priors, rows=frame)


def test_a_held_out_gauge_without_a_reference_has_no_coverage(network: Network):
    """
    Asserts a gauge missing from the references reads `None` for `reference`
    and `covered`, while a gauge with one reads whether it falls inside
    the interval.
    """
    held = network.held_out(
        DataFrame({"elevation": [ELEVATIONS["C"]], "station": ["C"]}),
        resamples = 20,
        seed      = 1
    )
    rows = {row["station"]: row for row in held.iter_rows(named=True)}

    assert rows["C"]["reference"] == ELEVATIONS["C"]
    assert rows["C"]["covered"] is not None
    assert rows["D"]["reference"] is None
    assert rows["D"]["covered"] is None


def test_the_elevations_are_recovered_and_the_unreached_gauge_is_marked(
    network: Network
):
    fitted = network.fit(resamples=20, seed=1).sort("station")

    for row in fitted.filter(col("placed")).iter_rows(named=True):
        assert row["elevation"] == approx(ELEVATIONS[row["station"]], abs=0.01)
        assert row["low"] <= row["elevation"] <= row["high"]

    unreached = fitted.filter(col("station") == "F").row(0, named=True)

    assert not unreached["placed"]
    assert isnan(unreached["elevation"])


def test_the_held_out_elevation_is_read_from_the_rest(network: Network):
    held = network.held_out(
        DataFrame(
            {"station": list(ELEVATIONS), "elevation": list(ELEVATIONS.values())}
        ),
        resamples = 20,
        seed      = 1
    ).filter(col("station").is_in(["C", "D", "E"]))

    assert held["elevation"].to_list() == approx(
        [ELEVATIONS[one] for one in held["station"]],
        abs = 0.02
    )
    assert held.filter(col("low") > col("elevation")).is_empty()
    assert held.filter(col("high") < col("elevation")).is_empty()
