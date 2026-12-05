"""
Pins the kinds of data the project keeps, covering the table the Data
overview opens on, the columns the tables join on beneath it, each region
of the page explaining each kind, the services the records page sets out,
the document the site's drawings read, and the anchor each section's heading
takes.
"""

from pathlib import Path
from pytest  import fixture, mark, param
from re      import MULTILINE, escape, search

from tidemark.analysis.pipeline.config  import Quality
from tidemark.analysis.pipeline.schemas import DeclaredStep
from tidemark.site.docs.holdings        import Holding, Holdings, Kept, anchored
from tidemark.site.docs.outputs         import Region, Table
from tidemark.site.docs.records         import Columns, Records
from tidemark.sources.gauges.catalog    import Catalog
from tidemark.sources.gauges.frames     import AirSchema, MeansSchema, QartodFlag, SeriesSchema, StationSchema
from tidemark.sources.gauges.frames     import TableSchema
from tidemark.sources.gauges.series     import CoopsSeries
from tidemark.sources.swot.frames       import SampleSchema, TrackSchema
from tidemark.sources.swot.schedule     import Schedule

# `SHIPPED` holds every kind of data `Holdings.shipped` declares, and `KINDS` holds
# each as a case named for its key.
SHIPPED = Holdings.shipped()
KINDS   = [param(one, id=one.key) for one in SHIPPED.holdings]
# `TASKS` is the link the Data overview takes to the group of the tasks page
# listing every task its table names.
TASKS = "../reproduce/tasks.md#data"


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
    Writes the pass schedule's columns once for every case below, each of
    which only reads it.
    """
    return holding("schedule").sections(SHIPPED.joined(holding("schedule").page))


def holding(key: str) -> Holding:
    """
    Finds the kind of data `Holdings.shipped` files under `key`.
    """
    return next(one for one in SHIPPED.holdings if one.key == key)


def placed(key: str, *marks: str) -> list[int]:
    """
    Finds where each of `marks` first sits on the page explaining the kind
    of data `Holdings.shipped` files under `key`.
    """
    page = holding(key).page.read_text(encoding="utf-8")
    return [page.index(mark) for mark in marks]


@mark.parametrize(
    "heading, anchor",
    [
        param("The Station Catalog", "the-station-catalog", id="words"),
        param("`counts.parquet`", "counts-parquet", id="file"),
        param("Café Tides", "cafe-tides", id="accent"),
        param("2026 Passes", "_2026-passes", id="digit"),
        param("Gauges\tand Gaps", "gaugesand-gaps", id="control"),
        param("`ground_tracks.parquet`", "ground-tracks-parquet", id="underscored"),
        param("The Two Filters", "the-two-filters", id="lowered")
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
def test_each_kind_of_data_lists_its_columns_on_the_page_explaining_it(held: Holding):
    """
    Asserts the page explaining a kind of data carries the region listing
    the columns of every table it is kept as, beside the region of each
    table a step reads out of it.
    """
    assert sorted(Region.named(held.page, Holding.prefix)) == sorted(
        [held.key, *held.derived]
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
            "Ships with the clone in `src/tidemark/sources/gauges/tables/`, rebuilt by "
            f"[`mise run data:catalog`]({TASKS}), and "
            f"[`mise run data:catalog -- --check`]({TASKS}) compares it with a "
            "rebuild from the answers the NERACOOS ERDDAP[^gmri2026], NOAA "
            "CO-OPS[^coops2026], and the USGS Water Data API[^usgs1994] gave the "
            "last one",
            "Ships with the clone in `src/tidemark/sources/gauges/tables/`, and its "
            "check compares it with a rebuild from the answers the NERACOOS ERDDAP, "
            "NOAA CO-OPS, and "
            "the USGS Water Data API gave the last one",
            id = "shipped"
        ),
        param(
            "series",
            "Fetched into `data/gauges/` from the NERACOOS "
            "ERDDAP[^gmri2026], NOAA CO-OPS[^coops2026], and the USGS Water "
            f"Data API[^usgs1994] by [`mise run data:fetch:gauges`]({TASKS})",
            "Fetched into `data/gauges/` from the NERACOOS ERDDAP, NOAA CO-OPS, and "
            "the USGS Water Data API",
            id = "fetched"
        ),
        param(
            "passes",
            "Fetched into `data/swot/` from PO.DAAC[^swot2025] by "
            f"[`mise run data:fetch:swot`]({TASKS}), with a free NASA Earthdata login, "
            f"which [`mise run data:login:earthdata`]({TASKS}) saves, and from "
            "AVISO[^aviso2024] by "
            f"[`mise run data:fetch:swot l3`]({TASKS}), with a free AVISO+ login, "
            f"which [`mise run data:login:aviso`]({TASKS}) saves",
            "Fetched into `data/swot/` from PO.DAAC, with a free NASA Earthdata login, "
            "and from AVISO, with a free AVISO+ login",
            id = "logged-in"
        ),
        param(
            "schedule",
            "Ships with the clone in `src/tidemark/sources/swot/tables/` as tables "
            "computed from the SWOT passes a fetch keeps[^swot2025], rebuilt by "
            f"[`mise run data:schedule`]({TASKS}), and "
            f"[`mise run data:schedule -- --check`]({TASKS}) compares them with a "
            "rebuild",
            "Ships with the clone in `src/tidemark/sources/swot/tables/` as tables "
            "computed from the SWOT passes a fetch keeps, and its check compares them "
            "with a "
            "rebuild",
            id = "computed"
        )
    ]
)
def test_each_kind_of_data_says_how_a_clone_holds_it(held: str, key: str, said: str):
    """
    Asserts a kind of data the package ships names its directory, the
    rebuild, and the check comparing it with what it is built from, or with
    a rebuild where it is computed from another kind, and a kind a fetch
    writes names its directory, then each service beside the fetch that
    reads it and any login that fetch needs, each command linked to the
    group of the tasks page listing it, each service beside the markers
    citing its entries, and a computed kind's source beside the markers
    citing the data it is computed from, and each sentence set above those
    commands leaving the commands and the markers out.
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
            "passes",
            [
                "mise run data:login:earthdata", "mise run data:fetch:swot",
                "mise run data:login:aviso", "mise run data:fetch:swot l3"
            ],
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
    one the package ships, or for each word its fetch is given, each login
    that fetch needs ahead of the fetch.
    """
    assert SHIPPED.runs(holding(key)) == runs


@mark.parametrize(
    "key, runs",
    [
        param("ERDDAP", ["mise run data:fetch:gauges"], id="fetched"),
        param(
            "PO.DAAC",
            ["mise run data:login:earthdata", "mise run data:fetch:swot"],
            id = "logged-in"
        ),
        param(
            "AVISO",
            ["mise run data:login:aviso", "mise run data:fetch:swot l3"],
            id = "named"
        )
    ]
)
def test_each_service_runs_its_login_and_the_fetch_reading_it(
    key  : str,
    runs : list[str]
):
    """
    Asserts the commands that read a service are its login and the fetch
    given the word that reads from it.
    """
    [publisher] = [one for one in SHIPPED.publishers if one.key == key]

    assert SHIPPED.reads(publisher) == runs


@mark.parametrize(
    "key, link",
    [
        param("catalog", "index.md#the-shared-key", id="beside"),
        param("schedule", "../data/index.md#the-shared-key", id="across")
    ]
)
def test_each_column_the_tables_join_on_links_the_shared_key(key: str, link: str):
    """
    Asserts every column the tables join on, wherever a page lists it, links
    the overview's section setting those columns out, from the page the
    table sits on, under the heading that section takes.
    """
    joined = SHIPPED.joined(holding(key).page)

    assert set(joined) == {join["name"] for join in SHIPPED.joins}
    assert {f"({link})" in said for said in joined.values()} == {True}
    assert f"\n{'#' * 2} {SHIPPED.shared}\n" in SHIPPED.overview.read_text(
        encoding = "utf-8"
    )


def test_a_noaa_reading_cites_where_the_data_api_defines_its_columns():
    """
    Asserts the gauge series' account of a NOAA station's reading cites
    the page where NOAA's CO-OPS Data API defines the columns that reading
    carries.
    """
    at = placed(
        "series",
        f"{'#' * 3} A NOAA Station's Reading\n",
        "(https://api.tidesandcurrents.noaa.gov/api/prod/responseHelp.html)",
        f"{'#' * 2} Fetching the Series\n"
    )

    assert at == sorted(at)


def test_every_documented_record_belongs_to_one_service():
    """
    Asserts each record the records page documents is listed under exactly
    one service, so the table of services and the sections beneath it name
    the same records.
    """
    listed = [*one.records for one in SHIPPED.publishers]

    assert sorted(record.__name__ for record in listed) == sorted(
        record.model.__name__ for record in Records.documented().records
    )


def test_the_bands_open_the_samples_table_ahead_of_its_columns():
    """
    Asserts the satellite passes' page sets out the quality bands under the
    section on the samples table, ahead of the table's columns.
    """
    at = placed(
        "passes",
        f"{'#' * 2} The Samples Table\n",
        Region.marker(Holding.banded),
        Region.marker(Holding.banded, closing=True),
        Region.marker(f"{Holding.prefix}passes")
    )

    assert at == sorted(at)


def test_the_bands_set_each_band_from_good_to_bad_beside_its_flag_values():
    """
    Asserts the quality bands are set out from good to bad, each as the
    word its column holds beside the values of the quality flag `Quality`
    declares for it.
    """
    rows = Table.read(holding("passes").banding).rows

    assert [row[0] for row in rows] == ["`good`", "`suspect`", "`degraded`", "`bad`"]
    assert [row[1] for row in rows] == [
        f"*{Table.cell(band.meaning)}*" for band in Quality.ranked()
    ]


def test_the_codes_open_the_series_page_ahead_of_its_columns():
    """
    Asserts the gauge series' page sets the codes a QARTOD column holds
    under the section on readings and their flags, ahead of the fetch, and
    the series' columns under the one table every gauge's series becomes.
    """
    at = placed(
        "series",
        f"{'#' * 2} Readings and Flags\n",
        Region.marker(Kept.flagged),
        Region.marker(Kept.flagged, closing=True),
        f"{'#' * 2} Fetching the Series\n",
        f"{'#' * 2} The Series Table\n",
        Region.marker(f"{Holding.prefix}series"),
        Region.marker(f"{Holding.prefix}series", closing=True)
    )

    assert at == sorted(at)


@mark.parametrize("held", KINDS)
def test_only_the_passes_set_out_the_quality_bands(held: Holding):
    """
    Asserts the satellite passes are the one kind of data whose page sets
    out the quality bands, since only their samples table carries a column
    holding a band.
    """
    assert (Holding.banded in [
        region.name for region in held.regions(SHIPPED.joined(held.page))
    ]) == (held.key == "passes")


@mark.parametrize("table", Schedule.model_fields)
def test_the_schedule_section_heads_each_shipped_table_by_its_file(
    scheduled : str,
    table     : str
):
    """
    Asserts the pass schedule's columns give each table the package ships
    a section headed by the file holding it, opening on the sentence its
    schema's docstring opens on, above its columns.
    """
    schema            = Schedule.schemas()[table]
    said, columns, *_ = scheduled.partition(f"### `{table}.parquet`\n\n")[2].split(
        "\n\n"
    )

    assert said == DeclaredStep.summarized(schema.__doc__) + "."
    assert columns == Columns(
        joined = SHIPPED.joined(holding("schedule").page),
        model  = schema
    ).table


def test_the_codes_set_each_flag_beside_its_meaning_and_the_manuals_words():
    """
    Asserts the codes a QARTOD flag column holds are set out in order, each
    named as the NERACOOS ERDDAP's `flag_meanings` attribute names it beside
    the manual's name and quoted definition, between the line naming the
    columns that hold them and the manual's citation.
    """
    [kept] = [one for one in holding("series").tables if one.codes]

    held, flags, cited = kept.coded.split("\n\n")
    rows               = Table.read(flags).rows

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
    assert held.startswith("Each QARTOD column holds")
    assert "(https://doi.org/10.25923/w8y6-d298), version 1.2," in cited


def test_the_document_carries_where_each_kind_sits_and_the_commands_it_runs(
    document: dict
):
    """
    Asserts the document gives each kind of data its directory, the commands
    a reader runs for it, whether the package ships it, and the sentence the
    fresh-clone figure sets above those commands, beside each service's key,
    the commands that read it, the `source` it writes on the station table's
    rows, and its stamp.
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
        (one["key"], one["runs"], one.get("source"), one["stamp"])
        for one in document["publishers"]
    ] == [
        (one.key, SHIPPED.reads(one), one.source, one.stamp)
        for one in SHIPPED.publishers
    ]


def test_the_document_names_the_columns_every_join_runs_on(document: dict):
    """
    Asserts the document names the gauge's key and the two numbers naming
    a pass as the columns the tables join on, as the overview's table of
    them does.
    """
    assert [join["name"] for join in document["joins"]] == [
        "station", "cycle_number", "pass_number"
    ]
    assert [row[0] for row in Table.read(SHIPPED.keys).rows] == [
        f"`{join['name']}`" for join in document["joins"]
    ]


def test_the_overview_table_links_each_kind_beside_how_a_clone_holds_it():
    """
    Asserts the Data overview's table sets out each kind of data in order,
    linking the page that explains it from the overview's own folder, beside
    the side it serves and how a clone holds it.
    """
    rows = Table.read(SHIPPED.table).rows

    assert [row[0] for row in rows] == [
        "[The station catalog](stations.md)", "[Each gauge's series](series.md)",
        "[The SWOT passes](swot.md)", "[The pass schedule](../methods/schedule.md)"
    ]
    assert [row[1:] for row in rows] == [
        [one.side.capitalize(), f"*{SHIPPED.held(one)}*"] for one in SHIPPED.holdings
    ]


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


@mark.parametrize(
    "table",
    [
        param(table, id=table["anchor"])
        for one in SHIPPED.holdings
        for table in one.indexed([join["name"] for join in SHIPPED.joins])
    ]
)
def test_the_index_names_each_table_by_a_heading_its_page_carries(table: dict):
    """
    Asserts that each table the index of the tables sets out is named as a
    heading on the page setting it out writes it, in code where it names a
    file, under the anchor the site gives that heading.
    """
    written = f"`{table['title']}`" if table["code"] else table["title"]
    page    = (Path("docs/pages") / table["page"]).read_text(encoding="utf-8")

    assert (
        search(rf"^#{{2,4}} {escape(written)}$", page, MULTILINE) is not None,
        table["anchor"]
    ) == (True, anchored(table["title"]))


@mark.parametrize(
    ("anchor", "columns", "keys"),
    [
        param(
            "looks-parquet",
            5,
            ["station", "cycle_number", "pass_number"],
            id = "looks"
        ),
        param("the-station-table", 29, ["station"], id="station-table"),
        param("means-parquet", 2, [], id="means")
    ]
)
def test_the_index_counts_each_tables_columns_and_names_the_shared_keys_it_holds(
    anchor  : str,
    columns : int,
    keys    : list[str]
):
    """
    Asserts that the index of the tables gives a table the count of its
    columns and each column the tables join on that it holds, in the order
    of the joins, and none where it holds no such column.
    """
    [table] = [
        table
        for one in SHIPPED.holdings
        for table in one.indexed([join["name"] for join in SHIPPED.joins])
        if table["anchor"] == anchor
    ]

    assert (table["columns"], table["keys"]) == (columns, keys)


@mark.parametrize("held", KINDS)
def test_the_document_lists_the_columns_of_every_table_each_kind_keeps(
    document : dict,
    held     : Holding
):
    """
    Asserts the document sets out each table a kind of data keeps with the
    columns its schema lists, under the schema's name.
    """
    [written] = [one for one in document["holdings"] if one["key"] == held.key]

    assert [(table["schema"], table["columns"]) for table in written["tables"]] == [
        (kept.model.__name__, Columns(model=kept.model).listed) for kept in held.tables
    ]


@mark.parametrize(
    "model",
    [
        param(kept.model, id=kept.model.__name__)
        for one in SHIPPED.holdings
        for kept in [*one.tables, *one.derived.values()]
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
    gives that column, so the overview's key says what every row holds
    there.
    """
    told   = {join["name"]: join["holds"] for join in document["joins"]}
    joined = [column for column in Columns(
        model = model
    ).listed if column["name"] in told]

    assert {column["name"]: column["holds"] for column in joined} == {
        column["name"]: told[column["name"]] for column in joined
    }


def test_the_passes_set_out_the_one_samples_table_without_a_heading():
    """
    Asserts the satellite passes' columns set out the one samples table
    every fetch keeps, under no heading of its own, since the passes keep no
    other table.
    """
    joined = SHIPPED.joined(holding("passes").page)

    assert holding("passes").sections(joined) == Columns(
        joined = joined,
        model  = SampleSchema
    ).table


@mark.parametrize(
    ("name", "held"),
    [
        param("cycle_number", {"l2": "attribute", "l3": "attribute"}, id="attribute"),
        param("calibration", {"l3": "variable"}, id="variable"),
        param("dac", {"l2": "expert", "l3": "variable"}, id="expert"),
        param("ssh_karin_quality", {"l2": "band"}, id="band"),
        param("file", None, id="read")
    ]
)
def test_the_samples_columns_name_how_each_level_holds_them(
    name : str,
    held : dict[str, str] | None
):
    """
    Asserts each column of the samples table names how a granule of each
    level holds its value, as the schema declares it, and a column the read
    writes on every row names none.
    """
    [column] = [one for one in Columns(
        model = SampleSchema
    ).listed if one["name"] == name]

    assert column.get("held") == held


def test_the_series_columns_set_the_means_and_the_air_under_their_own_files():
    """
    Asserts the gauge series' columns open on the series' own table,
    then the monthly means a NOAA station's fetch records, then its air
    temperature, each under the file holding it and the sentence its schema
    opens on.
    """
    joined = SHIPPED.joined(holding("series").page)

    assert holding("series").sections(joined).split("\n\n") == [
        Columns(joined=joined, model=SeriesSchema).table,
        f"{'#' * 3} `{CoopsSeries.means_name}`",
        DeclaredStep.summarized(MeansSchema.__doc__) + ".",
        Columns(joined=joined, model=MeansSchema).table,
        f"{'#' * 3} `{CoopsSeries.air_name}`",
        DeclaredStep.summarized(AirSchema.__doc__) + ".",
        Columns(joined=joined, model=AirSchema).table
    ]


def test_the_series_is_built_from_every_service_supplying_a_row_of_the_catalog(
    catalog: Catalog
):
    """
    Asserts the services the gauge series is built from are those whose
    `source` the shipped station table writes on its rows, so a gauge whose
    row one of them supplied reads its series from that service, beside the
    USGS Water Data API, which every row naming a `usgs_id` reads it from.
    """
    supplying = [one for one in SHIPPED.publishers if one.source]

    assert holding("series").built == [*(one.key for one in supplying), "USGS"]
    assert {one.source for one in supplying} == set(
        catalog.stations["source"].unique()
    )
    assert catalog.stations["usgs_id"].drop_nulls().len()


def test_the_services_table_links_each_record_beside_where_its_service_documents_it():
    """
    Asserts the records page's table of services names each service as it
    opens a row, each record it answers through linked to that record's
    section, and where the service documents them.
    """
    rows = Table.read(SHIPPED.services).rows

    assert [row[0] for row in rows] == [
        "The NERACOOS ERDDAP", "NOAA CO-OPS", "The USGS Water Data API",
        "PO.DAAC", "AVISO"
    ]
    assert [row[1] for row in rows] == [
        ", ".join(
            f"[`{record.__name__}`](#{record.__name__.lower()})"
            for record in one.records
        )
        for one in SHIPPED.publishers
    ]
    assert [row[2] for row in rows] == [one.documented for one in SHIPPED.publishers]


@mark.parametrize(
    "page, link",
    [
        param("stations.md", "series.md#a-noaa-station-s-reading", id="stations"),
        param("series.md", "#a-noaa-station-s-reading", id="series")
    ]
)
def test_each_page_naming_a_noaa_datum_links_the_one_account(link: str, page: str):
    """
    Asserts each Data page that names the datum a NOAA station's series is
    read on links the one account of it under The Gauge Series rather than
    telling it again.
    """
    assert f"]({link})" in (SHIPPED.overview.parent / page).read_text(encoding="utf-8")


def test_the_tracks_list_the_columns_the_schedule_reads_out_of_the_passes():
    """
    Asserts the satellite passes' page lists the columns of the nadir track
    a step reads out of every pass the fetch kept, from the schema the step
    checks it against.
    """
    joined = SHIPPED.joined(holding("passes").page)

    assert holding("passes").derived["tracks"].section(joined) == Columns(
        joined = joined,
        model  = TrackSchema
    ).table


@mark.parametrize("held", KINDS)
def test_each_kind_of_data_links_its_fetch_or_rebuild_to_the_command_line(
    held: Holding
):
    """
    Asserts each page explaining a kind of data links the section of the
    command page for the subcommand its task runs, which a task named for
    the data runs under the same words.
    """
    subcommand = held.task.removeprefix("data:").replace(":", "-")

    assert f"(../reproduce/commands.md#tidemark-{subcommand})" in held.page.read_text(
        encoding = "utf-8"
    )
