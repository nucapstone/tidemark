"""
Pins the kinds of data the project keeps, covering the table the Data
Sources overview opens on, each region of the data tables page, the document
the site's drawings read, and the anchor each section's heading takes.
"""

from pytest import fixture, mark, param

from tidemark.docs.holdings    import Holding, Holdings, Kept, anchored
from tidemark.docs.outputs     import Region, Table
from tidemark.docs.records     import Columns
from tidemark.gauges.catalog   import Catalog
from tidemark.gauges.frames    import MeansSchema, QartodFlag, SeriesSchema, StationSchema, TableSchema
from tidemark.gauges.series    import CoopsSeries
from tidemark.pipeline.schemas import DeclaredStep
from tidemark.swot.schedule    import Schedule

# `SHIPPED` holds every kind of data `Holdings.shipped` declares, and `KINDS` holds
# each as a case named for its key.
SHIPPED = Holdings.shipped()
KINDS   = [param(one, id=one.key) for one in SHIPPED.holdings]


@fixture(scope="module")
def document() -> dict:
    """
    Gathers the document the site's drawings read once for every case below,
    each of which only reads it.
    """
    return SHIPPED.document


@fixture(scope="module")
def scheduled() -> str:
    """
    Writes the pass schedule's section of the data tables page once for
    every case below, each of which only reads it.
    """
    return holding("schedule").sections()


@fixture(scope="module")
def tables_page() -> str:
    """
    Reads the data tables page once for every case below, each of which only
    reads it.
    """
    return SHIPPED.page.read_text(encoding="utf-8")


def holding(key: str) -> Holding:
    """
    Finds the kind of data `Holdings.shipped` files under `key`.
    """
    return next(one for one in SHIPPED.holdings if one.key == key)


@mark.parametrize(
    "heading, anchor",
    [
        param("The Station Catalog", "the-station-catalog", id="words"),
        param("`counts.parquet`", "counts-parquet", id="file"),
        param("Café Tides", "cafe-tides", id="accent"),
        param("2026 Passes", "_2026-passes", id="digit"),
        param("Gauges\tand Gaps", "gaugesand-gaps", id="control"),
        param("`ground_tracks.parquet`", "ground-tracks-parquet", id="underscored"),
        param("Gauges and Gaps", "gauges-and-gaps", id="lowered")
    ]
)
def test_a_heading_takes_the_anchor_the_site_gives_it(anchor: str, heading: str):
    """
    Asserts a heading's anchor drops its accents and any control character
    and joins its words with hyphens in lower case, reading a backtick,
    a period, and an underscore as breaks between words and setting an
    underscore ahead of a leading digit, as VitePress does.
    """
    assert anchored(heading) == anchor


@mark.parametrize("held", KINDS)
def test_each_kind_of_data_heads_its_section_of_the_data_tables_page(
    held        : Holding,
    tables_page : str
):
    """
    Asserts the data tables page heads a section with each kind of data's
    heading, ahead of the region holding its columns, so the overview's link
    to that section lands on it.
    """
    assert tables_page.index(f"## {held.heading}\n") < tables_page.index(
        Region.marker(f"{SHIPPED.prefix}{held.key}")
    )


@mark.parametrize("held", KINDS)
def test_each_kind_of_data_takes_the_title_of_the_page_explaining_it(held: Holding):
    """
    Asserts a kind of data takes as its page's title the words of the
    first-level heading that page opens on.
    """
    assert held.page.read_text(encoding="utf-8").partition("\n")[0] == f"# {held.title}"


@mark.parametrize(
    "key, held, said",
    [
        param(
            "catalog",
            "Ships with the clone in `src/tidemark/gauges/`, rebuilt by "
            "`mise run data:catalog`, and `mise run data:catalog -- --check` compares "
            "it with the NERACOOS ERDDAP, NOAA CO-OPS, and the Hohonu dashboard",
            "Ships with the clone in `src/tidemark/gauges/`, and its check compares it "
            "with the NERACOOS ERDDAP, NOAA CO-OPS, and the Hohonu dashboard",
            id = "shipped"
        ),
        param(
            "series",
            "Fetched from the NERACOOS ERDDAP and NOAA CO-OPS into `data/gauges/` by "
            "`mise run data:fetch:gauges`",
            "Fetched from the NERACOOS ERDDAP and NOAA CO-OPS into `data/gauges/`",
            id = "fetched"
        ),
        param(
            "samples",
            "Fetched from PO.DAAC into `data/swot/` by `mise run data:fetch:swot`, "
            "with a free NASA Earthdata login, which "
            "`mise run data:login:earthdata` saves",
            "Fetched from PO.DAAC into `data/swot/`, with a free NASA Earthdata login",
            id = "logged-in"
        ),
        param(
            "schedule",
            "Ships with the clone in `src/tidemark/swot/`, rebuilt by "
            "`mise run data:schedule`, and `mise run data:schedule -- --check` "
            "compares it with the SWOT samples the clone has fetched",
            "Ships with the clone in `src/tidemark/swot/`, and its check compares it "
            "with the SWOT samples the clone has fetched",
            id = "built-from-fetched"
        )
    ]
)
def test_each_kind_of_data_says_how_a_clone_holds_it(held: str, key: str, said: str):
    """
    Asserts a kind of data the package ships names its directory, the
    rebuild, and the check comparing it with what it is built from, and a
    kind a fetch writes names the service, the directory, the fetch, and any
    login it needs, each sentence set above those commands leaving them out.
    """
    assert (
        SHIPPED.held(holding(key)),
        SHIPPED.held(holding(key), commanded=False)
    ) == (held, said)


@mark.parametrize(
    "key, runs",
    [
        param("catalog", ["mise run data:catalog -- --check"], id="shipped"),
        param("series", ["mise run data:fetch:gauges"], id="fetched"),
        param(
            "samples",
            ["mise run data:login:earthdata", "mise run data:fetch:swot"],
            id = "logged-in"
        )
    ]
)
def test_each_kind_of_data_runs_its_check_or_its_login_and_fetch(
    key  : str,
    runs : list[str]
):
    """
    Asserts the commands a reader runs for a kind of data are the check of
    one the package ships, or each login its fetch needs ahead of the fetch.
    """
    assert SHIPPED.runs(holding(key)) == runs


def test_every_region_the_data_tables_page_carries_is_one_holdings_writes():
    """
    Asserts the regions `Holdings.regions` writes into the data tables page
    are those whose markers the page carries, so no section keeps columns
    `docs:render` no longer writes.
    """
    assert sorted(
        region.name.removeprefix(SHIPPED.prefix)
        for region in SHIPPED.regions()
        if region.page == SHIPPED.page
    ) == Region.named(SHIPPED.page, SHIPPED.prefix)


def test_the_codes_sit_inside_the_series_region_of_the_data_tables_page(
    tables_page: str
):
    """
    Asserts the data tables page carries the region of the codes inside the
    gauge series' region, which the site sets its scale of the codes over.
    """
    marks = [
        Region.marker(f"{SHIPPED.prefix}series"),
        Region.marker(Kept.flagged),
        Region.marker(Kept.flagged, closing=True),
        Region.marker(f"{SHIPPED.prefix}series", closing=True)
    ]

    at = [tables_page.index(mark) for mark in marks]

    assert at == sorted(at)


def test_the_document_carries_where_each_kind_sits_and_the_commands_it_runs(
    document: dict
):
    """
    Asserts the document gives each kind of data its directory, the commands
    a reader runs for it, whether the package ships it, and the sentence the
    fresh-clone figure sets above those commands, beside each service's key,
    the `source` it writes on the station table's rows, and its stamp.
    """
    assert [
        (one["place"], one["runs"], one["ships"], one["held"])
        for one in document["holdings"]
    ] == [
        (
            held.directory,
            SHIPPED.runs(held),
            held.ships,
            SHIPPED.held(held, commanded=False)
        )
        for held in SHIPPED.holdings
    ]
    assert [
        (one["key"], one.get("source"), one["stamp"]) for one in document["publishers"]
    ] == [(one.key, one.source, one.stamp) for one in SHIPPED.publishers]


def test_the_document_names_the_columns_every_join_runs_on(document: dict):
    """
    Asserts the document names the gauge's key and the two numbers naming a
    pass as the columns the tables join on.
    """
    assert [join["name"] for join in document["joins"]] == [
        "station", "cycle_number", "pass_number"
    ]


def test_the_overview_table_links_each_kind_beside_its_columns():
    """
    Asserts the Data Sources overview's table sets out each kind of data in
    order, linking the page that explains it from the overview's own folder
    and the section of the data tables page that lists its columns.
    """
    rows = Table.read(SHIPPED.table).rows

    assert [row[0] for row in rows] == [
        "[The station catalog](stations.md)", "[Each gauge's series](series.md)",
        "[The SWOT samples](swot.md)", "[The pass schedule](../methods/schedule.md)"
    ]
    assert [row[1] for row in rows] == ["Gauge", "Gauge", "Satellite", "Satellite"]
    assert [row[2] for row in rows] == [
        f"*{SHIPPED.held(one)}*" for one in SHIPPED.holdings
    ]
    assert [row[-1] for row in rows] == [
        f"[{one.heading}](../reference/tables.md#{one.anchor})"
        for one in SHIPPED.holdings
    ]


@mark.parametrize("table", Schedule.model_fields)
def test_the_schedule_section_heads_each_shipped_table_by_its_file(
    scheduled : str,
    table     : str
):
    """
    Asserts the pass schedule's section gives each table the package ships
    a section headed by the file holding it, opening on the sentence its
    schema's docstring opens on, above its columns.
    """
    schema            = Schedule.schemas()[table]
    said, columns, *_ = scheduled.partition(f"### `{table}.parquet`\n\n")[2].split(
        "\n\n"
    )

    assert said == DeclaredStep.summarized(schema.__doc__) + "."
    assert columns == Columns(model=schema).table


def test_the_series_is_built_from_every_service_supplying_a_row_of_the_catalog(
    catalog: Catalog
):
    """
    Asserts the services the gauge series is built from are those whose
    `source` the shipped station table writes on its rows, so a gauge whose
    row one of them supplied reads its series from that service.
    """
    supplying = [one for one in SHIPPED.publishers if one.source]

    assert holding("series").built == [one.key for one in supplying]
    assert {one.source for one in supplying} == set(
        catalog.stations["source"].unique()
    )


def test_the_series_section_sets_each_flag_code_beside_its_meaning_above_the_means():
    """
    Asserts the gauge series' section sets out the series' columns, then
    the region of the codes a QARTOD flag column holds, each in order, named
    as the NERACOOS ERDDAP's `flag_meanings` attribute names it beside the
    manual's name and quoted definition, between the line naming the columns
    that hold them and the manual's citation, then the monthly means a NOAA
    station's fetch records, under the file holding them.
    """
    columns, opens, held, flags, cited, closes, heading, said, means = holding(
        key = "series"
    ).sections().split("\n\n")
    rows = Table.read(flags).rows

    assert (columns, opens, closes, heading, said, means) == (
        Columns(model=SeriesSchema).table,
        Region.marker(Kept.flagged),
        Region.marker(Kept.flagged, closing=True),
        f"{'#' * 3} `{CoopsSeries.means_name}`",
        DeclaredStep.summarized(MeansSchema.__doc__) + ".",
        Columns(model=MeansSchema).table
    )
    assert [row[:3] for row in rows] == [
        ["1", "*Good*", "Pass"],
        ["2", "*Unknown*", "Not evaluated"],
        ["3", "*Suspect*", "Suspect or Of High Interest"],
        ["4", "*Fail*", "Fail"],
        ["9", "*Missing*", "Missing data"]
    ]
    assert [row[3] for row in rows] == [f'*"{flag.says}"*' for flag in sorted(
        QartodFlag
    )]
    assert held.startswith("Each QARTOD column above")
    assert "(https://doi.org/10.25923/w8y6-d298), version 1.2," in cited


@mark.parametrize(
    "model",
    [param(
        kept.model,
        id = kept.model.__name__
    ) for one in SHIPPED.holdings for kept in one.tables]
)
def test_the_document_sets_out_the_codes_only_a_table_with_flag_columns_holds(
    document : dict,
    model    : type[TableSchema]
):
    """
    Asserts the document gives each table the codes its QARTOD columns hold,
    each with the word the NERACOOS ERDDAP names it by, the manual's name
    and definition, and whether a test graded the reading, and gives every
    table carrying no such column none.
    """
    [codes] = [
        table["codes"]
        for one in document["holdings"]
        for table in one["tables"]
        if table["schema"] == model.__name__
    ]

    assert codes == [
        {
            "code"    : flag.value,
            "grading" : flag.grading,
            "manual"  : flag.manual,
            "meaning" : flag.meaning,
            "says"    : flag.says
        }
        for flag in (sorted(QartodFlag) if model is SeriesSchema else [])
    ]


@mark.parametrize("held", KINDS)
def test_the_document_lists_the_columns_of_every_table_each_kind_keeps(
    document : dict,
    held     : Holding
):
    """
    Asserts the document sets out each table a kind of data keeps with the
    columns its schema lists, under the heading the data tables page gives
    it and the anchor that heading takes.
    """
    [written] = [one for one in document["holdings"] if one["key"] == held.key]

    assert [table["columns"] for table in written["tables"]] == [
        Columns(model=kept.model).listed for kept in held.tables
    ]
    assert [(table["heading"], table["anchor"]) for table in written["tables"]] == [
        (heading, anchored(heading)) for heading, _ in held.headed
    ]


@mark.parametrize(
    "model",
    [
        param(kept.model, id=kept.model.__name__)
        for one in SHIPPED.holdings
        for kept in one.tables
        if kept.model is not StationSchema
    ]
)
def test_a_table_describes_each_column_it_joins_on_as_the_document_does(
    document : dict,
    model    : type[TableSchema]
):
    """
    Asserts every table but the station catalog, which describes the gauge's
    key as its own, gives each column it joins on the words the document
    gives that column, so the data tables page's key says what every row
    holds there.
    """
    told   = {join["name"]: join["holds"] for join in document["joins"]}
    joined = [column for column in Columns(
        model = model
    ).listed if column["name"] in told]

    assert {column["name"]: column["holds"] for column in joined} == {
        column["name"]: told[column["name"]] for column in joined
    }


@mark.parametrize("page", ["coverage.md", "stations.md"])
def test_each_page_setting_out_a_noaa_reading_links_the_gauge_series_columns(page: str):
    """
    Asserts each Sources page that sets out a NOAA station's reading links
    the section of the data tables page listing the gauge series' columns,
    under the anchor that section's heading takes.
    """
    assert f"(../reference/tables.md#{holding('series').anchor})" in (
        SHIPPED.overview.parent / page
    ).read_text(encoding="utf-8")


@mark.parametrize(
    "held",
    [param(
        one,
        id = one.key
    ) for one in SHIPPED.holdings if one.page.parent.name == "sources"]
)
def test_each_sources_page_links_its_fetch_or_rebuild_to_the_command_line(
    held: Holding
):
    """
    Asserts each Sources page explaining a kind of data links the section
    of the command page for the subcommand its task runs, which a task named
    for the data runs under the same words.
    """
    subcommand = held.task.removeprefix("data:").replace(":", "-")

    assert f"(../reference/commands.md#tidemark-{subcommand})" in held.page.read_text(
        encoding = "utf-8"
    )
