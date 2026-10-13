"""
Holds the exceptions the gauge fetch and the snapshot it seeds from raise,
`Unlisted` for a CO-OPS data inventory listing no stretch, `Unseeded` for
a seed or a publish that cannot read a snapshot, and `Unpublished` for a
snapshot a publish refuses.
"""

from datetime import timedelta
from math     import ceil
from requests import HTTPError


class Unlisted(HTTPError):
    """
    Raised where the CO-OPS data inventory answers with an envelope listing
    no stretch of readings for a station.
    """


class Unpublished(Exception):
    """
    Raised where a snapshot fails a check its publish runs, carrying one
    line for each failure.
    """


class Unseeded(Exception):
    """
    Raised where a fetch seeds no station from a snapshot, since none can
    be read or the one read holds none of the stations holding no month, or
    where a publish cannot read the release or the newest snapshot on it,
    carrying the line saying why.
    """

    def fallback(self, months: int) -> str:
        """
        Writes the line `tidemark fetch gauges` prints before fetching
        `months` months from NOAA instead, naming why no snapshot seeded
        a station and about how long those months take against the CO-OPS
        throttle.
        """
        # A whole fetch of every NOAA station takes about 980 s for its 1,561 months.
        minutes = ceil(months * timedelta(seconds=980) / 1561 / timedelta(minutes=1))

        return (
            f"Fetching every month from NOAA's CO-OPS Data API, since {self}, which "
            f"takes about {minutes} {'minute' if minutes == 1 else 'minutes'} for "
            f"{months:,} {'month' if months == 1 else 'months'}"
        )
