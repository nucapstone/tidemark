"""
Pins `Comparison`, the comparison of SWOT with the gauges the package ships,
covering the tables it reads back, what the site's residuals, findings, and
neighbors figures draw from them, the lists of the pass numbers paired at
each gauge the coverage page sets out, and the samples and tracks a rebuild
from a record reads.
"""

from common.matchup   import BATH
from common.series    import utc
from contextlib       import nullcontext
from polars           import DataFrame, Expr, col, concat, lit, when
from pytest           import MonkeyPatch, Subtests, approx, fixture, mark, param
from syrupy.assertion import SnapshotAssertion
from types            import SimpleNamespace

from tidemark.analysis.geodesy.motion     import MidasTable, Velocity
from tidemark.analysis.matchup.comparison import Comparison
from tidemark.analysis.matchup.neighbors  import Neighbor, Neighbors
from tidemark.analysis.pipeline.config    import Level, PipelineConfig
from tidemark.site.docs.outputs           import Bullets, Table
from tidemark.sources.gauges.catalog      import Catalog
from tidemark.sources.gauges.frames       import KEY
from tidemark.sources.gauges.ratings      import Ratings
from tidemark.sources.gauges.series       import ErddapSeries
from tidemark.sources.storage.store       import Snapshot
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
    and that a neighbor accounts for each of them in the shipped comparison.
    """
    far = comparison.far(catalog, neighbors)

    assert far[KEY].to_list() == [
        BROOK, STONINGTON, "Hohonu_tide_Jordans_Pier_ME", JONESPORT
    ]
    assert far["traced"].all()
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
    assert "no neighbor accounts for the bias at Lindsey Brook in Rockland." in text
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
    the passes the screen keeps and those it screens out, under the headers
    the page sets.
    """
    table  = Table.read(comparison.statistics(anchor, catalog))
    labels = {
        entry[KEY]: entry["label"]
        for entry in document["gauges"]
        if entry["anchor"] == anchor
    }
    rows = sorted(
        (
            row for row in comparison.residuals.iter_rows(named=True)
            if row[KEY] in labels
        ),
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
                "" if row[column] is None else Comparison.said(row[column] * 100)
                for column in (
                    "bias", "deviation", "rmsd", "mean_absolute", "median", "mad"
                )
            ),
            "" if row["correlation"] is None else Comparison.said(row["correlation"], 3)
        ]
        for row in rows
    ]


def test_the_document_carries_the_default_window(document: dict[str, object]):
    """
    Asserts that the figures' document carries the default most minutes
    apart the readings around a pass may sit for the pass to pair.
    """
    assert document["window"] == PipelineConfig().window_minutes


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
            "lies, less the neighbor's own median residual, within the largest anchor "
            "standard deviation of its median residual",
            id = "traced"
        )
    ]
)
def test_the_outlined_paragraph_states_each_threshold(stated: str):
    """
    Asserts that the paragraph the comparison method closes its statistics
    on states how far below zero a target's bias sits for the statistics
    page to trace it, and how close a neighbor's level sits for the neighbor
    to account for it.
    """
    assert stated in Comparison.outlined()


def test_the_shipped_residuals_hold_no_gauge_the_lab_drops(comparison: Comparison):
    """
    Asserts that no gauge the lab drops, the three USGS gauges up the
    Kennebec among them, has a summary in the comparison the package ships.
    """
    assert set(comparison.residuals[KEY]).isdisjoint(Ratings.shipped().dropped)


def test_the_sides_keep_each_neighbors_distance_and_quarters(
    catalog    : Catalog,
    comparison : Comparison,
    neighbors  : Neighbors
):
    """
    Asserts that the brook sits 0.6 km from the public landing, and that the
    means over the quarters of each steady gauge's span lie within 2 cm of
    each other.
    """
    sides = comparison.sides(catalog, neighbors).filter(col("side") == "whole")

    assert round(sides.filter(col(KEY) == BROOK)["apart"].item(), 1) == 0.6
    assert sides.filter((col(KEY) != BROOK) & (col("drift") >= 2))[KEY].to_list() == []


@mark.parametrize("shift", [-0.027, -0.05])
def test_the_verdict_does_not_change_when_every_residual_moves_by_a_constant(
    catalog : Catalog,
    shift   : float
):
    """
    Asserts that how far a gauge's level less its neighbor's lies from the
    gauge's median residual with the sign turned stays the same when every
    residual at the gauge and at its neighbor moves by `shift` meters, as an
    error SWOT makes alike at both gauges moves them, since the neighbor's
    own median residual is taken out of it.
    """
    neighbors = Neighbors(
        neighbors = [Neighbor(neighbor=NOAA, reason="A case", station=FORE)]
    )

    def sides(moved: float) -> list[float]:
        instants = [utc(2025, 6, 1, hour) for hour in range(4)]
        medians  = {FORE: -0.2 + moved, NOAA: 0.03 + moved}
        read     = {"product": Level.L3, "stream": Temporality.REPROC}
        compared = Comparison.model_construct(
            hourly = DataFrame(
                {
                    "level_navd88"    : 0.3,
                    "neighbor"        : NOAA,
                    "neighbor_navd88" : 0.1,
                    "time"            : instants,
                    KEY               : FORE
                }
            ),
            residuals = DataFrame(
                [
                    {
                        "anchor" : False,
                        "median" : median,
                        "passes" : 4,
                        KEY      : station
                    }
                    | read
                    for station, median in medians.items()
                ]
            ),
            traces = DataFrame(
                [
                    {
                        "residual" : median,
                        "screened" : False,
                        "time"     : instant,
                        KEY        : station
                    }
                    | read
                    for station, median in medians.items()
                    for instant in instants
                ]
            )
        )

        return compared.sides(catalog, neighbors)["matched"].to_list()

    assert sides(shift) == approx(sides(0.0))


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


def test_the_single_list_names_each_gauge_paired_on_one_pass_number_alone(
    catalog    : Catalog,
    comparison : Comparison,
    listed     : dict[str, str]
):
    """
    Asserts that the shipped comparison lists each gauge it pairs on one
    pass number alone beside that pass, in the order of the pass number.
    """
    alone = comparison.paired.filter(col("pass_numbers").list.len() == 1)
    names = [
        f"{listed[row[KEY]]}, on pass {row['pass_numbers'][0]}"
        for row in (
            alone.sort(col("pass_numbers").list.first(), KEY)
                 .iter_rows(named=True)
        )
    ]

    assert names
    assert comparison.single(catalog) == (
        "Each gauge below pairs on one pass number alone:\n\n" + str(
            Bullets(items=names)
        )
    )


def test_the_single_sentence_states_no_gauge_rests_on_one_pass_number(
    catalog    : Catalog,
    comparison : Comparison
):
    """
    Asserts that where every gauge a comparison holds pairs on two or more
    pass numbers the region states it in place of a list.
    """
    lone = comparison.paired.filter(col("pass_numbers").list.len() == 1)[KEY]
    rest = comparison.model_copy(
        update = {"traces": comparison.traces.filter(~col(KEY).is_in(lone.implode()))}
    )

    assert rest.paired["pass_numbers"].list.len().min() > 1
    assert rest.single(catalog) == (
        "The comparison pairs each gauge it holds on two or more pass numbers, so "
        "no gauge rests on one pass number alone."
    )


@mark.data
@mark.parametrize("written", ["opened", "biased", "published", "stepped", "brook"])
def test_each_paragraph_states_the_shipped_numbers(
    catalog    : Catalog,
    comparison : Comparison,
    neighbors  : Neighbors,
    snapshot   : SnapshotAssertion,
    written    : str
):
    """
    Pins each paragraph the statistics page writes from the comparison the
    package ships, with each number and each comparison the page sets out.
    """
    assert getattr(comparison, written)(catalog, neighbors) == snapshot


@mark.parametrize(
    ("table", "rows", "columns", "written", "said"),
    [
        param(
            "hourly",
            col(KEY) == BROOK,
            {"level_navd88": col("level_navd88") + 1},
            "biased",
            ", whereas no neighbor accounts for the bias at Lindsey Brook in Rockland.",
            id = "untraced"
        ),
        param(
            "residuals",
            col("anchor"),
            {"deviation": col("deviation") / 10},
            "published",
            "spread wider than at some anchor.",
            id = "wider"
        ),
        param(
            "hourly",
            col(KEY) == STONINGTON,
            {"level_navd88": col("level_navd88") + 0.5},
            "published",
            "spread no wider than at the anchors.",
            id = "unowned"
        ),
        param(
            "residuals",
            col(KEY) == FORE,
            {"bias": -0.15},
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
            "biased",
            ", whereas no neighbor accounts for the bias at Town Pier in Jonesport.",
            id = "one side untraced"
        ),
        param(
            "hourly",
            col(KEY) == STONINGTON,
            {
                "level_navd88": col("level_navd88") + when(
                    col("time") < utc(2025, 10, 1)
                ).then(0.05).when(col("time") > utc(2026, 7, 15)).then(-0.05).otherwise(
                    0
                )
            },
            "published",
            "spread no wider than at the anchors.",
            id = "drifting"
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
            "The passes show a step of",
            id = "unmatched"
        ),
        param(
            "residuals",
            col(KEY) == JONESPORT,
            {"deviation": col("deviation") / 4},
            "stepped",
            "the step makes up part of its standard deviation.",
            id = "part"
        ),
        param(
            "residuals",
            col(KEY) == JONESPORT,
            {"deviation": 0.07},
            "stepped",
            "the step makes up part of its standard deviation.",
            id = "under half the square"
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
            [STONINGTON],
            [],
            {
                "biased": "The bias far below zero at Stonington Harbor sits in the "
                          "gauge's published level rather than in SWOT, since the "
                          "gauge's level departs from a neighboring gauge's by about "
                          "as much as its passes do. We compared this gauge with its "
                          "neighbor over the hours both series hold across the days "
                          "its passes span, as hourly means of the readings the "
                          "screens keep, and found the cause in each record. At "
                          "Stonington Harbor, the published level sits well above "
                          "NAVD 88 as the NOAA CO-OPS station nearby read it, by a "
                          "steady height at Stonington Harbor.",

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
                "biased" : "We compared each of these gauges with its neighbor",
                "opened" : "then the 3 targets whose bias sits further below zero "
                           "than the RMSD at any anchor, each traced to the "
                           "gauge's own published level."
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
    each far target outside `kept` moved to a bias of zero and each entry
    for a gauge in `dropped` left out.
    """
    far     = comparison.far(catalog, neighbors)[KEY]
    changed = moved(
        bias       = 0.0,
        rows       = col(KEY).is_in(far) & ~col(KEY).is_in(kept),
        comparison = comparison,
        table      = "residuals"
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
            next(row for row in table.rows if row[2].startswith(f"[{label}]")),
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
    first  = comparison.passes.sort(KEY, "time").row(0, named=True)

    assert {len(column) for column in passes.values()} == {comparison.passes.height}
    assert passes["residual"][0] == round(first["residual"] * 100, 1)
    assert passes["time"][0] == first["time"].strftime("%Y-%m-%dT%H:%MZ")
    assert passes["northbound"][0] is first["northbound"]
