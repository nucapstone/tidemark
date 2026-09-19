"""
Defines one analysis step whose table breaks the schema it is checked
against, so a test can confirm that a table failing its schema stops the run
at the step that produced it.
"""

import pandas         as pd

from common.stages               import schema
from hamilton.function_modifiers import check_output


@check_output(importance="fail", schema=schema)
def strays() -> pd.DataFrame:
    """
    Returns a table whose height lies outside the range the schema allows.
    """
    return pd.DataFrame({"height_m": [99.0], "station": ["out-of-range"]})
