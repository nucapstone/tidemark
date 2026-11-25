"""
Pins the air temperature fit, covering which instants it pairs, the sensor's
elevation it reads, the readings its screen drops, the terms it recovers
from a difference built from known ones, the sizes it measures across
every reading and at the passes, and the share of the full speed of sound
correction it measures.
"""

from common.series import utc
from datetime      import timedelta
from numpy         import cos, pi
from numpy.random  import default_rng
from polars        import DataFrame, col
from pytest        import approx, fixture, mark, raises

from tidemark.analysis.pipeline.config    import PipelineConfig
from tidemark.analysis.temperature.fits   import Warming
from tidemark.analysis.temperature.frames import TERMS
from tidemark.sources.gauges.frames       import QartodFlag

AIR        = "NWLON_8411060"
RADAR      = "Hohonu_tide_Machias_radar"
ULTRASONIC = "Hohonu_tide_Machias_ultrasonic"


def readings(*, levels: dict, station: str, rollup: dict | None = None) -> DataFrame:
    """
    Builds a gauge series holding `levels`, each under the instant it was
    read at, with each instant `rollup` names carrying that QARTOD code.
    """
    rollup = rollup or {}

    return DataFrame(
        {
            "navd88_meters"    : list(levels.values()),
            "qartod_qc_rollup" : [rollup.get(when, QartodFlag.GOOD) for when in levels],
            "station"          : station,
            "time"             : list(levels)
        }
    )


def temperatures(celsius: dict, flagged: set | None = None) -> DataFrame:
    """
    Builds a NOAA station's air temperature holding `celsius`, each under
    the instant it was read at, with each instant in `flagged` failing the
    maximum expected air temperature check.
    """
    flagged = flagged or set()

    return DataFrame(
        {
            "air_celsius"          : list(celsius.values()),
            "coops_maximum"        : [int(when in flagged) for when in celsius],
            "coops_minimum"        : 0,
            "coops_rate_of_change" : 0,
            "station"              : AIR,
            "time"                 : list(celsius)
        }
    )


def test_a_difference_the_speed_of_sound_drives_carries_all_of_the_correction(
    config: PipelineConfig
):
    """
    Asserts that a difference equal to the error the mean air temperature's
    speed of sound reads into each level carries a share of one, and taking
    the correction out leaves no spread.
    """
    air        = [5.0 + 20 * (hour % 24 / 24) for hour in range(24 * 10)]
    levels     = [0.5 * cos(2 * pi * hour / 12.42) for hour in range(24 * 10)]
    built      = warmed(difference=[0.0] * len(air), air=air, levels=levels)
    correction = warmed(
        difference = built.physics.tolist(),
        air        = air,
        levels     = levels
    ).correction(config).row(0, named=True)

    assert correction["share"] == approx(1)
    assert correction["corrected_rmsd"] == approx(0, abs=1e-12)
    assert correction["slope_m_per_celsius"] == approx(
        5.0 * 0.6 / Warming.sound(15.0),
        rel = 0.05
    )


@fixture(scope="module")
def config() -> PipelineConfig:
    """
    Sets the bootstrap to 50 resamples, enough to bound each interval.
    """
    return PipelineConfig(resamples=50)


@fixture(scope="module")
def known() -> Warming:
    """
    Builds sixty days of hourly readings whose difference is -0.5 mm for
    each degree of air temperature above the mean, a 1 cm daily harmonic
    peaking at noon UTC, and 1 mm of noise, with the air temperature
    following its own daily cycle plus day-to-day weather.
    """
    rng   = default_rng(0)
    hours = 60 * 24
    day   = 2 * pi * (DataFrame({"h": range(hours)})["h"].to_numpy() % 24) / 24
    air   = 15 + 5 * cos(day - pi) + rng.normal(0, 4, hours // 24).repeat(24)

    return warmed(
        difference = (
            -0.0005 * (air - air.mean()) + 0.01 * cos(day - pi) + rng.normal(
                0,
                0.001,
                hours
            )
        ).tolist(),
        air    = air.tolist(),
        levels = [0.0] * hours
    )


def test_a_series_reporting_no_sensor_elevation_is_refused():
    """
    Asserts that an ultrasonic series whose highest level falls on one day
    alone sets no sensor elevation and raises.
    """
    first = utc(2025, 6, 1)

    with raises(ValueError, match="sensor's elevation is unknown"):
        Warming.paired_from(
            air        = temperatures({first: 10.0}),
            reference  = readings(levels={first: 1.0}, station=RADAR),
            ultrasonic = readings(levels={first: 1.0}, station=ULTRASONIC)
        )


def test_no_pass_on_a_paired_reading_leaves_the_readings_row_alone(known: Warming):
    """
    Asserts that passes falling on no paired reading leave only the readings
    row.
    """
    assert known.sizes([utc(2024, 1, 1)])["sampled"].to_list() == ["readings"]


def test_pairing_keeps_instants_both_series_keep_beside_an_unflagged_air_reading():
    """
    Asserts that the pairing keeps an instant only where both series hold a
    reading no QARTOD test failed, rounded to six minutes, and the station
    read an air temperature no NOAA check flagged.
    """
    first, second, third, fourth = (utc(2025, 6, 1, hour) for hour in range(4))
    paired = Warming.paired_from(
        air = temperatures(
            celsius = {
                first  : 10.0,
                fourth : 13.0,
                second : 11.0,
                third  : 12.0
            },
            flagged = {third}
        ),
        reference = readings(
            levels = {
                first  : 1.0,
                fourth : 1.0,
                second : 1.0,
                third  : 1.0
            },
            station = RADAR
        ),
        ultrasonic = readings(
            rollup = {fourth: QartodFlag.FAIL},
            levels = {
                first + timedelta(minutes=1): 1.01,
                fourth          : 1.04,
                second          : 1.02,
                third           : 1.03,
                utc(2025, 6, 2) : 5.0,
                utc(2025, 6, 3) : 5.0
            },
            station = ULTRASONIC
        )
    )

    assert paired.paired["time"].to_list() == [first, second]
    assert paired.paired["difference"].to_list() == approx([0.01, 0.02])


def test_the_fit_reports_every_term_and_explains_most_of_a_built_difference(
    config : PipelineConfig,
    known  : Warming
):
    """
    Asserts that the fit reports each term `TERMS` names and explains more
    than nine tenths of a difference built from them plus 1 mm of noise.
    """
    fitted = known.sensitivity(config)

    assert fitted["term"].to_list() == TERMS
    assert fitted["explained"].min() > 0.9


@mark.parametrize(
    "term, coefficient",
    [("air", -0.0005), ("hour_cosine", -0.01), ("hour_sine", 0.0)]
)
def test_the_fit_recovers_each_term_the_difference_was_built_from(
    config      : PipelineConfig,
    known       : Warming,
    term        : str,
    coefficient : float
):
    """
    Asserts that the fit recovers the slope on the air temperature and the
    daily harmonic the difference was built from, each inside its interval
    and the interval no wider than a millimeter.
    """
    fitted = (
        known.sensitivity(config)
             .filter(col("term") == term)
             .row(0, named=True)
    )

    assert fitted["coefficient"] == approx(
        coefficient,
        abs = 2 * fitted["coefficient_ci"] + 1e-4
    )
    assert fitted["coefficient_ci"] < 0.001


def test_the_passes_row_measures_the_offset_an_average_over_passes_keeps(
    known: Warming
):
    """
    Asserts that the passes row holds the readings nearest each pass and
    their mean less the mean of every reading, while the readings row holds
    every reading at no offset.
    """
    passes = [utc(2025, 6, day, 12, 2) for day in range(2, 9)]
    sizes  = {row["sampled"]: row for row in known.sizes(passes).iter_rows(named=True)}
    noon   = known.paired.filter(
        col("time").is_in([each.replace(minute=0) for each in passes])
    )

    assert (sizes["passes"]["readings"], sizes["readings"]["readings"]) == (7, 1440)
    assert sizes["readings"]["offset"] == approx(0, abs=1e-12)
    assert sizes["passes"]["offset"] == approx(
        noon["difference"].mean() - known.paired["difference"].mean()
    )


def test_the_screen_drops_a_difference_far_past_ten_deviations_of_the_median():
    """
    Asserts that a difference of a meter among differences spread over a few
    millimeters is dropped and counted.
    """
    instants = [utc(2025, 6, 1) + timedelta(hours=hour) for hour in range(20)]
    levels   = {when: 1.0 + 0.001 * (hour % 5) for hour, when in enumerate(instants)}
    levels[instants[7]] = 2.0
    paired              = Warming.paired_from(
        air        = temperatures(dict.fromkeys(instants, 10.0)),
        reference  = readings(station=RADAR, levels=dict.fromkeys(instants, 1.0)),
        ultrasonic = readings(
            station = ULTRASONIC,
            levels  = levels | {utc(2025, 7, 1): 5.0, utc(2025, 7, 2): 5.0}
        )
    )

    assert (paired.screened, paired.paired.height) == (1, 19)


def test_the_sensor_sits_at_the_level_a_reading_with_no_distance_reports():
    """
    Asserts that the sensor's elevation is the level the ultrasonic series
    reports on more than one day, which `SeriesSchema.no_distance` matches.
    """
    first  = utc(2025, 6, 1)
    paired = Warming.paired_from(
        air        = temperatures({first: 10.0}),
        reference  = readings(levels={first: 1.0}, station=RADAR),
        ultrasonic = readings(
            station = ULTRASONIC,
            levels  = {first: 1.0, utc(2025, 6, 2): 4.8, utc(2025, 6, 3): 4.8}
        )
    )

    assert paired.sensor_navd88 == 4.8


def warmed(air: list[float], difference: list[float], levels: list[float]) -> Warming:
    """
    Builds the pairing of hourly instants from 1 June 2025 holding each
    `difference`, `air`, and ultrasonic level, under a sensor 5 m above
    NAVD 88.
    """
    return Warming(
        air_station = AIR,
        paired      = DataFrame(
            {
                "air_celsius"   : air,
                "difference"    : difference,
                "navd88_meters" : levels,
                "time"          : [
                    utc(2025, 6, 1) + timedelta(hours=hour) for hour in range(len(air))
                ]
            }
        ),
        reference     = RADAR,
        screened      = 0,
        sensor_navd88 = 5.0,
        station       = ULTRASONIC
    )
