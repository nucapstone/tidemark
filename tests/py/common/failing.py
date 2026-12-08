"""
Defines the analysis steps whose result breaks the check it is under, so
a test can confirm that a failing result stops the run at the step that
produced it rather than passing it to the steps beneath.
"""

from common.steps     import Coverage, HeightFrame
from hamilton.plugins import h_pydantic
from polars           import DataFrame, Float64, String

from tidemark.analysis.pipeline.graph import checked


@h_pydantic.check_output(importance="fail")
def miscounted() -> Coverage:
    """
    Builds a record whose granule count falls below the bound the model
    declares.
    """
    # The record is returned as a mapping because building a `Coverage` would
    # raise here, before the check the step is under could read it.
    return {"collection": "FAILING_COLLECTION", "granules": -1}


@checked
def strays() -> HeightFrame:
    """
    Builds a table whose height lies outside the range the schema allows.
    """
    return DataFrame({"height_m": [99.0], "station": ["out-of-range"]})


@checked
def unmatched() -> HeightFrame:
    """
    Builds a table with no rows, which is what a search matching nothing
    produces and what the schema's frame-level rule refuses.
    """
    return DataFrame(schema={"height_m": Float64, "station": String})
