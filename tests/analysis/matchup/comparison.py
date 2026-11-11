"""
Pins `Comparison`, the comparison of SWOT with the gauges the package ships,
covering the tables it reads back, what the site's residuals and findings
figures draw from them, and the samples and tracks a rebuild from a record
reads.
"""

from contextlib import nullcontext
from pytest     import MonkeyPatch, mark
from types      import SimpleNamespace

from tidemark.analysis.matchup.comparison import Comparison
from tidemark.analysis.pipeline.config    import PipelineConfig
from tidemark.sources.gauges.catalog      import Catalog
from tidemark.sources.gauges.frames       import KEY
from tidemark.sources.gauges.ratings      import Ratings
from tidemark.sources.storage.tables      import Tables
from tidemark.sources.swot.samples        import Samples
from tidemark.sources.swot.schemas        import Subset


@mark.parametrize("table", list(Comparison.model_fields))
def test_the_shipped_comparison_holds_each_table_its_schema_checks(
    comparison : Comparison,
    table      : str
):
    """
    Asserts that each table the package ships validates against the schema
    its field names, and that the files sit in the `tables` folder beside
    the matchup steps.
    """
    shipped = getattr(comparison, table)

    assert Comparison.schemas()[table].validate(shipped).equals(shipped)
    assert Comparison.folder().parts[-2:] == ("matchup", "tables")


def test_a_rebuild_from_a_record_reads_only_the_samples_and_tracks_it_names(
    monkeypatch: MonkeyPatch
):
    """
    Asserts that `Comparison.computed` handed a record brings the samples
    table up to date and hands the steps reading `samples` and `tracks` the
    parts the record names under `compare` alone.
    """
    handed = []
    table  = SimpleNamespace(
        fetches  = ["expert"],
        narrowed = lambda names: ("samples", names),
        update   = lambda cores: None
    )
    subset = SimpleNamespace(tracks=lambda cores, parts: ("tracks", parts))
    monkeypatch.setattr(Samples, "over", lambda config: table)
    monkeypatch.setattr(Subset, "over", lambda config: subset)
    monkeypatch.setattr("tidemark.analysis.matchup.comparison.pool", nullcontext)
    monkeypatch.setattr(
        Tables,
        "computed",
        classmethod(lambda cls, graph, overrides: handed.append(overrides))
    )
    Comparison.computed(
        SimpleNamespace(config=PipelineConfig()),
        SimpleNamespace(
            among   = lambda command, fetch: [f"{command} track"],
            compare = {"l2/expert": None},
            names   = lambda command, fetches: {f"{command} {fetches[0]}"}
        )
    )

    assert handed == [
        {
            "samples" : ("samples", {"compare expert"}),
            "tracks"  : ("tracks", ["compare track"])
        }
    ]


def test_a_rebuild_missing_a_gauge_drifts_from_the_shipped_comparison(
    comparison: Comparison
):
    """
    Asserts that a rebuild holding one gauge fewer reads as one line naming
    the residuals table, and that the shipped comparison does not drift
    from itself.
    """
    live = comparison.model_copy(update={"residuals": comparison.residuals.slice(1)})

    assert comparison.drift(comparison) == []
    assert [line.split()[0] for line in comparison.drift(live)] == ["residuals"]


def test_camp_ellis_is_the_one_uncertain_anchor(comparison: Comparison):
    """
    Asserts that the comparison the package ships marks Camp Ellis, whose
    gage datum USGS interpolated from an elevation model, as its one
    uncertain anchor.
    """
    assert comparison.residuals.filter("uncertain")[KEY].to_list() == [
        "USGS_tide_Saco_ME"
    ]


def test_the_document_carries_an_uncertain_anchors_offset(
    catalog  : Catalog,
    document : dict[str, object]
):
    """
    Asserts that every uncertain anchor carries the uncertainty of its NAVD
    88 offset in centimeters, which the figure brackets around its median,
    as the catalog's uncertainty in meters times 100.
    """
    offsets = dict(
        catalog.stations.select(KEY, "navd88_offset_uncertainty_m").iter_rows()
    )

    assert all(
        entry["anchor"] and entry["offset"] == round(offsets[entry[KEY]] * 100, 1)
        for entry in document["gauges"]
        if entry["uncertain"]
    )


def test_the_document_carries_the_default_window(document: dict[str, object]):
    """
    Asserts that the figures' document carries the default most minutes
    apart the readings around a pass may sit for the pass to pair.
    """
    assert document["window"] == PipelineConfig().window_minutes


def test_the_document_names_every_gauge_in_centimeters(
    catalog    : Catalog,
    comparison : Comparison,
    document   : dict[str, object]
):
    """
    Asserts that the figure's document holds one entry for each gauge
    the residuals summarize, its median and median absolute deviation in
    centimeters, named and its sensor given as the catalog gives them.
    """
    gauges = document["gauges"]
    first  = comparison.residuals.row(0, named=True)
    named  = {
        station: (name, sensor)
        for station, name, sensor in (
            catalog.stations.select(KEY, "name", "sensor")
                   .iter_rows()
        )
    }

    assert [entry[KEY] for entry in gauges] == sorted(comparison.residuals[KEY])
    assert gauges[0]["median"] == round(first["median"] * 100, 1)
    assert gauges[0]["mad"] == round(first["mad"] * 100, 1)
    assert all(
        (entry["name"], entry["sensor"]) == named[entry[KEY]] for entry in gauges
    )


def test_the_shipped_residuals_hold_no_gauge_the_lab_drops(comparison: Comparison):
    """
    Asserts that no gauge the lab drops, the three USGS gauges up the
    Kennebec among them, has a summary in the comparison the package ships.
    """
    assert set(comparison.residuals[KEY]).isdisjoint(Ratings.shipped().dropped)


def test_the_traced_document_writes_every_pass_by_column_in_centimeters(
    comparison: Comparison
):
    """
    Asserts that the findings figures' document holds one value per pass
    at a gauge in every column, each length in centimeters to a tenth,
    the residual the traces table holds times 100, and the instant to the
    minute.
    """
    passes = comparison.traced["passes"]
    first  = comparison.traces.sort(KEY, "time").row(0, named=True)

    assert {len(column) for column in passes.values()} == {comparison.traces.height}
    assert passes["residual"][0] == round(first["residual"] * 100, 1)
    assert passes["time"][0] == first["time"].strftime("%Y-%m-%dT%H:%MZ")
    assert passes["northbound"][0] is first["northbound"]
