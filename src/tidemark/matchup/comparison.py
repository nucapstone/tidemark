"""
Holds the comparison of SWOT with the gauges the package ships, one Parquet
file for each gauge's summary of its residuals and one for the readings each
screen removes. `Comparison` reads those files back and computes them again
from the passes and the series the fetches kept, which is what `tidemark
compare` and the `data:compare` task run, and `docs:render` writes what the
site's residuals figure draws from them.
"""

from polars import col

from tidemark.gauges.catalog    import Catalog
from tidemark.gauges.frames     import KEY
from tidemark.identity.terminal import Sheet
from tidemark.matchup.frames    import ResidualFrame, ScreenFrame
from tidemark.pipeline.config   import PipelineConfig
from tidemark.storage.shipped   import Shipped


class Comparison(Shipped):
    """
    The comparison of SWOT with the gauges, meaning each gauge's median
    residual, the median absolute deviation, and the passes behind them
    beside the lab's rating of the gauge, and the readings each screen
    removes from each gauge's series.

    Constructing one validates each table against its schema.
    """

    residuals : ResidualFrame
    screens   : ScreenFrame

    @property
    def ledger(self) -> Sheet:
        """
        Lists each table as the ledger `tidemark compare` closes on, naming
        its file, how many rows it holds, what one row is, and a note read
        from the table: how many passes the residuals rest on and how many
        readings the screens remove.
        """
        notes = {
            "residuals" : ("gauge", f"{self.residuals['passes'].sum():,} passes"),
            "screens"   : (
                "screen",
                f"{self.screens['removed'].sum():,} readings removed"
            )
        }

        return self.tabled(notes)

    def document(self, catalog: Catalog) -> dict[str, object]:
        """
        Writes what the site's residuals and pairing figures draw, one entry
        for each gauge the residuals summarize, in centimeters, beside the
        name the catalog gives it and the uncertainty of its NAVD 88 offset,
        and the most minutes apart the readings around a pass may sit for
        the pass to pair.

        Args:
            catalog: The station catalog naming each gauge.

        Returns:
            The entries under `gauges`, ordered by their key, and the
            default `window_minutes` under `window`.
        """
        gauges = (
            self.residuals.join(
                catalog.stations.select(
                    KEY,
                    "name",
                    offset = "navd88_offset_uncertainty_m"
                ),
                on = KEY
            )
            .with_columns((col("mad", "median", "offset") * 100).round(1))
            .sort(KEY)
            .to_dicts()
        )

        return {"gauges": gauges, "window": PipelineConfig().window_minutes}
