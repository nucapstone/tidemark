"""
Declares the tables a SWOT fetch writes and the pass schedule computes,
meaning `SampleSchema` for the samples `tidemark fetch swot` keeps within
reach of a gauge, `TrackSchema` for the nadir track of every pass it kept,
and `CrossingSchema` and `ScheduleSchema` for the passes whose swath covers
each gauge, which `tidemark run` computes.

A column read out of a pass keeps the name JPL's `SWOT Level 2 KaRIn
Low Rate Sea Surface Height Product Description`, JPL D-56407, gives the
variable or the global attribute it holds, and a column carrying a quality
band takes the name of the flag it is read from with `_qual` spelled out
as `_quality`.
"""

from collections.abc import Mapping
from enum            import StrEnum, auto
from pandera.polars  import DataFrameModel, Field
from pandera.typing.polars import DataFrame
from polars                import Datetime, Expr, Int64, List, col, lit, when
from typing                import Any

from tidemark.pipeline.config import Quality


class Half(StrEnum):
    """
    The half swath a gauge falls in, meaning the side of the nadir track it
    sits on, named left or right as seen facing the way the satellite flies.

    JPL's `SWOT Science Data Products User Handbook`, JPL D-109532, gives
    each half swath as the 50 km from 10 to 60 km beside the nadir track,
    and JPL D-56407 counts a cross-track distance as negative on the left
    and positive on the right.
    """

    LEFT  = auto()
    RIGHT = auto()

    @classmethod
    def of(cls, distance: str) -> Expr:
        """
        Reads the half swath each cross-track distance in the column
        `distance`, in meters, falls in.

        Returns:
            The half swath as text, empty wherever the distance sits within
            10 km of the nadir track or past 60 km from it.
        """
        return when(col(distance).abs().is_between(10_000, 60_000)).then(
            when(col(distance) < 0).then(lit(cls.LEFT)).otherwise(lit(cls.RIGHT))
        )


class Held(StrEnum):
    """
    Where a granule holds the value each column of a table read out of a
    pass takes.
    """

    ATTRIBUTE  = auto()
    COORDINATE = auto()
    VARIABLE   = auto()


def banded(flag: str) -> Any:
    """
    Declares a column holding the quality band the integer in `flag` falls
    in.
    """
    return Field(
        description = f"The quality band `{flag}` falls in",
        isin        = list(Quality),
        metadata    = {"band": flag},
        nullable    = True
    )


def masked(height: str) -> Any:
    """
    Declares a column holding the quality flag of `height`, a bit mask read
    from the product variable of that name with `_qual` added.
    """
    return measured(
        description = f"The bit mask naming what lowered the quality of `{height}`"
    )


def measured(**given: Any) -> Any:
    """
    Declares a column read from a product variable, which stays empty
    wherever the product wrote its fill value, with `given` naming the rest
    of what the column declares.
    """
    return sourced(Held.VARIABLE, nullable=True, **given)


def sourced(kind: Held, **given: Any) -> Any:
    """
    Declares a column whose value a granule holds as `kind`, with `given`
    naming the rest of what the column declares.
    """
    return Field(metadata={"read": kind}, **given)


class TableSchema(DataFrameModel):
    """
    The options every SWOT table shares and the order its columns are
    written in.
    """

    class Config:
        """
        Sets the options the schema applies to the frame as a whole, reading
        each column as the type its field declares and refusing a column the
        schema never declared.
        """

        coerce = True
        strict = True

    @classmethod
    def columns(cls) -> list[str]:
        """
        Lists the columns the table writes.

        Returns:
            Every column, in the order the schema declares them.
        """
        return list(cls.to_schema().columns)


class PartSchema(TableSchema):
    """
    The lookups every table read out of the passes a fetch kept shares, each
    field's metadata naming where a granule holds its value.
    """

    @classmethod
    def held(cls, kind: Held) -> list[str]:
        """
        Separates out the columns a granule holds as `kind`, which is a
        variable, a coordinate, or an attribute.

        Returns:
            Those columns in sorted order, which is the order a fetch's
            request records its variables in.
        """
        return sorted(
            name
            for name, column in cls.to_schema().columns.items()
            if column.metadata.get("read") == kind
        )

    @classmethod
    def stamped(cls, attributes: Mapping[str, object]) -> list[Expr]:
        """
        Builds a column for each global attribute the table reads from a
        pass, holding on every row the value `attributes` gives it.
        """
        return [lit(attributes[name]).alias(name) for name in cls.held(Held.ATTRIBUTE)]


class SampleSchema(PartSchema):
    """
    The samples table, one row per SWOT sample within reach of a gauge
    across every pass a fetch kept, each row naming its pass and the instant
    it was measured at.

    A field carrying `band` in its metadata holds the quality band of the
    flag it names. A flag is held as the name its `flag_meanings` gives its
    value, whereas a quality flag, a bit mask naming the causes behind a
    quality, is held as its integer beside its band.
    """

    ancillary_surface_classification_flag: str = measured(
        description =
            "The surface type a map built from MODIS and GlobCover gives the sample",
        isin = [
            "aquatic_vegetation", "continental_ice_snow", "continental_water",
            "floating_ice", "land",
            "open_ocean", "salted_basin"
        ]
    )
    crid: str = sourced(
        description = (
            "The composite release identifier naming the processing software and "
            "inputs that produced the pass"
        ),
        kind = Held.ATTRIBUTE
    )
    cross_track_distance: float = measured(
        description = (
            "The distance in meters from the satellite's nadir track, negative on "
            "its left side"
        )
    )
    cycle_number: int = sourced(
        description = "The repeat cycle the pass belongs to",
        kind        = Held.ATTRIBUTE
    )
    dac: float = measured(
        description = (
            "The dynamic atmospheric correction in meters, the sea surface's "
            "response to air pressure and wind"
        )
    )
    distance_to_coast: float = measured(
        description = "The distance in meters along the surface to the nearest coast"
    )
    dynamic_ice_flag: str = measured(
        description = "Whether ice is likely at the sample",
        isin        = ["ice", "no_data", "no_ice", "probable_ice"]
    )
    ellipsoid_flattening: float = sourced(
        description = "The flattening of the ellipsoid every height is measured above",
        kind        = Held.ATTRIBUTE
    )
    ellipsoid_semi_major_axis: float = sourced(
        description = (
            "The equatorial radius in meters of the ellipsoid every height is "
            "measured above"
        ),
        kind = Held.ATTRIBUTE
    )
    height_cor_xover: float = measured(
        description = (
            "The crossover correction in meters, which the product computes and "
            "adds to no height"
        )
    )
    height_cor_xover_qual: str = measured(
        description = "The quality of the crossover correction",
        isin        = ["bad", "good", "suspect"]
    )
    internal_tide_hret: float = measured(
        description = "The coherent internal tide in meters"
    )
    latitude: float = sourced(
        description = "Where the sample sits in degrees north",
        kind        = Held.COORDINATE
    )
    load_tide_fes: float = measured(
        description = (
            "The load tide in meters, whose short-period part `ocean_tide_fes` "
            "already includes"
        )
    )
    longitude: float = sourced(
        description = "Where the sample sits in degrees east, from -180 to 180",
        kind        = Held.COORDINATE
    )
    mean_sea_surface_cnescls: float = measured(
        description = "The mean sea surface in meters above the ellipsoid"
    )
    ocean_tide_fes: float = measured(
        description = (
            "The ocean tide in meters, including the short-period load tide and the "
            "long-period equilibrium tide"
        )
    )
    ocean_tide_non_eq: float = measured(
        description =
            "The long-period tide in meters that the equilibrium tide leaves out"
    )
    pass_number: int = sourced(
        description = "The pass within its repeat cycle",
        kind        = Held.ATTRIBUTE
    )
    pole_tide: float = measured(
        description = "The pole tide in meters"
    )
    rain_flag: str = measured(
        description = "Whether rain is likely at the sample",
        isin        = ["no_data", "no_rain", "probable_rain", "rain"]
    )
    solid_earth_tide: float = measured(
        description = "The solid Earth tide in meters"
    )
    ssh_karin: float = measured(
        description = (
            "The sea surface height in meters above the ellipsoid, corrected for "
            "the wet troposphere by the radiometer and for the sea state bias by "
            "the product's first correction"
        )
    )
    ssh_karin_2: float = measured(
        description = (
            "The sea surface height in meters above the ellipsoid, corrected for "
            "the wet troposphere by a weather model and for the sea state bias by "
            "the product's second correction"
        )
    )
    ssh_karin_2_qual    : int   = masked("ssh_karin_2")
    ssh_karin_2_quality : str   = banded("ssh_karin_2_qual")
    ssh_karin_qual      : int   = masked("ssh_karin")
    ssh_karin_quality   : str   = banded("ssh_karin_qual")
    ssh_karin_uncert    : float = measured(
        description =
            "The one-sigma random error in meters of either sea surface height"
    )
    swh_karin: float = measured(
        description = "The significant wave height in meters"
    )
    swh_karin_qual    : int = masked("swh_karin")
    swh_karin_quality : str = banded("swh_karin_qual")
    time              : Datetime("us", "UTC") = measured(
        description = "The instant the sample was measured at, in UTC"
    )

    @classmethod
    def bands(cls) -> dict[str, str]:
        """
        Pairs each column holding a quality band with the flag it is read
        from.

        Returns:
            The flag each band column names, under that column's name.
        """
        return {
            name: column.metadata["band"]
            for name, column in cls.to_schema().columns.items()
            if "band" in column.metadata
        }


class TrackSchema(PartSchema):
    """
    The nadir track of every pass a fetch kept, one row per line of each
    pass, naming where the point beneath the satellite sat when the line was
    measured and which way the satellite flew.
    """

    cycle_number: int = sourced(
        description = "The repeat cycle the pass belongs to",
        kind        = Held.ATTRIBUTE
    )
    latitude_nadir: float = measured(
        description = "Where the point beneath the satellite sat in degrees north"
    )
    longitude_nadir: float = measured(
        description = (
            "Where the point beneath the satellite sat in degrees east, from -180 "
            "to 180"
        )
    )
    pass_number: int = sourced(
        description = "The pass within its repeat cycle",
        kind        = Held.ATTRIBUTE
    )
    time: Datetime("us", "UTC") = measured(
        description = "The instant the line was measured at, in UTC"
    )
    velocity_heading: float = measured(
        description = (
            "The direction the satellite flew over the ground, in degrees clockwise "
            "from true north"
        )
    )


class CrossingSchema(TableSchema):
    """
    The crossings table, one row for each pass whose swath covers a gauge,
    naming the gauge, the pass, how far across the swath the gauge sits, and
    when the swath crossed it.
    """

    cross_track_distance: float = Field(
        description = (
            "The distance in meters of the gauge from the satellite's nadir track, "
            "negative on its left side"
        )
    )
    cycle_number: int = Field(
        description = "The repeat cycle the pass belongs to"
    )
    half_swath: str = Field(
        description = "The half swath the gauge falls in, left or right of the track",
        isin        = list(Half)
    )
    pass_number: int = Field(
        description = "The pass within its repeat cycle"
    )
    station: str = Field(
        description = "The key the station catalog files the gauge under"
    )
    time: Datetime("us", "UTC") = Field(
        description = (
            "The instant the line of the swath crossing the gauge was measured at, in "
            "UTC"
        )
    )

    @classmethod
    def nominal(cls) -> Expr:
        """
        Matches a crossing from the 21-day orbit, which JPL's `SWOT Science
        Data Products User Handbook`, JPL D-109532, numbers from cycle
        001 to 399, whereas the orbit SWOT flew in its first months, which
        repeated every day, runs from 400 to 578.
        """
        return col("cycle_number") < 400


class ScheduleSchema(TableSchema):
    """
    The pass schedule, one row for each gauge the station catalog holds,
    counting the passes of the 21-day orbit whose swath covers it.
    """

    pass_numbers: List(Int64) = Field(
        description = "Each pass number whose swath covers the gauge, in order"
    )
    passes: int = Field(
        description = "The passes whose swath covered the gauge",
        ge          = 0
    )
    passes_per_cycle: float = Field(
        description = (
            "The passes whose swath covered the gauge in an average repeat cycle, "
            "empty where no pass of the 21-day orbit covers any gauge"
        ),
        ge       = 0,
        nullable = True
    )
    single_pass_number: bool = Field(
        description = (
            "Whether one pass number alone covers the gauge, which holds it at one "
            "distance across the swath in every cycle"
        )
    )
    station: str = Field(
        description = "The key the station catalog files the gauge under"
    )


CrossingFrame = DataFrame[CrossingSchema]
SampleFrame   = DataFrame[SampleSchema]
ScheduleFrame = DataFrame[ScheduleSchema]
TrackFrame    = DataFrame[TrackSchema]
