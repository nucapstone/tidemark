"""
Holds `tidal`, which writes a month of six-minute readings of a tide built
from M2 and K1 beside a little seeded noise, `astronomical`, that tide
without the noise or its level, `TIDED`, the gauge `tidal` saves readings
of, and `M2_HOURS`, the period of M2, which the tide tests read the fitted
tide against.
"""

from collections.abc import Sequence
from common.series   import saved, utc
from common.services import erddap_readings
from datetime        import timedelta
from numpy           import arange, cos, isin, maximum, ndarray, pi
from numpy.random    import default_rng
from polars          import DataFrame, col

from tidemark.sources.gauges.ranges import Range
from tidemark.sources.gauges.series import ErddapSeries

M2_HOURS = 12.4206012
TIDED    = "Hohonu_tide_Bath_ME"


def astronomical(hours: ndarray | float) -> ndarray | float:
    """
    Sums the M2 and K1 tide `tidal` sets its readings on at `hours` after
    midnight on 2025-06-01, about their 0.1 m level and without the noise.
    """
    return 1.4 * cos(2 * pi * hours / M2_HOURS) + 0.15 * cos(2 * pi * hours / 23.9345)


def tidal(
    *,
    days   : int             = 30,
    floor  : float | None    = None,
    hidden : Sequence[range] = ()
) -> tuple[ErddapSeries, DataFrame]:
    """
    Saves six-minute readings of the gauge filed under `TIDED` from midnight
    on 2025-06-01 over `days`, each the tide 1.4 m of M2 and 0.15 m of K1
    set about a level of 0.1 m, beside noise of a centimeter drawn from seed
    0, held at `floor` wherever the tide falls below it, and leaving out
    each reading of the minutes `hidden` names.

    Returns:
        The series, and the readings each instant would hold, `time` beside
        `navd88_meters`, the hidden ones among them.
    """
    minutes = arange(0, days * 1440, 6)
    hours   = minutes / 60
    levels  = 0.1 + astronomical(hours) + default_rng(0).normal(0, 0.01, minutes.size)
    held    = levels if floor is None else maximum(levels, floor)
    kept    = ~isin(minutes, [minute for each in hidden for minute in each])
    series  = ErddapSeries(station=TIDED)

    saved(
        series,
        covered  = Range.whole(utc(2025, 6, 1) + timedelta(days=days)),
        readings = erddap_readings(held[kept].tolist(), minutes[kept].tolist())
    )

    return series, erddap_readings(held.tolist(), minutes.tolist()).with_columns(
        col("time").dt.cast_time_unit("us")
    )
