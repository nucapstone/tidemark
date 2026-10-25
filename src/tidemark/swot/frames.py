"""
Declares the tables a SWOT fetch writes and the pass schedule computes,
meaning `SampleSchema`, `UnsmoothedSampleSchema`, and `AvisoSampleSchema`
for the samples `tidemark fetch swot` keeps within reach of a gauge in each
file, and `TrackSchema` for the nadir track of every pass it kept, beside
the tables `tidemark run` computes from them, from where each gauge sits
across every pass near it to every look due there, which `tidemark schedule`
writes into the package, and `PassHeightSchema` and `SelectionSchema`
for the height each pass gives at each gauge and the report of what the
selection behind those heights keeps, and `ExampleSchema` for the one pass
the methods page draws, which `tidemark excerpt` writes into the package.

A column read out of a Level 2 pass keeps the name JPL's `SWOT Level 2
KaRIn Low Rate Sea Surface Height Product Description`, JPL D-56407, gives
the variable or the global attribute it holds, one read out of a Level 3
pass the name the DUACS Level 3 handbook gives it, and a column carrying a
quality band takes the name of the flag it is read from with `_qual` spelled
out as `_quality`.
"""

from collections.abc import Mapping
from enum            import StrEnum, auto, nonmember
from pandera.polars  import Field
from pandera.typing.polars import DataFrame
from polars                import Boolean, Expr, Float64, Int64, List, col, lit, when
from typing                import Any, Self

from tidemark.gauges.frames   import Instant, KEY, TableSchema, catalog_key
from tidemark.pipeline.config import Level, PipelineConfig, Quality, Surface


class Half(StrEnum):
    """
    The half swath a gauge falls in, meaning the side of the nadir track it
    sits on, named left or right as seen facing the way the satellite flies.

    JPL's `SWOT Science Data Products User Handbook`, JPL D-109532, gives
    each half swath as the 50 km from 10 to 60 km beside the nadir track,
    which `INNER` and `OUTER` hold in meters, and JPL D-56407 counts a
    cross-track distance as negative on the left and positive on the right.
    """

    LEFT  = auto()
    RIGHT = auto()
    INNER = nonmember(10_000)
    OUTER = nonmember(60_000)

    @property
    def edges(self) -> tuple[int, int]:
        """
        Bounds the half swath across the nadir track in meters, its inner
        edge before its outer, negative on the left as JPL D-56407 counts a
        cross-track distance.
        """
        side = -1 if self is Half.LEFT else 1

        return side * Half.INNER, side * Half.OUTER

    @classmethod
    def of(cls, distance: str) -> Expr:
        """
        Reads the half swath each cross-track distance in the column
        `distance`, in meters, falls in.

        Returns:
            The half swath as text, empty wherever the distance sits within
            10 km of the nadir track or past 60 km from it.
        """
        return when(col(distance).abs().is_between(cls.INNER, cls.OUTER)).then(
            when(col(distance) < 0).then(lit(cls.LEFT)).otherwise(lit(cls.RIGHT))
        )


class Held(StrEnum):
    """
    Where a granule holds the value each column of a table read out of a
    pass takes, `EXPERT` naming a column of the Unsmoothed samples taken
    from the Expert file of the same pass.
    """

    ATTRIBUTE  = auto()
    COORDINATE = auto()
    EXPERT     = auto()
    VARIABLE   = auto()


class Temporality(StrEnum):
    """
    The directory AVISO's catalog lists a Level 3 file under, which the file
    carries as its `temporality`, `REPROC` for the files calibrated from the
    delayed-time nadir products and `FORWARD` for those calibrated from the
    near-real-time ones (§5.8 of the DUACS Level 3 handbook).
    """

    FORWARD = auto()
    REPROC  = auto()


class Orbit(StrEnum):
    """
    The orbit SWOT flew a pass on, which JPL's `SWOT Science Data Products
    User Handbook`, JPL D-109532, tells apart by the pass's cycle, numbering
    the cycles of the 21-day orbit from 001 to 399 and those of the orbit
    SWOT flew in its first months, which repeated every day, from 400, the
    cycle `DAILY_FROM` holds, to 578.

    Each orbit numbers its passes on a scheme of its own, so a pass number
    names a track only beside its orbit.
    """

    DAILY      = auto()
    NOMINAL    = auto()
    DAILY_FROM = nonmember(400)

    @classmethod
    def flown(cls, cycle_number: int) -> Self:
        """
        Reads the orbit a pass of the cycle `cycle_number` was flown on.
        """
        return cls.NOMINAL if cycle_number < cls.DAILY_FROM else cls.DAILY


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


def cycled() -> Any:
    """
    Declares the column naming the cycle a row belongs to, which a granule
    holds as a global attribute.
    """
    return sourced(
        description = "Which repeat of SWOT's ground track a row comes from",
        kind        = Held.ATTRIBUTE
    )


def halved() -> Any:
    """
    Declares the column naming the half swath a gauge falls in, which stays
    empty where the gauge sits in the gap beneath the satellite.
    """
    return Field(
        description = (
            "The half swath the gauge falls in, left or right of the track, empty "
            "where the gauge sits in the gap beneath the satellite"
        ),
        isin     = list(Half),
        nullable = True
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
    wherever the product wrote its fill value unless `given` declares it
    required, with `given` naming the rest of what the column declares.
    """
    return sourced(Held.VARIABLE, **{"nullable": True} | given)


def numbered() -> Any:
    """
    Declares the column naming a pass within its cycle, which a granule
    holds as a global attribute.
    """
    return sourced(
        description = "Which pass a row comes from, a number it keeps every cycle",
        kind        = Held.ATTRIBUTE
    )


def sourced(kind: Held, **given: Any) -> Any:
    """
    Declares a column whose value a granule holds as `kind`, with `given`
    naming the rest of what the column declares.
    """
    return Field(metadata={"held": kind}, **given)


class PassSchema(TableSchema):
    """
    The two numbers naming a pass, which every table read out of the passes,
    every crossing, and every look carries.
    """

    cycle_number : int = cycled()
    pass_number  : int = numbered()

    @classmethod
    def nominal(cls) -> Expr:
        """
        Matches a row from the 21-day orbit, telling the orbits apart by
        cycle as `Orbit` does.
        """
        return col("cycle_number") < Orbit.DAILY_FROM

    @classmethod
    def opening(cls, began: Expr, repeat: Expr) -> Expr:
        """
        Places the start of the cycle each pass belongs to, from the instant
        `began` the pass began and the `repeat` period of the orbit, both in
        the same unit.

        JPL's `SWOT Science Data Products User Handbook`, JPL D-109532,
        numbers the 584 passes of each cycle of the 21-day orbit in the
        order the satellite flies them, and each lasts the same share of the
        cycle, so a pass began that many shares after its cycle did.
        """
        return began - (col("pass_number") - 1) * repeat / 584


class PartSchema(PassSchema):
    """
    The lookups every table read out of the passes a fetch kept shares, each
    field's metadata naming where a granule holds its value.
    """

    @classmethod
    def attributed(cls, attributes: Mapping[str, object]) -> list[Expr]:
        """
        Builds a column for each global attribute the table reads from a
        pass, holding on every row the value `attributes` gives it.
        """
        return [lit(attributes[name]).alias(name) for name in cls.held(Held.ATTRIBUTE)]

    @classmethod
    def bands(cls) -> dict[str, str]:
        """
        Pairs each column holding a quality band with the flag it is read
        from.

        Returns:
            The flag each band column names, under that column's name, and
            none where the table holds no band.
        """
        return {
            name: column.metadata["band"]
            for name, column in cls.to_schema().columns.items()
            if "band" in column.metadata
        }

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
            if column.metadata.get("held") == kind
        )

    @classmethod
    def stored(cls) -> list[str]:
        """
        Lists the coordinates and then the variables a part holds of the
        table's columns, which is what a fetch requests and a read decodes.
        """
        return [*cls.held(Held.COORDINATE), *cls.held(Held.VARIABLE)]


class HeightSchema(PartSchema):
    """
    The columns every samples table of the Level 2 product holds, read out
    of the file of each pass, one row per SWOT sample within reach of a
    gauge across every pass a fetch kept, each row naming its pass and the
    instant it was measured at.

    A field carrying `band` in its metadata holds the quality band of the
    flag it names. A flag is held as the name its `flag_meanings` gives its
    value, whereas a quality flag, a bit mask naming the causes behind a
    quality, is held as its integer beside its band.
    """

    ancillary_surface_classification_flag: str = measured(
        description =
            "The surface type a map built from MODIS and GlobCover gives the sample",
        isin = list(Surface)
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
    latitude: float = sourced(
        description = "Where the sample sits in degrees north",
        kind        = Held.COORDINATE
    )
    longitude: float = sourced(
        description = "Where the sample sits in degrees east, from -180 to 180",
        in_range    = (-180, 180),
        kind        = Held.COORDINATE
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
    time: Instant = measured(
        description = "The instant the sample was measured at, in UTC",
        nullable    = False
    )

    @classmethod
    def selected(cls, config: PipelineConfig) -> list[Expr]:
        """
        Reads each sample of a Level 2 table as a selection reads it, naming
        the level, the height, the sample's random error, and whether it
        meets the quality, coast, and surface conditions `config` sets, each
        in the column the heights table reads it from.

        The height is the one `config` names, with the crossover correction
        added and the solid Earth tide, the pole tide, and the load tide
        taken out. JPL D-56407 computes the crossover correction without
        applying it to any height, and leaves the three tides in `ssh_karin`
        and `ssh_karin_2`, taking them out only from the anomaly, and over
        land keeping only the load tide in `ocean_tide_fes` (§4.1.3). Each
        tide moves the ground a gauge stands on, so the gauge records none
        of them. No Level 3 file carries the solid Earth tide or the pole
        tide to add back, so the height holds the terms the Level 3 height
        holds. Both tables holding Level 2 heights carry the tides and the
        distance to the coast this reads.

        The file signs `distance_to_coast`, negative on the land side of
        the coast, where river and estuary water sits, and positive at sea,
        whereas JPL D-56407 describes it as zero over land (§4.1.5). A coast
        distance of zero therefore keeps every sample, and one above zero
        keeps the samples at least that far out to sea.
        """
        return [
            lit(Level.L2).alias("product"),
            (
                col(config.height)
                + col("height_cor_xover")
                - col("solid_earth_tide")
                - col("pole_tide")
                - col("load_tide_fes")
            ).alias("height_ellipsoid"),
            col("ssh_karin_uncert").alias("sample_uncertainty"),
            col(config.height.band).is_in(config.quality_flag.admitted).alias(
                "quality"
            ),
            (
                col("distance_to_coast") >= config.min_coast_distance_m
                if config.min_coast_distance_m
                else lit(True)
            ).alias("coast"),
            (
                col("ancillary_surface_classification_flag")
                .is_in(config.surfaces)
                .alias("surface")
            )
        ]


class SampleSchema(HeightSchema):
    """
    The samples table of the Expert file, one row per sample on its 2 km
    grid, holding where and when each sample was measured, its two heights,
    and their quality beside the terms of each correction the product
    applies to an anomaly, the flags of rain and ice, and the significant
    wave height.
    """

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
    internal_tide_hret: float = measured(
        description = "The coherent internal tide in meters"
    )
    load_tide_fes: float = measured(
        description = (
            "The load tide in meters, whose short-period part `ocean_tide_fes` "
            "already includes"
        )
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
    swh_karin: float = measured(
        description = "The significant wave height in meters"
    )
    swh_karin_qual    : int = masked("swh_karin")
    swh_karin_quality : str = banded("swh_karin_qual")


def carried(name: str) -> Any:
    """
    Declares a column holding the value the Expert file gives the column
    `name` of `SampleSchema` at the Expert sample nearest each Unsmoothed
    one, described as `SampleSchema` describes it, which stays empty
    wherever the fetch kept no Expert part of the pass.
    """
    return sourced(
        kind        = Held.EXPERT,
        description = SampleSchema.to_schema().columns[name].description,
        nullable    = True
    )


class UnsmoothedSampleSchema(HeightSchema):
    """
    The samples table of the Unsmoothed file, one row per sample on its grid
    of 250 meters, holding where and when each sample was measured, its two
    heights, and their quality across both half swaths, beside the anomaly
    the file computes from `ssh_karin_2` and its flag.

    JPL D-56407 gives the Unsmoothed file none of the terms of the
    corrections it applies to the anomaly, so each column `carried` declares
    takes the term the Expert file gives the 2 km pixel holding the sample,
    as `Subset.carried` finds it.
    """

    dac                : float       = carried("dac")
    distance_to_coast  : float       = carried("distance_to_coast")
    internal_tide_hret : float       = carried("internal_tide_hret")
    load_tide_fes      : float       = carried("load_tide_fes")
    mean_sea_surface_cnescls : float = carried("mean_sea_surface_cnescls")
    ocean_tide_fes           : float = carried("ocean_tide_fes")
    ocean_tide_non_eq        : float = carried("ocean_tide_non_eq")
    pole_tide                : float = carried("pole_tide")
    solid_earth_tide         : float = carried("solid_earth_tide")
    ssha_karin_2             : float = measured(
        description = (
            "The sea surface height anomaly in meters, `ssh_karin_2` less the mean "
            "sea surface and every correction the product applies"
        )
    )
    ssha_karin_2_qual    : int = masked("ssha_karin_2")
    ssha_karin_2_quality : str = banded("ssha_karin_2_qual")


class AvisoSampleSchema(PartSchema):
    """
    The Level 3 samples table, one row per sample of AVISO's Unsmoothed
    product within reach of a gauge, across every pass a fetch kept, each
    column named as the DUACS Level 3 handbook names the variable it holds.

    `ssha_unfiltered` already has every correction applied, so a column here
    such as `ocean_tide` is the term a reader adds back, as the handbook's
    Expert and Unsmoothed `comment` attributes set out (§6.1).
    """

    calibration: float = measured(
        description = (
            "The calibration in meters against the nadir altimeters, already "
            "applied to `ssha_unfiltered`, which `ssha_unfiltered - calibration` undoes"
        )
    )
    cross_track_distance: float = measured(
        description = (
            "The distance in kilometers from the satellite's nadir track, negative on "
            "its left side"
        )
    )
    dac: float = measured(
        description = (
            "The dynamic atmospheric correction in meters, already removed from "
            "`ssha_unfiltered`"
        )
    )
    internal_tide: float = measured(
        description = "The coherent internal tide in meters, already removed"
    )
    latitude: float = sourced(
        description = "Where the sample sits in degrees north",
        kind        = Held.COORDINATE
    )
    longitude: float = sourced(
        description = "Where the sample sits in degrees east, from -180 to 180",
        in_range    = (-180, 180),
        kind        = Held.COORDINATE
    )
    mss: float = measured(
        description = "The mean sea surface in meters above the ellipsoid"
    )
    ocean_tide: float = measured(
        description = (
            "The geocentric ocean tide in meters, the ocean tide and its load tide "
            "summed, already removed"
        )
    )
    product_version: str = sourced(
        description = "The version of the Level 3 product the pass was read from",
        kind        = Held.ATTRIBUTE
    )
    quality_flag: str = measured(
        description = "The name the product gives the sample's quality value",
        isin        = [
            "bad_quality_coast", "bad_swath_extremities", "eclipse", "extremes", "good",
            "ice", "ice_unsure", "local_outliers", "mission_event", "no_data",
            "not_on_sea", "ocean_unsure", "rain", "soft_outliers"
        ]
    )
    ssha_unfiltered: float = measured(
        description = (
            "The sea surface height anomaly in meters, calibrated and edited and "
            "with every correction applied"
        )
    )
    temporality: str = sourced(
        description = (
            "The directory AVISO serves the pass's file from, `reproc` for a file "
            "calibrated from the delayed-time nadir products and `forward` for one "
            "calibrated from the near-real-time ones"
        ),
        isin = list(Temporality),
        kind = Held.ATTRIBUTE
    )
    time: Instant = measured(
        description = "The instant the sample was measured at, in UTC",
        nullable    = False
    )

    @classmethod
    def selected(cls, config: PipelineConfig) -> list[Expr]:
        """
        Reads each sample of the Level 3 table as a selection reads it, in
        the columns `HeightSchema.selected` names.

        The height adds back to `ssha_unfiltered` the mean sea surface, the
        ocean tide, the dynamic atmospheric correction, and the internal
        tide, the terms the handbook's `comment` attributes name as removed
        (§6.1). Rong and colleagues rebuilt the total water level from this
        product by adding back the first three, and the internal tide joins
        them since a gauge records the water's rise and fall with it. The
        load tide then comes out, as the Level 2 height takes it out, since
        `ocean_tide` holds the ocean tide and its load tide summed (Table 5)
        and only AVISO's Technical file separates the load tide (Table 6).
        `nearby` gives each sample the load tide as `load_tide_fes`, which
        the Level 2 Expert file of the same pass computes from the same
        FES2022 model. The file names no ellipsoid for the sum, whereas it
        names its mean sea surface as CNES_CLS_2025, which AVISO publishes
        above WGS 84. A sample counts as good at a `quality_flag` of `good`
        or `eclipse`, the values 0 and 3 the handbook recommends keeping
        (§2.5), whatever band `config` names. The product carries no random
        error, distance to the coast, or surface type, so those columns stay
        empty, and the editing that set `quality_flag` already read the last
        two (§2.5).
        """
        return [
            lit(Level.L3).alias("product"),
            (
                col("ssha_unfiltered")
                + col("mss")
                + col("ocean_tide")
                + col("dac")
                + col("internal_tide")
                - col("load_tide_fes")
            ).alias("height_ellipsoid"),
            lit(None, Float64).alias("sample_uncertainty"),
            col("quality_flag").is_in(["good", "eclipse"]).alias("quality"),
            lit(None, Boolean).alias("coast"),
            lit(None, Boolean).alias("surface")
        ]


class TrackSchema(PartSchema):
    """
    The nadir track of every pass a fetch kept, one row per line of each
    pass, naming where the point beneath the satellite sat when the line was
    measured and which way the satellite flew.
    """

    latitude_nadir: float = measured(
        description = "Where the point beneath the satellite sat in degrees north"
    )
    longitude_nadir: float = measured(
        description = (
            "Where the point beneath the satellite sat in degrees east, from -180 "
            "to 180"
        ),
        in_range = (-180, 180)
    )
    time: Instant = measured(
        description = "The instant the line was measured at, in UTC",
        nullable    = False
    )
    time_coverage_start: Instant = sourced(
        description = (
            "The instant the pass's granule begins, in UTC, which is the instant the "
            "pass began wherever the granule holds the whole pass"
        ),
        kind = Held.ATTRIBUTE
    )
    velocity_heading: float = measured(
        description = (
            "The direction the satellite flew over the ground, in degrees clockwise "
            "from true north"
        )
    )

    class Config:
        """
        Refuses a second row for one line of one pass.
        """

        unique = ["cycle_number", "pass_number", "time"]


class CrossingSchema(PassSchema):
    """
    The crossings table, one row for each pass whose nadir track runs within
    60 km of a gauge, naming the gauge, the pass, how far across the swath
    the gauge sits, which half swath holds it, and when the swath crossed
    it.
    """

    cross_track_distance: float = Field(
        description = (
            "The distance in meters of the gauge from the satellite's nadir track, "
            "negative on its left side"
        ),
        in_range = (-Half.OUTER, Half.OUTER)
    )
    half_swath : str     = halved()
    station    : str     = catalog_key()
    time       : Instant = Field(
        description = (
            "The instant the line of the swath crossing the gauge was measured at, in "
            "UTC"
        )
    )

    class Config:
        """
        Refuses a second row for one gauge and one pass of one cycle.
        """

        unique = [KEY, "cycle_number", "pass_number"]

    @classmethod
    def covering(cls) -> Expr:
        """
        Matches a crossing of the 21-day orbit whose swath covers its gauge,
        meaning one that holds the gauge in a half swath rather than in
        the gap.
        """
        return cls.nominal() & col("half_swath").is_not_null()


class CycleSchema(TableSchema):
    """
    The cycles table, one row for each cycle of the 21-day orbit, from the
    first the fetch kept a pass from to the last, naming the instant the
    cycle began.
    """

    cycle_number : int     = cycled()
    start        : Instant = Field(
        description = "The instant the first pass of the cycle began, in UTC"
    )

    class Config:
        """
        Refuses a second row for one cycle.
        """

        unique = ["cycle_number"]


class DistanceSchema(TableSchema):
    """
    The distances table, one row for each gauge and each pass of the 21-day
    orbit whose nadir track runs within 60 km of it, naming how far across
    the swath the gauge sits and which half swath holds it.
    """

    cross_track_distance: float = Field(
        description = (
            "The median distance in meters of the gauge from the pass's nadir track "
            "over the cycles the fetch kept, negative on its left side"
        ),
        in_range = (-Half.OUTER, Half.OUTER)
    )
    half_swath  : str = halved()
    pass_number : int = numbered()
    station     : str = catalog_key()

    class Config:
        """
        Refuses a second row for one gauge and one pass.
        """

        unique = [KEY, "pass_number"]


class CountSchema(TableSchema):
    """
    The counts table, one row for each gauge the station catalog holds,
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
            "The passes whose swath covered the gauge in an average cycle, "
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
    station: str = catalog_key()

    class Config:
        """
        Refuses a second row for one gauge.
        """

        unique = [KEY]


class GroundTrackSchema(TableSchema):
    """
    The ground tracks table, one row for each line of the nadir track of
    every pass whose track runs within 60 km of a gauge, in the order the
    satellite flew them, read from the cycle the fetch kept the most lines
    of that pass from.
    """

    latitude: float = Field(
        description = "Where the point beneath the satellite sat in degrees north"
    )
    longitude: float = Field(
        description = (
            "Where the point beneath the satellite sat in degrees east, from -180 "
            "to 180"
        ),
        in_range = (-180, 180)
    )
    pass_number      : int   = numbered()
    velocity_heading : float = Field(
        description = (
            "The direction the satellite flew over the ground, in degrees clockwise "
            "from true north"
        )
    )


class LookSchema(PassSchema):
    """
    The looks table, one row for each cycle of each pass whose swath covers
    a gauge, from the first crossing the fetch kept to the last, naming when
    the pass crossed the gauge or was due to and whether the fetched passes
    hold the look.
    """

    seen: bool = Field(
        description = (
            "Whether the fetched passes hold the look, meaning a crossing of that "
            "cycle whose swath covers the gauge"
        )
    )
    station : str     = catalog_key()
    time    : Instant = Field(
        description = (
            "The instant the pass crossed the gauge wherever the fetched passes hold "
            "that crossing, or the instant it was due to otherwise, in UTC"
        )
    )

    class Config:
        """
        Refuses a second row for one gauge and one pass of one cycle.
        """

        unique = [KEY, "cycle_number", "pass_number"]


class ExampleSchema(TableSchema):
    """
    The example table, one row for each sample of the Level 2 Unsmoothed
    pass the methods page draws that sits within reach of its gauge, as a
    selection reads it before any condition removes a sample.
    """

    ancillary_surface_classification_flag: str = Field(
        description =
            "The surface type a map built from MODIS and GlobCover gives the sample",
        isin     = list(Surface),
        nullable = True
    )
    cross_track_distance: float = Field(
        description = (
            "The distance in meters from the satellite's nadir track, negative on "
            "its left side"
        )
    )
    distance: float = Field(
        description = "The distance in meters of the sample from the gauge",
        ge          = 0
    )
    distance_to_coast: float = Field(
        description = (
            "The distance in meters to the coast the Expert file gives the 2 km pixel "
            "holding the sample, negative on the land side"
        ),
        nullable = True
    )
    height_ellipsoid: float = Field(
        description = (
            "The sea surface height in meters above the WGS 84 ellipsoid, as a "
            "selection rebuilds it"
        ),
        nullable = True
    )
    latitude  : float = Field(description="Where the sample sits in degrees north")
    longitude : float = Field(
        description = "Where the sample sits in degrees east, from -180 to 180",
        in_range    = (-180, 180)
    )
    quality: str = Field(
        description = "The quality band of the height",
        isin        = list(Quality),
        nullable    = True
    )
    sample_uncertainty: float = Field(
        description = "The one-sigma random error in meters the product states",
        nullable    = True
    )
    time: Instant = Field(description="The instant the sample was measured at, in UTC")


def produced() -> Any:
    """
    Declares the column naming the level of SWOT product a row was read
    from.
    """
    return Field(
        description = "The level of SWOT product the samples were read from",
        isin        = list(Level)
    )


def share() -> Any:
    """
    Declares a column holding the share of a gauge's samples within the
    search radius that one condition of the selection removes, empty where
    the level carries nothing the condition reads.
    """
    return Field(
        description = (
            "The share of the samples within the search radius that the condition "
            "removes, empty where the level carries nothing it reads"
        ),
        in_range = (0, 1),
        nullable = True
    )


def converted(description: str) -> Any:
    """
    Declares a column the conversion to NAVD 88 fills, empty on the
    ellipsoid, which no step converts to.
    """
    return Field(description=description, nullable=True)


def uncertain(description: str) -> Any:
    """
    Declares a column holding one uncertainty of a pass's height, in meters,
    empty where the level or the count of samples leaves it unmeasured.
    """
    return Field(description=description, ge=0, nullable=True)


class PassHeightSchema(PassSchema):
    """
    The heights table, one row for each pass at each gauge whose samples
    within the search radius give a height, naming the level they were read
    from, the height they reduce to, how widely they spread, how many there
    are, every uncertainty of the height, and where the gauge sits across
    the pass, beside what each step of the conversion to NAVD 88 adds.

    Each spread, count, and uncertainty is that of the heights on the
    reference the settings name, and each column the conversion fills holds
    the median over the kept samples of what its step adds, so the columns
    need not sum to `height_navd88` exactly.
    """

    cross_track_distance: float = Field(
        description = (
            "The distance in meters of the gauge from the pass's nadir track, "
            "negative on its left side, empty where the pass schedule holds no "
            "crossing of the pass"
        ),
        in_range = (-Half.OUTER, Half.OUTER),
        nullable = True
    )
    frame_shift: float = converted(
        description = (
            "The median of the meters the change from ITRF2014 to NAD83(2011) adds to "
            "each kept sample"
        )
    )
    geoid_height: float = converted(
        description = (
            "The median of the GEOID18 geoid height in meters at each kept sample, "
            "which the height on NAVD 88 subtracts"
        )
    )
    gnss_station: str = converted(
        description = "The GNSS station whose vertical rate gives the land's motion"
    )
    half_swath       : str   = halved()
    height_ellipsoid : float = Field(
        description = (
            "The pass's sea surface height in meters above the WGS 84 ellipsoid, with "
            "the tides and the atmosphere's effect left in and the solid Earth tide "
            "and the pole tide taken out, the median over the kept samples"
        )
    )
    height_navd88: float = converted(
        description =
            "The pass's height in meters on NAVD 88 at the instant it was measured"
    )
    height_navd88_2010: float = converted(
        description = (
            "The pass's height in meters on NAVD 88 at epoch 2010.0, the epoch "
            "GEOID18 is defined for, once the land's motion is taken out"
        )
    )
    land_shift: float = converted(
        description = (
            "The meters added to move the pass's height back to epoch 2010.0, for the "
            "land's motion beneath the gauge since then"
        )
    )
    mad: float = Field(
        description = "The median absolute deviation in meters of the kept samples",
        ge          = 0
    )
    mean_distance: float = Field(
        description = "The mean distance in meters of the kept samples from the gauge",
        ge          = 0
    )
    product       : str   = produced()
    rate_up_nad83 : float = converted(
        description = "The land's vertical rate in meters a year in NAD83(2011)"
    )
    sample_uncertainty: float = uncertain(
        description = (
            "The median of the random error in meters the product states for each kept "
            "sample"
        )
    )
    samples: int = Field(
        description = "The samples the height rests on, once the reduction kept them",
        ge          = 1
    )
    spread_excess: float = uncertain(
        description = (
            "The spread in meters of the kept samples that their random error leaves "
            "unexplained"
        )
    )
    station : str     = catalog_key()
    time    : Instant = Field(
        description =
            "The median of the instants the kept samples were measured at, in UTC"
    )
    time_end: Instant = Field(
        description = "The instant the last kept sample was measured at, in UTC"
    )
    time_start: Instant = Field(
        description = "The instant the first kept sample was measured at, in UTC"
    )
    uncertainty: float = uncertain(
        description = "The uncertainty in meters the settings name as the height's own"
    )
    uncertainty_analytic: float = uncertain(
        description = (
            "The uncertainty in meters read in closed form from the spread of the kept "
            "samples"
        )
    )
    uncertainty_bootstrap: float = uncertain(
        description = "The uncertainty in meters the bootstrap of the samples gives"
    )
    uncertainty_swot: float = uncertain(
        description = "The uncertainty in meters the product's own random error gives"
    )

    class Config:
        """
        Refuses a second row for one gauge and one pass of one cycle.
        """

        unique = [KEY, "cycle_number", "pass_number"]


class SelectionSchema(TableSchema):
    """
    The selection table, one row for each gauge and each level of product
    holding a sample within the search radius of it, counting the passes and
    the samples there, the share each condition of the selection removes,
    and the passes and the samples left.
    """

    chosen_passes: int = Field(
        description = "The passes whose height the heights table reads from the level",
        ge          = 0
    )
    coast_removed : float = share()
    passes        : int   = Field(
        description = "The passes holding a sample within the search radius",
        ge          = 1
    )
    product         : str   = produced()
    quality_removed : float = share()
    samples         : int   = Field(
        description = "The samples within the search radius",
        ge          = 1
    )
    station         : str   = catalog_key()
    surface_removed : float = share()
    usable          : int   = Field(
        description = "The samples within the search radius that meet every condition",
        ge          = 0
    )
    usable_passes: int = Field(
        description =
            "The passes keeping at least the fewest usable samples the settings ask",
        ge = 0
    )

    class Config:
        """
        Refuses a second row for one gauge and one level.
        """

        unique = [KEY, "product"]


AvisoSampleFrame      = DataFrame[AvisoSampleSchema]
CountFrame            = DataFrame[CountSchema]
CrossingFrame         = DataFrame[CrossingSchema]
CycleFrame            = DataFrame[CycleSchema]
DistanceFrame         = DataFrame[DistanceSchema]
ExampleFrame          = DataFrame[ExampleSchema]
GroundTrackFrame      = DataFrame[GroundTrackSchema]
LookFrame             = DataFrame[LookSchema]
PassHeightFrame       = DataFrame[PassHeightSchema]
SampleFrame           = DataFrame[SampleSchema]
SelectionFrame        = DataFrame[SelectionSchema]
TrackFrame            = DataFrame[TrackSchema]
UnsmoothedSampleFrame = DataFrame[UnsmoothedSampleSchema]
