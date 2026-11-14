"""
Holds the tide fit the package ships, one Parquet file for each gauge's
fitted constituents, one for how far the tide's reading misses across gaps
of each length at the anchors, one for each pass the window between two
readings leaves unpaired beside the tide's reading of the gauge, one setting
the fit at each NOAA station against the constants NOAA publishes, and one
measuring how far fits over records as short as the low-cost gauges' depart
from them. `Tides` reads those files back and computes them again beside
the comparison, which is what `tidemark compare` and the `data:compare`
task run.
"""

from tidemark.analysis.matchup.comparison import ComparedTables
from tidemark.analysis.tides.frames       import ConstituentFrame, GapFrame, OutageFrame, ReferenceFrame, ShortenedFrame
from tidemark.site.identity.terminal      import Sheet
from tidemark.sources.gauges.frames       import KEY


class Tides(ComparedTables):
    """
    The tide fit at every gauge the lab keeps, the miss of the tide's
    reading across each gap the anchors measure, the passes the window
    leaves unpaired, and the check of the fit against NOAA's constants.

    Constructing one validates each table against its schema.
    """

    constituents : ConstituentFrame
    gaps         : GapFrame
    outages      : OutageFrame
    references   : ReferenceFrame
    shortened    : ShortenedFrame

    @property
    def ledger(self) -> Sheet:
        """
        Lists each table as the ledger `tidemark compare` closes on adds
        them, naming its file, how many rows it holds, what one row is, and
        a count read from the table.
        """
        return self.tabled(
            {
                "constituents" : (
                    "constituent and gauge",
                    f"{self.constituents[KEY].n_unique():,} gauges"
                ),
                "gaps"         : ("length", f"{self.gaps['trials'].sum():,} stretches"),
                "outages"      : (
                    "pass and gauge",
                    f"{self.outages['tide_level_navd88'].count():,} read from the tide"
                ),
                "references"   : (
                    "constituent and station",
                    f"{self.references[KEY].n_unique():,} NOAA stations"
                ),
                "shortened"    : (
                    "constituent, station, and gauge",
                    f"{self.shortened['gauge'].n_unique():,} records"
                )
            }
        )
