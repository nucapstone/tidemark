"""
Defines the analysis steps whose result breaks the check it is under, so
a test can confirm that a failing result stops the run at the step that
produced it rather than passing it to the steps beneath.
"""

import pandas as pd

from common.stages               import Coverage, SampleSchema
from hamilton.function_modifiers import check_output
from hamilton.plugins            import h_pydantic


@h_pydantic.check_output(importance="fail")
def miscounted() -> Coverage:
    """
    Returns a record whose granule count falls below the bound the model
    declares.
    """
    # The record is returned as a mapping because building a `Coverage` would
    # raise here, before the check the step is under could read it.
    return {"collection": "FAILING_COLLECTION", "granules": -1}


@check_output(importance="fail", schema=SampleSchema.to_schema())
def strays() -> pd.DataFrame:
    """
    Returns a table whose height lies outside the range the schema allows.
    """
    return pd.DataFrame({"height_m": [99.0], "station": ["out-of-range"]})


@check_output(importance="fail", schema=SampleSchema.to_schema())
def unmatched() -> pd.DataFrame:
    """
    Returns a table with no rows, which is what a search matching nothing
    produces and what the schema's frame-level rule refuses.
    """
    return pd.DataFrame(
        {"height_m": pd.Series(dtype=float), "station": pd.Series(dtype=str)}
    )
