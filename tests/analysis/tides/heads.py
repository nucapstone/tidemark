"""
Pins the head of each pass, covering the head NOAA's predicted tides give,
the head EC2015 carries from a gauge's fitted constants to each pixel, the
fitted days a pass may not fall inside, a gauge NOAA does not operate, and
the stations whose predictions a fetch keeps.
"""

from common.series import utc
from common.tides  import TIDED, tidal
from copy          import deepcopy
from datetime      import date, timedelta
from numpy         import array, deg2rad, exp, median
from polars        import DataFrame, LazyFrame, Series
from pytest        import MonkeyPatch, approx, fixture, raises
from time_machine  import travel
from utide         import reconstruct

from tidemark.analysis.pipeline.config   import Head, HeadSource, PipelineConfig, Span
from tidemark.analysis.tides.databases   import Mesh, TidalDatabase
from tidemark.analysis.tides.heads       import Heads, fitted, predicted
from tidemark.sources.gauges.frames      import KEY
from tidemark.sources.gauges.predictions import CoopsPredictions

FITTED = Span(date(2025, 6, 1), date(2025, 7, 15))
LATER  = utc(2025, 7, 25, 3)
PLACE  = {
    "coops_id"  : [None],
    "latitude"  : [43.9],
    "longitude" : [-69.8],
    KEY         : [TIDED]
}
SEAVEY = "NWLON_8419870"
TURNED = 2 * exp(1j * deg2rad(30))
"""
How far the pixels' constants differ from the gauge's, twice the amplitude
and 30 degrees later.
"""


@fixture
def heads(data: object, monkeypatch: MonkeyPatch) -> Heads:
    """
    Sets two passes over the gauge `tidal` saves readings of beside an
    EC2015 mesh of two elements, one around the gauge and one around its
    pixels, whose constants differ by `TURNED`, and the head reading EC2015
    with the gauge's constants fitted over `FITTED`.
    """
    series, _ = tidal(days=60)
    constant  = array([1.0, 0.5])
    monkeypatch.setattr(
        TidalDatabase,
        "mesh",
        Mesh(
            constants = array([*[constant] * 3, *[TURNED * constant] * 3]),
            corners   = array([[0, 1, 2], [3, 4, 5]]),
            names     = ("M2", "K1"),
            points    = array(
                [
                    [-70.0, 43.5],
                    [-69.5, 43.5],
                    [-69.8, 44.2],
                    [-69.0, 43.5],
                    [-68.5, 43.5],
                    [-68.8, 44.2]
                ]
            ),
            scale = 1.0
        )
    )

    return Heads(
        config = PipelineConfig(
            heads = {TIDED: Head(fitted=FITTED, source=HeadSource.EC2015)}
        ),
        database = TidalDatabase(box=(-71.0, 43.0, -68.0, 45.0)),
        passes   = DataFrame(
            {
                KEY            : [TIDED] * 2,
                "cycle_number" : [1, 2],
                "time"         : [LATER, LATER + timedelta(days=1)],
                "pass_number"  : [7, 7]
            }
        ),
        pixels = LazyFrame(
            {
                "latitude"     : [43.8] * 4,
                "longitude"    : [-68.8] * 4,
                "pass_number"  : [7] * 4,
                KEY            : [TIDED] * 4,
                "time"         : [
                    LATER,
                    LATER + timedelta(seconds=2),
                    LATER + timedelta(seconds=9),
                    LATER + timedelta(days=1)
                ],
                "cycle_number" : [1, 1, 1, 2]
            }
        ),
        predictions = {},
        series      = {TIDED: series},
        stations    = DataFrame(PLACE)
    )


def test_a_fetch_keeps_the_named_station_and_the_gauge_s_own():
    """
    Asserts that the default heads read Fort Point's predictions and Seavey
    Island's own, and that a gauge read from EC2015 adds none.
    """
    stations = DataFrame(PLACE | {"coops_id": ["8419870"], KEY: [SEAVEY]})

    assert predicted(PipelineConfig(), stations) == ["8419870", "8423898"]
    assert predicted(
        PipelineConfig(heads={SEAVEY: Head(fitted=FITTED, source=HeadSource.EC2015)}),
        stations
    ) == []


def test_ec2015_carries_the_fitted_tide_to_each_pixel_at_its_own_instant(heads: Heads):
    """
    Asserts that each pass's head is the median over its pixels of the
    fitted tide carried by `TURNED`, at each pixel's own instant, less the
    fitted tide at the gauge at the pass's instant, as `utide.reconstruct`
    predicts both.
    """
    fit     = fitted(days=FITTED, latitude=43.9, series=heads.series[TIDED])
    carried = deepcopy(fit)
    shared  = [name for name in fit.name if name in ("M2", "K1")]

    carried.A = fit.A * abs(TURNED)
    carried.g = fit.g + 30

    def tide(coefficients: object, *instants: object) -> list[float]:
        """
        Predicts the shared constituents' tide about the fit's mean.
        """
        return (
            reconstruct(
                Series(instants).to_numpy(),
                coefficients,
                constit = shared,
                verbose = False
            ).h
            - fit.mean
        ).tolist()

    second = LATER + timedelta(days=1)
    first  = median(
        tide(carried, LATER, LATER + timedelta(seconds=2), LATER + timedelta(seconds=9))
    )

    assert set(shared) == {"K1", "M2"}
    assert heads.frame.select("cycle_number", "head", "source").rows() == [
        (1, approx(first - tide(fit, LATER)[0], abs=1e-6), "ec2015"),
        (2, approx(tide(carried, second)[0] - tide(fit, second)[0], abs=1e-6), "ec2015")
    ]


@travel("2025-08-01")
def test_noaa_takes_the_named_station_s_tide_less_the_gauge_s(
    data        : object,
    monkeypatch : MonkeyPatch
):
    """
    Asserts that NOAA's head is the predicted tide at the named station less
    the one at the gauge, at the pass's instant.
    """
    for station, tide in (("8419870", 1.0), ("8423898", 1.25)):
        held = CoopsPredictions(station=station)
        held.directory.mkdir(parents=True)
        DataFrame(
            {
                "tide" : [tide, tide + 0.6],
                "time" : [utc(2025, 7, 1), utc(2025, 7, 1, 0, 6)]
            }
        ).write_parquet(held.path(2025))

    noaa = Heads(
        config   = PipelineConfig(),
        database = TidalDatabase(box=(-71.0, 43.0, -68.0, 45.0)),
        passes   = DataFrame(
            {
                "cycle_number" : [1],
                "pass_number"  : [7],
                "time"         : [utc(2025, 7, 1, 0, 2)],
                KEY            : [SEAVEY]
            }
        ),
        pixels      = LazyFrame(),
        predictions = {
            station: CoopsPredictions(station=station) for station in (
                "8419870", "8423898"
            )
        },
        series   = {},
        stations = DataFrame(PLACE | {"coops_id": ["8419870"], KEY: [SEAVEY]})
    )

    assert noaa.frame.select("head", "source", KEY).rows() == [
        (approx(0.25), "noaa", SEAVEY)
    ]


def test_ec2015_refuses_a_pass_inside_the_days_it_fits(heads: Heads):
    """
    Asserts that a pass falling inside the fitted days raises, naming the
    gauge.
    """
    inside = heads.model_copy(
        update = {
            "passes": heads.passes.with_columns(time=Series([utc(2025, 7, 15, 23)] * 2))
        }
    )

    with raises(ValueError, match=f"2 passes over {TIDED} fall inside"):
        inside.frame


def test_noaa_refuses_a_gauge_noaa_does_not_operate(heads: Heads):
    """
    Asserts that a head read from NOAA at a gauge with no CO-OPS identifier
    raises.
    """
    other = heads.model_copy(
        update = {
            "config": PipelineConfig(
                heads = {TIDED: Head(source=HeadSource.NOAA, station="8423898")}
            )
        }
    )

    with raises(ValueError, match="is no NOAA station"):
        other.frame
