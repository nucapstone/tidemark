"""
Pins the records of what the package declares, covering the plain words
each field's type is written in on the records page, each service record's
section and fields, and the station table's columns.
"""

from common.tables import tabulated
from inspect       import getmembers, isclass
from operator      import attrgetter
from pydantic      import BaseModel
from pytest        import mark, param

from tidemark.docs.records  import Attribute, Columns, Records
from tidemark.gauges        import schemas
from tidemark.gauges.frames import StationSchema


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
