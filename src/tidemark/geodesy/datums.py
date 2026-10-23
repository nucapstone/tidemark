"""
Declares `Datum`, the vertical datums a water level request to NOAA's CO-OPS
Data API can name its heights against.
"""

from enum        import StrEnum, auto
lazy from typing import Self


class Datum(StrEnum):
    """
    The vertical datums NOAA's CO-OPS Data Retrieval API documents for its
    `datum` parameter that a station on the Maine coast can offer, leaving
    out the Columbia River Datum and the two Great Lakes datums, which the
    API offers only on those waters. Each member's value is its name in
    lowercase, which the parameter accepts beside the uppercase spelling its
    documentation lists.

    The tidal datums, from mean higher high water down to mean lower low
    water, take the definitions NOAA CO-OPS gives them, each averaging
    a station's own series over the National Tidal Datum Epoch. `LWI`
    and `HWI` are left out, since the metadata API describes them as the
    Greenwich low and high water intervals, each a number of hours rather
    than a height.
    """

    MHHW = auto()
    """
    Mean higher high water, the average of the higher high water height of
    each tidal day.
    """

    MHW = auto()
    """
    Mean high water, the average of all the high water heights.
    """

    MLLW = auto()
    """
    Mean lower low water, the average of the lower low water height of each
    tidal day, and the nautical chart datum for all US coastal waters.
    """

    MLW = auto()
    """
    Mean low water, the average of all the low water heights.
    """

    MSL = auto()
    """
    Mean sea level, the arithmetic mean of hourly heights.
    """

    MTL = auto()
    """
    Mean tide level, the arithmetic mean of mean high water and mean low water.
    """

    NAVD = auto()
    """
    The North American Vertical Datum of 1988, a fixed reference for
    elevations determined by geodetic leveling, which the Data API does not
    offer at every station. The CO-OPS metadata API and the NERACOOS ERDDAP
    both spell it `NAVD88`, which is not among the documented values.
    """

    STND = auto()
    """
    The station datum, a fixed base elevation at a tide station to which all
    of its water level measurements are referred, defined for that station
    alone.
    """

    @property
    def listed(self) -> str:
        """
        Names the datum as a station's datum table on the CO-OPS metadata
        API lists it and as the NERACOOS ERDDAP's `datum` attribute
        names it, which is `NAVD88` for NAVD 88 and the name the Data API
        documents for every other datum.
        """
        return "NAVD88" if self is Datum.NAVD else self.name

    @classmethod
    def from_listed(cls, name: str | None) -> Self | None:
        """
        Reads the datum a datum table or a `datum` attribute names.

        Returns:
            The datum whose `listed` spelling is `name`, or `None` where no
            datum is spelled that way or `name` is `None`.
        """
        return next((datum for datum in cls if datum.listed == name), None)
