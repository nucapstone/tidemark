"""
Holds `Tuning`, the tables of the sweep the package ships, one Parquet file
for the setting the sweep picks and one for the best setting under each
transfer at each radius, which `tidemark tune` and the `data:tune` task
write from the analysis graph and the site's tuning figure reads.
"""

from json   import loads
from polars import col

from tidemark.analysis.scores.frames import PickFrame, TransferFrame
from tidemark.site.identity.terminal import Sheet
from tidemark.sources.storage.tables import Tables


class Tuning(Tables):
    """
    The setting the sweep picks, one row per choice of its grid, and the
    best setting under each transfer at each radius.

    Constructing one validates each table against its schema.
    """

    pick      : PickFrame
    transfers : TransferFrame

    @property
    def drawn(self) -> dict[str, object]:
        """
        Writes what the site's tuning figure draws, the best setting under
        each transfer at each radius and the setting the sweep picks, each
        score in centimeters.

        Returns:
            The transfers under `transfers`, one list per column ordered by
            transfer and radius, and under `pick` the pick's setting, its
            radius, its transfer, as `Grid.transfer` names it, its score, the
            best score, and the margin.
        """
        picked = self.pick.head(1).select(
            "setting",
            (col("best_rms", "margin", "rms") * 100).round(2)
        ).row(0, named=True)
        values = {
            key: value
            for row in self.pick["value"]
            for key, value in loads(row).items()
        }

        return {
            "pick"      : {
                "best"     : picked["best_rms"],
                "margin"   : picked["margin"],
                "radius_m" : values["radius_m"],
                "rms"      : picked["rms"],
                "setting"  : picked["setting"],
                "transfer" : values.get("transfer", "none")
            },
            "transfers" : self.transfers.select(
                "transfer",
                "radius_m",
                "setting",
                (col("rms", "error") * 100).round(2)
            ).to_dict(as_series=False)
        }

    @property
    def ledger(self) -> Sheet:
        """
        Lists each table as the ledger `tidemark tune` closes on, naming its
        file, how many rows it holds, what one row is, and a note read from
        the table.
        """
        return self.tabled(
            {
                "pick"      : ("choice", f"setting {self.pick['setting'][0]}"),
                "transfers" : (
                    "transfer and radius",
                    f"{self.transfers['transfer'].n_unique()} transfers"
                )
            }
        )
