"""
Holds `Paired`, the type of the factory the `paired` fixture returns, which
the matchup tests annotate it with, beside the gauge the fixture saves
readings of and the aggregate QARTOD flags those readings take.
"""

from collections.abc import Callable

from tidemark.analysis.matchup.pairing import Pairing
from tidemark.sources.gauges.frames    import QartodFlag

type Paired = Callable[..., Pairing]
BATH        = "Hohonu_tide_Bath_ME"
FAIL        = QartodFlag.FAIL
GOOD        = QartodFlag.GOOD
