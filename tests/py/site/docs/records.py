"""
Pins the records of what the package declares, covering the plain words
each field's type is written in on the records page, each service record's
section and fields, the columns of each table the Data pages set out, and
each table of the identity page.
"""

from common.tables import tabulated
from inspect       import getmembers, isclass
from pydantic      import BaseModel
from pytest        import fixture, mark, param
from re            import MULTILINE, findall

from tidemark.site.docs.holdings    import Holdings
from tidemark.site.docs.outputs     import Table
from tidemark.site.docs.records     import Attribute, Columns, Identity, Record, Records
from tidemark.sources.gauges        import schemas
from tidemark.sources.gauges.frames import StationSchema, TableSchema
from tidemark.sources.swot          import aviso, schemas as swot
from tidemark.sources.swot.frames   import TrackSchema
from tidemark.sources.swot.schemas  import Granule, OpendapPass

# `RECORDS` holds every record `tidemark.sources.gauges.schemas` and
# `tidemark.sources.swot.schemas` declare, the base records and the requests a SWOT
# fetch builds rather than reads among them.
RECORDS = [
    model
    for module in (schemas, swot)
    for _, model in getmembers(module, isclass)
    if issubclass(model, BaseModel) and model.__module__ == module.__name__
]

# `KEPT` holds the schema of every table `Holdings.shipped` declares.
KEPT = [
    kept.model
    for holding in Holdings.shipped().holdings
    for kept in holding.tables
]

# `ANSWERED` holds the records a service answers with, every gauge record carrying
# fields that no other record extends beside the two a SWOT fetch reads.
ANSWERED = [
    model
    for model in RECORDS
    if model.model_fields
    and not model.__subclasses__()
    and (model.__module__ == schemas.__name__ or model in (Granule, OpendapPass))
]
# `DOCUMENTED` holds every record the records page documents, built once for every
# case that reads it.
DOCUMENTED = Records.documented()


@fixture(scope="module")
def identity() -> Identity:
    """
    Builds the identity page's tables over the shipped palette once for
    every case below, each of which only reads it.
    """
    return Identity()


def tabled(identity: Identity, name: str) -> str:
    """
    Reads what the identity page's region named `name` renders.

    Args:
        identity: The identity page's tables.
        name: The region's name after the page's prefix.
    """
    return next(
        region
        for region in identity.regions()
        if region.name == f"{Identity.prefix}{name}"
    ).rendered()


@mark.parametrize(
    "schema, expected",
    [
        param({"type": "string"}, "text", id="text"),
        param({"format": "date", "type": "string"}, "date", id="format"),
        param(
            {"format": "date-time", "type": "string"},
            "date and time",
            id = "date-time"
        ),
        param(
            {"anyOf": [{"type": "number"}, {"type": "null"}]},
            "number or empty",
            id = "union"
        ),
        param(
            {"type": "array", "items": {"$ref": "#/$defs/CoopsEntry"}},
            "list of `CoopsEntry`",
            id = "list-of-records"
        ),
        param(
            {"type": "object", "additionalProperties": {"type": "number"}},
            "map from text to number",
            id = "map"
        )
    ]
)
def test_a_json_schema_type_reads_in_plain_words(expected: str, schema: dict):
    """
    Asserts the type column names what a field holds the way a reader would
    say it rather than in JSON Schema's own vocabulary.
    """
    assert Attribute(declared=schema).kind == expected


@mark.parametrize(
    "model",
    [param(model, id=model.__name__) for model in RECORDS if model not in ANSWERED]
)
def test_a_record_no_service_answers_with_takes_no_section(model: type[BaseModel]):
    """
    Asserts that a record another extends, one declaring no field, or one
    the SWOT fetch builds rather than reads, such as the request it records,
    is not among the records the page documents, since a reader never meets
    it on its own.
    """
    assert model not in {record.model for record in DOCUMENTED.records}


@mark.parametrize(
    ("model", "field"),
    [
        param(model, field, id=f"{model.__name__}.{field}")
        for model in ANSWERED
        for field in model.model_fields
    ]
)
def test_every_field_of_a_record_a_service_answers_with_reaches_its_section(
    field : str,
    model : type[BaseModel]
):
    """
    Asserts each field of a record a service's response is read through has
    a row in that record's section of the page, beside the type `fields`,
    which the front page reads, names for it.
    """
    (record,) = [one for one in DOCUMENTED.records if one.model is model]

    assert f"| `{field}` | {record.fields[field]} |" in record.section


@mark.parametrize(
    "record",
    [param(record, id=record.model.__name__) for record in DOCUMENTED.records]
)
def test_the_fields_name_every_field_each_documented_record_declares(record: Record):
    """
    Asserts that `fields` names exactly the fields each record the reference
    documents declares.
    """
    assert record.fields.keys() == record.model.model_fields.keys()


def test_a_column_the_tables_join_on_takes_the_words_joined_gives_it():
    """
    Asserts a written table sets the words `joined` gives a column the
    tables join on in place of that column's own description, and leaves
    every other column described as its schema declares it.
    """
    columns = Columns(joined={"pass_number": "A shared key"}, model=TrackSchema)

    assert {row[0]: row[1] for row in Table.read(columns.table).rows} == {
        f"`{column['name']}`": "*A shared key*"
        if column["name"] == "pass_number"
        else f"*{column['holds']}*"
        for column in columns.listed
    }


def test_the_identity_faces_table_links_each_face_and_its_package(identity: Identity):
    """
    Asserts the faces table runs from the title face down to the numerals,
    each row linking the face to the page that shows it and its package to
    Fontsource's own page for it.
    """
    _, _, *rows = tabled(identity, "faces").splitlines()

    assert [row.split(" | ")[0] for row in rows] == [
        "| [Young Serif](https://fonts.google.com/specimen/Young+Serif)",
        "| [Literata](https://fonts.google.com/specimen/Literata)",
        "| [JetBrains Mono](https://www.jetbrains.com/lp/mono/)"
    ]
    assert rows[1].endswith(
        "[`@fontsource-variable/literata`](https://fontsource.org/fonts/literata) |"
    )


def test_the_identity_marks_table_names_each_mark_beside_the_colors_it_sets(
    identity: Identity
):
    """
    Asserts the marks table gives each mark's file, what it draws, and
    each color its fills take as the token beside the hex, once each and in
    alphabetical order, the touch icon among the marks.
    """
    rendered = tabled(identity, "emblems")

    assert "| `docs/assets/identity/title.svg` | The name with the monogram as its m" in rendered
    assert "| `docs/assets/identity/touch.svg` | The monogram alone in Cararra" in rendered
    assert "`ground` `#f2f1ee`, `toronto` `#5069ad` |" in rendered


def test_the_identity_palette_table_names_every_color_beside_its_purpose(
    identity: Identity
):
    """
    Asserts the palette region opens on a table holding one row per declared
    color in the order the palette's groups set them out, each giving its
    token, its hex, its name, and its purpose.
    """
    tabulated(
        headers  = "| **Token** | **Hex** | **Name** | **Purpose** |",
        keys     = [*group.colors for group in identity.palette.groups],
        rendered = tabled(identity, "palette").split("\n\n")[0]
    )


def test_the_identity_ramp_table_writes_each_ramp_step_beside_the_css_deriving_it(
    identity: Identity
):
    """
    Asserts the palette region closes on a table carrying one row per ramp
    step, each with its hex and its name beside the expression that derives
    it from its color.
    """
    rendered = tabled(identity, "palette").split("\n\n")[1]

    tabulated(
        headers  = "| **Token** | **Hex** | **Name** | **Mix** |",
        keys     = list(identity.palette.expressions),
        rendered = rendered
    )
    assert (
        "| `toronto-haze` | `#8792ac` | Toronto Haze | "
        "`oklch(from color-mix(in oklch, #5069ad, white 27%) l calc(c * 0.5) h)` |"
    ) in rendered.splitlines()


def test_the_identity_roles_table_writes_each_role_under_each_scheme(
    identity: Identity
):
    """
    Asserts the roles table names each role beside its meaning and its color
    under the light and the dark scheme, with each translucent role written
    as the share of its color each scheme lays down, a role it lays named by
    the color that role takes under each scheme, and each color's shown and
    text ramp steps following the named roles, each saying what a page sets
    in it.
    """
    roles    = identity.palette.roles
    rendered = tabled(identity, "roles")
    rows     = {row.split(" | ")[0]: row for row in rendered.splitlines()}

    tabulated(
        headers = "| **Role** | **Meaning** | **Light** | **Dark** |",
        keys    = [
            *roles.named,
            *(name for name in roles.pairs if name not in roles.named)
        ],
        rendered = rendered
    )

    assert rows["| `link`"] == (
        "| `link` | *A link at rest* | `toronto-deep` `#37497b` | "
        "`toronto-pale` `#9babd3` |"
    )
    assert rows["| `rule`"].endswith(
        "| `muted` `#999999` at 40% | `muted` `#999999` at 30% |"
    )
    assert rows["| `sheer`"].endswith(
        "| `raised` `#f8f8f6` at 75% | `raised` `#232323` at 75% |"
    )
    assert rows["| `celadon-shown`"] == (
        "| `celadon-shown` | *A pin, a trace, or another shape set in Celadon* | "
        "`celadon-ink` `#4c6d59` | `celadon` `#8cc5a3` |"
    )
    assert rows["| `celadon-text`"] == (
        "| `celadon-text` | *Words set in Celadon* | `celadon-deep` `#364f40` | "
        "`celadon` `#8cc5a3` |"
    )


def test_the_identity_series_numbers_each_hue_in_the_order_a_chart_takes_it(
    identity: Identity
):
    """
    Asserts the series list numbers each hue from one in the order the
    palette gives a chart, naming it beside its token and its hex.
    """
    listed = tabled(identity, "series").splitlines()

    assert len(listed) == len(identity.palette.series)
    assert listed[0] == "1. Toronto `toronto` `#5069ad`"


def test_the_palette_tables_leave_out_the_hues_only_a_label_wears(identity: Identity):
    """
    Asserts neither palette table carries a hue only a label wears, whereas
    a hue the site sets reads as declared.
    """
    rendered = tabled(identity, "palette")
    rows     = {row.split(" | ")[0]: row for row in rendered.splitlines()}

    assert not [name for name in identity.palette.labels if f"`{name}`" in rendered]
    assert rows["| `chambray`"].endswith("| *A cool accent and a chart series* |")


def test_the_records_page_sets_the_gauge_services_records_first():
    """
    Asserts every record the gauge services answer with comes ahead of the
    records the Level 2 SWOT fetch reads, and those ahead of the record the
    Level 3 fetch reads, so each service's records sit together.
    """
    modules = [record.model.__module__ for record in Records.documented().records]

    assert modules == sorted(
        modules,
        key = [schemas.__name__, swot.__name__, aviso.__name__].index
    )


@mark.parametrize(
    "model, headers",
    [
        param(
            model,
            "| **Column** | **Holds** |"
            + (" **Filled From** |" if model is StationSchema else ""),
            id = model.__name__
        )
        for model in KEPT
    ]
)
def test_each_table_lists_every_column_beside_what_it_holds(
    headers : str,
    model   : type[TableSchema]
):
    """
    Asserts a table carries one row per declared column beneath its header
    rows, in the order the table writes them, with no empty cell, since an
    empty cell reads to a visitor as an omission. The table adds the service
    that fills each column only where its schema names one, as the station
    table's schema does.
    """
    tabulated(
        headers  = headers,
        keys     = model.columns(),
        rendered = Columns(model=model).table
    )


@mark.parametrize(
    "model, filled",
    [param(model, model is StationSchema, id=model.__name__) for model in KEPT]
)
def test_the_listed_columns_name_the_service_wherever_the_schema_names_one(
    filled : bool,
    model  : type[TableSchema]
):
    """
    Asserts the columns the site reads come in the order the table writes
    them, each naming the service that fills it wherever the schema names
    one, which the station table's schema does for every column and no other
    schema does for any.
    """
    listed = Columns(model=model).listed

    assert [column["name"] for column in listed] == model.columns()
    assert {"filled" in column for column in listed} == {filled}


def test_the_region_heads_each_documented_record_once_in_order():
    """
    Asserts the region the records page carries sets out the section
    of every record the reference documents once, in the order they are
    documented.
    """
    assert findall(r"^### `(.+)`$", DOCUMENTED.sections, MULTILINE) == [
        record.model.__name__ for record in DOCUMENTED.records
    ]
