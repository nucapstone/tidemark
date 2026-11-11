"""
Holds `Paired` and `Measuring`, the types of the factories the `paired`
and `measured` fixtures return, which the matchup tests annotate them
with, beside the gauge the fixture saves readings of, the aggregate QARTOD
flags those readings take, and `TERMS`, one SWOT sample holding every term
`surfaced` reads at either level.
"""

from collections.abc import Callable
from common.series   import utc

from tidemark.analysis.matchup.measures import Measure
from tidemark.analysis.matchup.pairing  import Pairing
from tidemark.sources.gauges.frames     import QartodFlag

type Measuring = Callable[..., Measure]
type Paired    = Callable[..., Pairing]
BATH           = "Hohonu_tide_Bath_ME"
FAIL           = QartodFlag.FAIL
GOOD           = QartodFlag.GOOD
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
    "time": utc(2025, 6, 1)
}
"""
One SWOT sample holding every term `surfaced` reads at either level.
"""
