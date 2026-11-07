"""
Defines the fixtures the matchup tests share, meaning `paired`, which saves
readings of the Hohonu gauge at Bath and pairs passes with them.
"""

from collections.abc import Sequence
from common.matchup  import Paired
from common.series   import saved, utc
from common.services import erddap_readings
from datetime        import timedelta
from polars          import DataFrame
from pytest          import fixture

from tidemark.analysis.matchup.pairing import Pairing
from tidemark.sources.gauges.series    import ErddapSeries
from tidemark.sources.storage.store    import Snapshot, Store


@fixture
def paired(data: Store) -> Paired:
    """
    Builds the factory that saves readings of the Hohonu gauge at Bath and
    sets them beside passes.

    Returns:
        A function taking the aggregate QARTOD flag of each reading, the
        levels, the minutes after midnight on 2025-06-01 each was taken, the
        minutes and the heights of the passes, and the window, which returns
        the `Pairing` of the two.
    """
    def pairing(
        flags   : Sequence[int],
        levels  : Sequence[float],
        minutes : Sequence[int],
        passes  : Sequence[tuple[int, float]],
        window  : int = 30
    ) -> Pairing:
        series = ErddapSeries(station="Hohonu_tide_Bath_ME")
        saved(
            series,
            readings  = erddap_readings(levels, minutes, qartod_qc_rollup=list(flags)),
            variables = ("navd88_meters", "qartod_qc_rollup", "time")
        )

        return Pairing(
            passes = DataFrame(
                {
                    "cycle_number"       : [1] * len(passes),
                    "height_navd88_2010" : [height for _, height in passes],
                    "pass_number"        : list(range(len(passes))),
                    "time"               : [utc(2025, 6, 1) + timedelta(
                        minutes = at
                    ) for at, _ in passes]
                }
            ),
            series         = Snapshot.of(series),
            window_minutes = window
        )

    return pairing
