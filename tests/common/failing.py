"""
Defines the analysis steps whose result breaks the check it is under, so
a test can confirm that a failing result stops the run at the step that
produced it rather than passing it to the steps beneath.
"""

from common.stages    import Coverage, SampleSchema
from hamilton.plugins import h_pydantic
from polars           import DataFrame, Float64, String

from tidemark.pipeline.checks import checking


@h_pydantic.check_output(importance="fail")
def miscounted() -> Coverage:
    """
    Returns a record whose granule count falls below the bound the model
    declares.
    """
    # The record is returned as a mapping because building a `Coverage` would
    # raise here, before the check the step is under could read it.
    return {"collection": "FAILING_COLLECTION", "granules": -1}


@checking(SampleSchema)
def strays() -> DataFrame:
    """
    Returns a table whose height lies outside the range the schema allows.
    """
    return DataFrame({"height_m": [99.0], "station": ["out-of-range"]})


@checking(SampleSchema)
def unmatched() -> DataFrame:
    """
    Returns a table with no rows, which is what a search matching nothing
    produces and what the schema's frame-level rule refuses.
    """
    return DataFrame(schema={"height_m": Float64, "station": String})
