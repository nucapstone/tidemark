"""
Holds `StaleRegion`, the type of the function the `stale` fixture returns,
which builds the stations region over a scratch page whose table is out
of date.
"""

from collections.abc import Callable

from tidemark.site.docs.outputs import Region

type StaleRegion = Callable[[str], Region]
