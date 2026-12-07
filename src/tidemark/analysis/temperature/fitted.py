"""
Holds the air temperature fit the package ships, one Parquet file for each
term of the fit of a low-cost gauge's error against the air temperature, the
hour of day, and the season, one for the daily and the seasonal size of that
error across every reading and at the passes, and one for the share of a
correction recomputing the speed of sound that error carries. `Temperature`
reads those files back and computes them again beside the comparison, which
is what `tidemark compare` and the `data:compare` task run.
"""

from polars import col

from tidemark.analysis.matchup.comparison import ComparedTables
from tidemark.analysis.temperature.frames import CorrectionFrame, SensitivityFrame, SizeFrame
from tidemark.site.identity.terminal      import Sheet, Unit
from tidemark.sources.gauges.frames       import KEY


class Temperature(ComparedTables):
    """
    The fit of each low-cost gauge's error against the air temperature, the
    hour, and the season, the size of that error, and the share of the full
    speed of sound correction that error carries.

    Constructing one validates each table against its schema.
    """

    correction  : CorrectionFrame
    sensitivity : SensitivityFrame
    sizes       : SizeFrame

    @property
    def ledger(self) -> Sheet:
        """
        Lists each table as the ledger `tidemark compare` closes on adds
        them, naming its file, how many rows it holds, what one row is, and
        a count read from the table.
        """
        paired = self.sizes.filter(col("sampled") == "readings")["readings"].sum()

        return self.tabled(
            {
                "correction"  : (
                    "gauge and reference",
                    Unit.GAUGE.amount(self.correction[KEY].n_unique())
                ),
                "sensitivity" : (
                    "term, gauge, and reference",
                    Unit.GAUGE.amount(self.sensitivity[KEY].n_unique())
                ),
                "sizes": ("gauge, reference, and instants", f"{paired:,} readings")
            }
        )
