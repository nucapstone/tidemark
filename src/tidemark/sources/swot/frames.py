"""
Declares the tables a SWOT fetch writes and the pass schedule computes,
meaning `SampleSchema` for the samples `tidemark fetch swot` keeps
within reach of a gauge in every file, and `TrackSchema` for the nadir
track of every pass it kept, beside the tables `tidemark run` computes
from them, from where each gauge sits across every pass near it to every
look due there, which `tidemark schedule` writes into the package, and
`PassHeightSchema` and `SelectionSchema` for the height each pass gives at
each gauge and the report of what the selection behind those heights keeps,
and `ExampleSchema` for the one pass the methods page draws at each gauge,
which `docs:render` reads out of the samples table.

A column read out of a Level 2 pass keeps the name JPL's `SWOT Level 2
KaRIn Low Rate Sea Surface Height Product Description`, JPL D-56407, gives
the variable or the global attribute it holds, one read out of a Level 3
pass the name the DUACS Level 3 handbook gives it, and a column carrying a
quality band takes the name of the flag it is read from with `_qual` spelled
out as `_quality`.
"""

from collections.abc import Collection, Mapping
from datetime        import timedelta
from enum            import StrEnum, auto, nonmember
from pandera.polars  import Field
from pandera.typing.polars import DataFrame
from polars                import Boolean, Expr, Float64, Int64, List, String, any_horizontal, col, lit, when
from typing                import Any, Self

from tidemark.analysis.pipeline.config import Height, Level, PipelineConfig, Quality, Surface, Variant
from tidemark.sources.gauges.frames    import Instant, KEY, TableSchema, catalog_key
from tidemark.sources.swot.corrections import Correction
from tidemark.sources.swot.exceptions  import Unattributed

GOOD = ("good", "eclipse")
"""
The values of a Level 3 `quality_flag` the DUACS Level 3 handbook
recommends keeping, 0 and 3 (§2.5), the first of them also the good band of
a Level 2 height.
"""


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
    Where a granule of one level holds the value each column of a table read
    out of a pass takes, `BAND` naming a quality band read from a bit mask
    the granule holds as a variable, and `EXPERT` naming a variable of the
    Expert file of the same pass, which a sample of any other file of that
    level takes from the Expert sample nearest it.
    """

    ATTRIBUTE  = auto()
    BAND       = auto()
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

    @classmethod
    def processed(cls, crid: Expr) -> Expr:
        """
        Reads the temporality of a Level 2 pass from its `crid`, whose
        second character JPL's `SWOT Science Data Products User Handbook`,
        JPL D-109532, spells `G` for reprocessing and `I` for forward
        processing (§5.4.1), leaving any other character empty.
        """
        return crid.str.slice(1, 1).replace_strict(
            {"G": cls.REPROC, "I": cls.FORWARD},
            default      = None,
            return_dtype = String
        )


class Orbit(StrEnum):
    """
    The orbit SWOT flew a pass on, which JPL's `SWOT Science Data Products
    User Handbook`, JPL D-109532, tells apart by the pass's cycle, numbering
    the cycles of the 21-day orbit from 001 to 399 and those of the orbit
    SWOT flew in its first months, which repeated every day, from 400, the
    cycle `DAILY_FROM` holds, to 578.

    Each orbit numbers its passes on a scheme of its own, so a pass number
    names a track only beside its orbit, and `REPEAT` holds the days the
    21-day orbit takes to fly every track once.
    """

    DAILY      = auto()
    NOMINAL    = auto()
    DAILY_FROM = nonmember(400)
    REPEAT     = nonmember(timedelta(days=21))

    @classmethod
    def flown(cls, cycle_number: int) -> Self:
        """
        Reads the orbit a pass of the cycle `cycle_number` was flown on.
        """
        return cls.NOMINAL if cycle_number < cls.DAILY_FROM else cls.DAILY


def banded(flag: str) -> Any:
    """
    Declares a column holding the quality band the integer in `flag`, a bit
    mask a Level 2 granule holds as a variable, falls in.
    """
    return Field(
        description = f"The quality band `{flag}` falls in",
        isin        = list(Quality),
        metadata    = {"band": flag, "held": {Level.L2: Held.BAND}},
        nullable    = True
    )


def carried(**given: Any) -> Any:
    """
    Declares a column holding a term of a correction the Level 2 Expert
    file holds as a variable, which an Unsmoothed sample takes from the
    Expert sample nearest it, as `Subset.carried` finds it, and which stays
    empty wherever the fetch kept no Expert part of the pass, or wherever
    an Expert flag masks it, as `sourced` declares, with `given` naming the
    rest of what the column declares.
    """
    return sourced(Held.EXPERT, Level.L2, nullable=True, **given)


def coastal() -> Any:
    """
    Declares the column holding a sample's distance to the OpenStreetMap
    coastline, which `Coastline.measured` gives it.
    """
    return Field(
        description = (
            "The distance in meters to the nearest point of the OpenStreetMap "
            "coastline, negative on the land side"
        )
    )


def cycled() -> Any:
    """
    Declares the column naming the cycle a row belongs to, which a granule
    of either level holds as a global attribute.
    """
    return sourced(
        Held.ATTRIBUTE,
        *Level,
        description = "Which repeat of SWOT's ground track a row comes from"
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


def measured(*levels: Level, **given: Any) -> Any:
    """
    Declares a column a granule of each of `levels` holds as a variable,
    which stays empty wherever the product wrote its fill value and on a
    row of any other level unless `given` declares it required, with `given`
    naming the rest of what the column declares.
    """
    return sourced(Held.VARIABLE, *levels, **{"nullable": True} | given)


def numbered() -> Any:
    """
    Declares the column naming a pass within its cycle, which a granule of
    either level holds as a global attribute.
    """
    return sourced(
        Held.ATTRIBUTE,
        *Level,
        description = "Which pass a row comes from, a number it keeps every cycle"
    )


def sourced(
    kind    : Held,
    *levels : Level,
    admits  : tuple[int | str, ...] = (0,),
    masked  : str | None            = None,
    **given : Any
) -> Any:
    """
    Declares a column whose value a granule of each of `levels` holds as
    `kind`, kept only where the flag `masked` names reads a value `admits`
    lists, by default 0, the value JPL D-56407 names good in a bit mask
    (§4.2.3), with `given` naming the rest of what the column declares.
    """
    return Field(
        metadata = {"held": dict.fromkeys(levels, kind)}
        | ({"admits": admits, "masked": masked} if masked else {}),
        **given
    )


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
    field's metadata naming, under each level whose granules hold its value,
    where they hold it.
    """

    @classmethod
    def attributed(cls, attributes: Mapping[str, object], level: Level) -> list[Expr]:
        """
        Builds a column for each global attribute the table reads from a
        pass of `level`, holding on every row the value `attributes` gives
        it.

        Raises:
            Unattributed: When `attributes` lacks one the table reads,
                          naming each it lacks.
        """
        held = cls.held(Held.ATTRIBUTE, level)

        if missing := [name for name in held if name not in attributes]:
            raise Unattributed(missing)

        return [lit(attributes[name]).alias(name) for name in held]

    @classmethod
    def bands(cls, level: Level | None = None) -> dict[str, str]:
        """
        Pairs each column holding a quality band a granule of `level` gives,
        or a granule of either level where none is named, with the flag it
        is read from.

        Returns:
            The flag each band column names, under that column's name, and
            none where the table holds no such band.
        """
        return {
            name: column.metadata["band"]
            for name, column in cls.to_schema().columns.items()
            if "band" in (column.metadata or {})
            and (level is None or level in column.metadata["held"])
        }

    @classmethod
    def held(cls, kind: Held, level: Level) -> list[str]:
        """
        Separates out the columns a granule of `level` holds as `kind`.

        Returns:
            Those columns in sorted order, which is the order a fetch's
            request records its variables in.
        """
        return sorted(
            name
            for name, column in cls.to_schema().columns.items()
            if (column.metadata or {}).get("held", {}).get(level) == kind
        )

    @classmethod
    def masks(cls, level: Level, *kinds: Held) -> dict[str, str]:
        """
        Pairs each column of `level` held as one of `kinds` that a flag
        masks with the flag, which a read decodes beside it.

        Returns:
            The flag each such column names, under that column's name.
        """
        return {
            name: column.metadata["masked"]
            for name, column in cls.to_schema().columns.items()
            if "masked" in (column.metadata or {})
            and column.metadata["held"].get(level) in kinds
        }

    @classmethod
    def stored(cls, level: Level, *kinds: Held) -> list[str]:
        """
        Lists what a part of `level` holds of the table's columns, the
        coordinates and then, in sorted order, each variable, the bit mask
        each quality band is read from, each column `kinds` names, and each
        flag masking a variable or one of those columns, which is what a
        fetch requests and a read decodes.
        """
        return [
            *cls.held(Held.COORDINATE, level),
            *sorted(
                {
                    *cls.held(Held.VARIABLE, level),
                    *cls.bands(level).values(),
                    *(name for kind in kinds for name in cls.held(kind, level)),
                    *cls.masks(level, Held.VARIABLE, *kinds).values()
                }
            )
        ]

    @classmethod
    def unmasked(cls, level: Level, names: Collection[str]) -> list[Expr]:
        """
        Expresses each column of `level` that a flag masks as its own
        value wherever the flag reads one the column admits, and as nothing
        elsewhere, for each such column that `names`, the variables a part
        holds, lists beside its flag.
        """
        columns = cls.to_schema().columns

        return [
            when(
                any_horizontal(
                    col(flag) == admit for admit in columns[name].metadata["admits"]
                )
            ).then(col(name)).alias(name)
            for name, flag in cls.masks(level, *Held).items()
            if {flag, name} <= {*names}
        ]


class SampleSchema(PartSchema):
    """
    The samples table, one row per SWOT sample within reach of a gauge,
    across every pass a fetch kept of the Level 2 Expert file, the Level 2
    Unsmoothed file, and the Level 3 Unsmoothed file, each row naming its
    level, its file, its pass, and the instant it was measured at.

    A column stays empty on a row of a level whose granules hold nothing for
    it. A Level 2 row holds both heights above the ellipsoid and the quality
    band of each beside the terms of each correction the product applies
    to an anomaly, which an Unsmoothed row takes from the Expert sample
    nearest it. A Level 3 row holds `ssha_unfiltered`, which already has
    every correction applied, beside each term a reader adds back, as the
    handbook's Expert and Unsmoothed `comment` attributes set out (§6.1). A
    flag is held as the name its `flag_meanings` gives its value.
    """

    ancillary_surface_classification_flag: str = measured(
        Level.L2,
        description =
            "The surface type a map built from MODIS and GlobCover gives the sample",
        isin = list(Surface)
    )
    calibration: float = measured(
        Level.L3,
        description = (
            "The calibration in meters against the nadir altimeters, already "
            "applied to `ssha_unfiltered`, which `ssha_unfiltered - calibration` undoes"
        )
    )
    coastline_distance : float = coastal()
    crid               : str   = sourced(
        Held.ATTRIBUTE,
        Level.L2,
        description = (
            "The composite release identifier naming the processing software and "
            "inputs that produced the pass"
        ),
        nullable = True
    )
    cross_track_distance: float = measured(
        *Level,
        description = (
            "The distance in meters from the satellite's nadir track, negative on "
            "its left side"
        )
    )
    dac: float = Field(
        description = (
            "The dynamic atmospheric correction in meters, the sea surface's "
            "response to air pressure and wind, already removed from "
            "`ssha_unfiltered`"
        ),
        metadata = {"held": {Level.L2: Held.EXPERT, Level.L3: Held.VARIABLE}},
        nullable = True
    )
    distance_to_coast: float = carried(
        description = (
            "The distance in meters along the surface to the nearest coast, which the "
            "files sign negative on the land side, although JPL D-56407 describes it "
            "as zero over land (§4.1.5)"
        )
    )
    file: str = Field(
        description = (
            "The file of its level the sample was read from, spelled as the "
            "file's own name spells it"
        ),
        isin = list(Variant)
    )
    height_cor_xover: float = measured(
        Level.L2,
        admits      = ("good",),
        description = (
            "The crossover correction in meters, which the product computes and "
            "adds to no height, empty wherever `height_cor_xover_qual` does not "
            "read good"
        ),
        masked = "height_cor_xover_qual"
    )
    internal_tide: float = measured(
        Level.L3,
        description = (
            "The coherent internal tide in meters, already removed from "
            "`ssha_unfiltered`"
        )
    )
    latitude: float = sourced(
        Held.COORDINATE,
        *Level,
        description = "Where the sample sits in degrees north"
    )
    level: str = Field(
        description = "The level of SWOT product the sample was read from",
        isin        = list(Level)
    )
    load_tide_fes: float = carried(
        description = (
            "The load tide in meters, whose short-period part `ocean_tide_fes` "
            "already includes"
        )
    )
    longitude: float = sourced(
        Held.COORDINATE,
        *Level,
        description = "Where the sample sits in degrees east, from -180 to 180",
        in_range    = (-180, 180)
    )
    mean_sea_surface_cnescls: float = carried(
        description = "The mean sea surface in meters above the ellipsoid"
    )
    mss: float = measured(
        Level.L3,
        description = "The mean sea surface in meters above the ellipsoid"
    )
    ocean_tide: float = measured(
        Level.L3,
        description = (
            "The geocentric ocean tide in meters, the ocean tide and its load tide "
            "summed, already removed from `ssha_unfiltered`"
        )
    )
    ocean_tide_fes: float = carried(
        admits      = (Surface.OPEN_OCEAN, Surface.FLOATING_ICE),
        description = (
            "The ocean tide in meters, including the short-period load tide and the "
            "long-period equilibrium tide, empty wherever the Expert file's "
            "`ancillary_surface_classification_flag` reads neither open ocean nor "
            "floating ice, since the product gives the load tide alone there"
        ),
        masked = "ancillary_surface_classification_flag"
    )
    pole_tide       : float = carried(description="The pole tide in meters")
    product_version : str   = sourced(
        Held.ATTRIBUTE,
        Level.L3,
        description = "The version of the Level 3 product the pass was read from",
        nullable    = True
    )
    quality_flag: str = measured(
        Level.L3,
        description = "The name the product gives the sample's quality value",
        isin        = [
            "bad_quality_coast", "bad_swath_extremities", "eclipse", "extremes", "good",
            "ice", "ice_unsure", "local_outliers", "mission_event", "no_data",
            "not_on_sea", "ocean_unsure", "rain", "soft_outliers"
        ]
    )
    solid_earth_tide : float = carried(description="The solid Earth tide in meters")
    ssh_karin        : float = measured(
        Level.L2,
        description = (
            "The sea surface height in meters above the ellipsoid, corrected for "
            "the wet troposphere by the radiometer and for the sea state bias by "
            "the product's first correction"
        )
    )
    ssh_karin_2: float = measured(
        Level.L2,
        description = (
            "The sea surface height in meters above the ellipsoid, corrected for "
            "the wet troposphere by a weather model and for the sea state bias by "
            "the product's second correction"
        )
    )
    ssh_karin_2_quality : str   = banded("ssh_karin_2_qual")
    ssh_karin_quality   : str   = banded("ssh_karin_qual")
    ssh_karin_uncert    : float = measured(
        Level.L2,
        description =
            "The one-sigma random error in meters of either sea surface height"
    )
    ssha_unfiltered: float = measured(
        Level.L3,
        description = (
            "The sea surface height anomaly in meters, calibrated and edited and "
            "with every correction applied"
        )
    )
    swh_karin: float = carried(
        description = (
            "The significant wave height in meters KaRIn measures, empty wherever "
            "`swh_karin_qual` does not read good"
        ),
        masked = "swh_karin_qual"
    )
    temporality: str = sourced(
        Held.ATTRIBUTE,
        Level.L3,
        description = (
            "The directory AVISO serves the pass's file from, `reproc` for a file "
            "calibrated from the delayed-time nadir products and `forward` for one "
            "calibrated from the near-real-time ones"
        ),
        isin     = list(Temporality),
        nullable = True
    )
    time: Instant = measured(
        *Level,
        description = "The instant the sample was measured at, in UTC",
        nullable    = False
    )

    @classmethod
    def landward(cls, distance: str) -> Expr:
        """
        Matches each distance to the coast in the column `distance`
        that lies on the land side, where `coastline_distance` and
        `distance_to_coast` each read negative.

        The match reads the sign bit of the distance's 64-bit float through
        `Expr.reinterpret`, so a land-side distance `Coastline.measured`
        rounds to `-0.0` still matches while `0.0` does not.
        """
        return col(distance).reinterpret(dtype=Int64) < 0

    @staticmethod
    def rebuilt(config: PipelineConfig, level: Level) -> Expr:
        """
        Reads the height above the ellipsoid of each sample of `level` as
        `selected` reads it: Level 2 from the height `config` names, rebuilt
        through `Correction.rebuilt` where that is `tide_free_height` and
        given the crossover correction alone elsewhere, and Level 3 from
        `ssha_unfiltered`.
        """
        if level is Level.L3:
            return Correction.rebuilt(col("ssha_unfiltered"), level)

        given = col(config.height.variable)

        return (
            Correction.rebuilt(given, level)
            if config.height is Height.TIDE_FREE_HEIGHT
            else given + Correction.CROSSOVER.added(level)
        )

    @classmethod
    def selected(cls, config: PipelineConfig, level: Level) -> list[Expr]:
        """
        Reads each sample of `level` as a selection reads it, naming the
        level, the height, the FES ocean tide `Correction.modeled` gives,
        the sample's random error, and whether it meets the quality,
        surface, coast, and cross-track conditions `config` sets, each in
        the column the heights table reads it from.

        Both levels read the coast from `coastline_distance`, which
        `Coastline.measured` gives every sample from the one OpenStreetMap
        coastline, negative on the land side of it, the side holding any
        river upstream of where the coastline crosses its mouth. A coast
        distance of zero therefore keeps every sample, and one above zero
        keeps the samples at least that far out to sea.

        Level 2 reads the height `config` names, rebuilding it
        through `Correction.rebuilt` from `ssh_karin_2` where that is
        `tide_free_height` and adding the crossover correction alone
        elsewhere, as JPL D-56407 directs (§4.1.8), and Level 3 rebuilds
        its height the same way from `ssha_unfiltered`. `Samples.nearby`
        gives each Level 3 sample the load tide as `load_tide_fes`, which
        the Level 2 Expert file of the same pass computes from the same
        FES2022 model, since only AVISO's Technical file separates the
        load tide from `ocean_tide` (Table 6). The Level 3 file names no
        ellipsoid for its sum, whereas it names its mean sea surface as
        CNES_CLS_2025, which AVISO publishes above WGS 84 and whose sum
        carries the level AVISO's calibration gives. A Level 3 sample counts
        as good at a `quality_flag` of `good` or `eclipse`, the values 0
        and 3 the handbook recommends keeping (§2.5), whatever band `config`
        names. The product carries no random error or surface type, so those
        columns stay empty, and the editing that set `quality_flag` already
        read the surface type (§2.5).

        The FES2022 ocean tide, `tide_fes`, leaves out the load tide each
        level's ocean tide holds, reading `ocean_tide_fes` on Level 2 and
        `ocean_tide` on Level 3 less `load_tide_fes`. A Level 2 sample whose
        surface type reads neither open ocean nor floating ice has none,
        since the product's `ocean_tide_fes` holds the load tide alone there
        (§4.1.3).
        """
        match level:
            case Level.L2:
                tide = when(
                    col("ancillary_surface_classification_flag").is_in(
                        [Surface.FLOATING_ICE, Surface.OPEN_OCEAN]
                    )
                ).then(Correction.modeled(level))
                measures = [
                    col("ssh_karin_uncert").alias("sample_uncertainty"),
                    col(config.height.band).is_in(config.quality_flag.admitted).alias(
                        "quality"
                    ),
                    (
                        col("ancillary_surface_classification_flag")
                        .is_in(config.surfaces)
                        .alias("surface")
                    )
                ]
            case Level.L3:
                tide     = Correction.modeled(level)
                measures = [
                    lit(None, Float64).alias("sample_uncertainty"),
                    col("quality_flag").is_in(GOOD).alias("quality"),
                    lit(None, Boolean).alias("surface")
                ]

        return [
            lit(level).alias("product"),
            cls.rebuilt(config, level).alias("height_ellipsoid"),
            tide.alias("tide_fes"),
            *measures,
            config.seaward(col("coastline_distance")).alias("coast"),
            config.across(col("cross_track_distance")).alias("track")
        ]

    @staticmethod
    def streamed(level: Level) -> Expr:
        """
        Reads the stream each sample of `level` was processed in, from the
        `crid` of a Level 2 granule as `Temporality.processed` reads it and
        from the `temporality` of a Level 3 file.
        """
        crid = Temporality.processed(col("crid"))

        return (crid if level is Level.L2 else col("temporality")).alias("stream")


class TrackSchema(PartSchema):
    """
    The nadir track of every pass a fetch kept, one row per line of each
    pass, naming where the point beneath the satellite sat when the line was
    measured and which way the satellite flew.
    """

    latitude_nadir: float = measured(
        Level.L2,
        description = "Where the point beneath the satellite sat in degrees north"
    )
    longitude_nadir: float = measured(
        Level.L2,
        description = (
            "Where the point beneath the satellite sat in degrees east, from -180 "
            "to 180"
        ),
        in_range = (-180, 180)
    )
    time: Instant = measured(
        Level.L2,
        description = "The instant the line was measured at, in UTC",
        nullable    = False
    )
    time_coverage_start: Instant = sourced(
        Held.ATTRIBUTE,
        Level.L2,
        description = (
            "The instant the pass's granule begins, in UTC, which is the instant the "
            "pass began wherever the granule holds the whole pass"
        )
    )
    velocity_heading: float = measured(
        Level.L2,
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


class CoastSchema(TableSchema):
    """
    The coasts table, one row for each gauge holding a Level 2 Unsmoothed
    sample within the search radius of it, comparing each sample's distance
    to the OpenStreetMap coastline with the `distance_to_coast` the Level 2
    file gives it.
    """

    difference_median: float = Field(
        description = (
            "The median in meters of the distance to the OpenStreetMap coastline "
            "less the Level 2 file's distance to the coast"
        )
    )
    difference_p90: float = Field(
        description = (
            "The 90th percentile in meters of the absolute difference between "
            "the distance to the OpenStreetMap coastline and the Level 2 file's "
            "distance to the coast"
        )
    )
    samples: int = Field(
        description = "The Level 2 Unsmoothed samples within the search radius",
        ge          = 1
    )
    sides_differ: float = Field(
        description = (
            "The share of the samples one distance places on land and the other "
            "at sea"
        ),
        in_range = (0, 1)
    )
    station: str = catalog_key()

    class Config:
        """
        Refuses a second row for one gauge.
        """

        unique = [KEY]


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


class ExampleSchema(PassSchema):
    """
    The samples the methods page draws, one row for each sample of the Level
    2 Unsmoothed pass it draws at each gauge that sits within reach of the
    gauge and carries a height in a quality band the default settings admit,
    as `Example.drawn` reads them out of the samples table.
    """

    ancillary_surface_classification_flag: str = Field(
        description =
            "The surface type a map built from MODIS and GlobCover gives the sample",
        isin     = list(Surface),
        nullable = True
    )

    coastline_distance   : float = coastal()
    cross_track_distance : float = Field(
        description = (
            "The distance in meters from the satellite's nadir track, negative on "
            "its left side"
        )
    )
    distance: float = Field(
        description = "The distance in meters of the sample from the gauge",
        ge          = 0
    )
    east: float = Field(
        description = "How far the sample sits east of the gauge in meters"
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
    north: float = Field(
        description = "How far the sample sits north of the gauge in meters"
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
    station: str  = catalog_key()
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


def streamed() -> Any:
    """
    Declares the column naming the stream a pass's product was processed in.
    """
    return Field(
        description = (
            "The stream the pass's product was processed in, `reproc` for a "
            "reprocessed pass and `forward` for one processed as it arrived, empty "
            "where a Level 2 `crid` names neither"
        ),
        isin     = list(Temporality),
        nullable = True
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
    The heights table, one row for each pass at each gauge and each level
    whose samples within the search radius give a height, naming the level
    they were read from and the stream its product was processed in, the
    height they reduce to, how widely they spread, how many there are, every
    uncertainty of the height, and where the gauge sits across the pass,
    beside what each step of the conversion to NAVD 88 adds.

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
            "the ocean tide and the atmosphere's effect left in and each term "
            "`Correction` backs out taken out, the median over the kept samples"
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
    land_shift_sigma: float = converted(
        description = (
            "The uncertainty in meters of that shift, the uncertainty of the rate over "
            "the years since epoch 2010.0"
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
    station  : str   = catalog_key()
    stream   : str   = streamed()
    tide_fes : float = Field(
        description = (
            "The median of the FES2022 ocean tide in meters over the kept samples "
            "holding one, without its load tide, empty where every kept sample lies "
            "over the product's land cells"
        ),
        nullable = True
    )
    time: Instant = Field(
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
        Refuses a second row for one level at one gauge and one pass of
        one cycle.
        """

        unique = [KEY, "cycle_number", "pass_number", "product"]

    @staticmethod
    def preferred(frame: DataFrame, level: Level = Level.L3) -> DataFrame:
        """
        Keeps one row of `frame` for each pass at each gauge, taking the row
        from `level` where both levels qualify.
        """
        return frame.sort(col("product") == level, descending=True).unique(
            [KEY, "cycle_number", "pass_number"],
            keep           = "first",
            maintain_order = True
        )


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
    track_removed   : float = share()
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


CoastFrame       = DataFrame[CoastSchema]
CountFrame       = DataFrame[CountSchema]
CrossingFrame    = DataFrame[CrossingSchema]
CycleFrame       = DataFrame[CycleSchema]
DistanceFrame    = DataFrame[DistanceSchema]
ExampleFrame     = DataFrame[ExampleSchema]
GroundTrackFrame = DataFrame[GroundTrackSchema]
LookFrame        = DataFrame[LookSchema]
PassHeightFrame  = DataFrame[PassHeightSchema]
SelectionFrame   = DataFrame[SelectionSchema]
TrackFrame       = DataFrame[TrackSchema]
