"""
Holds `Only`, the annotation `tidemark compare` and `tidemark measure` each
give their `--only` option, so the help a reader sees is written once.
"""

from cyclopts import Parameter
from typing   import Annotated

from tidemark.sources.swot.origins import Share

type Only = Annotated[
    Share | None,
    Parameter(
        help = (
            "Run one share of the rebuild or of `--check` alone, where `parts` "
            "hashes the SWOT parts and computes nothing, bringing the samples "
            "table up to date first in a rebuild, and `tables` computes the "
            "tables on the digests `parts` kept."
        )
    )
]
