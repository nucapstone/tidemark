"""
Declares `Datum`, the vertical datums a water level request to NOAA's CO-OPS
Data API can name its heights against.
"""

from enum import StrEnum


class Datum(StrEnum):
    """
    The vertical datums NOAA's CO-OPS Data Retrieval API documents for its
    `datum` parameter, each member's value being the spelling that parameter
    takes.

    - `NAVD` is the North American Vertical Datum of 1988, which the Data
      API does not offer at every station. The CO-OPS metadata API and the
      NERACOOS ERDDAP both spell it `NAVD88`, which is not among the
      documented values, and `Reference.NAVD88` in `tidemark.pipeline.config`
      names the same surface as the one the comparison converts both
      readings to
    - `STND` is the station datum, the original reference every record at
      a station is collected against, defined for that station alone
    - `MHHW`, `MHW`, `MTL`, `MSL`, `MLW`, and `MLLW` are the tidal datums of
      mean higher high water, mean high water, mean tide level, mean sea
      level, mean low water, and mean lower low water
    - `CRD` is the Columbia River Datum, and `IGLD` and `LWD` are the
      International Great Lakes Datum and the Great Lakes Low Water Datum,
      each offered only at the stations on those waters

    The Data API also answers a request naming `LWI` or `HWI` at some
    stations, and its own error message lists both among the values it
    offers, but the metadata API describes them as the Greenwich low and
    high water intervals, each a number of hours rather than a height, so
    neither is a member.
    """

    CRD  = "CRD"
    IGLD = "IGLD"
    LWD  = "LWD"
    MHHW = "MHHW"
    MHW  = "MHW"
    MLLW = "MLLW"
    MLW  = "MLW"
    MSL  = "MSL"
    MTL  = "MTL"
    NAVD = "NAVD"
    STND = "STND"
