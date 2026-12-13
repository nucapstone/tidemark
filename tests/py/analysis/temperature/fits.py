"""
Pins the air temperature fit, covering which instants it pairs, the sensor's
elevation it reads, the readings its screen drops, the terms it recovers
from a difference built from known ones, the sizes it measures across
every reading and at the passes, and the share of the full speed of sound
correction it measures.
"""

from common.series import utc
from datetime      import date, datetime, timedelta
from numpy         import arange, cos, pi, radians
from numpy.random  import default_rng
from numpy.typing  import ArrayLike
from polars        import DataFrame, Series, String, col, lit
from pytest        import MonkeyPatch, approx, fixture, mark, param, raises
from types         import SimpleNamespace

from tidemark.analysis.matchup.changes    import Change, Kind
from tidemark.analysis.pipeline.config    import PipelineConfig, Span
from tidemark.analysis.temperature.fits   import Warming, nearest
from tidemark.analysis.temperature.frames import TERMS
from tidemark.analysis.tides.fits         import Tide
from tidemark.sources.gauges.frames       import KEY, QartodFlag
from tidemark.sources.gauges.ranges       import Extent
from tidemark.sources.swot.schemas        import Reach

AIR        = "NWLON_8411060"
RADAR      = "Hohonu_tide_Machias_radar"
ULTRASONIC = "Hohonu_tide_Machias_ultrasonic"


def flat(station: str, air: DataFrame | None = None) -> SimpleNamespace:
    """
    Stands in for `station`'s series holding one reading of 1 m at midnight
    on 1 June 2025, beside the air temperature `air`.
    """
    return held_series(readings(levels={utc(2025, 6, 1): 1.0}, station=station), air)


def held_series(frame: DataFrame, air: DataFrame | None = None) -> SimpleNamespace:
    """
    Stands in for a gauge series holding `frame` over 1 to 30 June 2025,
    beside the air temperature `air`.
    """
    return SimpleNamespace(
        air    = SimpleNamespace(frame=lambda: air),
        frame  = lambda span: frame,
        ranges = SimpleNamespace(
            extent = Extent(first=utc(2025, 6, 1), last=utc(2025, 6, 30, 23))
        )
    )


def pair(reference: str, station: str) -> dict:
    """
    Names `station` differenced against `reference` beside the air
    temperature at `AIR`, the gauge at 44.7 and the reference at 44.6
    degrees north.
    """
    return {
        "air_station"        : AIR,
        "latitude"           : 44.7,
        "reference"          : reference,
        "reference_latitude" : 44.6,
        KEY: station
    }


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


def spanning(span: timedelta) -> SimpleNamespace:
    """
    Stands in for a pairing whose paired readings run `span` from 1 June
    2025.
    """
    return SimpleNamespace(
        paired = DataFrame({"time": [utc(2025, 6, 1), utc(2025, 6, 1) + span]})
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
    day   = 2 * pi * (arange(hours) % 24) / 24
    air   = 15 + 5 * cos(day - pi) + rng.normal(0, 4, hours // 24).repeat(24)

    return warmed(
        difference =
            -0.0005 * (air - air.mean()) + 0.01 * cos(day - pi) + rng.normal(
                0,
                0.001,
                hours
            ),
        air    = air,
        levels = [0.0] * hours
    )


def stations(**placed: tuple[float, float, bool]) -> DataFrame:
    """
    Builds a station catalog holding each gauge `placed` names at its
    latitude and longitude, marked as an anchor or not.
    """
    return DataFrame(
        [(key, *place) for key, place in placed.items()],
        orient = "row",
        schema = [KEY, "latitude", "longitude", "anchor"]
    ).with_columns(sensor=lit(None, String))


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


def test_a_change_on_the_reference_alone_sets_no_new_elevation():
    """
    Asserts that a change only the radar gauge carries leaves the ultrasonic
    sensor at one elevation either side of it.
    """
    before, after = utc(2025, 6, 1, 12), utc(2025, 6, 10, 12)
    paired        = Warming.paired_from(
        air     = temperatures({after: 10.0, before: 10.0}),
        changes = [
            Change(
                days     = Span(date(2025, 6, 5), date(2025, 6, 5)),
                kind     = Kind.SENSOR,
                name     = "Radar replaced",
                stations = (RADAR,)
            )
        ],
        config    = PipelineConfig(),
        reference = readings(levels={after: 1.1, before: 1.0}, station=RADAR),
        gauge     = readings(
            station = ULTRASONIC,
            levels  = {
                after           : 1.0,
                before          : 1.0,
                utc(2025, 6, 7) : 5.0,
                utc(2025, 6, 8) : 5.0
            }
        )
    )

    assert paired.paired["sensor_navd88"].to_list() == [5.0, 5.0]


def test_a_daily_cycle_sampled_at_shifting_pass_hours_reads_as_no_seasonal_size():
    """
    Asserts that a 1 cm daily cosine, sampled by passes at its peak in odd
    months and at its trough in even ones, reads as a daily size of 1 cm at
    the passes and a seasonal size under a millimeter, since the hour terms
    count toward the daily size alone.
    """
    hours = 2 * 8766
    built = warmed(
        air        = [10.0] * hours,
        difference = 0.01 * cos(2 * pi * (arange(hours) % 24) / 24),
        levels     = [0.0] * hours,
        start      = utc(2024, 1, 1)
    )
    passes = [
        utc(2024 + month // 12, month % 12 + 1, 15, 0 if month % 2 == 0 else 12)
        for month in range(23)
    ]
    sizes = {row["sampled"]: row for row in built.sizes(passes).iter_rows(named=True)}

    assert sizes["passes"]["daily"] == approx(0.01, abs=1e-6)
    assert sizes["passes"]["seasonal"] < 0.001


def test_a_day_to_day_air_term_sets_no_daily_size():
    """
    Asserts that where the air temperature holds steady within each day and
    moves from one day to the next, the part of the difference the fit gives
    the air temperature counts toward no daily size, since the daily size
    reads that part less its mean over each day.
    """
    hours = 2 * 8766
    air   = 10 + default_rng(4).normal(0, 3, hours // 24 + 1).repeat(24)[:hours]
    built = warmed(
        air        = air,
        difference = 0.001 * (air - 10),
        levels     = [0.0] * hours,
        start      = utc(2024, 1, 1)
    )

    assert built.sizes([]).row(0, named=True)["daily"] == approx(0, abs=1e-6)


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
        air        = air,
        difference = built.physics,
        levels     = levels
    ).correction(config).row(0, named=True)

    assert correction["share"] == approx(1)
    assert correction["fitted_share"] == approx(1)
    assert correction["corrected_rmsd"] == approx(0, abs=1e-12)
    assert correction["slope_m_per_celsius"] == approx(
        5.0 * 0.6 / Warming.sound(15.0),
        rel = 0.05
    )


def test_a_pair_spanning_less_than_a_year_gives_none(monkeypatch: MonkeyPatch):
    """
    Asserts that `between` gives `None` where the paired readings span a
    minute short of `Warming.shortest`, since the annual harmonic and the
    trend do not separate over less.
    """
    monkeypatch.setattr(
        Warming,
        "paired_from",
        classmethod(
            lambda cls, **kwargs: spanning(Warming.shortest - timedelta(minutes=1))
        )
    )
    assert Warming.between(
        config = PipelineConfig(),
        held   = {AIR: flat(AIR), RADAR: flat(RADAR)},
        pair   = pair(RADAR, RADAR)
    ) is None


def test_a_pair_whose_tide_spans_too_little_gives_none(monkeypatch: MonkeyPatch):
    """
    Asserts that `between` gives `None` where either tide spans less than
    `Tide.shortest`.
    """
    monkeypatch.setattr(Tide, "solved", classmethod(lambda cls, **kwargs: None))
    assert Warming.between(
        config = PipelineConfig(),
        held   = {AIR: flat(AIR), ULTRASONIC: flat(ULTRASONIC)},
        pair   = pair(AIR, ULTRASONIC)
    ) is None


def test_a_paired_reading_between_changes_with_no_elevation_sets_none(
    config: PipelineConfig
):
    """
    Asserts that a paired reading after a sensor change whose side of the
    change reports no level with no distance takes no elevation rather than
    borrowing the one from the other side, and that the correction then
    holds no row.
    """
    before, after = utc(2025, 6, 1, 12), utc(2025, 6, 10, 12)
    paired        = Warming.paired_from(
        air     = temperatures({after: 10.0, before: 10.0}),
        changes = [
            Change(
                days     = Span(date(2025, 6, 5), date(2025, 6, 5)),
                kind     = Kind.SENSOR,
                name     = "Sensor raised",
                stations = (ULTRASONIC,)
            )
        ],
        config    = PipelineConfig(),
        reference = readings(levels={after: 1.1, before: 1.0}, station=RADAR),
        gauge     = readings(
            station = ULTRASONIC,
            levels  = {
                after           : 1.0,
                before          : 1.0,
                utc(2025, 6, 2) : 4.0,
                utc(2025, 6, 3) : 4.0
            }
        )
    )

    assert paired.paired["sensor_navd88"].to_list() == [4.0, None]
    assert paired.correction(config).is_empty()


def test_a_sensor_raised_at_a_change_sets_a_new_elevation_after_it():
    """
    Asserts that a sensor the ultrasonic gauge's own change raised from 4
    m to 5 m gives each reading the elevation in place at its instant, so
    a reading before the change takes the lower one, and a level the gauge
    held only on the days the change spans sets neither.
    """
    before, after = utc(2025, 6, 1, 12), utc(2025, 6, 10, 12)
    paired        = Warming.paired_from(
        air     = temperatures({after: 10.0, before: 10.0}),
        changes = [
            Change(
                days     = Span(date(2025, 6, 4), date(2025, 6, 5)),
                kind     = Kind.SENSOR,
                name     = "Sensor raised",
                stations = (ULTRASONIC,)
            )
        ],
        config    = PipelineConfig(),
        reference = readings(levels={after: 1.1, before: 1.0}, station=RADAR),
        gauge     = readings(
            station = ULTRASONIC,
            levels  = {
                after           : 1.0,
                before          : 1.0,
                utc(2025, 6, 2) : 4.0,
                utc(2025, 6, 3) : 4.0,
                utc(2025, 6, 4) : 6.0,
                utc(2025, 6, 5) : 6.0,
                utc(2025, 6, 7) : 5.0,
                utc(2025, 6, 8) : 5.0
            }
        )
    )

    assert paired.paired["sensor_navd88"].to_list() == [4.0, 5.0]
    assert paired.distances.tolist() == approx([3.0, 4.0])


def test_a_series_reporting_no_sensor_elevation_still_fits(config: PipelineConfig):
    """
    Asserts that a series whose levels rise each hour, so it reports no
    level with no distance, pairs with no sensor elevation, fits every
    term, and holds no correction row, since the distance down to the water
    is unknown.
    """
    hours  = [utc(2025, 6, 1) + timedelta(hours=hour) for hour in range(24 * 10)]
    rising = {when: 1.0 + hour / 1e4 for hour, when in enumerate(hours)}
    paired = Warming.paired_from(
        air = temperatures({when: 10.0 + hour % 24 for hour, when in enumerate(hours)}),
        config    = PipelineConfig(),
        reference = readings(levels=rising, station=AIR),
        gauge     = readings(
            levels = {
                when: level + 0.001 * cos(2 * pi * hour / 24)
                for hour, (when, level) in enumerate(rising.items())
            },
            station = ULTRASONIC
        )
    )

    assert paired.paired["sensor_navd88"].null_count() == len(hours)
    assert paired.sensitivity(config)["term"].to_list() == TERMS
    assert paired.correction(config).is_empty()


@mark.parametrize(
    "aired",
    [param(["north", "south"], id="sorted"), param(["south", "north"], id="reversed")]
)
def test_a_tie_between_two_stations_goes_to_the_key_that_sorts_first(aired: list[str]):
    """
    Asserts that a gauge half a degree from each of two stations, one due
    north and one due south, pairs with the station whose key sorts first,
    in whichever order `aired` lists them.
    """
    paired = nearest(
        aired    = aired,
        gauges   = ["gauge"],
        stations = stations(
            gauge = (44.0, -68.0, False),
            north = (44.5, -68.0, True),
            south = (43.5, -68.0, True)
        )
    )

    assert paired["reference"].to_list() == ["north"]


def test_a_step_at_a_sensor_change_moves_no_term_and_no_size(config: PipelineConfig):
    """
    Asserts that a 3 cm step after a sensor change on the ultrasonic gauge
    leaves the daily harmonic the difference was built from, its daily size,
    its spread, and no seasonal size, since the fit takes the step out.
    """
    hours = 61 * 24
    built = warmed(
        air     = 10 + arange(hours) // 24 % 7,
        changes = (
            Change(
                days     = Span(date(2025, 6, 20), date(2025, 6, 20)),
                kind     = Kind.SENSOR,
                name     = "Sensor raised",
                stations = (ULTRASONIC,)
            ),
        ),
        difference =
            0.01 * cos(2 * pi * (arange(hours) % 24) / 24)
            + 0.03 * (arange(hours) >= 20 * 24),
        levels = [0.0] * hours
    )
    sizes  = built.sizes([]).row(0, named=True)
    hourly = (
        built.sensitivity(config)
             .filter(col("term") == "hour_cosine")
             .row(0, named=True)
    )

    assert (sizes["daily"], sizes["rmsd"], sizes["seasonal"]) == approx(
        (0.01 / 2**0.5, 0.01 / 2**0.5, 0.0),
        abs = 1e-6
    )
    assert hourly["coefficient"] == approx(0.01, abs=1e-6)


def test_each_low_cost_gauge_pairs_with_the_nearest_station_holding_air():
    """
    Asserts that each low-cost gauge pairs with the nearer of two stations
    holding air at the distance a degree of latitude spans, and that an
    anchor and a gauge outside `gauges` pair with nothing.
    """
    paired = nearest(
        aired    = ["north", "south"],
        gauges   = ["low", "high", "anchored"],
        stations = stations(
            anchored = (44.0, -68.0, True),
            high     = (44.9, -68.0, False),
            low      = (43.2, -68.0, False),
            north    = (45.0, -68.0, True),
            south    = (43.0, -68.0, True),
            unkept   = (44.0, -68.0, False)
        )
    )

    assert paired.select(KEY, "reference").rows() == [
        ("high", "north"),
        ("low", "south")
    ]
    assert paired["reference_distance_m"].to_list() == approx(
        [Reach.RADIUS * radians(0.1), Reach.RADIUS * radians(0.2)]
    )


def test_no_pass_on_a_paired_reading_leaves_the_readings_row_alone(known: Warming):
    """
    Asserts that passes falling on no paired reading leave only the readings
    row.
    """
    assert known.sizes([utc(2024, 1, 1)])["sampled"].to_list() == ["readings"]


def test_pairing_drops_a_reading_on_a_change_day_that_rounds_into_the_next():
    """
    Asserts that a reading two minutes before midnight on a sensor change's
    last day is dropped, though rounding it to six minutes would set it on
    the day after the change.
    """
    late, after = utc(2025, 6, 3, 23, 58), utc(2025, 6, 4, 12)
    paired      = Warming.paired_from(
        air     = temperatures({after: 10.0, utc(2025, 6, 4): 10.0}),
        changes = [
            Change(
                days     = Span(date(2025, 6, 2), date(2025, 6, 3)),
                kind     = Kind.SENSOR,
                name     = "Sensor raised",
                stations = (ULTRASONIC,)
            )
        ],
        config    = PipelineConfig(),
        reference = readings(levels={after: 1.1, late: 1.0}, station=RADAR),
        gauge     = readings(
            station = ULTRASONIC,
            levels  = {
                after           : 1.0,
                late            : 1.0,
                utc(2025, 6, 7) : 5.0,
                utc(2025, 6, 8) : 5.0
            }
        )
    )

    assert paired.paired["time"].to_list() == [after]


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
    and the interval no wider than two millimeters.
    """
    fitted = (
        known.sensitivity(config)
             .filter(col("term") == term)
             .row(0, named=True)
    )

    assert fitted["coefficient"] == approx(
        coefficient,
        abs = fitted["coefficient_high"] - fitted["coefficient_low"] + 1e-4
    )
    assert fitted["coefficient_high"] - fitted["coefficient_low"] < 0.002


def test_pairing_drops_an_instant_the_station_read_no_air_temperature_at():
    """
    Asserts that an instant whose air temperature the station left empty
    pairs with nothing.
    """
    first, second = utc(2025, 6, 1), utc(2025, 6, 1, 1)
    paired        = Warming.paired_from(
        config    = PipelineConfig(),
        air       = temperatures({first: 10.0, second: None}),
        reference = readings(levels=dict.fromkeys((first, second), 1.0), station=RADAR),
        gauge     = readings(
            station = ULTRASONIC,
            levels  = {
                first           : 1.0,
                second          : 1.0,
                utc(2025, 6, 2) : 5.0,
                utc(2025, 6, 3) : 5.0
            }
        )
    )

    assert paired.paired["time"].to_list() == [first]


def test_pairing_keeps_instants_both_series_keep_beside_an_unflagged_air_reading():
    """
    Asserts that the pairing keeps an instant only where both series hold a
    reading no QARTOD test failed, rounded to six minutes, and the station
    read an air temperature no NOAA check flagged.
    """
    first, second, third, fourth = (utc(2025, 6, 1, hour) for hour in range(4))
    paired = Warming.paired_from(
        config = PipelineConfig(),
        air    = temperatures(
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
        gauge = readings(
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


def test_pairing_leaves_out_every_day_a_sensor_change_spans():
    """
    Asserts that the pairing drops each instant on a day a sensor change
    spans, keeping the days either side of it.
    """
    instants = [utc(2025, 6, day, 12) for day in range(1, 6)]
    paired   = Warming.paired_from(
        air     = temperatures(dict.fromkeys(instants, 10.0)),
        changes = [
            Change(
                days     = Span(date(2025, 6, 2), date(2025, 6, 3)),
                kind     = Kind.SENSOR,
                name     = "Both sensors raised",
                stations = (RADAR, ULTRASONIC)
            )
        ],
        config    = PipelineConfig(),
        reference = readings(
            levels  = {when: 1.0 + 0.01 * day for day, when in enumerate(instants)},
            station = RADAR
        ),
        gauge = readings(
            station = ULTRASONIC,
            levels  = dict.fromkeys(instants, 1.0) | {
                utc(2025, 5, 1) : 5.0,
                utc(2025, 5, 2) : 5.0,
                utc(2025, 7, 1) : 5.0,
                utc(2025, 7, 2) : 5.0
            }
        )
    )

    assert paired.paired["time"].to_list() == [instants[0], instants[3], instants[4]]


def test_pairing_takes_the_gauge_tide_less_the_reference_tide_out_of_each_difference():
    """
    Asserts that the difference at each paired instant loses the gauge's
    predicted tide less the reference's, each predicted without the
    radiational constituents.
    """
    first, second               = utc(2025, 6, 1, 12), utc(2025, 6, 2, 12)
    left: list[tuple[str, ...]] = []

    def tide(level: float) -> SimpleNamespace:
        """
        Stands in for a fit predicting `level` at every instant, recording
        the constituents each prediction leaves out.
        """
        return SimpleNamespace(
            predicted = lambda times, leaving: left.append(tuple(leaving)) or Series(
                [level] * times.len()
            )
        )

    paired = Warming.paired_from(
        air       = temperatures({first: 10.0, second: 11.0}),
        config    = PipelineConfig(),
        reference = readings(levels={first: 1.0, second: 2.0}, station=AIR),
        tides     = (tide(0.5), tide(0.2)),
        gauge     = readings(
            levels = {
                first           : 1.4,
                second          : 2.6,
                utc(2025, 6, 3) : 9.0,
                utc(2025, 6, 4) : 9.0
            },
            station = ULTRASONIC
        )
    )

    assert paired.paired["difference"].to_list() == approx([0.1, 0.3])
    assert left == [Tide.radiational] * 2


def test_readings_within_one_month_set_no_seasonal_size():
    """
    Asserts that readings falling inside one calendar month leave the
    seasonal size empty, since one monthly mean spans no range.
    """
    sizes = warmed(air=[10.0] * 48, difference=[0.0] * 48, levels=[0.0] * 48).sizes([])

    assert sizes["seasonal"].to_list() == [None]


def test_scatter_at_a_few_passes_a_month_reads_as_no_seasonal_size():
    """
    Asserts that two years of 2 cm noise with no cycle in it, sampled at two
    passes a month, give the passes row a seasonal and a daily size under a
    millimeter, since both read the fitted cycles rather than the scatter of
    single readings.
    """
    rng   = default_rng(3)
    hours = 2 * 8766
    start = utc(2024, 1, 1)
    built = warmed(
        air        = 10 + rng.normal(0, 3, hours // 24 + 1).repeat(24)[:hours],
        difference = rng.normal(0, 0.02, hours),
        levels     = [0.0] * hours,
        start      = start
    )
    passes = [start + timedelta(days=15 * pass_ + 0.5) for pass_ in range(48)]
    sizes  = {row["sampled"]: row for row in built.sizes(passes).iter_rows(named=True)}

    assert sizes["passes"]["readings"] == 48
    assert sizes["passes"]["seasonal"] < 0.001
    assert sizes["passes"]["daily"] < 0.001


def test_series_sharing_no_instant_with_the_air_temperature_are_refused():
    """
    Asserts that a pairing in which the air temperature falls on no instant
    both series keep raises, naming both series.
    """
    first = utc(2025, 6, 1)

    with raises(ValueError, match="share no instant"):
        Warming.paired_from(
            air       = temperatures({utc(2025, 7, 1): 10.0}),
            config    = PipelineConfig(),
            reference = readings(levels={first: 1.0}, station=RADAR),
            gauge     = readings(
                station = ULTRASONIC,
                levels  = {first: 1.0, utc(2025, 6, 2): 5.0, utc(2025, 6, 3): 5.0}
            )
        )


def test_the_fit_recovers_a_seasonal_harmonic_and_a_trend_over_two_years():
    """
    Asserts that two years of hourly differences built from a 1 cm annual
    harmonic and a 2 mm a year trend give back both, each inside its
    interval.
    """
    rng   = default_rng(1)
    hours = 2 * 8766
    years = (utc(2024, 1, 1).timestamp() + 3600 * arange(hours)) / 86_400 / 365.2422
    built = warmed(
        air        = 10 + rng.normal(0, 3, hours // 24 + 1).repeat(24)[:hours],
        difference =
            0.01 * cos(2 * pi * years)
            + 0.002 * (years - years.mean())
            + rng.normal(0, 0.001, hours),
        levels = [0.0] * hours,
        start  = utc(2024, 1, 1)
    )
    fitted = {
        row["term"]: row
        for row in built.sensitivity(PipelineConfig(resamples=50)).iter_rows(named=True)
    }

    for term, coefficient in (("season_cosine", 0.01), ("trend", 0.002)):
        assert fitted[term]["coefficient"] == approx(
            coefficient,
            abs = fitted[term]["coefficient_high"]
            - fitted[term]["coefficient_low"]
            + 1e-4
        )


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
        config    = PipelineConfig(),
        air       = temperatures(dict.fromkeys(instants, 10.0)),
        reference = readings(station=RADAR, levels=dict.fromkeys(instants, 1.0)),
        gauge     = readings(
            station = ULTRASONIC,
            levels  = levels | {utc(2025, 7, 1): 5.0, utc(2025, 7, 2): 5.0}
        )
    )

    assert (paired.screened, paired.paired.height) == (1, 19)


def test_the_seasonal_part_carries_each_day_s_air_temperature():
    """
    Asserts that where the air temperature holds steady within each day and
    moves from one day to the next, the seasonal part at each reading is the
    annual harmonic plus that day's own air part rather than the month's.
    """
    hours = 2 * 8766
    air   = 10 + default_rng(4).normal(0, 3, hours // 24 + 1).repeat(24)[:hours]
    built = warmed(
        air        = air,
        difference = 0.001 * (air - 10),
        levels     = [0.0] * hours,
        start      = utc(2024, 1, 1)
    )

    assert built.seasonal == approx(
        (built.terms["season"] + built.terms["air"]).to_numpy(),
        abs = 1e-12
    )


def test_the_sensor_sits_at_the_level_a_reading_with_no_distance_reports():
    """
    Asserts that the sensor's elevation is the level the ultrasonic series
    reports on more than one day, which `SeriesSchema.no_distance` matches.
    """
    first  = utc(2025, 6, 1)
    paired = Warming.paired_from(
        config    = PipelineConfig(),
        air       = temperatures({first: 10.0}),
        reference = readings(levels={first: 1.0}, station=RADAR),
        gauge     = readings(
            station = ULTRASONIC,
            levels  = {first: 1.0, utc(2025, 6, 2): 4.8, utc(2025, 6, 3): 4.8}
        )
    )

    assert paired.paired["sensor_navd88"].to_list() == [4.8]


def test_the_sizes_rows_come_back_in_the_same_order_on_every_call(known: Warming):
    """
    Asserts that the passes row precedes the readings row on each of several
    calls, so a rebuild of the shipped table reorders no rows.
    """
    passes = [utc(2025, 6, day, 12, 2) for day in range(2, 9)]

    assert {tuple(known.sizes(passes)["sampled"]) for _ in range(20)} == {(
        "passes", "readings"
    )}


@mark.parametrize(
    "reference, fitted",
    [
        param(AIR, True, id="against the station"),
        param(RADAR, False, id="against the radar")
    ]
)
def test_a_pair_takes_both_tides_out_only_against_its_air_station(
    fitted      : bool,
    monkeypatch : MonkeyPatch,
    reference   : str
):
    """
    Asserts that `between` fits both tides where the reference is the
    station holding the air temperature and neither where it is another
    gauge, and that a dry-bed gauge whose every day bottoms out at 0.1 m
    loses each reading at that bed before both, and that each tide fits only
    the readings no QARTOD test failed.
    """
    solved : list[tuple[str, list[float]]] = []
    given  : list[dict] = []
    yearlong            = spanning(Warming.shortest)
    highs  = {utc(2025, 6, day, 12): 1.0 + day / 100 for day in range(1, 21)}
    failed = utc(2025, 6, 21, 12)
    gauge  = readings(
        levels = {utc(2025, 6, day): 0.1 for day in range(1, 21)} | highs | {
            failed: 1.5
        },
        rollup  = {failed: QartodFlag.FAIL},
        station = ULTRASONIC
    )
    monkeypatch.setattr(
        Tide,
        "solved",
        classmethod(
            lambda cls, latitude, readings, station: solved.append(
                (station, readings["navd88_meters"].to_list())
            ) or station
        )
    )
    monkeypatch.setattr(
        Warming,
        "paired_from",
        classmethod(lambda cls, **kwargs: given.append(kwargs) or yearlong)
    )

    warmed = Warming.between(
        config = PipelineConfig(dry_beds=[ULTRASONIC]),
        held   = {
            AIR        : flat(AIR, temperatures({})),
            RADAR      : flat(RADAR),
            ULTRASONIC : held_series(gauge)
        },
        pair = pair(reference, ULTRASONIC)
    )

    assert warmed is yearlong
    assert given[0]["gauge"]["navd88_meters"].to_list() == [*highs.values(), 1.5]
    assert given[0]["tides"] == ((ULTRASONIC, AIR) if fitted else None)
    assert solved == ([
        (ULTRASONIC, list(highs.values())),
        (AIR, [1.0])
    ] if fitted else [])


def test_the_sizes_split_a_daily_cycle_from_an_annual_one():
    """
    Asserts that a 1 cm daily cosine reads as a daily size of 1/√2 cm and
    a 1 cm annual cosine as a seasonal size of the range of its own monthly
    means, a little under 2 cm.
    """
    rng    = default_rng(2)
    hours  = 2 * 8766
    years  = (utc(2024, 1, 1).timestamp() + 3600 * arange(hours)) / 86_400 / 365.2422
    annual = 0.01 * cos(2 * pi * years)
    built  = warmed(
        air        = 10 + rng.normal(0, 3, hours // 24 + 1).repeat(24)[:hours],
        difference = 0.01 * cos(2 * pi * (arange(hours) % 24) / 24) + annual,
        levels     = [0.0] * hours,
        start      = utc(2024, 1, 1)
    )
    monthly = (
        (
            built.paired.with_columns(annual=Series(annual))
                 .group_by(col("time").dt.truncate("1mo"))
                 .agg(col("annual").mean())
        )["annual"]
    )
    sizes = built.sizes([]).row(0, named=True)

    assert (sizes["daily"], sizes["seasonal"]) == approx(
        (0.01 / 2**0.5, monthly.max() - monthly.min()),
        abs = 1e-6
    )


def warmed(
    air        : ArrayLike,
    difference : ArrayLike,
    levels     : ArrayLike,
    *,
    changes    : tuple[Change, ...] = (),
    start      : datetime           = utc(2025, 6, 1)
) -> Warming:
    """
    Builds the pairing of hourly instants from `start` holding each
    `difference`, `air`, and ultrasonic level, under a sensor 5 m above
    NAVD 88.
    """
    return Warming(
        air_station = AIR,
        changes     = changes,
        paired      = DataFrame(
            {
                "air_celsius"   : air,
                "difference"    : difference,
                "navd88_meters" : levels,
                "sensor_navd88" : 5.0,
                "time": [start + timedelta(hours=hour) for hour in range(len(air))]
            }
        ),
        reference = RADAR,
        screened  = 0,
        station   = ULTRASONIC
    )
