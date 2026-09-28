"""
Defines `PipelineConfig`, which holds every setting the analysis and the
SWOT fetch read as a field with a default, a note on where that default
comes from, and the values it accepts. `tidemark run` renders each field
as a command-line flag, and a `[tool.tidemark]` table in the repository's
`pyproject.toml` sets a field for every run. `Span` holds the first and the
last day a fetch covers, and a field typed `Days` refuses a span that ends
before it starts.
"""

from datetime          import UTC, date, datetime, time, timedelta
from enum              import StrEnum, auto
from polars            import Expr, String, col
from pydantic          import AfterValidator, Field, StringConstraints, model_validator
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
    The quality band a SWOT sample falls in, which JPL D-56407 reads from
    the integer of the sample's quality flag, whose bits name what lowered
    the quality rather than the quality itself.

    JPL's `SWOT Science Data Products User Handbook`, JPL D-109532, names
    good, suspect, degraded, and bad as the bands the quality flags of a
    KaRIn low rate product mark, and a good value as the one a reader would
    normally use.
    """

    BAD      = auto()
    DEGRADED = auto()
    GOOD     = auto()
    SUSPECT  = auto()

    @property
    def meaning(self) -> str:
        """
        States which values of the quality flag fall in the band, as
        `banded` reads them.
        """
        match self:
            case Quality.BAD:
                return "A flag of 2³¹ or more, which JPL D-56407 reads as bad."
            case Quality.DEGRADED:
                return (
                    "A flag from 2³⁰ up to 2³¹ − 1, which JPL D-56407 reads as "
                    "degraded."
                )
            case Quality.GOOD:
                return (
                    "A flag of 0, the band the handbook names as the one a reader "
                    "would normally use."
                )
            case Quality.SUSPECT:
                return (
                    "A flag from 1 up to 2³⁰ − 1, which JPL D-56407 reads as "
                    "suspect."
                )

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
    Replaces each underscore in `field` with a hyphen, which is how every
    key in the `[tool.tidemark]` table is spelled.
    """
    return field.replace("_", "-")


# The functional form declares the same class a class body would, and it is what
# holds `Box`'s edges and `Span`'s days in the order each docstring names, since
# `unsorted-positionals` reports fields a class body lists out of alphabetical
# order and reads no skip marker.
Box = NamedTuple(
    "Box",
    [("west", Longitude), ("south", Latitude), ("east", Longitude), ("north", Latitude)]
)
Box.__doc__ = """
The edges of the box a granule search covers, in decimal degrees and in the
order `earthaccess.search_data` reads them.

A `NamedTuple` names each edge while staying a tuple, so the box unpacks
positionally into that call and names its own edges wherever a reader would
otherwise count positions.
"""


# Subclassing the functional form leaves the class body free to add `name`.
class Span(NamedTuple("Span", [("start", date), ("end", date)])):
    """
    The first and the last day a fetch covers, both counted in UTC and both
    taken whole, so the span runs from the start of the first day to the end
    of the last.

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
    converted to before they are compared, which `meaning` states for each.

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

    @property
    def meaning(self) -> str:
        """
        States which reading the reference converts and what it converts
        that reading to.
        """
        match self:
            case Reference.ELLIPSOID:
                return (
                    "The gauge reading converted to a height above the WGS 84 "
                    "ellipsoid, which the SWOT product reports its own heights "
                    "against."
                )
            case Reference.NAVD88:
                return (
                    "The SWOT height converted to NAVD 88, first from the ITRF14 "
                    "frame to NAD 83(2011), and then through the GEOID18 model."
                )


class Variant(StrEnum):
    """
    Names the file a SWOT Level 2 low rate sea surface height collection
    holds for each pass, spelled as the file's own name spells it after
    `SWOT_L2_LR_SSH_`.

    JPL's `SWOT Level 2 KaRIn Low Rate Sea Surface Height Product
    Description`, JPL D-56407, describes four files for every pass, meaning
    Basic and WindWave on a grid of 2 km, Expert on the same grid holding
    everything the other two hold beside the terms of each correction, and
    Unsmoothed on a grid of about 250 meters.
    """

    BASIC      = "Basic"
    EXPERT     = "Expert"
    UNSMOOTHED = "Unsmoothed"
    WINDWAVE   = "WindWave"

    @property
    def granules(self) -> str:
        """
        Spells the pattern the name of every file of this kind matches,
        which opens on `SWOT_L2_LR_SSH_` and this kind's own spelling, so a
        search of a collection holding all four kinds lists this one alone.
        """
        return f"SWOT_L2_LR_SSH_{self}_*"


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
    Holds the settings the SWOT fetch and every analysis step after it read.

    A value passed on the command line takes precedence over the same
    setting in `pyproject.toml`, so a single run can change one setting
    without editing the file. The model is frozen, so a step reading the
    settings cannot move a value another step has already read.
    """

    collection_short_name: Identifier = "SWOT_L2_LR_SSH_D"
    """
    The Earthdata name of the SWOT data collection every pass is taken
    from. The default names PO.DAAC's `SWOT Level 2 KaRIn Low Rate Sea
    Surface Height Data Product, Version D`, which holds all four files the
    mission writes for each pass and lists passes that the collection of
    each file alone leaves out.
    """

    collection_variant: Variant = Variant.EXPERT
    """
    The file each pass is read from, among the four the collection holds
    for every pass. The default is the Expert file, which carries every
    variable the Basic and WindWave files hold beside the terms of each
    correction applied to it.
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
    The quality band a SWOT sample has to fall in to be compared against a
    gauge, read from the integer of its height's quality flag. The default
    admits the good samples alone, which the handbook names as the ones a
    reader would normally use.
    """

    radius_m: Meters = 5000
    """
    The distance in meters from a gauge within which a SWOT sample is compared
    against that gauge. The default is 5,000 meters.
    """

    reach_m: Meters = 50_000
    """
    The distance in meters from a gauge within which a fetch keeps a SWOT
    sample, which bounds every radius the comparison can test. The default
    of 50,000 meters is the radius Vega-Gimenez and colleagues settled on
    after testing radii out to 100 km, since the smallest differences from
    the gauges fell between 40 and 60 km.
    """

    reference: Reference = Reference.NAVD88
    """
    The height reference both readings are converted to before they are
    compared. The default is NAVD 88, the datum the gauge records already
    use.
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
        Orders the places a setting is read from, the command line first and
        `pyproject.toml` second, leaving out the environment variables and
        `.env` file that pydantic-settings reads by default.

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

    @model_validator(mode="after")
    def the_radius_sits_inside_the_reach(self) -> Self:
        """
        Raises where the search radius reaches past the distance the fetch
        keeps a sample within, since no sample beyond that distance is kept,
        so a wider radius would compare fewer samples than it names.
        """
        if self.radius_m > self.reach_m:
            raise ValueError(
                f"a search radius of {self.radius_m} m reaches past the "
                f"{self.reach_m} m a fetch keeps around each gauge"
            )

        return self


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
