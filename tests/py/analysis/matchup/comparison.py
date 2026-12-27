"""
Pins `Comparison`, the comparison of SWOT with the gauges the package ships,
covering the tables it reads back, what the site's residuals, findings, and
neighbors figures draw from them, the lists of the pass numbers paired at
each gauge the coverage page sets out, and the samples and tracks a rebuild
from a record reads.
"""

from common.matchup   import BATH, FAIL, GOOD, flagged
from common.series    import utc
from contextlib       import nullcontext
from polars           import DataFrame, Expr, col, concat, lit, when
from pytest           import MonkeyPatch, Subtests, fixture, mark, param
from syrupy.assertion import SnapshotAssertion
from types            import SimpleNamespace

from tidemark.analysis.geodesy.motion     import MidasTable, Velocity
from tidemark.analysis.matchup.comparison import Comparison
from tidemark.analysis.matchup.neighbors  import Neighbors
from tidemark.analysis.pipeline.config    import Level, PipelineConfig
from tidemark.analysis.pipeline.promises  import Promises
from tidemark.site.docs.outputs           import Bullets, Table
from tidemark.sources.gauges.catalog      import Catalog
from tidemark.sources.gauges.frames       import KEY
from tidemark.sources.gauges.ratings      import Ratings
from tidemark.sources.gauges.series       import ErddapSeries
from tidemark.sources.storage.store       import Snapshot, Store
from tidemark.sources.storage.tables      import Tables
from tidemark.sources.swot.frames         import Temporality
from tidemark.sources.swot.samples        import Samples
from tidemark.sources.swot.schedule       import Schedule
from tidemark.sources.swot.schemas        import Subset

BROOK       = "brown_tide_ME_RLB"
FORE        = "Hohonu_tide_Fore_River_Portland_ME"
FORT_POPHAM = "Greenstream_tide_ME_FPP"
JONESPORT   = "Hohonu_tide_ME_JON"
NOAA        = "NWLON_8418150"
STONINGTON  = "Hohonu_tide_Stonington_Harbor_ME"
STEPPED     = (col(KEY) == JONESPORT) & (col("time") > utc(2025, 10, 20, 16))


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


def moved(
    comparison : Comparison,
    rows       : Expr,
    table      : str,
    **columns  : object
) -> Comparison:
    """
    Copies `comparison` with each of `columns` in `table` replaced by its
    expression on the `rows` it matches, leaving every other row as it was.
    """
    return comparison.model_copy(
        update = {
            table: getattr(comparison, table).with_columns(
                (
                    when(rows).then(value)
                              .otherwise(col(name))
                              .alias(name)
                )
                for name, value in columns.items()
            )
        }
    )


def statistic(cell: str) -> float | None:
    """
    Reads the number a statistics cell shows, or none where it is empty.
    """
    return float(cell.replace("\N{MINUS SIGN}", "-")) if cell else None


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
        "- Stonington Harbor, ME, on pass 242\n"
        "- Machias, ME, on pass 520\n"
        "- Fore River, Portland, ME, on pass 548"
    )


@mark.parametrize("update", [True, False], ids=["updating", "as it stands"])
@mark.usefixtures("data")
def test_a_rebuild_from_a_record_reads_only_the_samples_tracks_and_series_it_names(
    monkeypatch : MonkeyPatch,
    update      : bool
):
    """
    Asserts that `Comparison.computed` handed a record brings the samples
    table up to date, unless told to read it as it stands, and hands the
    steps reading `samples`, `tracks`, and `series` the parts and the series
    the record names under `compare` alone.
    """
    bounded = ErddapSeries(station="Hohonu_tide_Bath_ME", through=utc(2025, 6, 1))
    motion  = MidasTable(
        velocities = frozendict(
            BRU6 = Velocity(gauges=("Hohonu_tide_Bath_ME",), rate_up=0.001)
        )
    )
    handed  = []
    updated = []
    table   = SimpleNamespace(
        fetches  = ["expert"],
        narrowed = lambda names: ("samples", names),
        update   = updated.append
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
            gnss    = lambda command: motion if command == "compare" else MidasTable(),
            names   = lambda command, fetches: {f"{command} {fetches[0]}"},
            series  = lambda command: [bounded] if command == "compare" else []
        ),
        update = update
    )

    assert updated == ([None] if update else [])
    assert handed == [
        {
            "samples" : ("samples", {"compare expert"}),
            "gnss"    : Snapshot.of(motion),
            "series"  : [Snapshot.of(bounded)],
            "tracks"  : ("tracks", ["compare track"])
        }
    ]


def test_a_rebuild_missing_a_gauge_drifts_from_the_shipped_comparison(
    comparison: Comparison
):
    """
    Asserts that a rebuild holding one gauge fewer reads as one line naming
    the residuals table, above a line counting the row the package alone
    holds, and that the shipped comparison drifts neither from itself nor
    from a rebuild holding its rows in reverse order.
    """
    live = comparison.model_copy(update={"residuals": comparison.residuals.slice(1)})
    reordered = comparison.model_copy(
        update = {"residuals": comparison.residuals.reverse()}
    )

    assert comparison.drift(comparison) == []
    assert comparison.drift(reordered) == []
    assert [line.split()[0] for line in comparison.drift(live)] == ["residuals", "1"]


def test_far_picks_out_each_target_below_the_widest_anchor_rmsd(
    catalog    : Catalog,
    comparison : Comparison,
    neighbors  : Neighbors
):
    """
    Asserts that the targets `far` picks out are those whose bias sits
    further below zero than the RMSD at any anchor, from the lowest bias up,
    that no neighbor accounts for any of them in the shipped comparison, and
    that leveling the brook onto its median residual traces the brook alone.
    """
    far    = comparison.far(catalog, neighbors)
    brook  = comparison.sides(catalog, neighbors).filter(col(KEY) == BROOK)
    shift  = (brook["gap"].item() + brook["median"].item()) / 100
    traced = moved(
        comparison   = comparison,
        rows         = col(KEY) == BROOK,
        table        = "hourly",
        level_navd88 = col("level_navd88") - shift
    )

    assert far[KEY].to_list() == [
        BROOK, STONINGTON, "Hohonu_tide_Jordans_Pier_ME", JONESPORT
    ]
    assert far["traced"].to_list() == [False, False, False, False]
    assert traced.far(catalog, neighbors)["traced"].to_list() == [
        True, False, False, False
    ]
    assert set(far[KEY]) == {entry.station for entry in neighbors.neighbors}


@mark.data
def test_camp_ellis_is_the_one_uncertain_anchor(
    comparison : Comparison,
    snapshot   : SnapshotAssertion
):
    """
    Pins the anchors the comparison the package ships marks uncertain, Camp
    Ellis alone, whose gage datum USGS interpolated from an elevation model.
    """
    assert "\n".join(comparison.residuals.filter("uncertain")[KEY].unique()) == snapshot


def test_no_offset_mixes_products_or_streams(comparison: Comparison):
    """
    Asserts that the shipped residuals hold one row for each gauge, product,
    and stream, so no offset averages the passes of two products or of two
    streams of one.
    """
    keys = [KEY, "product", "stream"]

    assert set(keys) <= set(comparison.residuals.columns)
    assert not (
        comparison.residuals.select(keys)
                  .is_duplicated()
                  .any()
    )


def test_the_biases_name_a_far_target_no_entry_sets_beside_a_neighbor(
    catalog    : Catalog,
    comparison : Comparison,
    neighbors  : Neighbors
):
    """
    Asserts that a target far below zero that no entry sets beside a
    neighbor counts as one no neighbor accounts for, and that no cause names
    it.
    """
    entries = Neighbors(
        neighbors = [entry for entry in neighbors.neighbors if entry.station != BROOK]
    )
    text = comparison.biased(catalog, entries)

    assert text.count("Lindsey Brook") == 1
    assert text.startswith(
        "No neighbor accounts for the bias far below zero at Lindsey Brook in "
        "Rockland, Stonington Harbor,"
    )
    assert text.endswith("by one that steps once at Town Pier.")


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


def test_the_document_carries_an_uncertain_anchors_offset(
    catalog  : Catalog,
    document : dict[str, object],
    subtests : Subtests
):
    """
    Asserts that every uncertain anchor carries the uncertainty of its NAVD
    88 offset in centimeters, which the figure brackets around its median,
    as the catalog's uncertainty in meters times 100.
    """
    offsets = dict(
        catalog.stations.select(KEY, "navd88_offset_uncertainty_m").iter_rows()
    )

    for entry in document["gauges"]:
        if entry["uncertain"]:
            with subtests.test(gauge=entry[KEY]):
                assert entry["anchor"]
                assert entry["offset"] == round(offsets[entry[KEY]] * 100, 1)


@mark.parametrize("anchor", [param(True, id="anchors"), param(False, id="targets")])
def test_the_statistics_table_lists_each_product_and_stream_of_each_gauge_of_its_kind(
    anchor     : bool,
    catalog    : Catalog,
    comparison : Comparison,
    document   : dict[str, object]
):
    """
    Asserts that the statistics table for the anchors, or for the targets,
    holds one row for each product and stream at each gauge of that kind,
    Level 3 before Level 2 and the reprocessed stream before the forward
    one, then in the order of the gauge's label, the label linking to the
    offsets page opened on the gauge, each difference in centimeters to a
    tenth and the correlation to a thousandth with a true minus sign beside
    the passes the screen keeps and those it screens out. Each pair's median
    and the statistics of the row chosen at each gauge match the figures.
    """
    table  = Table.read(comparison.statistics(anchor, catalog))
    labels = {
        entry[KEY]: entry["label"]
        for entry in document["gauges"]
        if entry["anchor"] == anchor
    }
    differences = ("bias", "deviation", "rmsd", "mean_absolute", "median", "mad")
    rounded     = comparison.residuals.with_columns(
        (col(*differences) * 100).round(1),
        col("correlation").round(3)
    )
    rows = sorted(
        (row for row in rounded.iter_rows(named=True) if row[KEY] in labels),
        key = lambda row: (
            row["product"] != Level.L3,
            row["stream"] != Temporality.REPROC,
            labels[row[KEY]]
        )
    )

    assert table.headers == [
        "Product", "Stream", "Gauge", "Passes", "Screened", "Bias",
        "Standard Deviation", "RMSD", "Mean Absolute", "Median", "MAD", "Correlation"
    ]
    assert table.rows == [
        [
            {Level.L2: "Level 2", Level.L3: "Level 3"}[row["product"]],
            {Temporality.FORWARD: "Forward", Temporality.REPROC: "Reprocessed"}.get(
                row["stream"],
                ""
            ),
            f"[{labels[row[KEY]]}](offsets.md?gauge={row[KEY]})",
            str(row["passes"]),
            str(row["screened"]),
            *(
                "" if row[column] is None else Comparison.said(row[column])
                for column in differences
            ),
            "" if row["correlation"] is None else Comparison.said(row["correlation"], 3)
        ]
        for row in rows
    ]

    fields    = ("passes", "screened", *differences, "correlation")
    displayed = {
        (row[KEY], row["product"], row["stream"]): dict(
            zip(fields, map(statistic, cells[3:]), strict=True)
        )
        for row, cells in zip(rows, table.rows, strict=True)
    }
    pairs = [pair for pair in document["pairs"] if pair["anchor"] == anchor]
    assert len(pairs) == len(displayed) == len(table.rows)
    assert {
        (pair[KEY], pair["product"], pair["stream"]): pair["median"] for pair in pairs
    } == {key: row["median"] for key, row in displayed.items()}

    chosen = {key[0]: key for key in comparison.chosen.iter_rows()}
    for entry in document["gauges"]:
        if entry["anchor"] == anchor:
            row = displayed[chosen[entry[KEY]]]
            assert {field: entry[field] for field in fields} == row


@mark.parametrize(
    ("meters", "correlation", "median", "coefficient"),
    [
        param(0.4155, 0.9985, "41.6", "0.998", id="positive ties"),
        param(-0.4155, -0.9985, "−41.6", "−0.998", id="negative ties"),
        param(-0.0001, -0.0001, "0.0", "0.000", id="rounded to zero")
    ]
)
def test_the_table_and_figure_round_the_same_way_at_a_boundary(
    catalog     : Catalog,
    coefficient : str,
    comparison  : Comparison,
    correlation : float,
    median      : str,
    meters      : float
):
    """
    Asserts that the table and the figures show the same median in
    centimeters and correlation where the float lands on a halfway value,
    and that the table never gives zero a minus sign.
    """
    changed = moved(
        comparison  = comparison,
        rows        = col(KEY) == JONESPORT,
        correlation = correlation,
        median      = meters,
        table       = "residuals"
    )
    table = Table.read(changed.statistics(False, catalog))
    chart = changed.document(catalog)
    gauge = next(entry for entry in chart["gauges"] if entry[KEY] == JONESPORT)

    assert {(row[9], row[11]) for row in table.rows if JONESPORT in row[2]} == {
        (median, coefficient)
    }
    assert gauge["median"] == statistic(median)
    assert gauge["correlation"] == statistic(coefficient)
    assert {pair["median"] for pair in chart["pairs"] if pair[KEY] == JONESPORT} == {
        gauge["median"]
    }


def test_the_document_carries_the_default_window(document: dict[str, object]):
    """
    Asserts that the figures' document carries the default most minutes
    apart the readings around a pass may sit for the pass to pair.
    """
    assert document["window"] == PipelineConfig().window_minutes


def test_the_document_carries_the_statistics_each_table_gives(
    comparison : Comparison,
    document   : dict[str, object]
):
    """
    Asserts that each entry of the figure's document holds the passes kept
    and screened out beside the bias, standard deviation, RMSD, and mean
    absolute residual in centimeters to a tenth and the correlation to a
    thousandth, as the statistics table gives them.
    """
    held = {
        row[KEY]: row
        for row in comparison.summaries.with_columns(
            col("bias", "deviation", "mean_absolute", "rmsd") * 100
        ).with_columns(
            col("bias", "deviation", "mean_absolute", "rmsd").round(1),
            col("correlation").round(3)
        ).to_dicts()
    }

    for entry in document["gauges"]:
        row = held[entry[KEY]]

        assert (entry["passes"], entry["screened"]) == (
            row["passes"],
            row["screened"]
        )
        assert entry["correlation"] == row["correlation"]
        assert [
            entry[name]
            for name in ("bias", "deviation", "mean_absolute", "rmsd")
        ] == [row[name] for name in ("bias", "deviation", "mean_absolute", "rmsd")]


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
    first  = comparison.summaries.sort(KEY).row(0, named=True)

    assert [entry[KEY] for entry in gauges] == sorted(comparison.summaries[KEY])
    assert gauges[0]["median"] == round(first["median"] * 100, 1)
    assert gauges[0]["mad"] == round(first["mad"] * 100, 1)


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
    comparison : Comparison,
    neighbors  : Neighbors
):
    """
    Asserts that the neighbors document sets each gauge beside its neighbor
    once, or on two sides of the instant its level stepped, each side's
    passes the traces the screen keeps between its first and its last day,
    and every hour of each gauge it draws hour by hour in centimeters.
    """
    document = comparison.neighbored(catalog, neighbors)
    sides    = DataFrame(document["sides"])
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
        (
            entry.station,
            ["before", "after"] if entry.station in neighbors.stepped else ["whole"]
        )
        for entry in neighbors.neighbors
    )
    assert sides["passes"].sum() == comparison.passes.filter(
        ~col("screened") & col(KEY).is_in(
            [entry.station for entry in neighbors.neighbors]
        )
    ).height
    assert document["hours"][BROOK]["level"][0] == round(first["level_navd88"] * 100, 1)


def test_the_paragraph_counts_a_gauge_as_narrow_where_it_ties_the_widest_anchor(
    catalog    : Catalog,
    comparison : Comparison,
    neighbors  : Neighbors
):
    """
    Asserts that the paragraph on the gauges standing a steady height above
    their neighbors counts a gauge whose residuals spread exactly as wide as
    the widest anchor's among those spreading no wider.
    """
    tied = moved(
        comparison = comparison,
        rows       = col("anchor"),
        table      = "residuals",
        deviation  = comparison.sides(catalog, neighbors).filter(
            col(KEY) == STONINGTON
        )["deviation"].max() / 100
    )

    assert "those at Stonington Harbor spread no wider" in (
        tied.published(catalog, neighbors)
    )


def test_the_paragraph_states_each_gauge_s_spread_against_the_anchors(
    catalog    : Catalog,
    comparison : Comparison,
    neighbors  : Neighbors
):
    """
    Asserts that the paragraph on the gauges standing a steady height
    above their neighbors names each gauge among those spreading wider than
    at every anchor only where its standard deviation passes the widest
    anchor's, and draws no share conclusion for such a gauge, each anchor's
    standard deviation cut to a tenth.
    """
    comparison = moved(
        comparison = comparison,
        rows       = col("anchor"),
        table      = "residuals",
        deviation  = col("deviation") / 10
    )
    named = comparison.named(catalog)
    wider = named.filter(
        col(KEY).is_in(neighbors.steady),
        col("deviation") > named.filter("anchor")["deviation"].max()
    )["place"].to_list()
    wider = [
        place for place in comparison.sides(catalog, neighbors).sort(
            "gap",
            descending = True
        )["place"] if place in wider
    ]
    said   = comparison.published(catalog, neighbors)
    spread = f"residuals at {Promises.listed(wider)} spread wider than at every anchor"

    assert wider
    assert spread in said
    assert not any(place in said.partition("The residual at")[2] for place in wider)


def test_the_paragraph_withholds_the_share_where_every_gauge_spreads_wider(
    catalog    : Catalog,
    comparison : Comparison,
    neighbors  : Neighbors
):
    """
    Asserts that the paragraph on the gauges standing a steady height above
    their neighbors names every gauge among those spreading wider than at
    every anchor, draws no share conclusion, and writes no clause on the
    narrow where every anchor spreads narrower than each gauge.
    """
    narrowed = moved(
        comparison = comparison,
        rows       = col("anchor"),
        deviation  = 0.0001,
        table      = "residuals"
    )
    said = narrowed.published(catalog, neighbors)

    assert (
        "The residuals at Stonington Harbor and Jordan's Pier spread wider than at "
        "every anchor."
    ) in said
    assert "no wider" not in said
    assert "The residual at" not in said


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


@mark.parametrize(
    "stated",
    [
        param(
            "whose bias sits further below zero than the RMSD at any anchor to ",
            id = "far"
        ),
        param(
            "accounts for it. A neighbor accounts for a bias where, on each side of "
            "the gauge's record, the gauge's level less the neighbor's lies within "
            "the largest anchor standard deviation of that side's median residual "
            "with its sign turned, reading the level after any step for both sides "
            "of a stepped record. ",
            id = "traced"
        ),
        param(
            "record. [`mise run data:compare`](../reproduce/tasks.md#data) rebuilds "
            "the table, and ",
            id = "rebuilt"
        )
    ]
)
def test_the_outlined_paragraph_states_each_threshold(stated: str):
    """
    Asserts that the paragraph the comparison method closes its statistics
    on states how far below zero a target's bias sits for the statistics
    page to trace it, how close a neighbor's level sits for the neighbor
    to account for it, in a sentence of its own naming the side's median
    residual and the level after any step that `Comparison.sides` reads
    under `matched`, and the task that rebuilds the table.
    """
    assert stated in Comparison.outlined()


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
        station: comparison.passes.filter(col(KEY) == station, ~col("screened")).height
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


def test_the_shipped_residuals_hold_no_gauge_the_lab_drops(comparison: Comparison):
    """
    Asserts that no gauge the lab drops, the three USGS gauges up the
    Kennebec among them, has a summary in the comparison the package ships.
    """
    assert set(comparison.residuals[KEY]).isdisjoint(Ratings.shipped().dropped)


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


def test_the_sides_keep_each_neighbors_distance_and_quarters(
    catalog    : Catalog,
    comparison : Comparison,
    neighbors  : Neighbors
):
    """
    Asserts that the brook sits 0.6 km from the public landing, and that the
    means over the quarters of each steady gauge's span lie within 4 cm of
    each other.
    """
    sides = comparison.sides(catalog, neighbors).filter(col("side") == "whole")

    assert round(sides.filter(col(KEY) == BROOK)["apart"].item(), 1) == 0.6
    assert sides.filter((col(KEY) != BROOK) & (col("drift") >= 4))[KEY].to_list() == []


@mark.data
@mark.parametrize(
    "written",
    ["opened", "biased", "published", "stepped", "settled", "brook", "dropped"]
)
def test_each_paragraph_states_the_shipped_numbers(
    catalog    : Catalog,
    comparison : Comparison,
    neighbors  : Neighbors,
    snapshot   : SnapshotAssertion,
    written    : str
):
    """
    Pins each paragraph the statistics page writes, and the sentence the
    jumps page sets beside its sensor changes, from the comparison the
    package ships, with each number and each comparison each page sets out.
    """
    assert getattr(comparison, written)(catalog, neighbors) == snapshot


@mark.data
def test_the_portland_paragraph_states_the_shipped_numbers(
    catalog    : Catalog,
    comparison : Comparison,
    snapshot   : SnapshotAssertion
):
    """
    Pins the paragraph the offsets page sets Portland's figure under, from
    the comparison the package ships.
    """
    assert comparison.portland(catalog) == snapshot


@mark.data
def test_the_hourly_levels_average_each_hour_and_leave_out_a_failed_reading(
    comparison : Comparison,
    data       : Store
):
    """
    Asserts that the span holds the lowest and the highest mean of its
    hours' kept readings in whole centimeters, counted from the hour of
    the first, and that an hour whose only reading a QARTOD test fails ends
    the run.
    """
    series = flagged(
        flags   = [GOOD, GOOD, GOOD, FAIL],
        levels  = [1.0, 2.0, 3.0, 9.0],
        minutes = [0, 30, 60, 180],
        station = BATH
    )
    leveled = comparison.leveled(series)

    assert leveled["first"] == "2025-06-01T00"
    assert leveled["hours"]["low"] == [150]
    assert leveled["hours"]["high"] == [300]


@mark.data
def test_the_dropped_sentence_states_the_gap_each_side_of_the_step_moves_by(
    catalog    : Catalog,
    comparison : Comparison,
    neighbors  : Neighbors
):
    """
    Asserts that the sentence the jumps page sets beside its sensor changes
    gives the drop at the gauge whose level stepped as the gap before the
    step less the gap after it, and the day it stepped.
    """
    before, after = comparison.sides(catalog, neighbors).filter(
        col(KEY) == JONESPORT
    ).to_dicts()
    sentence = comparison.dropped(catalog, neighbors)

    assert f"dropped {comparison.said(before['gap'] - after['gap'])} cm" in sentence
    assert "on 2025-10-20" in sentence


@mark.parametrize(
    ("table", "rows", "columns", "written", "said"),
    [
        param(
            "hourly",
            col(KEY) == BROOK,
            {"level_navd88": col("level_navd88") - 0.5},
            "biased",
            "The bias far below zero at Lindsey Brook in Rockland sits in the "
            "gauge's published level rather than in SWOT, since the gauge's level "
            "departs from a neighboring gauge's by about as much as its passes do, "
            "whereas no neighbor accounts for the bias at Stonington Harbor,",
            id = "traced"
        ),
        param(
            "hourly",
            col(KEY) == BROOK,
            {"level_navd88": col("level_navd88") + 1},
            "biased",
            "No neighbor accounts for the bias far below zero at Lindsey Brook in "
            "Rockland, Stonington Harbor,",
            id = "untraced"
        ),
        param(
            "residuals",
            col("anchor"),
            {"deviation": col("deviation") / 10},
            "published",
            "The residuals at Stonington Harbor and Jordan's Pier spread wider than at "
            "every anchor.",
            id = "wider"
        ),
        param(
            "residuals",
            col(KEY) == FORE,
            {"bias": -0.12},
            "opened",
            "the 5 targets",
            id = "past the widest anchor"
        ),
        param(
            "residuals",
            col(KEY) == FORE,
            {"bias": -0.10},
            "opened",
            "the 4 targets",
            id = "within the widest anchor"
        ),
        param(
            "hourly",
            STEPPED,
            {"level_navd88": col("level_navd88") + 2},
            "stepped",
            "when its level rose by",
            id = "rose"
        ),
        param(
            "hourly",
            STEPPED,
            {"level_navd88": col("level_navd88") + 2},
            "stepped",
            "onto the level after it, up by",
            id = "leveled up"
        ),
        param(
            "hourly",
            STEPPED,
            {"level_navd88": col("level_navd88") + 2},
            "settled",
            "The level after the rise holds near one height. Its monthly mean "
            "above Cutler Farris Wharf's stays between 247.5",
            id = "monthly means raised"
        ),
        param(
            "hourly",
            STEPPED & (col("time") >= utc(2026, 4, 10)),
            {"level_navd88": col("level_navd88") - 0.1},
            "settled",
            "read 8.2 cm lower than the 90 days before, a second step "
            "`changes.toml` does not record",
            id = "windows crossed"
        ),
        param(
            "hourly",
            STEPPED & (col("time") >= utc(2026, 4, 10)),
            {"level_navd88": col("level_navd88") - 0.1},
            "settled",
            "The level after the drop does not hold one height.",
            id = "windows crossed, level unheld"
        ),
        param(
            "hourly",
            STEPPED & (col("time").dt.month() == 8),
            {"level_navd88": col("level_navd88") + 0.2},
            "settled",
            "apart from July at 55.3 cm and August at",
            id = "second month apart"
        ),
        param(
            "traces",
            STEPPED,
            {"residual": col("residual") - 0.1},
            "stepped",
            "after it, 6.7 cm apart",
            id = "medians crossed"
        ),
        param(
            "residuals",
            col(KEY) == BROOK,
            {"correlation": 0.999},
            "brook",
            "sets its correlation in the table at 0.999.",
            id = "higher"
        )
    ]
)
def test_each_paragraph_changes_where_its_comparison_fails(
    catalog    : Catalog,
    columns    : dict[str, object],
    comparison : Comparison,
    neighbors  : Neighbors,
    rows       : Expr,
    said       : str,
    table      : str,
    written    : str
):
    """
    Asserts that a paragraph the statistics page writes changes its sentence
    where a rebuild moves a number past the comparison the sentence draws.
    """
    changed = moved(comparison, rows, table, **columns)

    assert said in getattr(changed, written)(catalog, neighbors)


@mark.parametrize(
    ("columns", "rows"),
    [
        param(
            {"level_navd88": col("level_navd88") + 0.5},
            col(KEY) == STONINGTON,
            id = "unowned"
        ),
        param(
            {
                "level_navd88": col("level_navd88") + when(
                    col("time") < utc(2025, 10, 1)
                ).then(0.08).when(col("time") > utc(2026, 7, 15)).then(-0.08).otherwise(
                    0
                )
            },
            col(KEY) == STONINGTON,
            id = "drifting"
        )
    ]
)
def test_the_paragraph_withholds_the_share_from_a_gauge_with_no_owner(
    catalog    : Catalog,
    columns    : dict[str, object],
    comparison : Comparison,
    neighbors  : Neighbors,
    rows       : Expr
):
    """
    Asserts that the paragraph on the gauges standing a steady height above
    their neighbors names a gauge as holding its own share only where its
    residuals spread no wider than at the widest anchor and a rebuild has
    not moved its level in a way its neighbor does not own, whereas the
    gauge is named before, each anchor's standard deviation raised by 10 cm
    and the residuals of the two gauges spread to twice their width about
    their medians, so that the quarters and the mean of each stay within the
    standard deviation of its residuals.
    """
    middle  = col("residual").median().over(KEY, "product", "stream")
    widened = moved(
        comparison = moved(
            comparison = comparison,
            rows       = col("anchor"),
            table      = "residuals",
            deviation  = col("deviation") + 0.1
        ),
        rows     = col(KEY).is_in([STONINGTON, "Hohonu_tide_Jordans_Pier_ME"]),
        table    = "traces",
        residual = 2 * col("residual") - middle
    )
    share = "is almost all the gauge's own share"

    assert "each of Stonington Harbor and Jordan's Pier " + share in (
        widened.published(catalog, neighbors)
    )
    assert (
        "The residuals at Stonington Harbor and Jordan's Pier spread no wider than "
        "at the widest anchor"
    ) in widened.published(catalog, neighbors)
    assert "The residual at Jordan's Pier " + share in (
        moved(widened, rows, "hourly", **columns).published(catalog, neighbors)
    )


def test_the_single_sentence_lists_each_gauge_resting_on_one_pass_number(
    catalog    : Catalog,
    comparison : Comparison
):
    """
    Asserts that the region lists each gauge the shipped comparison pairs on
    one pass number alone, in the order of that number, and states that no
    gauge does where every gauge pairs on two or more.
    """
    many = comparison.model_copy(
        update = {
            "traces": comparison.traces.filter(
                col(KEY).is_in(
                    comparison.paired.filter(
                        col("pass_numbers").list.len() > 1
                    )[KEY]
                )
            )
        }
    )

    assert comparison.single(catalog) == (
        "Each gauge below pairs on one pass number alone:\n\n"
        "- Machias, ME, on pass 520\n"
        "- Fore River, Portland, ME, on pass 548"
    )
    assert many.single(catalog) == (
        "The comparison pairs each gauge it holds on two or more pass numbers, so "
        "no gauge rests on one pass number alone."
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
    first   = comparison.summaries[KEY][0]
    emptied = moved(
        comparison  = comparison,
        rows        = col(KEY) == first,
        correlation = None,
        deviation   = None,
        table       = "residuals"
    )
    anchor = comparison.summaries.row(0, named=True)["anchor"]
    table  = Table.read(emptied.statistics(anchor, catalog))
    gauge  = next(
        entry for entry in emptied.document(catalog)["gauges"] if entry[KEY] == first
    )
    cells = dict(
        zip(
            table.headers,
            next(row for row in table.rows if row[2].startswith(f"[{gauge['label']}]")),
            strict = True
        )
    )

    assert (cells["Standard Deviation"], cells["Correlation"]) == ("", "")
    assert gauge["deviation"] is None
    assert gauge["correlation"] is None


@mark.parametrize(
    ("kept", "dropped", "said"),
    [
        param(
            [],
            [],
            {
                "biased": "No target's bias sits further below zero than the RMSD "
                          "at any anchor.",

                "opened": "What the screens remove and how certain the NAVD 88 offsets "
                          "the catalog measures at Bar Harbor and Camp Ellis are "
                          "follow the tables, whereas no target's bias sits "
                          "further below zero than the RMSD at any anchor."
            },
            id = "none"
        ),
        param(
            [BROOK],
            [],
            {
                "biased": "The bias far below zero at Lindsey Brook in Rockland sits "
                          "in the gauge's published level rather than in SWOT, since "
                          "the gauge's level departs from a neighboring gauge's by "
                          "about as much as its passes do.",

                "opened": "What the screens remove and how certain the NAVD 88 offsets "
                          "the catalog measures at Bar Harbor and Camp Ellis are "
                          "follow the tables, then the one target whose "
                          "bias sits further below zero than the RMSD at any "
                          "anchor, traced to the gauge's own published level."
            },
            id = "one"
        ),
        param(
            [BROOK],
            [BROOK],
            {
                "biased": "No neighbor accounts for the bias far below zero at "
                          "Lindsey Brook in Rockland.",

                "opened": "What the screens remove and how certain the NAVD 88 offsets "
                          "the catalog measures at Bar Harbor and Camp Ellis are "
                          "follow the tables, then the one target whose "
                          "bias sits further below zero than the RMSD at any "
                          "anchor."
            },
            id = "one with no neighbor"
        ),
        param(
            [STONINGTON, "Hohonu_tide_Jordans_Pier_ME", JONESPORT],
            [],
            {
                "biased" : "No neighbor accounts for the bias far below zero at "
                           "Stonington Harbor, Jordan's Pier in Milbridge, and "
                           "Town Pier in Jonesport",
                "opened" : "then the 3 targets whose bias sits further below zero "
                           "than the RMSD at any anchor."
            },
            id = "many"
        )
    ]
)
def test_the_far_paragraphs_count_none_one_or_many_targets(
    catalog    : Catalog,
    comparison : Comparison,
    dropped    : list[str],
    kept       : list[str],
    neighbors  : Neighbors,
    said       : dict[str, str]
):
    """
    Asserts that the opening and the paragraph on the large biases write
    a true sentence where `far` picks out no target, take a singular noun
    where it picks out one, and count the targets where it picks out more,
    the brook leveled onto its median residual so its neighbor accounts for
    it unless left out, each far target outside `kept` moved to a bias of
    zero, and each entry for a gauge in `dropped` left out.
    """
    far     = comparison.far(catalog, neighbors)[KEY]
    brook   = comparison.sides(catalog, neighbors).filter(col(KEY) == BROOK)
    shift   = (brook["gap"].item() + brook["median"].item()) / 100
    changed = moved(
        comparison = moved(
            comparison   = comparison,
            rows         = col(KEY) == BROOK,
            table        = "hourly",
            level_navd88 = col("level_navd88") - shift
        ),
        bias  = 0.0,
        rows  = col(KEY).is_in(far) & ~col(KEY).is_in(kept),
        table = "residuals"
    )
    entries = Neighbors(
        neighbors = [
            entry for entry in neighbors.neighbors if entry.station not in dropped
        ]
    )

    assert [
        written for written, phrase in said.items()
        if phrase not in getattr(changed, written)(catalog, entries)
    ] == []


def test_the_tabled_statistics_set_the_anchors_before_the_targets(
    catalog    : Catalog,
    comparison : Comparison
):
    """
    Asserts that the statistics region holds the anchors' table under
    its sentence and then the targets' under its own, each table the one
    `statistics` writes.
    """
    anchors, targets = (
        comparison.statistics(anchor, catalog) for anchor in (True, False)
    )

    assert comparison.statistic_tables(catalog) == (
        "The statistics at each anchor, every difference in centimeters to "
        f"a tenth.\n\n{anchors}\n\n"
        "The statistics at each target, every difference in centimeters to "
        f"a tenth.\n\n{targets}"
    )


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
    first  = comparison.passes.sort(KEY, "time").row(0, named=True)

    assert {len(column) for column in passes.values()} == {comparison.passes.height}
    assert passes["residual"][0] == round(first["residual"] * 100, 1)
    assert passes["time"][0] == first["time"].strftime("%Y-%m-%dT%H:%MZ")
    assert passes["northbound"][0] is first["northbound"]
