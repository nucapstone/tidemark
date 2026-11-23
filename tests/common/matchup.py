"""
Holds `flagged`, which saves a gauge's readings under their QARTOD flags,
`Paired` and `Measuring`, the types of the factories the `paired` and
`measured` fixtures return, which the matchup tests annotate them with,
beside the gauge the fixture saves readings of, the aggregate QARTOD flags
those readings take, the gauges the `stepped` fixture lays samples out at
and the instant their processing switches, `TERMS`, one SWOT sample holding
every term `surfaced` reads at either level, `UNSCREENED`, the screen
setting aside no pass, `sampled`, which stands in for the samples near the
gauges `Measure.over` reads, and `spilled`, which writes them out to one
file as `Vicinity.frame` does.
"""

from collections.abc import Callable, Sequence
from common.series   import saved, utc
from common.services import FLAGGED, erddap_readings
from functools       import partial
from polars          import DataFrame, LazyFrame, col
from types           import SimpleNamespace

from tidemark.analysis.matchup.measures import Measure
from tidemark.analysis.matchup.pairing  import Pairing
from tidemark.sources.gauges.frames     import KEY, QartodFlag
from tidemark.sources.gauges.series     import ErddapSeries
from tidemark.sources.swot.samples      import Samples
from tidemark.sources.swot.vicinity     import Vicinity

type Measuring = Callable[..., Measure]
type Paired    = Callable[..., Pairing]
BATH           = "Hohonu_tide_Bath_ME"
FAIL           = QartodFlag.FAIL
GOOD           = QartodFlag.GOOD
STEPPED        = ("Hohonu_tide_Machias_radar", BATH)
SWITCHED       = utc(2025, 5, 1)
TERMS          = {
    "calibration"          : 0.02,
    "coastline_distance"   : 1500.0,
    "crid"                 : "PID0",
    "cross_track_distance" : -25_000.0,
    "cycle_number"         : 1,
    "dac"              : 0.1,
    "file"             : "Expert",
    "height_cor_xover" : 0.03,
    "internal_tide"    : 0.01,
    "level"            : "l2",
    "load_tide_fes"    : 0.04,
    "mean_sea_surface_cnescls" : -28.0,
    "ocean_tide"               : 0.5,
    "pass_number"              : 7,
    "pole_tide"                : 0.002,
    "product_version"          : "v3.0",
    "quality_flag"             : "good",
    "solid_earth_tide"         : 0.2,
    "ssh_karin"                : -26.0,
    "ssh_karin_2"              : -27.0,
    "ssh_karin_2_quality"      : "good",
    "ssh_karin_quality"        : "good",
    "ssha_unfiltered"          : 0.3,
    "swh_karin"                : 1.5,
    "temporality"              : "forward",
    "time": utc(2025, 6, 1)
}
"""
One SWOT sample holding every term `surfaced` reads at either level.
"""
UNSCREENED = DataFrame(schema={"cycle_number": int, "pass_number": int, KEY: str})
"""
The screen setting aside no pass at any gauge, as `Measure.over` reads it.
"""


def flagged(
    flags   : Sequence[int],
    levels  : Sequence[float],
    minutes : Sequence[int],
    station : str
) -> ErddapSeries:
    """
    Saves readings of the gauge filed under `station`, each taken the given
    minutes after midnight on 2025-06-01 under its aggregate QARTOD flag.
    """
    series = ErddapSeries(station=station)
    saved(
        series,
        readings  = erddap_readings(levels, minutes, qartod_qc_rollup=list(flags)),
        variables = FLAGGED
    )

    return series


def sampled(near: LazyFrame) -> SimpleNamespace:
    """
    Builds a stand-in for the samples near the gauges whose `frame` reads
    `near`, beside a samples table whose `near` reads `near` whatever the
    gauges and the files, and which tells each level and file apart and sets
    each Level 3 sample beside the Expert medians of its pass as `Samples`
    does.
    """
    table = SimpleNamespace(
        expert     = SimpleNamespace(rows=col("file") == "Expert"),
        level3     = SimpleNamespace(rows=col("level") == "l3"),
        unsmoothed = SimpleNamespace(
            rows = (col("level") == "l2") & (col("file") == "Unsmoothed")
        )
    )
    table.carrying = partial(Samples.carrying, table)
    table.near     = lambda *_: near

    return SimpleNamespace(frame=near, table=table)


def spilled(near: LazyFrame) -> Vicinity:
    """
    Sets out the samples near the gauges as `Vicinity.frame` writes them,
    to one file, from `near` whatever the gauges and the files, beside the
    stand-in table `sampled` builds.
    """
    return Vicinity.model_construct(
        meters   = 0,
        paths    = [],
        stations = DataFrame(),
        table    = sampled(near).table
    )
