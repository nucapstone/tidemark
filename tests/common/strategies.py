"""
Builds the strategy a property test draws tables from, out of the pandera
schema the package or the test stages already declare, so a test over drawn
tables names no column of its own.
"""

from copy import deepcopy
from hypothesis.strategies import SearchStrategy
from pandera.pandas        import DataFrameModel


def drawn(model: type[DataFrameModel]) -> SearchStrategy:
    """
    Returns the strategy tables are drawn from, built from `model` so a
    column added to it is generated without a test naming it.

    The check the schema states over the whole frame is dropped first,
    because pandera has no strategy for one and falls back to drawing values
    and discarding the frames that fail, which rejects nearly every draw
    and warns while it does. Each column's own checks stay, since a check
    pandera registers itself, such as a bound or a set of accepted values,
    carries a strategy and draws values that satisfy it.

    The drop lands on a copy, because `to_schema` returns one memoized
    object to every caller and clearing its checks in place would take them
    away from the running code as well.

    Each drawn table holds three rows, which is enough for a property to
    read across rows and few enough to keep a failing case legible.

    Args:
        model: The schema the tables are drawn from.
    """
    schema        = deepcopy(model.to_schema())
    schema.checks = []

    return schema.strategy(size=3)
