"""
Holds the exceptions the gauge fetch raises, `Unlisted` for a CO-OPS data
inventory listing no stretch, and `Unreferenced` for a USGS monitoring
location recording no altitude, or one on a datum other than NAVD 88.
"""

from requests import HTTPError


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
