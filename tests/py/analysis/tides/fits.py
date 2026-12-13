"""
Pins the tide fit, covering the hourly values it reads, the shortest record
it fits, the tide it predicts and the readings left once that tide is out,
the minutes from the nearest predicted high water, and the years it cuts a
series into.
"""

from common.series import utc
from common.tides  import M2_HOURS, TIDED, astronomical, tidal
from datetime      import timedelta
from numpy         import arange, cos, pi
from polars        import DataFrame, Series, col, datetime_range
from pytest        import MonkeyPatch, approx, fixture, mark, param
from utide         import reconstruct

from tidemark.analysis.pipeline.config import Span
from tidemark.analysis.tides.fits      import Tide, hourly_means, spanned
from tidemark.sources.gauges.frames    import Instant


@fixture
def tide(data: object) -> tuple[Tide, DataFrame]:
    """
    Fits the tide of a month of synthetic readings at Bath.

    Returns:
        The fit, and the readings each instant holds.
    """
    series, truth = tidal()
    readings      = series.frame(
        Span(truth["time"].min().date(), truth["time"].max().date())
    ).select("time", "navd88_meters")

    return Tide.solved(latitude=43.9, readings=readings, station=series.station), truth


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
