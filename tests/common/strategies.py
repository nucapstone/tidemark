"""
Builds the strategy a property test draws station tables from. Pandera
raises `NotImplementedError` for data synthesis on a polars schema, so a
drawn table is built here from the columns `StationSchema` declares rather
than from the schema's own strategy.
"""

from hypothesis            import strategies
from hypothesis.strategies import SearchStrategy, composite
from polars                import DataFrame

from tidemark.gauges.frames import COOPS, LATITUDE, LONGITUDE, NERACOOS

KEYS = strategies.text(alphabet="ABCDEFGHIJKLMNOPQRSTUVWXYZ_", max_size=12, min_size=1)


@composite
def drawn(draw: strategies.DrawFn, size: int = 3) -> DataFrame:
    """
    Draws a station table the schema accepts, each row carrying a unique
    key, a position inside Maine's extent, and the anchor flag the two
    subsets partition on.

    A row the CO-OPS metadata API supplied reads as an anchor and names the
    station id NOAA operates it under, which is what the schema's own check
    over the whole frame requires, so the source and the anchor are drawn
    together rather than independently.

    Args:
        draw : The function Hypothesis hands a composite strategy.
        size : How many rows the table holds, few enough to keep a failing
               case legible.
    """
    def column(strategy: SearchStrategy) -> list:
        return draw(strategies.lists(strategy, max_size=size, min_size=size))

    keys    = draw(strategies.lists(KEYS, max_size=size, min_size=size, unique=True))
    sources = column(strategies.sampled_from([COOPS, NERACOOS]))
    anchors = [
        source == COOPS or anchor
        for source, anchor in zip(sources, column(strategies.booleans()))
    ]

    return DataFrame(
        {
            "anchor"   : anchors,
            "coops_id" : ["8418150" if source == COOPS else None for source in sources],
            "latitude" : column(strategies.floats(*LATITUDE)),
            "longitude" : column(strategies.floats(*LONGITUDE)),
            "name"      : keys,
            "operator"  : column(strategies.sampled_from(["GMRI", "NOAA", "USGS"])),
            "source"    : sources,
            "station"   : keys
        }
    )
