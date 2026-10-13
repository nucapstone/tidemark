"""
Defines the fixture the gauge tests share, meaning `vendor`, which hands a
case each vendor the station catalog declares.
"""

from pytest import FixtureRequest, fixture

from tidemark.gauges.vendors import Vendor


@fixture(params=Vendor.known().values(), ids=list(Vendor.known()))
def vendor(request: FixtureRequest) -> Vendor:
    """
    Hands a case each vendor `Vendor.known` declares, one case per vendor,
    named for its prefix.
    """
    return request.param
