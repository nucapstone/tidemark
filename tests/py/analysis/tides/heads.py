"""
Pins the head of each pass, covering the head NOAA's predicted tides give,
the head EC2015 carries from a gauge's fitted constants to each pixel, the
head GoMOFS's water level gives between the pixels' cells and the gauge's,
the clip and the reduction the FES2022 and GoMOFS heads share with a pass's
height, the fitted days a pass may not fall inside, a gauge NOAA does not
operate, a gauge too far from GoMOFS's water, the readings a QARTOD test
failed that the fit leaves out, and the stations whose predictions a fetch
keeps.
"""

from common.series   import saved, utc
from common.services import FLAGGED, erddap_readings
from common.tides    import TIDED, astronomical, tidal
from copy            import deepcopy
from datetime        import date, datetime, timedelta
from numpy           import arange, array, deg2rad, exp, mean, median, sqrt
from polars          import DataFrame, LazyFrame, Series, lit
from pytest          import MonkeyPatch, approx, fixture, mark, param, raises
from time_machine    import travel
from utide           import reconstruct

from tidemark.analysis.pipeline.config   import Head, HeadSource, PipelineConfig, Reduction, Span
from tidemark.analysis.tides.databases   import Mesh, TidalDatabase
from tidemark.analysis.tides.heads       import Heads, fitted, predicted
from tidemark.sources.gauges.frames      import KEY, QartodFlag
from tidemark.sources.gauges.nowcasts    import GomofsNowcasts
from tidemark.sources.gauges.predictions import CoopsPredictions
from tidemark.sources.gauges.ranges      import Range
from tidemark.sources.swot.schemas       import Reach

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
How far the pixels' M2 differs from the gauge's, twice the amplitude and 30
degrees later.
"""
RATIOS = {"K1": 0.5 * TURNED, "M2": TURNED}
"""
How far the pixels' constant of each constituent differs from the gauge's,
each its own so that a constituent carried by another's ratio shows.
"""


@fixture
def heads(data: object, monkeypatch: MonkeyPatch) -> Heads:
    """
    Sets two passes over the gauge `tidal` saves readings of beside an
    EC2015 mesh of two elements, one around the gauge and one around its
    pixels, whose constants differ by `RATIOS`, and the head reading EC2015
    with the gauge's constants fitted over `FITTED`.
    """
    series, _ = tidal(days=60)
    constant  = array([1.0, 0.5])
    monkeypatch.setattr(
        TidalDatabase,
        "mesh",
        Mesh(
            constants = array(
                [*[constant] * 3, *[array([RATIOS["M2"], RATIOS["K1"]]) * constant] * 3]
            ),
            corners = array([[0, 1, 2], [3, 4, 5]]),
            names   = ("M2", "K1"),
            points  = array(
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
        nowcasts = {},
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


@fixture
def modeled(heads: Heads) -> Heads:
    """
    Sets the head of the gauge `heads` passes over on GoMOFS, beside two
    kinds of grid cell, one 556 m north of the gauge and one beside each
    pixel, and the fields at 03:00 and 04:00 on the first pass's day alone,
    with a pass at 03:15 on each day.
    """
    nowcasts = GomofsNowcasts(
        reach   = Reach(gauges=((43.9, -69.8),), meters=50_000),
        station = TIDED
    )
    nowcasts.directory.mkdir(parents=True)
    DataFrame(
        {
            "column"    : [1, 1, 1, 0],
            "latitude"  : [43.79, 43.8, 43.81, 43.905],
            "longitude" : [-68.8, -68.8, -68.8, -69.8],
            "row"       : [1, 2, 3, 0]
        }
    ).write_parquet(nowcasts.cells)

    for hour, zeta in ((3, [1.0, 2.0, 3.0, 0.1]), (4, [2.0, 2.0, 7.0, 0.5])):
        DataFrame({"zeta": zeta}).write_parquet(nowcasts.path(utc(2025, 7, 25, hour)))

    return heads.model_copy(
        update = {
            "config"   : PipelineConfig(heads={TIDED: Head(source=HeadSource.GOMOFS)}),
            "nowcasts" : {TIDED: nowcasts},
            "passes"   : heads.passes.with_columns(
                time = Series([LATER, LATER + timedelta(days=1)]) + timedelta(
                    minutes = 15
                )
            ),
            "pixels"   : reducible(
                columns = {
                    "longitude"    : [-68.8] * 4,
                    "pass_number"  : [7] * 4,
                    KEY            : [TIDED] * 4,
                    "cycle_number" : [1, 1, 1, 2],
                    "latitude"     : [43.791, 43.801, 43.809, 43.8]
                }
            )
        }
    )


@fixture
def detided(heads: Heads) -> Heads:
    """
    Sets the head of the gauge `heads` passes over on FES2022, with its
    passes moved 45 days apart, so the readings they span fit, and three
    pixels on the first pass carrying an FES2022 tide, one of them over land
    with none, and one on the second pass with none.
    """
    return heads.model_copy(
        update = {
            "config" : PipelineConfig(heads={TIDED: Head(source=HeadSource.FES)}),
            "passes" : heads.passes.with_columns(
                time = Series([utc(2025, 6, 10, 3), LATER])
            ),
            "pixels" : reducible(
                columns = {
                    "pass_number"  : [7] * 4,
                    KEY            : [TIDED] * 4,
                    "cycle_number" : [1, 1, 1, 2],
                    "tide_fes"     : [0.2, 0.6, None, None]
                }
            )
        }
    )


def reducible(columns: dict[str, list[object]]) -> LazyFrame:
    """
    Sets `columns`, three pixels on the first pass and one on the second,
    beside what a pass's height reduces from, the pixels of each pass 100,
    200, and 300 m east of the gauge, each at 10 cm on NAVD 88 with an error
    of a centimeter.
    """
    return LazyFrame(columns).with_columns(
        distance           = Series([100.0, 200.0, 300.0, 100.0]),
        east               = Series([100.0, 200.0, 300.0, 100.0]),
        height_navd88      = lit(0.1),
        north              = lit(0.0),
        sample_uncertainty = lit(0.01),
        time               = lit(LATER)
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


def test_a_pass_read_from_two_levels_takes_one_head(
    data        : object,
    monkeypatch : MonkeyPatch
):
    """
    Asserts that a pass whose height both levels read, each at its own
    instant, takes one head, read at the instant of its first row.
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
        nowcasts = {},
        passes   = DataFrame(
            {
                KEY            : [SEAVEY] * 2,
                "cycle_number" : [1, 1],
                "time"         : [utc(2025, 7, 1, 0, 2), utc(2025, 7, 1, 0, 2, 1)],
                "pass_number"  : [7, 7]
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

    assert noaa.frame.select("cycle_number", "pass_number", "head").rows() == [
        (1, 7, approx(0.25))
    ]


def test_ec2015_carries_the_fitted_tide_to_each_pixel_at_its_own_instant(heads: Heads):
    """
    Asserts that each pass's head is the median over its pixels of the
    fitted tide carried by each constituent's ratio in `RATIOS`, at each
    pixel's own instant, less the fitted tide at the gauge at the pass's
    instant, as `utide.reconstruct` predicts both.
    """
    fit     = fitted(days=FITTED, latitude=43.9, series=heads.series[TIDED])
    carried = deepcopy(fit)
    shared  = [name for name in fit.name if name in ("M2", "K1")]

    carried.A = fit.A * array([abs(RATIOS.get(name, 1)) for name in fit.name])
    carried.g = fit.g + array([30 if name in RATIOS else 0 for name in fit.name])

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


def test_fes_refuses_a_gauge_whose_passes_span_too_few_days_to_fit(detided: Heads):
    """
    Asserts that a gauge whose passes span a day, too few for the fit to
    separate M2 from S2, raises, naming the gauge.
    """
    near = detided.model_copy(
        update = {
            "passes": detided.passes.with_columns(
                time = Series([LATER, LATER + timedelta(days=1)])
            )
        }
    )

    with raises(ValueError, match=f"{TIDED}'s readings over the days its passes span"):
        near.frame


@mark.parametrize(
    ("settings", "heights"),
    [
        param({"reduction": Reduction.NEAREST}, [0.1] * 4, id="nearest"),
        param({"clip_deviations": 3.0}, [0.1, 9.0, 0.1, 0.1], id="clipped median")
    ]
)
def test_fes_reduces_the_tide_as_the_pass_s_height_reduces(
    detided  : Heads,
    heights  : list[float],
    settings : dict[str, object]
):
    """
    Asserts that FES2022's head reduces the tide over the pixels the pass's
    height keeps through the height's own reduction, so the nearest pixel's
    tide under `NEAREST`, and under a clip emptying the second pixel's
    height, the median of the tide the first pixel alone holds, in place of
    the median of both.
    """
    reduced = detided.model_copy(
        update = {
            "config" : detided.config.model_copy(update=settings),
            "pixels" : detided.pixels.with_columns(height_navd88=Series(heights))
        }
    )

    assert reduced.frame.select("cycle_number", "head").rows() == [
        (1, approx(0.2 - tide_at(utc(2025, 6, 10, 3)), abs=0.01))
    ]


def test_fes_takes_the_pixels_median_tide_less_the_gauge_s_about_its_mean(
    detided: Heads
):
    """
    Asserts that FES2022's head is the median tide over the pass's pixels
    holding one less the tide the gauge's fit predicts at the pass's instant
    about the fit's mean, within the centimeter of noise the readings carry,
    and that a pass none of whose pixels holds a tide takes no head.
    """
    assert detided.frame.select("cycle_number", "head", "source").rows() == [
        (1, approx(0.4 - tide_at(utc(2025, 6, 10, 3)), abs=0.01), "fes")
    ]


def test_gomofs_reduces_the_level_as_the_pass_s_height_reduces(modeled: Heads):
    """
    Asserts that GoMOFS's head under `NEAREST` is the level at the cell
    nearest the pixel nearest the gauge, 1.25 m a quarter of the way from
    03:00 to 04:00, less the level at the gauge's, rather than the median
    over the pass's pixels.
    """
    nearest = modeled.model_copy(
        update = {
            "config": modeled.config.model_copy(update={"reduction": Reduction.NEAREST})
        }
    )

    assert nearest.frame.select("cycle_number", "head").rows() == [
        (1, approx(1.25 - 0.2))
    ]


def test_gomofs_refuses_a_gauge_farther_from_its_water_than_the_setting(modeled: Heads):
    """
    Asserts that a gauge whose nearest wet cell lies past
    `max_cell_distance_m` raises, naming the gauge and the distance.
    """
    farther = modeled.model_copy(
        update = {
            "config": modeled.config.model_copy(update={"max_cell_distance_m": 500})
        }
    )

    with raises(ValueError, match=f"{TIDED} sits 556 m from GoMOFS's nearest wet cell"):
        farther.frame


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
        nowcasts = {},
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


def test_gomofs_takes_the_pixels_median_level_less_the_gauge_s_at_the_instant(
    modeled: Heads
):
    """
    Asserts that GoMOFS's head is the median over the pass's pixels of the
    level at each one's nearest cell less the level at the gauge's, both a
    quarter of the way from 03:00 to 04:00, and that a pass whose fields the
    directory lacks takes no head.
    """
    assert modeled.frame.select("cycle_number", "head", "source").rows() == [
        (1, approx(2.0 - 0.2), "gomofs")
    ]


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


def test_the_fit_leaves_out_a_reading_a_qartod_test_failed(data: object):
    """
    Asserts that a reading far off the tide, which a QARTOD test failed,
    leaves the fitted M2 amplitude where the readings without it put it.
    """
    series, held = tidal(days=60)
    whole        = fitted(days=FITTED, latitude=43.9, series=series)
    levels       = held["navd88_meters"].to_list()
    flags        = [QartodFlag.GOOD] * len(levels)

    levels[1000], flags[1000] = 100.0, QartodFlag.FAIL
    saved(
        series,
        covered   = Range.whole(utc(2025, 7, 31)),
        variables = FLAGGED,
        readings  = erddap_readings(
            levels,
            arange(0, 60 * 1440, 6).tolist(),
            qartod_qc_rollup = flags
        )
    )

    fit = fitted(days=FITTED, latitude=43.9, series=series)

    assert dict(zip(fit.name, fit.A))["M2"] == approx(
        dict(zip(whole.name, whole.A))["M2"],
        abs = 2e-3
    )


def test_the_fit_reads_the_tide_back_at_the_readings_it_fits(data: object):
    """
    Asserts that the tide the fit reconstructs at each reading over the
    fitted days sits within the readings' noise of a centimeter, so a mean
    set at the wrong minute shows.
    """
    series, held = tidal(days=60)
    fit          = fitted(days=FITTED, latitude=43.9, series=series)
    window       = held.filter(held["time"].dt.date() < FITTED.end)
    tide         = reconstruct(window["time"].to_numpy(), fit, verbose=False).h

    assert sqrt(mean((tide - window["navd88_meters"].to_numpy()) ** 2)) < 0.015


def tide_at(instant: datetime) -> float:
    """
    Reads the tide `tidal` sets its readings on at `instant` about their 0.1
    m level, without the noise.
    """
    return astronomical((instant - utc(2025, 6, 1)).total_seconds() / 3_600)

