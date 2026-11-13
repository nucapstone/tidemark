"""
Pins `Comparison`, the comparison of SWOT with the gauges the package ships,
covering the tables it reads back, what the site's residuals, findings, and
neighbors figures draw from them, the lists of the pass numbers paired at
each gauge the coverage page sets out, and the samples and tracks a rebuild
from a record reads.
"""

from common.matchup import BATH
from contextlib     import nullcontext
from operator       import itemgetter
from polars         import DataFrame, col, concat, lit, when
from pytest         import MonkeyPatch, fixture, mark, param
from types          import SimpleNamespace

from tidemark.analysis.matchup.comparison import Comparison
from tidemark.analysis.matchup.neighbors  import Neighbors
from tidemark.analysis.pipeline.config    import PipelineConfig
from tidemark.site.docs.outputs           import Bullets, Table
from tidemark.sources.gauges.catalog      import Catalog
from tidemark.sources.gauges.frames       import KEY
from tidemark.sources.gauges.ratings      import Ratings
from tidemark.sources.storage.tables      import Tables
from tidemark.sources.swot.samples        import Samples
from tidemark.sources.swot.schedule       import Schedule
from tidemark.sources.swot.schemas        import Subset

BROOK       = "brown_tide_ME_RLB"
FORT_POPHAM = "Greenstream_tide_ME_FPP"
STONINGTON  = "Hohonu_tide_Stonington_Harbor_ME"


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


def test_a_pass_whose_nadir_gap_holds_a_gauge_still_pairs_there(
    catalog    : Catalog,
    comparison : Comparison,
    schedule   : Schedule
):
    """
    Asserts that a pass whose gap beneath the satellite holds Stonington
    Harbor, pass 242, counts among the pass numbers paired there, so a gauge
    the swath of pass 7 alone covers lists no pass number alone, and that
    narrowed to pass 242 the gauge lists on that pass alone.
    """
    gapped = schedule.distances.filter(
        col(KEY) == STONINGTON,
        col("half_swath").is_null()
    )["pass_number"].to_list()
    alone = comparison.model_copy(
        update = {
            "traces": comparison.traces.filter(
                (col(KEY) != STONINGTON) | (col("pass_number") == 242)
            )
        }
    )

    assert gapped == [242]
    assert comparison.paired.filter(
        col(KEY) == STONINGTON
    )["pass_numbers"].to_list() == [[7, 242]]
    assert "Stonington" not in comparison.single(catalog)
    assert alone.single(catalog) == (
        "Each gauge below pairs on one pass number alone:\n\n"
        "- Stonington Harbor, ME, on pass 242"
    )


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


@mark.parametrize(
    ("station", "label"),
    [
        param("Hohonu_tide_Machias_radar", "Machias, radar", id="a shared place"),
        param("Hohonu_tide_Machias_ultrasonic", "Machias, ultrasonic", id="its twin"),
        param("brown_tide_ME_RLB", "Lindsey Brook, Rockland", id="Maine written out"),
        param(
            "NWLON_8418150",
            "Portland",
            id = "a place of its own"
        )
    ]
)
def test_the_document_labels_a_gauge_by_its_place(
    document : dict[str, object],
    label    : str,
    station  : str
):
    """
    Asserts that the document labels a gauge by the place the catalog names
    it by without its state, beside its sensor only where another gauge
    shares the place.
    """
    assert [
        entry["label"] for entry in document["gauges"] if entry[KEY] == station
    ] == [label]


def test_the_document_holds_every_gauge_in_centimeters(
    comparison : Comparison,
    document   : dict[str, object]
):
    """
    Asserts that the figure's document holds one entry for each gauge
    the residuals summarize, its median and median absolute deviation in
    centimeters.
    """
    gauges = document["gauges"]
    first  = comparison.residuals.row(0, named=True)

    assert [entry[KEY] for entry in gauges] == sorted(comparison.residuals[KEY])
    assert gauges[0]["median"] == round(first["median"] * 100, 1)
    assert gauges[0]["mad"] == round(first["mad"] * 100, 1)


@mark.parametrize("anchor", [param(True, id="anchors"), param(False, id="targets")])
def test_the_statistics_table_lists_each_gauge_of_its_kind_by_label(
    anchor     : bool,
    catalog    : Catalog,
    comparison : Comparison,
    document   : dict[str, object]
):
    """
    Asserts that the statistics table for the anchors, or for the targets,
    holds one row for each gauge of that kind in the order of its label, the
    label linking to the offsets page opened on the gauge, each difference
    in centimeters to a tenth and the correlation to a thousandth with a
    true minus sign beside the passes the screen keeps and those it screens
    out, under the headers the page sets.
    """
    table  = Table.read(comparison.statistics(anchor, catalog))
    gauges = sorted(
        (entry for entry in document["gauges"] if entry["anchor"] == anchor),
        key = itemgetter("label")
    )
    shown = comparison.residuals.select(
        KEY,
        "passes",
        "screened",
        "bias",
        "deviation",
        "rmsd",
        "mean_absolute",
        "median",
        "mad",
        "correlation"
    )
    cells = {
        station: [
            str(passes),
            str(screened),
            *(
                cell.replace("-", "\N{MINUS SIGN}")
                for cell in (
                    *(f"{value * 100:.1f}" for value in differences),
                    f"{correlation:.3f}"
                )
            )
        ]
        for station, passes, screened, *differences, correlation in shown.iter_rows()
    }

    assert table.headers == [
        "Gauge", "Passes", "Screened", "Bias", "Standard Deviation",
        "RMSD", "Mean Absolute", "Median", "MAD", "Correlation"
    ]
    assert table.rows == [
        [f"[{entry['label']}](offsets.md?gauge={entry[KEY]})", *cells[entry[KEY]]]
        for entry in gauges
    ]


def test_the_gapped_list_names_each_place_no_swath_covers_nor_pass_pairs(
    catalog    : Catalog,
    comparison : Comparison,
    listed     : dict[str, str],
    schedule   : Schedule
):
    """
    Asserts the list of the gauges no swath covers names, from south to
    north, each that no pass pairs at, leaving out Bath and Fort Popham,
    whose passes pair though no swath covers them.
    """
    uncovered = schedule.counts.filter(col("passes") == 0)[KEY]
    northward = (
        catalog.stations.filter(
            col(KEY).is_in(uncovered.implode()),
            ~col(KEY).is_in(comparison.traces[KEY].implode())
        )
        .sort("latitude")[KEY]
    )

    assert {BATH, FORT_POPHAM} <= set(uncovered)
    assert not {BATH, FORT_POPHAM} & set(northward)
    assert comparison.gapped(catalog, schedule) == str(
        Bullets(items=[listed[station] for station in northward])
    )


def test_the_neighbors_document_splits_a_gauge_where_its_level_stepped(
    catalog    : Catalog,
    comparison : Comparison
):
    """
    Asserts that the neighbors document sets each gauge beside its neighbor
    once, or on two sides of the instant its level stepped, each side's
    passes the traces the screen keeps between its first and its last day,
    and every hour of each gauge it draws hour by hour in centimeters.
    """
    entries  = Neighbors.shipped()
    document = comparison.neighbored(catalog, entries)
    sides    = DataFrame(document["sides"])
    stepped  = {entry.station for entry in entries.neighbors if entry.shifted}
    first    = (
        comparison.hourly.filter(col(KEY) == BROOK)
                  .sort("time")
                  .row(0, named=True)
    )

    assert (
        sides.group_by(KEY)
             .agg(col("side"))
             .sort(KEY)
             .rows()
    ) == sorted(
        (entry.station, ["before", "after"] if entry.station in stepped else ["whole"])
        for entry in entries.neighbors
    )
    assert sides["passes"].sum() == comparison.traces.filter(
        ~col("screened") & col(KEY).is_in(
            [entry.station for entry in entries.neighbors]
        )
    ).height
    assert document["hours"][BROOK]["level"][0] == round(first["level_navd88"] * 100, 1)


def test_the_reached_list_names_each_uncovered_place_whose_passes_pair(
    catalog    : Catalog,
    comparison : Comparison,
    schedule   : Schedule
):
    """
    Asserts the list of the gauges no swath covers whose passes still pair
    names Fort Popham and Bath from south to north, each beside its pass
    numbers and the passes the screen keeps there.
    """
    kept = {
        station: comparison.traces.filter(col(KEY) == station, ~col("screened")).height
        for station in (BATH, FORT_POPHAM)
    }

    assert comparison.reached(catalog, schedule) == (
        "Heights within 5 km of each gauge below still pair with its level, "
        "though no swath covers it:\n\n"
        f"- Fort Popham, Phippsburg, ME, on passes 313 and 548, {kept[FORT_POPHAM]} "
        "passes the screen keeps\n"
        f"- Maine Maritime Museum, Bath, Maine, on passes 313 and 548, {kept[BATH]} "
        "passes the screen keeps"
    )


@fixture(scope="module")
def listed(catalog: Catalog) -> dict[str, str]:
    """
    Names each gauge the catalog ships the way a list on the coverage page
    names it, an anchor marked as one, keyed by its station.
    """
    return {
        row[KEY]: f"{row['name']}, an anchor" if row["anchor"] else row["name"]
        for row in catalog.stations.iter_rows(named=True)
    }


@fixture(scope="module")
def schedule() -> Schedule:
    """
    Reads the pass schedule the package ships once for the module.
    """
    return Schedule.shipped()


def test_the_shipped_residuals_hold_no_gauge_the_lab_drops(comparison: Comparison):
    """
    Asserts that no gauge the lab drops, the three USGS gauges up the
    Kennebec among them, has a summary in the comparison the package ships.
    """
    assert set(comparison.residuals[KEY]).isdisjoint(Ratings.shipped().dropped)


def test_the_single_sentence_states_no_gauge_rests_on_one_pass_number(
    catalog    : Catalog,
    comparison : Comparison
):
    """
    Asserts that where every gauge the shipped comparison holds pairs on two
    or more pass numbers the region states it in place of a list.
    """
    assert comparison.paired["pass_numbers"].list.len().min() > 1
    assert comparison.single(catalog) == (
        "The comparison pairs each gauge it holds on two or more pass numbers, so "
        "no gauge rests on one pass number alone."
    )


@mark.parametrize(
    "widened",
    [
        param([], id="as shipped"),
        param(["NWLON_8413320"], id="Bar Harbor under every pass number")
    ]
)
def test_the_most_list_names_the_places_paired_on_the_most_pass_numbers(
    catalog    : Catalog,
    comparison : Comparison,
    listed     : dict[str, str],
    widened    : list[str]
):
    """
    Asserts the sentence over the list counts the pass numbers paired at the
    places paired on the most and the list names each of those places once,
    so a place paired on every pass number the traces hold stands alone
    under a sentence counting them all.
    """
    every  = comparison.traces["pass_number"].unique().sort()
    traces = concat(
        [
            comparison.traces,
            *(
                comparison.traces.head(every.len()).with_columns(
                    pass_number = every,
                    **{KEY: lit(station)}
                )
                for station in widened
            )
        ]
    )
    counted = {
        row[KEY]: len(row["pass_numbers"])
        for row in comparison.model_copy(update={"traces": traces}).paired.to_dicts()
    }
    most  = max(counted.values())
    names = sorted(
        listed[station] for station, many in counted.items() if many == most
    )

    assert comparison.model_copy(update={"traces": traces}).most(catalog) == (
        f"Each gauge below pairs on {most} pass numbers, the most of any:\n\n"
        f"{Bullets(items=names)}"
    )


def test_the_statistics_table_leaves_an_undefined_statistic_empty(
    catalog    : Catalog,
    comparison : Comparison
):
    """
    Asserts that a gauge whose standard deviation and correlation are
    undefined, as at a gauge a single pass pairs, takes an empty cell for
    each rather than a number.
    """
    first   = comparison.residuals[KEY][0]
    emptied = comparison.model_copy(
        update = {
            "residuals": comparison.residuals.with_columns(
                (
                    when(col(KEY) == first)
                    .then(None)
                    .otherwise(col(name))
                    .alias(name)
                )
                for name in ("correlation", "deviation")
            )
        }
    )
    anchor = comparison.residuals.row(0, named=True)["anchor"]
    table  = Table.read(emptied.statistics(anchor, catalog))
    label  = next(
        entry["label"] for entry in emptied.document(
            catalog
        )["gauges"] if entry[KEY] == first
    )
    cells = dict(
        zip(
            table.headers,
            next(row for row in table.rows if row[0].startswith(f"[{label}]")),
            strict = True
        )
    )

    assert (cells["Standard Deviation"], cells["Correlation"]) == ("", "")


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
