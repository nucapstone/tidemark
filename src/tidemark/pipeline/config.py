"""
Defines `PipelineConfig`, which holds every setting the analysis reads as
a field with a default and a note on where that default comes from. Every
analysis step that lists `config` among its arguments receives the same
`PipelineConfig`.

`tidemark run` and `tidemark cache` each take the settings as an argument,
which cyclopts renders as one command-line flag per field. A setting is also
read from a `[tool.tidemark]` table in the repository's `pyproject.toml`
where that table sets it, and keeps its own default otherwise.
"""

from enum              import StrEnum, auto
from pydantic          import Field
from pydantic_settings import BaseSettings, PydanticBaseSettingsSource, SettingsConfigDict
from pydantic_settings.sources import PyprojectTomlConfigSettingsSource
from typing import Annotated

from tidemark.storage.cache import Store

type Meters = Annotated[int, Field(ge=0)]


def to_kebab(field: str) -> str:
    """
    Returns `field` with each underscore replaced by a hyphen, which is how
    every key in the `[tool.tidemark]` table is spelled.
    """
    return field.replace("_", "-")


class Reference(StrEnum):
    """
    Names the height reference a SWOT height and a gauge reading are both
    converted to before they are compared.

    - `ELLIPSOID` converts the gauge reading to a height above the WGS 84
      ellipsoid, which is the ellipsoid the SWOT product reports its own
      heights against
    - `NAVD88` converts the SWOT height to NAVD 88, first from the ITRF14
      frame to NAD 83(2011), and then through the GEOID18 model

    JPL's `SWOT Reference Frame, Geodetic Coordinates, Reference Surfaces,
    and Tides` states that SWOT products through Version D adopt ITRF14 as
    their reference frame and WGS 84 as their reference ellipsoid. NGS's
    GEOID18 computation page gives NAD 83(2011) as the frame the model reads
    its input coordinates in over the conterminous United States, which is
    why the conversion passes through that frame rather than reaching NAVD
    88 from ITRF14 directly.
    """

    ELLIPSOID = auto()
    NAVD88    = auto()


class PipelineConfig(BaseSettings):
    """
    Holds the settings every analysis step after the fetch reads.

    A value passed on the command line takes precedence over the same
    setting in `pyproject.toml`, so a single run can change one setting
    without editing the file.
    """

    model_config = SettingsConfigDict(
        alias_generator  = to_kebab,
        extra            = "forbid",
        populate_by_name = True,
        pyproject_toml_table_header = ("tool", "tidemark"),
        use_attribute_docstrings    = True
    )

    bounding_box: tuple[float, float, float, float] = (-71.2, 43.0, -66.8, 45.2)
    """
    The box the SWOT search covers, given as its west, south, east, and north
    edges in decimal degrees, which is the order `earthaccess.search_data` and
    `harmony.BBox` both take. The default box covers the Maine coast from
    Eastport to Wells.
    """

    collection_short_name: str = "SWOT_L2_LR_SSH_EXPERT_D"
    """
    The Earthdata name of the SWOT data collection every granule is taken
    from. The default names PO.DAAC's `SWOT Level 2 KaRIn Low Rate Sea
    Surface Height Data Product - Expert, Version D`, which carries every
    variable the mission publishes for a pass beside the corrections
    applied to it, chosen while the choice among SWOT's products is still
    open.
    """

    collection_version: str = "D"
    """
    The version of the collection that Earthdata publishes, which the granule
    search sends beside the collection's name. PO.DAAC ends each Version D
    collection's short name with the same letter this setting carries, so
    moving to a later version changes both this setting and the name above.
    """

    min_coast_distance_m: Meters = 0
    """
    The distance in meters from the nearest coast that a SWOT sample has to
    exceed to be compared against a gauge. The default of zero admits every
    sample until a distance is measured from the data.
    """

    quality_flag: str = "good"
    """
    The value of the SWOT product's sea surface height quality flag that a
    sample has to carry to be compared against a gauge. The value is the name
    the flag's `flag_meanings` attribute gives it, such as `good`, rather than
    the number stored beneath that name.
    """

    radius_m: Meters = 5000
    """
    The distance in meters from a gauge within which a SWOT sample is compared
    against that gauge. The default of 5,000 meters is a placeholder rather
    than a measured choice, and the distance that lands here is the one the
    comparison settles by testing a range of distances against the data.
    """

    reference: Reference = Reference.NAVD88
    """
    The height reference both readings are converted to before they are
    compared. The default is NAVD 88, which the gauge records already use, and
    it stands until converting one gauge's record in both directions shows
    which direction to use.
    """

    @classmethod
    def settings_customise_sources(
        cls,
        settings_cls  : type[BaseSettings],
        *,
        init_settings : PydanticBaseSettingsSource,
        **_
    ) -> tuple[PydanticBaseSettingsSource, ...]:
        """
        Returns the places a setting is read from, the command line first
        and `pyproject.toml` second, leaving out the environment variables
        and `.env` file that pydantic-settings reads by default.

        The `pyproject.toml` this reads is the one in the clone the package
        was installed from, which `Store.repository` resolves through the
        same install record that locates `data/`, rather than one in the
        current working directory, which is where pydantic-settings looks by
        default. A path carrying no `pyproject.toml` leaves every setting on
        its own default.
        """
        return (
            init_settings,
            PyprojectTomlConfigSettingsSource(
                settings_cls,
                Store.repository() / "pyproject.toml"
            )
        )
