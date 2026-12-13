"""
Holds the network fit the package ships, one Parquet file for each gauge's
baseline, one for the curves of how its median settles with the passes
taken, one for the sensor elevation the network fits at each gauge, and
one for the fold that holds each gauge out. `Accuracy` reads those files
back and computes them again beside the comparison, which is what `tidemark
compare` and the `data:compare` task run, and `docs:render` writes the
findings page's tables and figures from them.
"""

from polars import col

from tidemark.analysis.matchup.comparison import ComparedTables
from tidemark.analysis.network.frames     import BaselineFrame, CurveFrame, FitFrame, FoldFrame, Order
from tidemark.site.docs.outputs           import Table
from tidemark.site.identity.terminal      import Sheet, Unit
from tidemark.sources.gauges.catalog      import Catalog
from tidemark.sources.gauges.frames       import KEY


class Accuracy(ComparedTables):
    """
    How closely SWOT sets a gauge's sensor elevation, meaning each gauge's
    median residual, how many passes that median needs, the sensor elevation
    the network fits at each gauge, and the elevation each gauge reads held
    out beside the one it is measured against.

    Constructing one validates each table against its schema.
    """

    baseline : BaselineFrame
    curves   : CurveFrame
    fits     : FitFrame
    folds    : FoldFrame

    @property
    def ledger(self) -> Sheet:
        """
        Lists each table as the ledger `tidemark compare` closes on adds
        them, naming its file, how many rows it holds, what one row is, and
        a count read from the table.
        """
        return self.tabled(
            {
                "baseline" : (
                    "gauge",
                    Unit.GAUGE.amount(self.baseline[KEY].n_unique())
                ),
                "curves"   : (
                    "gauge, order, and count of passes",
                    f"{self.curves.filter(col('order') == Order.TIME).height:,} counts"
                ),
                "fits"     : (
                    "gauge",
                    Unit.GAUGE.amount(self.fits.filter(col("placed")).height)
                ),
                "folds"    : (
                    "gauge held out",
                    Unit.GAUGE.amount(self.folds[KEY].n_unique())
                )
            }
        )

    @property
    def spread(self) -> str:
        """
        Writes the sentence the accuracy page opens its table on, how many
        anchors the folds hold out, the median of the held-out differences
        and the largest in size, in centimeters to a tenth, and how many
        references fall inside their intervals.
        """
        size    = self.folds["difference"].abs()
        covered = self.folds["covered"].drop_nulls()

        return (
            f"Holding out each of {len(self.folds):,} anchors with the sensors at "
            f"its place, the held-out elevation sits a median "
            f"{self.said(size.median() * 100)} cm from the zero point, at most "
            f"{self.said(size.max() * 100)} cm, and the zero point falls inside "
            f"the interval at {covered.sum():,} of {len(covered):,}."
        )

    def anchored(self, catalog: Catalog) -> str:
        """
        Writes the table the accuracy page sets out of each anchor held
        out with the sensors at its place, one row for each anchor in the
        order of its label, the passes the held-out elevation rests on, the
        held-out elevation less the zero point in centimeters beside its
        interval, and the single-gauge baseline's over the same passes, each
        to a tenth.

        Args:
            catalog: The station catalog naming each anchor.
        """
        return str(
            Table(
                headers = ["Anchor", "Passes", "Held Out", "Low", "High", "Baseline"],
                rows    = [
                    [
                        row["label"],
                        f"{row['passes']:,}",
                        self.said(row["difference"] * 100),
                        self.said((row["low"] - row["reference"]) * 100),
                        self.said((row["high"] - row["reference"]) * 100),
                        self.said(row["baseline_difference"] * 100)
                    ]
                    for row in (
                        self.folds.join(catalog.labeled(self.folds[KEY]), on=KEY)
                            .sort("label")
                            .to_dicts()
                    )
                ]
            )
        )
