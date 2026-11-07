"""
Declares `Vendor`, the record of a maker or an operator that a NERACOOS
ERDDAP dataset id names in the prefix it opens on, which the station
catalog's `vendor` column records and which sets whether a gauge under that
prefix is an anchor or a target.
"""

from functools import cache
from pydantic  import BaseModel, HttpUrl


class Vendor(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    A maker of the gauges a network runs, or the operator of a network of
    its own, as the prefix of its gauges' dataset ids names it.
    """

    anchor: bool
    """
    Whether an agency has already established the vertical reference of
    every gauge under the prefix.
    """

    name: str
    """
    The name as the maker or the operator writes it.
    """

    prefix: str
    """
    The prefix the dataset ids of its gauges open on, lowercased, which is
    the value the `vendor` column holds.
    """

    address: HttpUrl | None = None
    """
    The home page of the maker or the operator, where the catalog names one.
    """

    @property
    def linked(self) -> str:
        """
        Writes the name as a Markdown link to the home page, or as plain
        text where the vendor has none.
        """
        return f"[{self.name}]({self.address})" if self.address else self.name

    @staticmethod
    @cache
    def known() -> frozendict[str, Vendor]:
        """
        Declares each maker and operator the station catalog keeps gauges
        from, keyed by its prefix.
        """
        return frozendict(
            {
                vendor.prefix: vendor
                for vendor in (
                    Vendor(
                        address = "https://www.brown.edu/",
                        anchor  = False,
                        name    = "Brown University",
                        prefix  = "brown"
                    ),
                    Vendor(anchor=False, name="Greenstream", prefix="greenstream"),
                    Vendor(
                        address = "https://www.hohonu.io/",
                        anchor  = False,
                        name    = "Hohonu",
                        prefix  = "hohonu"
                    ),
                    Vendor(
                        address = "https://www.usgs.gov/",
                        anchor  = True,
                        name    = "USGS",
                        prefix  = "usgs"
                    )
                )
            }
        )
