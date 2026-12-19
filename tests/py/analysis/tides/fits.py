"""
Pins the tide fit, covering the hourly values it reads, the shortest record
it fits, the BLAS threads it fits on, the tide it predicts and the readings
left once that tide is out, the minutes from the nearest predicted high
water, and the years it cuts a series into.
"""

from common.series   import utc
from common.tides    import M2_HOURS, TIDED, astronomical, tidal
from contextlib      import nullcontext
from datetime        import timedelta
from numpy           import arange, cos, datetime64, pi
from numpy.random    import default_rng
from polars          import DataFrame, Series, col, datetime_range
from pytest          import MonkeyPatch, approx, fixture, mark, param
from threadpoolctl   import threadpool_info
from utide           import reconstruct, solve, ut_constants
from utide.utilities import Bunch

from tidemark.analysis.pipeline.config import Span
from tidemark.analysis.tides.fits      import Tide, hourly_means, spanned
from tidemark.sources.gauges.frames    import Instant


@fixture
def readings(data: object) -> tuple[DataFrame, DataFrame]:
    """
    Saves a month of synthetic readings at Bath.

    Returns:
        The screened readings a fit reads, and the readings each instant
        holds.
    """
    series, truth = tidal()

    return series.frame(
        Span(truth["time"].min().date(), truth["time"].max().date())
    ).select("time", "navd88_meters"), truth


@fixture
def tide(readings: tuple[DataFrame, DataFrame]) -> tuple[Tide, DataFrame]:
    """
    Fits the tide of a month of synthetic readings at Bath.

    Returns:
        The fit, and the readings each instant holds.
    """
    return Tide.solved(latitude=43.9, readings=readings[0], station=TIDED), readings[1]


class EveryMinute(Tide):
    """
    A fit that predicts every minute of the grid `phased` searches.
    """

    def coarse(self, grid: Series) -> Series:
        return self.predicted(grid)


def solved(names: list[str], overtide: tuple[float, float] | None = None) -> Tide:
    """
    Fits 400 days of hourly values of a tide holding each of `names` at 1 m
    beside a centimeter of seeded noise, and M4 at the amplitude and phase
    of `overtide` where it is given.
    """
    hours  = arange(400 * 24)
    freqs  = dict(zip(ut_constants.const.name, ut_constants.const.freq, strict=True))
    levels = default_rng(0).normal(0, 0.01, hours.size) + sum(
        cos(2 * pi * freqs[name] * hours + index) for index, name in enumerate(names)
    )

    if overtide:
        names   = [*names, "M4"]
        levels += overtide[0] * cos(2 * pi * freqs["M4"] * hours + overtide[1])

    return Tide(
        coefficients = solve(
            datetime64("2025-06-01") + hours.astype("timedelta64[h]"),
            levels,
            conf_int = "linear",
            constit  = names,
            lat      = 43.9,
            method   = "ols",
            verbose  = False
        ),
        station = "synthetic"
    )


@mark.parametrize(
    "days, spans",
    [param(14, False, id="two weeks"), param(15, True, id="fifteen days")]
)
def test_a_fit_reads_a_record_of_one_spring_neap_cycle(days: int, spans: bool):
    """
    Asserts that a record of hourly values spanning two weeks falls short of
    the 14.77 days separating M2 from S2, whereas fifteen days reach them.
    """
    readings = DataFrame(
        {
            "navd88_meters": [0.0] * (days * 24 + 1),
            "time": [utc(2025, 6, 1) + timedelta(hours=each) for each in range(
                days * 24 + 1
            )]
        }
    )

    assert Tide.spans(readings) is spans


def test_a_series_cuts_into_each_calendar_year_it_holds():
    """
    Asserts that a series spanning a new year cuts into each year holding a
    reading, in UTC, and a year holding none is left out.
    """
    readings = DataFrame(
        {
            "navd88_meters" : [0.0, 1.0, 2.0],
            "time"          : [utc(2024, 12, 31, 23), utc(2025, 1, 1), utc(2025, 6, 1)]
        }
    )

    assert [cut.height for cut in spanned(readings, [2023, 2024, 2025])] == [1, 2]


def test_hourly_values_are_the_mean_within_three_minutes_of_each_hour():
    """
    Asserts that each hourly value is the mean of the readings within three
    minutes of the hour, the reading three minutes after it left out, set at
    the hour.
    """
    readings = DataFrame(
        {
            "navd88_meters" : [1.0, 2.0, 4.0, 8.0],
            "time"          : [
                utc(2025, 6, 1, 0, 57),
                utc(2025, 6, 1, 1, 0),
                utc(2025, 6, 1, 1, 3),
                utc(2025, 6, 1, 1, 30)
            ]
        }
    )

    assert hourly_means(readings).to_dicts() == [
        {"navd88_meters": 1.5, "time": utc(2025, 6, 1, 1)}
    ]


def test_the_coarse_grid_leaves_minutes_empty(tide: tuple[Tide, DataFrame]):
    """
    Asserts that the coarse grid predicts only some of the minutes of a
    five-hour grid.
    """
    grid = datetime_range(
        utc(2025, 6, 2),
        utc(2025, 6, 2, 5),
        eager    = True,
        interval = "1m"
    )

    assert tide[0].coarse(grid).null_count() > 0


def test_the_fit_keeps_the_tide_it_was_built_from(tide: tuple[Tide, DataFrame]):
    """
    Asserts that the fit keeps M2 at the amplitude the readings carry,
    within the few percent its nodal correction moves it, and that the
    readings less its predicted tide hold no more than the noise.
    """
    fit, truth = tide
    m2         = fit.constituents.filter(constituent="M2")

    assert m2["amplitude"].item() == approx(1.4, rel=0.05)
    assert fit.residual(truth)["residual"].std() < 0.02


def test_the_fit_on_one_blas_thread_matches_the_fit_on_every_thread(
    monkeypatch : MonkeyPatch,
    readings    : tuple[DataFrame, DataFrame]
):
    """
    Asserts that the fit on one BLAS thread keeps the constituents of the
    fit BLAS runs on its own threads, each amplitude within 1e-12 m and each
    phase within 1e-9 degrees.
    """
    screened = readings[0]
    one      = Tide.solved(latitude=43.9, readings=screened, station=TIDED).constituents

    monkeypatch.setattr(
        "tidemark.analysis.tides.fits.threadpool_limits",
        lambda **_: nullcontext()
    )
    every = Tide.solved(latitude=43.9, readings=screened, station=TIDED).constituents

    assert one["constituent"].to_list() == every["constituent"].to_list()
    assert one["amplitude"].to_list() == approx(every["amplitude"].to_list(), abs=1e-12)
    assert one["phase"].to_list() == approx(every["phase"].to_list(), abs=1e-9)


def test_the_fit_sets_each_constituent_beside_the_gauge(tide: tuple[Tide, DataFrame]):
    """
    Asserts that each constituent row names the gauge and carries a
    Greenwich phase lag within a turn.
    """
    constituents = tide[0].constituents

    assert set(constituents["station"]) == {TIDED}
    assert constituents.filter(
        ~constituents["phase"].is_between(0, 360)
    )["phase"].to_list() == []


def test_the_fit_solves_on_one_blas_thread(
    monkeypatch : MonkeyPatch,
    readings    : tuple[DataFrame, DataFrame]
):
    """
    Asserts that every BLAS library `threadpoolctl` finds runs one thread
    while `utide.solve` fits the tide, and every other pool the threads it
    runs outside the fit.
    """
    inside: list[dict[str, object]] = []

    def counted(*args: object, **kwargs: object) -> Bunch:
        inside.extend(threadpool_info())
        return solve(*args, **kwargs)

    monkeypatch.setattr("tidemark.analysis.tides.fits.solve", counted)
    Tide.solved(latitude=43.9, readings=readings[0], station=TIDED)

    assert inside == [
        each | {"num_threads": 1} if each["user_api"] == "blas" else each
        for each in threadpool_info()
    ]


@mark.parametrize(
    "names",
    [
        param(["ST35"], id="the fastest"),
        param(["M2", "ST35"], id="the fastest beside M2"),
        param(
            ["M2", "S2", "N2", "K1", "O1", "M4", "M6", "M8", "M12", "ST35"],
            id = "many"
        ),
        param(["M2", "K1", "M12", "ST33", "ST34", "ST35"], id="the fastest five")
    ]
)
def test_the_minutes_from_high_water_read_the_same_on_the_coarse_grid(names: list[str]):
    """
    Asserts that the minutes from high water read off the coarse grid equal
    those the grid of every minute gives, for a fit keeping each of `names`.
    """
    fit   = solved(names)
    times = datetime_range(
        utc(2025, 8, 1),
        utc(2025, 8, 20),
        eager    = True,
        interval = "97m"
    )
    every = EveryMinute(coefficients=fit.coefficients, station=fit.station)

    assert fit.phased(times).to_list() == every.phased(times).to_list()


@mark.parametrize("phase", [0.2, 1.0, 2.0, 3.0, 4.0, 5.0])
def test_the_minutes_from_high_water_read_the_same_beside_a_strong_overtide(
    phase: float
):
    """
    Asserts that the minutes from high water read off the coarse grid equal
    those the grid of every minute gives where M4 at half the amplitude of
    M2 puts a short rise and dip on the rising tide, at each phase of M4.
    """
    fit   = solved(["M2"], overtide=(0.51, phase))
    times = datetime_range(
        utc(2025, 8, 1),
        utc(2025, 8, 3),
        eager    = True,
        interval = "7m"
    )
    every = EveryMinute(coefficients=fit.coefficients, station=fit.station)

    assert fit.phased(times).to_list() == every.phased(times).to_list()


def test_the_minutes_from_high_water_read_the_same_across_a_gap_between_windows():
    """
    Asserts that the minutes from high water read off the coarse grid equal
    those the grid of every minute gives for instants three days apart,
    whose windows leave a gap that splits the grid into runs.
    """
    fit   = solved(["M2", "S2", "K1", "ST35"])
    times = datetime_range(
        utc(2025, 8, 1),
        utc(2025, 8, 20),
        eager    = True,
        interval = "3d"
    )
    every = EveryMinute(coefficients=fit.coefficients, station=fit.station)

    assert fit.phased(times).to_list() == every.phased(times).to_list()


@mark.parametrize("month", [param(6, id="june"), param(8, id="august")])
def test_the_minutes_from_high_water_read_the_same_at_the_largest_nodal_factor(
    month: int
):
    """
    Asserts that the minutes from high water read off the coarse grid equal
    those the grid of every minute gives for a fit keeping OO1 alone in June
    and in August 2024, when its nodal factor stands above 1.93, the largest
    in UTide's table, and `peak_max` reads the minute after the sample at a
    high in June and the minute before it in August.
    """
    fit   = solved(["OO1"])
    times = datetime_range(
        utc(2024, month, 1),
        utc(2024, month, 20),
        eager    = True,
        interval = "97m"
    )
    every = EveryMinute(coefficients=fit.coefficients, station=fit.station)

    assert fit.phased(times).to_list() == every.phased(times).to_list()


def test_the_minutes_from_high_water_run_from_a_predicted_high(
    tide: tuple[Tide, DataFrame]
):
    """
    Asserts that an instant at the readings' highest tide on a day sits
    within a few minutes of a predicted high water, an instant a quarter of
    M2 later sits that many minutes after one, and an instant at the highest
    tide ten days on, past the hours around the others, sits near a high
    water of its own.
    """
    highs = [
        tide[1].filter(col("time").dt.day() == day).sort("navd88_meters")["time"][-1]
        for day in (10, 20)
    ]
    quarter = timedelta(hours=M2_HOURS / 4)
    phased  = tide[0].phased(Series([highs[0], highs[0] + quarter, highs[1]]))

    assert phased[0] == approx(0, abs=15)
    assert phased[1] == approx(quarter.total_seconds() / 60, abs=15)
    assert phased[2] == approx(0, abs=15)


def test_the_tide_about_its_mean_leaves_the_long_period_tide_and_trend_out():
    """
    Asserts that over sixty days of M2 and K1 beside 0.1 m each of MM and
    MSF and a rise of 0.2 m, the fit keeps a long-period constituent while
    the tide about its mean reads M2 and K1 alone, to within a centimeter.
    """
    hours = arange(0, 60 * 24, 0.1)
    times = datetime_range(
        utc(2025, 6, 1),
        utc(2025, 6, 1) + timedelta(hours=hours[-1]),
        eager    = True,
        interval = "6m"
    )
    levels = (
        astronomical(hours)
        + 0.1 * cos(2 * pi * hours / (27.5546 * 24))
        + 0.1 * cos(2 * pi * hours / (14.7653 * 24))
        + 0.2 * hours / hours[-1]
    )
    fit = Tide.solved(
        latitude = 43.9,
        readings = DataFrame({"navd88_meters": levels, "time": times}),
        station  = TIDED
    )

    assert fit.long_period.any()
    assert ((fit.tidal(times) - astronomical(hours)) ** 2).mean() ** 0.5 < 0.01


def test_the_tide_about_its_mean_leaves_the_mean_level_out(
    tide: tuple[Tide, DataFrame]
):
    """
    Asserts that the tide about the fit's mean reads the predicted tide
    less the 0.1 m level the readings sit about, to within the noise, and
    averages to zero over the month.
    """
    fit, truth = tide
    times      = truth["time"]
    tidal      = fit.tidal(times)

    assert (fit.predicted(times) - tidal).mean() == approx(0.1, abs=0.005)
    assert tidal.mean() == approx(0.0, abs=0.005)


def test_the_tide_left_without_a_constituent_drops_that_constituent_alone(
    tide: tuple[Tide, DataFrame]
):
    """
    Asserts that the tide predicted without M2 differs from the whole tide
    by a wave as tall as the M2 the readings were built from, and that
    leaving out constituents the fit does not hold changes nothing.
    """
    fit, truth = tide
    times      = truth["time"]
    whole      = fit.predicted(times)

    assert (whole - fit.predicted(times, leaving=("M2",))).abs().max() == approx(
        1.4,
        rel = 0.02
    )
    assert fit.predicted(times, leaving=Tide.radiational).to_list() == approx(
        whole.to_list()
    )
    assert whole.to_list() == approx(
        reconstruct(
            times.cast(Instant).to_numpy(),
            fit.coefficients,
            verbose = False
        ).h.tolist()
    )


def test_the_tide_reads_the_same_cut_into_slices(
    monkeypatch : MonkeyPatch,
    tide        : tuple[Tide, DataFrame]
):
    """
    Asserts that the tide predicted a few instants at a time matches the
    tide predicted all at once.
    """
    times = tide[1]["time"].head(50)
    whole = tide[0].predicted(times)
    monkeypatch.setattr(Tide, "slice", 7)

    assert tide[0].predicted(times).to_list() == approx(whole.to_list())
