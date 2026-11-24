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
            "Run one share of `--check` alone, where `parts` hashes the SWOT parts "
            "`parts.json` records and computes nothing, and `tables` computes the "
            "tables on the digests `parts` kept."
        )
    )
]
