"""
Holds `Paired`, the type of the factory the `paired` fixture returns, which
the matchup tests annotate it with.
"""

from collections.abc import Callable

from tidemark.analysis.matchup.pairing import Pairing

type Paired = Callable[..., Pairing]
