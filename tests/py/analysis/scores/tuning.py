"""
Pins what `Tuning` writes for the site's tuning figure from the tables
the package ships, each score in centimeters beside the pick's radius and
transfer.
"""

from json   import loads
from polars import col, lit, when

from tidemark.analysis.scores.tuning import Tuning


def test_the_figure_names_the_transfer_the_pick_reads():
    """
    Asserts that the figure names the transfer the pick table's value of the
    transfer choice names, here FES2022 in place of the shipped pick's none.
    """
    shipped = Tuning.shipped()
    picked  = Tuning(
        pick = shipped.pick.with_columns(
            value = (
                when(col("choice") == "transfer")
                .then(lit('{"transfer": "fes"}'))
                .otherwise("value")
            )
        ),
        transfers = shipped.transfers
    )

    assert picked.drawn["pick"]["transfer"] == "fes"


def test_the_figure_reads_scores_in_centimeters_beside_the_pick_s_radius_and_transfer():
    """
    Asserts that the figure reads each best setting's score and standard
    error in centimeters in the order the table keeps, and the pick's score,
    best score, and margin in centimeters beside the radius and the transfer
    the pick table's values name, `none` where none names a transfer.
    """
    shipped = Tuning.shipped()
    drawn   = shipped.drawn
    picked  = shipped.pick.row(0, named=True)
    values  = {key: value for row in shipped.pick["value"] for key, value in loads(
        row
    ).items()}

    assert drawn["transfers"]["rms"] == [round(
        rms * 100,
        2
    ) for rms in shipped.transfers["rms"]]
    assert drawn["transfers"]["transfer"] == shipped.transfers["transfer"].to_list()
    assert drawn["pick"] == {
        "best"     : round(picked["best_rms"] * 100, 2),
        "margin"   : round(picked["margin"] * 100, 2),
        "radius_m" : values["radius_m"],
        "rms"      : round(picked["rms"] * 100, 2),
        "setting"  : picked["setting"],
        "transfer" : values.get("transfer", "none")
    }
