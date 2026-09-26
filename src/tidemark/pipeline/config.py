"""
Defines `PipelineConfig`, which holds every setting the analysis reads as
a field with a default, a note on where that default comes from, and the
bound or the closed set of values it accepts. Every analysis step that lists
`config` among its arguments receives the same `PipelineConfig`.

`tidemark run` takes the settings as an argument, which cyclopts renders as
one command-line flag per field, reading each field's constraints and its
description to check a typed value and to write its help. A setting is also
read from a `[tool.tidemark]` table in the repository's `pyproject.toml`
where that table sets it, and keeps its own default otherwise.

`Span` holds the first and the last day a fetch covers, and names the
directory that fetch caches into. A field typed `Days` holds a span and
refuses one that ends before it starts.
"""

from datetime          import UTC, date, datetime, time, timedelta
from enum              import StrEnum, auto
from polars            import Expr, String, all_horizontal, col
from pydantic          import AfterValidator, Field, StringConstraints, computed_field, field_validator, model_validator
from pydantic_settings import BaseSettings, PydanticBaseSettingsSource
from pydantic_settings.sources import PyprojectTomlConfigSettingsSource
from typing import Annotated, NamedTuple, Self

from tidemark.storage.cache import Store

type Days       = Annotated[Span, AfterValidator(Span.ordered)]
type Identifier = Annotated[str, StringConstraints(pattern=r"^[A-Za-z0-9_.]+$")]
type Latitude   = Annotated[float, Field(ge=-90, le=90)]
type Longitude  = Annotated[float, Field(ge=-180, le=180)]
type Meters     = Annotated[int, Field(ge=0)]
type Names      = Annotated[list[Identifier], AfterValidator(ordered)]


class Quality(StrEnum):
    """
    The quality a SWOT sample carries, which is the name the product's own
    quality flag gives it rather than the number stored beneath that name.

    JPL's `SWOT Science Data Products User Handbook`, JPL D-109532, states
    in Good, Suspect, Degraded, and Bad Quality that the quality flags
    on a KaRIn low rate product indicate good, suspect, degraded, and bad
    measurements, and that a good value is the one a reader would normally
    use. The Level 2 low rate sea surface height product this analysis reads
    is a KaRIn low rate product, so these four are the whole set a sample's
    flag names.
    """

    BAD      = auto()
    DEGRADED = auto()
    GOOD     = auto()
    SUSPECT  = auto()

    @classmethod
    def banded(cls, flag: str) -> Expr:
        """
        Reads the quality band each value of the bit mask in `flag` falls
        in, where JPL D-56407 reads 0 as good, a value below 2**30 as
        suspect, one below 2**31 as degraded, and any larger one as bad.

        Returns:
            The band as text, empty wherever the flag holds nothing.
        """
        return col(flag).cut(
            [0, 2**30 - 1, 2**31 - 1],
            labels = [cls.GOOD, cls.SUSPECT, cls.DEGRADED, cls.BAD]
        ).cast(String)


def to_kebab(field: str) -> str:
    """
    Returns `field` with each underscore replaced by a hyphen, which is how
    every key in the `[tool.tidemark]` table is spelled.
    """
    return field.replace("_", "-")


# The functional form declares the same class a class body would, and it is what
# holds `Box`'s edges and `Span`'s days in the order each docstring names, since
# `unsorted-positionals` reports fields a class body lists out of alphabetical
# order and reads no skip marker. Each subclasses that form, which leaves its
# class body free to add a property.
class Box(
    NamedTuple(
        "Box",
        [
            ("west", Longitude),
            ("south", Latitude),
            ("east", Longitude),
            ("north", Latitude)
        ]
    )
):
    """
    The edges of the box a granule search covers, in decimal degrees and in
    the order `earthaccess.search_data` and `harmony.BBox` both read them.

    A `NamedTuple` names each edge while staying a tuple, so the box unpacks
    positionally into either call and names its own edges wherever a reader
    would otherwise count positions.
    """

    # No instance dictionary, so a box holds its four edges and nothing else.
    __slots__ = ()

    @property
    def inside(self) -> Expr:
        """
        Matches a row whose `longitude` and `latitude` columns, both in
        decimal degrees, sit inside the box, its edges included.
        """
        return all_horizontal(
            col("longitude").is_between(self.west, self.east),
            col("latitude").is_between(self.south, self.north)
        )


class Span(NamedTuple("Span", [("start", date), ("end", date)])):
    """
    The first and the last day a fetch covers, both counted in UTC, in the
    order `earthaccess.search_data` reads a `temporal` range, which includes
    the whole of both days, so the span passes to that call unchanged.

    `name` gives the directory the fetch caches into, so a cache path and
    the task that fills it spell the span alike, `instants` gives the two
    instants that bound it, and `ordered` checks the span on behalf of any
    field typed `Days`.
    """

    # No instance dictionary, so a span holds its two days and nothing else.
    __slots__ = ()

    @property
    def instants(self) -> tuple[datetime, datetime]:
        """
        Bounds the span in time, from the start of its first day to the
        start of the day after its last, both in UTC.

        Returns:
            The first instant inside the span and the first instant after
            it, so an instant falls inside the span when it sits at or after
            the first and before the second.
        """
        return (
            datetime.combine(self.start, time(tzinfo=UTC)),
            datetime.combine(self.end + timedelta(days=1), time(tzinfo=UTC))
        )

    @property
    def name(self) -> str:
        """
        Joins the two days into an ISO 8601 interval, separated by the
        double hyphen ISO 8601-1:2019 permits in place of its usual slash,
        which a path would read as a directory separator.

        Returns:
            The name of the directory a fetch over this span caches into,
            such as `2026-01-01--2026-06-30`.
        """
        return f"{self.start}--{self.end}"

    def ordered(self) -> Self:
        """
        Checks that the span ends on or after the day it starts.

        Returns:
            The span, unchanged.

        Raises:
            ValueError: When the last day falls before the first.
        """
        if self.end < self.start:
            raise ValueError("a span ends on or after the day it starts")
        return self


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


class PipelineConfig(
    BaseSettings,
    alias_generator             = to_kebab,
    extra                       = "forbid",
    frozen                      = True,
    validate_by_name            = True,
    pyproject_toml_table_header = ("tool", "tidemark"),
    use_attribute_docstrings    = True
):
    """
    Holds the settings every analysis step after the fetch reads.

    A value passed on the command line takes precedence over the same
    setting in `pyproject.toml`, so a single run can change one setting
    without editing the file. The model is frozen, so a step reading the
    settings cannot move a value another step has already read.
    """

    bounding_box: Box = Box(-71.2, 43.0, -66.8, 45.2)
    """
    The box the SWOT search covers, in decimal degrees, which by default
    spans the Maine coast from Eastport to Wells.
    """

    collection_short_name: Identifier = "SWOT_L2_LR_SSH_EXPERT_D"
    """
    The Earthdata name of the SWOT data collection every granule is taken
    from. The default names PO.DAAC's `SWOT Level 2 KaRIn Low Rate Sea
    Surface Height Data Product - Expert, Version D`, which carries every
    variable the mission publishes for a pass beside the corrections
    applied to it.
    """

    collection_version: Identifier = "D"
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
    sample.
    """

    quality_flag: Quality = Quality.GOOD
    """
    The quality a SWOT sample has to carry to be compared against a gauge,
    named as the SWOT product's own quality flag names it. The default
    admits the good samples alone, which the handbook names as the ones a
    reader would normally use.
    """

    radius_m: Meters = 5000
    """
    The distance in meters from a gauge within which a SWOT sample is compared
    against that gauge. The default is 5,000 meters.
    """

    reference: Reference = Reference.NAVD88
    """
    The height reference both readings are converted to before they are
    compared. The default is NAVD 88, the datum the gauge records already
    use.
    """

    @computed_field
    @property
    def search(self) -> dict[str, object]:
        """
        Returns the arguments a granule search sends, which are the
        collection's name and version beside the box every granule has to
        overlap, each under the keyword `earthaccess.search_data` reads it
        by. The dump carries it, so the search reads one naming of those
        three settings rather than assembling them again at the call.
        """
        return {
            "bounding_box" : self.bounding_box,
            "short_name"   : self.collection_short_name,
            "version"      : self.collection_version
        }

    @field_validator("bounding_box")
    @classmethod
    def edges_run_west_to_east_and_south_to_north(cls, box: Box) -> Box:
        """
        Raises where an edge sits on the wrong side of the one it is
        measured against, since a search reading such a box covers no ground
        and returns nothing rather than reporting the swap.

        A box crossing the antimeridian has its east edge west of its west
        edge and is refused here, which no box on this coast does.

        Args:
            box: The edges as they were set.
        """
        if box.east <= box.west:
            raise ValueError("the east edge has to sit east of the west edge")

        if box.north <= box.south:
            raise ValueError("the north edge has to sit north of the south edge")

        return box

    @model_validator(mode="after")
    def the_coast_distance_sits_inside_the_radius(self) -> Self:
        """
        Raises where the coast distance reaches the search radius, since a
        sample is compared against a gauge only while it sits within that
        radius of the gauge, and a gauge sits at the shoreline in a harbor
        or a river mouth, so no sample can be further from the coast than
        the radius. A distance at or above it therefore selects nothing,
        which this reports against the pair of settings rather than leaving
        as an empty comparison.
        """
        if self.min_coast_distance_m >= self.radius_m:
            raise ValueError(
                f"a coast distance of {self.min_coast_distance_m} m reaches the "
                f"{self.radius_m} m search radius, so no sample can satisfy both"
            )

        return self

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


def ordered(names: list[str]) -> list[str]:
    """
    Checks that `names` holds each name once and in sorted order, which is
    how `sorted(...)` hands back the names of a set.

    Returns:
        `names`, unchanged.

    Raises:
        ValueError: When a name repeats or the names are out of order, as a
                    list made from a set usually is.
    """
    if names != sorted(set(names)):
        raise ValueError("a list of names holds each name once, in sorted order")
    return names
