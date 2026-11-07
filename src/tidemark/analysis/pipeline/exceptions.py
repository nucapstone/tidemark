"""
Holds the exception `Promises` raises for a part of a step's schema that no
phrase states.
"""


class Unphrased(ValueError):
    """
    Raised for a check, a flag, or a column no phrase states, naming the
    schema and what in it went unstated.
    """
