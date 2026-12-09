"""
Holds the exceptions the gauge fetch raises, `Unlisted` for a CO-OPS data
inventory listing no stretch, `Unreferenced` for a USGS monitoring location
recording no altitude, or one on a datum other than NAVD 88, and `Misdated`
for a GoMOFS file holding another instant than its name reads.
"""

from requests import HTTPError


class Misdated(ValueError):
    """
    Raised where a GoMOFS file's `ocean_time` reads another instant than the
    one its name gives, so its free surface is not kept for that hour.
    """


class Unlisted(HTTPError):
    """
    Raised where the CO-OPS data inventory answers with an envelope listing
    no stretch of readings for a station.
    """


class Unreferenced(ValueError):
    """
    Raised where a USGS monitoring location records its altitude on a datum
    other than NAVD 88, or records no altitude, so its gage heights are
    not converted.
    """
