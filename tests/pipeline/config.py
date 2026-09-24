"""
Pins `PipelineConfig`'s contract, covering the `pyproject.toml` table it
reads, the precedence a typed value takes over that table, the keys and the
values it refuses, the defaults it falls back to, the bound each distance
carries, the edges a search box has to run between, the settings the search
arguments are derived from, the order a list of names has to hold, and the
kebab-case spelling each field takes in the file.
"""

from contextlib import chdir
from pathlib    import Path
from pydantic   import TypeAdapter, ValidationError
from pytest     import mark, param, raises

from tidemark.pipeline.config import Names, PipelineConfig, Reference, to_kebab
from tidemark.storage.cache   import Store


def settings(table: str):
    """
    Writes a `pyproject.toml` beside the package's own `data/` whose
    `[tool.tidemark]` table holds `table`.

    Args:
        table: The lines of the table, each a kebab-case key and its value.
    """
    (Store.repository() / "pyproject.toml").write_text(
        f"[tool.tidemark]\n{table}\n",
        encoding = "utf-8"
    )


def test_a_coast_distance_reaching_the_radius_is_refused(data: Store):
    """
    Asserts that a coast distance at or above the search radius is reported
    against the pair, since a sample sits within the radius of a gauge on
    the coast and so can never be further from the coast than the radius.
    """
    assert PipelineConfig(min_coast_distance_m=400, radius_m=500).radius_m == 500

    with raises(ValidationError, match="no sample can satisfy both"):
        PipelineConfig(min_coast_distance_m=500, radius_m=500)


def test_a_name_outside_the_shape_earthdata_registers_is_refused(data: Store):
    """
    Asserts that a collection name carrying a character no Earthdata short
    name uses is reported against the setting.
    """
    with raises(ValidationError, match="String should match pattern"):
        PipelineConfig(collection_short_name="SWOT L2 LR SSH")


@mark.parametrize(
    "names",
    [
        param(["ssha_karin", "ssh_karin"], id="unsorted"),
        param(["ssh_karin", "ssh_karin"], id="repeated")
    ]
)
def test_a_list_of_names_out_of_sorted_order_is_refused(names: list[str]):
    """
    Asserts that `Names` refuses a list unless it holds each name once and
    in sorted order, which a list made from a set usually does not.
    """
    with raises(ValidationError, match="each name once, in sorted order"):
        TypeAdapter(Names).validate_python(names)


def test_a_quality_the_product_never_publishes_is_refused(data: Store):
    """
    Asserts that a flag outside the four the SWOT handbook names is reported
    against the setting.
    """
    with raises(ValidationError, match="'bad', 'degraded', 'good' or 'suspect'"):
        PipelineConfig(quality_flag="excellent")


@mark.parametrize("field", ["min_coast_distance_m", "radius_m"])
def test_a_distance_below_zero_is_refused(data: Store, field: str):
    """
    Asserts that both distances share the bound the `Meters` alias declares,
    so a negative radius is reported where it is set rather than selecting
    no sample at all.
    """
    with raises(ValidationError, match="greater than or equal to 0"):
        PipelineConfig(**{field: -1})


@mark.parametrize(
    "field, key",
    [
        ("bounding_box",          "bounding-box"),
        ("collection_short_name", "collection-short-name"),
        ("collection_version",    "collection-version"),
        ("min_coast_distance_m",  "min-coast-distance-m"),
        ("quality_flag",          "quality-flag"),
        ("radius_m",              "radius-m"),
        ("reference",             "reference")
    ]
)
def test_field_names_carry_their_kebab_key(field: str, key: str):
    """
    Asserts that each field's alias is the kebab-case key the
    `[tool.tidemark]` table spells it with.
    """
    assert to_kebab(field)                          == key
    assert PipelineConfig.model_fields[field].alias == key


def test_a_setting_cannot_move_once_it_is_read(data: Store):
    """
    Asserts that the settings are frozen, so no step reading them can move a
    value another step has already read.
    """
    with raises(ValidationError, match="frozen"):
        PipelineConfig().radius_m = 10


@mark.parametrize("named", ["bad", "degraded", "good", "suspect"])
def test_each_quality_the_handbook_names_is_accepted(data: Store, named: str):
    """
    Asserts that each of the four qualities the SWOT handbook names reaches
    the setting.
    """
    assert PipelineConfig(quality_flag=named).quality_flag == named


def test_a_typed_value_outranks_the_file(data: Store):
    """
    Asserts that a value passed in, which is what a `--radius-m` flag
    supplies, wins over the file while the rest of the table still applies.
    """
    settings("radius-m = 250\nmin-coast-distance-m = 40")
    config = PipelineConfig(radius_m=1234)

    assert config.radius_m             == 1234
    assert config.min_coast_distance_m == 40


def test_falls_back_to_the_defaults_without_a_file(data: Store):
    """
    Asserts that a run finding no `pyproject.toml` beside the package's own
    `data/` takes every field's own default.
    """
    config = PipelineConfig()

    assert config.collection_short_name == "SWOT_L2_LR_SSH_EXPERT_D"
    assert config.radius_m              == 5000
    assert config.reference             is Reference.NAVD88


def test_reads_the_table(data: Store):
    """
    Asserts that a field the `[tool.tidemark]` table sets reaches the model
    and that a field the table leaves out keeps its default.
    """
    settings('radius-m = 250\nreference = "ellipsoid"')
    config = PipelineConfig()

    assert config.radius_m             == 250
    assert config.reference            is Reference.ELLIPSOID
    assert config.min_coast_distance_m == 0


@mark.parametrize(
    "edges, complaint",
    [
        ((-66.8, 43.0, -71.2, 45.2), "east edge has to sit east"),
        ((-71.2, 45.2, -66.8, 43.0), "north edge has to sit north"),
        ((-200.0, 43.0, -66.8, 45.2), "greater than or equal to -180"),
        ((-71.2, 43.0, 200.0, 45.2), "less than or equal to 180"),
        ((-71.2, -100.0, -66.8, 45.2), "greater than or equal to -90"),
        ((-71.2, 43.0, -66.8, 100.0), "less than or equal to 90")
    ],
    ids = ["swapped-east", "swapped-north", "west", "east", "south", "north"]
)
def test_a_box_that_covers_no_ground_is_refused(
    complaint : str,
    data      : Store,
    edges     : tuple
):
    """
    Asserts that a box whose edges are swapped, or whose edge falls outside
    the degrees a coordinate runs to, is reported against the setting rather
    than returning no granule from the search.
    """
    with raises(ValidationError, match=complaint):
        PipelineConfig(bounding_box=edges)


def test_refuses_a_key_the_model_does_not_declare(data: Store):
    """
    Asserts that `extra="forbid"` turns a misspelled or retired key in the
    table into an error rather than a silently ignored line.
    """
    settings("radius-km = 5")

    with raises(ValidationError, match="radius-km"):
        PipelineConfig()


def test_the_box_stays_a_tuple_that_names_its_edges(data: Store):
    """
    Asserts that the box unpacks positionally in the west, south, east, and
    north order `earthaccess.search_data` reads, while naming each edge, so
    the same value serves a library call and a reader.
    """
    box = PipelineConfig().bounding_box

    assert isinstance(box, tuple)
    assert tuple(box)  == (-71.2, 43.0, -66.8, 45.2)
    assert box.west    == -71.2
    assert box.south   == 43.0
    assert box.east    == -66.8
    assert box.north   == 45.2


def test_the_file_is_read_from_the_install_record(data: Store, tmp_path: Path):
    """
    Asserts that the table is read from the `pyproject.toml` beside the
    package's own `data/` rather than from the working directory, so a run
    from a subdirectory reads the same choices.
    """
    settings("radius-m = 375")
    elsewhere = tmp_path / "elsewhere"
    elsewhere.mkdir()

    with chdir(elsewhere):
        assert PipelineConfig().radius_m == 375


def test_the_names_sorted_returns_are_accepted():
    """
    Asserts that `Names` accepts, unchanged, the list `sorted(...)` returns
    for a set of names.
    """
    names = sorted({"ssh_karin", "ssha_karin", "time"})

    assert TypeAdapter(Names).validate_python(names) == names


def test_the_search_arguments_travel_with_the_dump(data: Store):
    """
    Asserts that the arguments a granule search sends are derived from the
    three settings they read and that the dump carries them, which is what a
    computed field gives that a plain property does not.
    """
    config = PipelineConfig(collection_version="D")

    assert config.search == {
        "short_name"   : "SWOT_L2_LR_SSH_EXPERT_D",
        "version"      : "D",
        "bounding_box" : (-71.2, 43.0, -66.8, 45.2)
    }
    assert config.model_dump()["search"] == config.search
