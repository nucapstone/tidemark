"""
Pins the records of what the package declares, covering the plain words
each field's type is written in on the records page, each service record's
section and fields, the station table's columns, and each table of the
identity page.
"""

from common.tables import tabulated
from inspect       import getmembers, isclass
from operator      import attrgetter
from pydantic      import BaseModel
from pytest        import fixture, mark, param

from tidemark.docs.records  import Attribute, Columns, Identity, Records
from tidemark.gauges        import schemas
from tidemark.gauges.frames import StationSchema


@fixture
def identity() -> Identity:
    """
    Builds the identity page's tables over the shipped palette.
    """
    return Identity()


def tabled(identity: Identity, name: str) -> str:
    """
    Reads what the identity page's region named `name` renders.

    Args:
        identity : The identity page's tables.
        name     : The region's name after the page's prefix.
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
            {"anyOf": [{"type": "number"}, {"type": "null"}]},
            "number or empty",
            id = "union"
        ),
        param(
            {"type": "array", "items": {"$ref": "#/$defs/CoopsEntry"}},
            "list of `CoopsEntry`",
            id = "list-of-records"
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
    [
        model
        for _, model in getmembers(schemas, isclass)
        if issubclass(model, BaseModel) and model.__module__ == schemas.__name__
    ],
    ids = attrgetter("__name__")
)
def test_every_record_no_other_extends_reaches_the_page_with_its_fields(
    model: type[BaseModel]
):
    """
    Asserts each record the catalog reads a response through has a section
    naming every one of its fields, and that a base record, which a reader
    never meets on its own, has none.
    """
    rendered = Records.documented().sections
    section  = rendered.partition(f"`{model.__name__}`\n")[2].partition("\n\n###")[0]

    if model.__subclasses__() or not model.model_fields:
        assert section == ""
    else:
        assert all(f"| `{name}` |" in section for name in model.model_fields)


def test_a_hue_only_a_label_wears_says_so_in_its_purpose(identity: Identity):
    """
    Asserts a label's hue closes its purpose on its appearing on a label
    alone, whereas a hue the site sets reads as declared.
    """
    rows = {row.split(" | ")[0]: row for row in tabled(identity, "hues").splitlines()}

    assert rows["| `heath`"] == (
        "| `heath` | `#c08597` | Heath | *The shell's pink, which appears on a "
        "label alone* |"
    )
    assert rows["| `chambray`"].endswith("| *A cool accent and a chart series* |")


def test_the_fields_name_each_documented_record_beside_its_types():
    """
    Asserts that `fields`, which the front page reads, names every record
    the reference documents, in the same order and each with every field it
    declares, and that each field of `CoopsStation` carries the type its row
    in the reference shows.
    """
    documented = Records.documented()
    written    = documented.fields

    assert list(written) == [record.model.__name__ for record in documented.records]
    assert all(
        written[record.model.__name__].keys() == record.model.model_fields.keys()
        for record in documented.records
    )
    assert all(
        f"| `{name}` | {kind} |" in documented.sections
        for name, kind in written["CoopsStation"].items()
    )


@mark.parametrize(
    "name, fields",
    [
        param("hues", ["hues", "labels"], id="hues"),
        param("neutrals", ["neutrals"], id="neutrals")
    ]
)
def test_each_identity_color_table_names_its_colors_beside_their_purpose(
    fields   : list[str],
    identity : Identity,
    name     : str
):
    """
    Asserts a table of declared colors holds one row per color in the order
    the palette declares them, each giving its token, its hex, its name, and
    its purpose.
    """
    tabulated(
        headers = "| **Token** | **Hex** | **Name** | **Purpose** |",
        keys    = [key for field in fields for key in getattr(identity.palette, field)],
        rendered = tabled(identity, name)
    )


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


@mark.parametrize(
    "name, row",
    [
        param(
            "shown",
            "| `celadon` | `celadon-ink` `#4c6d59` | `celadon` `#8cc5a3` |",
            id = "shown"
        ),
        param(
            "text",
            "| `celadon` | `celadon-deep` `#364f40` | `celadon` `#8cc5a3` |",
            id = "text"
        )
    ]
)
def test_each_identity_step_table_names_every_color_under_both_schemes(
    identity : Identity,
    name     : str,
    row      : str
):
    """
    Asserts a step table carries one row per color its roles name, each
    giving the step the color takes on the light and then the dark ground.
    """
    rendered = tabled(identity, name)

    tabulated(
        headers  = "| **Color** | **Light** | **Dark** |",
        keys     = list(getattr(identity.palette.roles, name)),
        rendered = rendered
    )
    assert row in rendered.splitlines()


def test_the_identity_marks_table_names_each_mark_beside_the_colors_it_sets(
    identity: Identity
):
    """
    Asserts the marks table gives each mark's file, what it draws, and each
    color its fills take as the token beside the hex, which the title's
    letters read from as Toronto Haze.
    """
    rendered = tabled(identity, "emblems")

    assert "| `docs/assets/title.svg` | The name, with the monogram" in rendered
    assert "`toronto` `#5069ad`, `toronto-haze` `#8792ac` |" in rendered


def test_the_identity_ramp_table_writes_each_step_beside_the_css_deriving_it(
    identity: Identity
):
    """
    Asserts the ramp table carries one row per step, each with its hex and
    its name beside the expression that derives it from its color.
    """
    rendered = tabled(identity, "ramps")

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
    Asserts the roles table names each role that holds one color per scheme
    beside its meaning and its color under the light and the dark scheme,
    with each translucent role written as the share of its color each scheme
    lays down, a role it lays named by the color that role takes under each
    scheme.
    """
    rows = {row.split(" | ")[0]: row for row in tabled(identity, "roles").splitlines()}

    assert rows["| `link`"] == (
        "| `link` | *A link at rest* | `toronto` `#5069ad` | "
        "`toronto-mid` `#7c91c4` |"
    )
    assert rows["| `rule`"].endswith(
        "| `muted` `#999999` at 40% | `muted` `#999999` at 30% |"
    )
    assert rows["| `sheer`"].endswith(
        "| `raised` `#f8f8f6` at 75% | `raised` `#232323` at 75% |"
    )
    assert [row for row in rows if "celadon-shown" in row] == []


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


def test_the_station_table_names_every_column_with_its_prose():
    """
    Asserts the table carries one row per declared column beneath its two
    header rows, in the order the table writes them, and that no cell is
    empty, since an empty cell reads to a visitor as an omission.
    """
    tabulated(
        headers  = "| **Column** | **Holds** | **Filled From** |",
        keys     = StationSchema.columns(),
        rendered = Columns(model=StationSchema).table
    )
