"""
Pins `Comparison`, the comparison of SWOT with the gauges the package ships,
covering the tables it reads back and what the site's residuals figure draws
from them.
"""

from pytest import mark

from tidemark.analysis.matchup.comparison import Comparison
from tidemark.analysis.pipeline.config    import PipelineConfig
from tidemark.sources.gauges.catalog      import Catalog
from tidemark.sources.gauges.frames       import KEY
from tidemark.sources.gauges.ratings      import Ratings


@mark.parametrize("table", list(Comparison.model_fields))
def test_the_shipped_comparison_holds_each_table_its_schema_checks(table: str):
    """
    Asserts that each table the package ships validates against the schema
    its field names, and that the files sit in the `tables` folder beside
    the matchup steps.
    """
    shipped = getattr(Comparison.shipped(), table)

    assert Comparison.schemas()[table].validate(shipped).equals(shipped)
    assert Comparison.folder().parts[-2:] == ("matchup", "tables")


def test_a_rebuild_missing_a_gauge_drifts_from_the_shipped_comparison():
    """
    Asserts that a rebuild holding one gauge fewer reads as one line naming
    the residuals table, and that the shipped comparison does not drift
    from itself.
    """
    shipped = Comparison.shipped()
    live    = shipped.model_copy(update={"residuals": shipped.residuals.slice(1)})

    assert shipped.drift(shipped) == []
    assert [line.split()[0] for line in shipped.drift(live)] == ["residuals"]


def test_camp_ellis_is_the_one_uncertain_anchor():
    """
    Asserts that the comparison the package ships marks Camp Ellis, whose
    gage datum USGS interpolated from an elevation model, as its one
    uncertain anchor.
    """
    assert Comparison.shipped().residuals.filter("uncertain")[KEY].to_list() == [
        "USGS_tide_Saco_ME"
    ]


def test_the_document_carries_an_uncertain_anchors_offset():
    """
    Asserts that every uncertain anchor carries the uncertainty of its NAVD
    88 offset in centimeters, which the figure brackets around its median,
    as the catalog's uncertainty in meters times 100.
    """
    catalog = Catalog.shipped()
    offsets = dict(
        catalog.stations.select(KEY, "navd88_offset_uncertainty_m").iter_rows()
    )

    assert all(
        entry["anchor"] and entry["offset"] == round(offsets[entry[KEY]] * 100, 1)
        for entry in Comparison.shipped().document(catalog)["gauges"]
        if entry["uncertain"]
    )


def test_the_document_carries_the_default_window():
    """
    Asserts that the figures' document carries the default most minutes
    apart the readings around a pass may sit for the pass to pair.
    """
    document = Comparison.shipped().document(Catalog.shipped())

    assert document["window"] == PipelineConfig().window_minutes


def test_the_document_names_every_gauge_in_centimeters():
    """
    Asserts that the figure's document holds one entry for each gauge
    the residuals summarize, its median and median absolute deviation in
    centimeters, named and its sensor given as the catalog gives them.
    """
    comparison = Comparison.shipped()
    catalog    = Catalog.shipped()
    document   = comparison.document(catalog)["gauges"]
    first      = comparison.residuals.row(0, named=True)
    named      = {
        station: (name, sensor)
        for station, name, sensor in (
            catalog.stations.select(KEY, "name", "sensor")
                   .iter_rows()
        )
    }

    assert [entry[KEY] for entry in document] == sorted(comparison.residuals[KEY])
    assert document[0]["median"] == round(first["median"] * 100, 1)
    assert document[0]["mad"] == round(first["mad"] * 100, 1)
    assert all(
        (entry["name"], entry["sensor"]) == named[entry[KEY]] for entry in document
    )


def test_the_shipped_residuals_hold_no_gauge_the_lab_drops():
    """
    Asserts that no gauge the lab drops, the three USGS gauges up the
    Kennebec among them, has a summary in the comparison the package ships.
    """
    assert set(Comparison.shipped().residuals[KEY]).isdisjoint(
        Ratings.shipped().dropped
    )
