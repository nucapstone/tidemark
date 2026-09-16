"""
Pins `PipelineConfig`'s contract, covering the manifest table it reads, the
precedence a typed value takes over that table, the keys it refuses, the
defaults it falls back to, and the kebab-case spelling each field carries
in `pyproject.toml`.
"""

from contextlib import chdir
from pathlib    import Path
from pydantic   import ValidationError
from pytest     import mark, raises

from tidemark.config   import PipelineConfig, Reference, to_kebab


def test_a_typed_value_outranks_the_manifest(root: Path):
    """
    Asserts that a value passed in, which is what a `--config.radius-m`
    flag supplies, wins over the manifest while the rest of the table still
    applies.
    """
    write_manifest(root, "radius-m = 250\nmin-coast-distance-m = 40")
    config = PipelineConfig(radius_m=1234)

    assert config.radius_m             == 1234
    assert config.min_coast_distance_m == 40


def test_falls_back_to_the_defaults_without_a_manifest(root: Path):
    """
    Asserts that a run finding no manifest, which is what an install from a
    built wheel leaves, takes every field's own default.
    """
    config = PipelineConfig()

    assert config.collection_short_name == "SWOT_L2_LR_SSH_EXPERT_D"
    assert config.radius_m              == 5000
    assert config.reference             is Reference.NAVD88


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


def test_reads_the_manifest_table(root: Path):
    """
    Asserts that a field the `[tool.tidemark]` table sets reaches the model
    and that a field the table leaves out keeps its default.
    """
    write_manifest(root, 'radius-m = 250\nreference = "ellipsoid"')
    config = PipelineConfig()

    assert config.radius_m             == 250
    assert config.reference            is Reference.ELLIPSOID
    assert config.min_coast_distance_m == 0


def test_refuses_a_key_the_model_does_not_declare(root: Path):
    """
    Asserts that `extra="forbid"` turns a misspelled or retired key in the
    manifest into an error rather than a silently ignored line.
    """
    write_manifest(root, "radius-km = 5")

    with raises(ValidationError, match="radius-km"):
        PipelineConfig()


def test_the_manifest_is_read_from_the_install_record(root: Path, tmp_path: Path):
    """
    Asserts that the table is read from the manifest beside the package's
    own `data/` rather than from the working directory, so a run from a
    subdirectory reads the same choices.
    """
    write_manifest(root, "radius-m = 375")
    elsewhere = tmp_path / "elsewhere"
    elsewhere.mkdir()

    with chdir(elsewhere):
        assert PipelineConfig().radius_m == 375


def write_manifest(root: Path, table: str):
    """
    Writes a manifest under `root` whose `[tool.tidemark]` table holds
    `table`.

    Args:
        root  : The directory `tidemark.cache.data` sits beneath.
        table : The lines of the table, each a kebab-case key and its value.
    """
    (root / "pyproject.toml").write_text(
        f"[tool.tidemark]\n{table}\n",
        encoding = "utf-8"
    )
