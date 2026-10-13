"""
Holds the exceptions the gauge fetch raises, `Unlisted` for a CO-OPS data
inventory listing no stretch.
"""

from requests import HTTPError


class Unlisted(HTTPError):
    """
    Raised where the CO-OPS data inventory answers with an envelope listing
    no stretch of readings for a station.
    """
