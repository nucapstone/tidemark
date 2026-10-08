"""
Defines the fixture the gauge tests share, meaning `paced`, which admits
every request to NOAA's CO-OPS Data API and data inventory at once.
"""

from common.services import Admissions
from pytest          import MonkeyPatch, fixture

from tidemark.gauges.schemas import CoopsPaced


@fixture
def paced(monkeypatch: MonkeyPatch) -> Admissions:
    """
    Replaces the limiter every request to the Data API and to the data
    inventory waits on with a stand-in admitting each request at once, so a
    case fetching several months runs without waiting a second for each.

    Returns:
        That stand-in, which records the name each request waited under.
    """
    admissions = Admissions()
    monkeypatch.setattr(CoopsPaced, "paced", staticmethod(lambda: admissions))

    return admissions
