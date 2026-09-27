"""
Describes the samples table `tidemark fetch swot` writes beside the passes
it keeps, one row per SWOT sample within reach of a gauge, so every write of
that table is checked against one declaration of its columns, the type each
one holds, and where in a granule each one is read from.

Every column keeps the name JPL's `SWOT Level 2 KaRIn Low Rate Sea Surface
Height Product Description`, JPL D-56407, gives the variable or the global
attribute it holds, and a column carrying a quality band takes the name of
the flag it is read from with `_qual` spelled out as `_quality`.
"""

from enum           import StrEnum, auto
from pandera.polars import DataFrameModel, Field
from pandera.typing.polars import DataFrame
from polars                import Datetime
from typing                import Any

from tidemark.pipeline.config import Quality


class Held(StrEnum):
    """
    Where a granule holds the value a column of the samples table reads.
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


class SampleSchema(DataFrameModel):
    """
    The samples table, one row per SWOT sample within reach of a gauge
    across every pass a fetch kept, each row naming the pass it belongs to
    and the instant it was measured at.

    Every field names in its metadata where a granule holds its value, which
    is a product variable, a coordinate, or a global attribute, and the
    variables are the ones the table reads out of each part a fetch keeps. A
    field carrying `band` holds the quality band of the flag it names rather
    than a value read from the granule.

    Each flag the product declares through `flag_values` is held as the
    name its `flag_meanings` gives that value. Each quality flag is a bit
    mask whose `flag_meanings` name the causes behind a quality rather than
    the quality itself, so it is held as its integer beside the band that
    integer falls in.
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

    class Config:
        """
        Sets the options the schema applies to the frame as a whole, reading
        each column as the type its field declares and refusing a column the
        schema never declared.
        """

        coerce = True
        strict = True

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

    @classmethod
    def columns(cls) -> list[str]:
        """
        Lists the columns the table writes.

        Returns:
            Every column, in the order the schema declares them.
        """
        return list(cls.to_schema().columns)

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


SampleFrame = DataFrame[SampleSchema]
