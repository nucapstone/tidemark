"""
Defines `PipelineConfig`, which holds every setting the analysis and the
SWOT fetch read as a field with a default, a note on where that default
comes from, and the values it accepts. `tidemark run` renders each field
as a command-line flag, and a `[tool.tidemark]` table in the repository's
`pyproject.toml` sets a field for every run. `Span` holds the first and the
last day a series is read over, and a field typed `Days` refuses a span that
ends before it starts.
"""

from collections.abc   import Mapping
from cyclopts          import Parameter
from datetime          import UTC, date, datetime, time, timedelta
from enum              import StrEnum, auto, nonmember
from functools         import cache
from math              import inf
from numpy.random      import Generator, default_rng
from pathlib           import Path
from polars            import Expr, String, col, lit
from pydantic          import AfterValidator, BaseModel, BeforeValidator, Field, StringConstraints, model_validator
from pydantic_core     import to_jsonable_python
from pydantic_settings import BaseSettings, PydanticBaseSettingsSource
from pydantic_settings.sources import PyprojectTomlConfigSettingsSource
from tomlkit import inline_table
from tomllib import loads
from typing  import Annotated, NamedTuple, Self

from tidemark.sources.storage.store import Store

# `Identifier` opens on a letter, a digit, or an underscore, so a key that names a
# directory under `data/` is never `.` or `..`.
type Days       = Annotated[Span, AfterValidator(Span.ordered)]
type Identifier = Annotated[str, StringConstraints(
    pattern = r"^[A-Za-z0-9_][A-Za-z0-9_.]*$"
)]
type Latitude  = Annotated[float, Field(ge=-90, le=90)]
type Longitude = Annotated[float, Field(ge=-180, le=180)]
type Meters    = Annotated[int, Field(ge=0)]
type Names     = Annotated[list[Identifier], AfterValidator(ordered)]
type Surfaces  = Annotated[list[Surface], AfterValidator(ordered)]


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
    def admitted(self) -> list[Quality]:
        """
        Lists the bands a selection reading this band keeps, meaning this
        band and every band JPL D-56407 ranks above it, from good down to
        bad.
        """
        return (ranked := Quality.ranked())[: ranked.index(self) + 1]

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
                    "A flag of 0, the band the mission's user handbook, JPL "
                    "D-109532, names as the one a reader would normally use."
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
        in, over the values each band's `meaning` states.

        Returns:
            The band as text, empty wherever the flag holds nothing.
        """
        return col(flag).bin_intervals(
            [0, 2**30 - 1, 2**31 - 1],
            labels       = cls.ranked(),
            right_closed = True
        ).cast(String)

    @classmethod
    def ranked(cls) -> list[Self]:
        """
        Orders the bands from good to bad, the order the values of the
        quality flag rise through.
        """
        return [cls.GOOD, cls.SUSPECT, cls.DEGRADED, cls.BAD]


def read(text: object) -> object:
    """
    Reads `text` as the inline table `written` writes, which is how a
    mapping setting arrives from the command line, and returns any other
    value unchanged.
    """
    return loads(f"value = {text}")["value"] if isinstance(text, str) else text


def to_kebab(field: str) -> str:
    """
    Replaces each underscore in `field` with a hyphen, which is how every
    key in the `[tool.tidemark]` table is spelled.
    """
    return field.replace("_", "-")


def written(default: Mapping[str, object] | BaseModel) -> str:
    """
    Writes `default`, a mapping or a model, as an inline table the way
    `pyproject.toml` takes the setting, leaving out each field a model holds
    as `None`, which a table cannot hold.
    """

    def table(value: object) -> object:

        if not isinstance(value, dict):
            return value
        inline = inline_table()
        inline.update({key: table(item) for key, item in value.items()})
        return inline

    return table(to_jsonable_python(default, exclude_none=True)).as_string()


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


# Subclassing the functional form leaves the class body free to add `instants` and
# `ordered`.
class Span(NamedTuple("Span", [("start", date), ("end", date)])):
    """
    The first and the last day a series is read over, both counted in UTC
    and both taken whole, so the span runs from the start of the first day
    to the end of the last.

    `instants` gives the two instants that bound it, and `ordered` checks
    the span on behalf of any field typed `Days`.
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


class Head(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    The head of one gauge, meaning how far the water its pass's pixels
    see stands above the water at the gauge at the pass's instant, which
    `Pairing.leveled` adds to the gauge's level, and the source it is read
    from.
    """

    source: HeadSource
    """
    The source the head is read from.
    """

    fitted: Days | None = None
    """
    The days of the gauge's own record whose six-minute means `EC2015`
    fits harmonic constants to, which hold no pass instant, and which
    `EC2015` alone reads.
    """

    station: Identifier | None = None
    """
    The CO-OPS identifier of the harmonic station whose predicted tide
    `NOAA` takes the gauge's own from, which `NOAA` alone reads.
    """

    @model_validator(mode="after")
    def the_source_names_what_it_reads(self) -> Self:
        """
        Raises where `NOAA` names no station or `EC2015` no fitted span,
        and where a head names what its source does not read, as `FES` and
        `GOMOFS` read neither.
        """
        reads = {HeadSource.EC2015: "fitted", HeadSource.NOAA: "station"}.get(
            self.source
        )

        for name in ("fitted", "station"):
            if (getattr(self, name) is None) is (name == reads):
                raise ValueError(
                    f"a head read from {self.source.name} "
                    f"{'names' if name == reads else 'leaves out'} `{name}`"
                )

        return self


class HeadSource(StrEnum):
    """
    Names where a gauge's head is read from.

    `NOAA` takes the predicted tide NOAA's CO-OPS Data API gives at a named
    harmonic station less the one it gives at the gauge, both on MSL, at
    each pass's instant. `EC2015` fits harmonic constants to the gauge's own
    record, carries each to every pixel of a pass by the ratio of the EC2015
    constants of Szpilka and colleagues at the pixel and at the gauge, and
    takes the median of the tide that gives at each pixel's own instant,
    less the fitted tide at the gauge at the pass's instant. `FES` reduces
    the FES2022 ocean tide the product gives each pixel, less its load tide,
    over the pixels the pass's clip keeps through the pass's own reduction,
    less the short-period tide the gauge's own harmonic fit predicts there
    at the pass's instant. `GOMOFS` reduces the same way the water level
    NOAA's Gulf of Maine Operational Forecast System nowcasts at each
    pixel's nearest wet cell, less the one it nowcasts at the gauge's, both
    at the pass's instant.
    """

    EC2015 = auto()
    FES    = auto()
    GOMOFS = auto()
    NOAA   = auto()


class Height(StrEnum):
    """
    Names the sea surface height a selection reads from a Level 2
    file, `TIDE_FREE_HEIGHT` for the water surface elevation $h_S$ that
    `Correction.rebuilt` computes from `ssh_karin_2` and the samples table's
    correction columns, and each other member spelled as the variable JPL
    D-56407 names, read with the crossover correction applied, and with the
    solid Earth, pole, and load tides left in, on the mean tide system. A
    Level 3 height is rebuilt whatever the member.

    JPL D-56407 corrects `ssh_karin` for the wet troposphere with the
    satellite's radiometer and `ssh_karin_2` with a weather model, which
    leaves `ssh_karin_2` free of the voids the radiometer leaves near land
    (§4.1.3). Hay and colleagues read `ssh_karin_2` beside the coast for
    that reason.
    """

    SSH_KARIN        = auto()
    SSH_KARIN_2      = auto()
    TIDE_FREE_HEIGHT = auto()

    @property
    def band(self) -> str:
        """
        Names the column of a samples table holding the quality band of
        the height.
        """
        return f"{self.variable}_quality"

    @property
    def variable(self) -> str:
        """
        Names the Level 2 variable the height is read from.
        """
        match self:
            case Height.TIDE_FREE_HEIGHT: return Height.SSH_KARIN_2.value
            case _: return self.value


class Level(StrEnum):
    """
    Names a level of SWOT product, `L2` for PO.DAAC's Level 2 low rate sea
    surface height and `L3` for AVISO's Level 3 Unsmoothed product, each
    reached with a login of its own.
    """

    L2 = "l2"
    L3 = "l3"


class Reduction(StrEnum):
    """
    Names how the samples of one pass at one gauge reduce to one height,
    which `Gathered.center` in `tidemark.sources.swot.heights` computes.

    `MEDIAN` takes their median, as Lichtman and colleagues, Rong and
    colleagues, and Vega-Gimenez and colleagues each do around a gauge on
    a pass. `MEAN` takes their mean. `NEAREST` takes the sample nearest
    the gauge, and `INVERSE_DISTANCE` weights each sample by the inverse
    square of its distance from the gauge, the two ways Fan and colleagues
    read SWOT at a gauge, though they state no power for the distance.
    `LINEAR` interpolates the samples linearly to the gauge across their
    Delaunay triangulation, where Hay and colleagues interpolated the 2 km
    grid bilinearly to each buoy, and gives no height where the gauge lies
    outside the samples. `GAUSSIAN` weights each sample by a Gaussian of its
    distance whose standard deviation is half the search radius, so a sample
    at the edge of the radius weighs e⁻² of one at the gauge, a width no
    comparison with a gauge sets and this project chose. `WEIGHTED` weights
    each sample by the inverse square of the random error the product states
    for it, and so reads Level 2 alone, since Level 3 states none. `PLANE`
    fits a plane to the samples by least squares and reads its height at the
    gauge, giving none where the samples lie on one line, which leaves the
    plane's tilt across that line unfixed, or where the gauge's leverage,
    the first diagonal element of the inverse of the design's Gram matrix,
    exceeds one, since the plane's height at the gauge then varies more than
    a single sample's does.
    """

    GAUSSIAN         = auto()
    INVERSE_DISTANCE = auto()
    LINEAR           = auto()
    MEAN             = auto()
    MEDIAN           = auto()
    NEAREST          = auto()
    PLANE            = auto()
    WEIGHTED         = auto()


class Reference(StrEnum):
    """
    Names a height reference, whose `meaning` states the surface each one
    names.
    """

    ELLIPSOID = auto()
    NAVD88    = auto()

    @property
    def column(self) -> str:
        """
        Names the column holding a height on the surface the reference
        names, in the samples a pass reduces from and in the heights table
        alike.
        """
        return f"height_{self}"

    @property
    def meaning(self) -> str:
        """
        States the surface the reference names.
        """
        match self:
            case Reference.ELLIPSOID:
                return (
                    "The WGS 84 ellipsoid, which the SWOT product reports its own "
                    "heights above."
                )
            case Reference.NAVD88: return (
                "NAVD 88, the datum every gauge series reads on, Bar Harbor's "
                "through the offset the station catalog measures."
            )

    @property
    def terms(self) -> tuple[str, ...]:
        """
        Names the columns of a sample, beside its height, for which the
        heights table records the median over the samples a pass keeps,
        meaning the FES ocean tide on either reference and, on NAVD 88, the
        height above the ellipsoid the conversion starts from and what each
        of its steps adds.
        """
        match self:
            case Reference.ELLIPSOID : return ("tide_fes",)
            case Reference.NAVD88    : return (
                "frame_shift", "geoid_height", "height_ellipsoid", "tide_fes"
            )


class Surface(StrEnum):
    """
    Names a surface type JPL D-56407 gives a sample through
    `ancillary_surface_classification_flag`, read from a map built from
    MODIS and GlobCover, each member spelled as the flag's `flag_meanings`
    spell it.
    """

    AQUATIC_VEGETATION   = auto()
    CONTINENTAL_ICE_SNOW = auto()
    CONTINENTAL_WATER    = auto()
    FLOATING_ICE         = auto()
    LAND                 = auto()
    OPEN_OCEAN           = auto()
    SALTED_BASIN         = auto()


class Uncertainty(StrEnum):
    """
    Names a way of stating the uncertainty of the height a pass gives at a
    gauge, each written to the column `column` names.

    JPL D-56407 oversamples the Unsmoothed file, so each pixel of 250
    meters is a quarter of the resolution cell of 500 meters, and averaging
    N pixels reduces the random error by about √(N/4) rather than √N
    (§4.1.3), which every member reads as the count of independent samples.
    `BOOTSTRAP` resamples the kept samples, `ANALYTIC` reads the spread of
    the kept samples in closed form, and `SWOT` reads the random error the
    product states for each sample, which Level 3 does not carry.
    """

    ANALYTIC  = auto()
    BOOTSTRAP = auto()
    SWOT      = auto()

    @property
    def column(self) -> str:
        """
        Names the column of the heights table holding this uncertainty.
        """
        return f"uncertainty_{self}"


class Variant(StrEnum):
    """
    Names the file a SWOT Level 2 low rate sea surface height collection
    holds for each pass, spelled as the file's own name spells it after
    `SWOT_L2_LR_SSH_`.

    JPL's `SWOT Level 2 KaRIn Low Rate Sea Surface Height Product
    Description`, JPL D-56407, describes four files for every pass, meaning
    Basic and WindWave on a grid of 2 km, Expert on the same grid holding
    everything the other two hold beside the terms of each correction, and
    Unsmoothed on a grid of about 250 meters. `SPACING` holds the 2 km in
    meters.
    """

    BASIC      = "Basic"
    EXPERT     = "Expert"
    SPACING    = nonmember(2_000)
    UNSMOOTHED = "Unsmoothed"
    WINDWAVE   = "WindWave"

    @property
    def fixed(self) -> bool:
        """
        Tells whether every pass on one track holds the same lines in a
        file of this kind. JPL D-56407 samples the files on the 2 km grid
        on a geographically fixed grid aligned to the reference ground track
        (§3.4.2), whereas it ties the Unsmoothed file's grid to KaRIn's
        timing and the spacecraft's ephemeris, which vary from one pass to
        another, and leaves out the gaps at a granule's ends (§3.4.3), so
        the line crossing one place shifts from one cycle to the next, by a
        few lines on most tracks and by 247 between cycles 52 and 53 of pass
        285.
        """
        return self is not Variant.UNSMOOTHED

    @property
    def granules(self) -> str:
        """
        Spells the pattern the name of every file of this kind matches,
        which opens on `SWOT_L2_LR_SSH_` and this kind's own spelling, so a
        search of a collection holding all four kinds lists this one alone.
        """
        return f"SWOT_L2_LR_SSH_{self}_*"

    @property
    def groups(self) -> tuple[str, ...]:
        """
        Names the path of each group a file of this kind holds its variables
        in, joined to a variable's name with `/` to give the variable's
        own path. JPL D-56407 lays the Unsmoothed file out as the two half
        swaths, `left` and `right`, each on a grid of its own that can
        differ slightly from the other's (§3.2, §3.4.3), and the other three
        files hold every variable at the root, whose path is empty.
        """
        return ("/left", "/right") if self is Variant.UNSMOOTHED else ("",)

    @property
    def stride(self) -> int:
        """
        Counts the lines and the pixels of a file of this kind that span
        the 2 km of the coarser grid, which is one on that grid and eight on
        the Unsmoothed file's grid of 250 meters, so that a fetch reads the
        positions of every pass on the same 2 km spacing.
        """
        return 8 if self is Variant.UNSMOOTHED else 1


@cache
def _pyproject(
    path         : Path,
    settings_cls : type[BaseSettings]
) -> PyprojectTomlConfigSettingsSource:
    """
    Parses the `pyproject.toml` at `path` once for each settings class and
    returns that parse to every model built after.
    """
    return PyprojectTomlConfigSettingsSource(settings_cls, path)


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

    clip_deviations: Annotated[float, Field(gt=0)] | None = None
    """
    The most standard deviations a sample's height may sit from the median
    of its pass's samples at one gauge for the reduction to keep it, each
    standard deviation read as the median absolute deviation of those
    heights scaled by 1/Φ⁻¹(3/4), about 1.4826, or none to keep every
    sample. Bazzi and colleagues dropped every sample past two standard
    deviations read this way before comparing an acquisition with a gauge,
    and Lichtman and colleagues every sample of a pass past three median
    absolute deviations, about two standard deviations over normally
    distributed heights, whereas Vega-Gimenez and colleagues filtered
    outliers at 3.5 median absolute deviations.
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
    The file of the four the collection holds that a Level 2 fetch reads
    for every pass ahead of the Unsmoothed file, or the Unsmoothed file
    alone where this setting names it, and from whose parts the `tracks`
    step reads each nadir track. The default is the Expert file, which
    carries every variable of the Basic and WindWave files beside the
    terms of each correction applied to it.
    """

    collection_version: Identifier = "D"
    """
    The version of the collection that Earthdata publishes, which the granule
    search sends beside the collection's name. PO.DAAC ends each Version D
    collection's short name with the same letter this setting carries.
    """

    dry_beds: Names = ["Hohonu_tide_Fore_River_Portland_ME"]
    """
    The gauges whose sensor reads the bed rather than the water at low
    tide, each named by its key in the station catalog, by default Fore
    River at Portland, whose readings level off near the same height at
    every low tide, spring and neap alike. A tide fit leaves out each
    reading of such a gauge at or below its floor, the 95th percentile of
    its daily lowest readings, and a pass where the fitted tide reaches no
    higher than the floor takes no tide reading.
    """

    gap_hours: list[Annotated[float, Field(gt=0)]] = [
        0.5, 1, 2, 3, 6, 12,
        24, 48, 96, 168, 336
    ]
    """
    The length in hours of each stretch of readings the anchors hide to
    measure how far the tide's reading misses across a gap that long, from
    half an hour, about as long as the window between two readings, to two
    weeks.
    """

    gap_trials: Annotated[int, Field(ge=1)] = 500
    """
    The stretches of each length in `gap_hours` hidden at each anchor.
    """

    gnss_radius_m: Meters = 25_000
    """
    The distance in meters from a gauge within which its land motion is
    read from the GNSS station whose vertical rate NGL measures with the
    smallest uncertainty, 25,000 meters by default, among the stations whose
    series spans `gnss_span_years`. A gauge with no such station inside the
    distance reads the nearest one beyond it. NGL's long-running stations
    along the Maine coast agree on one vertical rate within their
    uncertainties, so the most certain station near a gauge stands for the
    land beneath it as well as the nearest does.
    """

    gnss_span_years: Annotated[float, Field(ge=0)] = 3.0
    """
    The fewest years a GNSS station's series spans for its vertical rate to
    be read, 3 by default, the shortest span over which the MIDAS estimator
    NGL computes each rate with tolerates one step in the series, such as
    an antenna change leaves, as Blewitt et al. 2016, doi:10.1002/2015JB012552,
    derive, whereas a step in a shorter series can bias the rate without
    bound, a figure derived for a series without gaps. MIDAS pairs readings
    a year apart wherever the series allows, so a signal repeating each year
    leaves the rate unbiased.
    """

    heads: Annotated[
        frozendict[Identifier, Head],
        BeforeValidator(read),
        Parameter(show_default=written)
    ] = frozendict(
        NWLON_8419870 = Head(source=HeadSource.NOAA, station="8423898")
    )
    """
    The head of each gauge whose pixels see other water than the gauge
    does, by its key in the station catalog, added to the gauge's level at
    each pass in the matchup, and so in the median residuals the network
    fit's baseline and curves take, every other gauge's level standing as
    it reads, whereas the network fit's elevations read each level
    without its head.
    The default sets Seavey Island, which sits up the Piscataqua from the
    river mouth its pixels see, on NOAA's predicted tide at Fort Point,
    8423898, a harmonic station NOAA removed in April 2020 whose constants,
    a vector average over 2008 to 2016, it still publishes, at the mouth.
    """

    height: Height = Height.TIDE_FREE_HEIGHT
    """
    The sea surface height a selection reads from a Level 2 file, by
    default `tide_free_height`, the water surface elevation rebuilt from `ssh_karin_2`,
    whose weather model leaves no void where the radiometer reads land, the
    height Hay and colleagues read beside the coast, whereas `ssh_karin` and
    `ssh_karin_2` read the product's height with the crossover correction
    applied, and with the solid Earth, pole, and load tides left in, on the
    mean tide system, and a Level 3 height is rebuilt under every setting.
    """

    jump_cycles: Annotated[int, Field(ge=1, le=12)] = 4
    """
    The most repeats of SWOT's 21-day orbit each window around a known
    change holds when `tidemark measure` measures the jump the change
    makes, 4 by default and from 1 to 12, so every track is crossed about
    as often on either side of the change. A window shortens to the whole
    repeats the samples on the shorter side span.
    """

    levels: Annotated[list[Level], Field(min_length=1)] = [Level.L3, Level.L2]
    """
    The levels of product a pass's height is read from, in the order a pass
    takes them, each pass reading the first that keeps `min_samples` usable
    samples, by default Level 3 ahead of Level 2, whereas Level 2 alone
    reads every pass from the level whose samples state their random error.
    """

    max_cell_distance_m: Meters = 700
    """
    The farthest in meters from a gauge the nearest wet cell of GoMOFS's
    grid sits for a head read from GoMOFS to read the water there, 700 by
    default, the spacing of about 700 m NOAA's page on GoMOFS gives its
    grid, at https://tidesandcurrents.noaa.gov/ofs/gomofs/gomofs_info.html,
    so a gauge whose water the grid leaves dry, up a river or inside a
    harbor, is refused rather than read off water the grid does reach.
    """

    max_cross_track_m: Meters | None = None
    """
    The farthest in meters from the satellite's nadir track a usable sample
    lies, or none to keep a sample however far out the product declares it
    valid. JPL's `SWOT Science Data Products User Handbook`, JPL D-109532,
    gives each half swath as the 50 km from 10 to 60 km beside the track.
    """

    max_deviations: Annotated[float, Field(gt=0)] = 3.0
    """
    The most standard deviations a pass's residual may sit from the median
    of every residual at its gauge for the comparison to keep the pass, 3
    by default, each standard deviation read as the median absolute
    deviation of those residuals scaled by 1/Φ⁻¹(3/4), about 1.4826, as the
    `clip_deviations` setting reads one. Lichtman and colleagues counted a
    difference between SWOT and a gauge an outlier past three median
    absolute deviations, once its slope with the water level came out.
    """

    min_coast_distance_m: Meters = 1
    """
    A distance in meters out to sea from the OpenStreetMap coastline that a
    usable sample keeps, 1 by default, the least whole distance that leaves
    out every sample on the land side, where the coastline's negative
    distances hold the rivers upstream of their mouths, and zero keeps every
    sample.
    """

    min_cross_track_m: Meters = 0
    """
    The nearest in meters to the satellite's nadir track a usable sample
    lies, 0 by default, which keeps every sample however near the track.
    """

    min_pass_share: Annotated[float, Field(gt=0, le=1)] = 0.5
    """
    The least share of the passes the default setting keeps at each gauge
    a sweep scores that another setting keeps there to be scored at all,
    half by default, so a setting keeping a few passes at a gauge cannot
    win on the chance their residuals fall close together.
    """

    min_passes: Annotated[int, Field(ge=2)] = 4
    """
    The fewest passes a row of the findings tables rests on, each holding
    at least `min_samples` samples at one gauge, and the fewest each window
    around a known change holds for a jump, 4 by default, the fewest passes
    any gauge held in the project's comparison of the High Rate pixel cloud
    with Level 2 and Level 3 Unsmoothed.
    """

    min_samples: Annotated[int, Field(ge=2)] = 5
    """
    The fewest usable samples a level keeps of one pass at one gauge for
    that pass to give a height, by default 5 and at least 2, since one
    sample has no spread, which `scipy.stats.bootstrap` refuses, and two or
    three give an unstable one. A level that falls short gives its pass no
    height, and a pass whose every level falls short gives none.
    `tidemark measure` reads it per pass at one gauge, for every row and
    every quality band.
    """

    open_anchors: Names = ["NWLON_8410140", "NWLON_8411060", "NWLON_8413320"]
    """
    The anchors on the open coast, by default Eastport, Cutler, and Bar
    Harbor, on which a sweep chooses a setting apart from the one chosen
    on every anchor, as it does at the tidal-river gauges `spread_gauges`
    names.
    """

    quality_flag: Quality = Quality.GOOD
    """
    A quality band of a SWOT sample's height, `good` by default, which the
    mission's user handbook, JPL D-109532, names as the band a reader would
    normally use.
    """

    radius_m: Meters = 5000
    """
    A search radius in meters around a gauge, 5,000 meters by default.
    """

    reach_m: Meters = 50_000
    """
    The distance in meters from a gauge within which a fetch keeps the SWOT
    samples of a file on the 2 km grid, bounding `radius_m`. The default of
    50,000 meters is the radius Vega-Gimenez and colleagues kept after
    testing radii out to 100 km, since the smallest differences from the
    gauges fell between 40 and 60 km.
    """

    reduction: Reduction = Reduction.MEDIAN
    """
    How the samples of one pass at one gauge reduce to one height, by
    default their median, which the closest comparisons with gauges take.
    """

    reference: Reference = Reference.NAVD88
    """
    A height reference, NAVD 88 by default, the datum every gauge series
    reads on, Bar Harbor's through the offset the station catalog measures
    from mean lower low water.
    """

    resamples: Annotated[int, Field(ge=2)] = 1000
    """
    The resamples the bootstrap draws of each pass's samples, of the whole
    passes on either side of a known change for a jump's interval, and of
    whole days for each term of the air temperature fit, 1,000 by default
    and at least 2, since the standard error of one resample is undefined.
    A pass of at most 1,000 samples under the median with no clip draws
    none, since its bootstrap is read exactly.
    """

    scored_anchors: Names = [
        "NWLON_8410140", "NWLON_8411060", "NWLON_8413320",
        "NWLON_8418150", "NWLON_8419870"
    ]
    """
    The anchors a setting of the height is scored on, each held out in turn
    and the setting chosen on the rest, by default the five NOAA stations,
    Eastport, Cutler, Bar Harbor, Portland, and Seavey Island, whose datums
    NOAA surveys.
    """

    screen_deviations: Annotated[float, Field(gt=0)] = 10.0
    """
    The most standard deviations the difference between a low-cost
    gauge and its reference at one instant may sit from the median of every
    such difference for the air temperature fit to keep the instant, 10 by
    default, each standard deviation read as `Gathered.deviation` in
    `tidemark.sources.swot.heights` reads one.
    """

    seed: Annotated[int, Field(ge=0)] = 0
    """
    The seed the random draws of the bootstrap, of each jump's resamples,
    of the stretches the anchors hide, and of the air temperature fit's
    days start from, so a run draws the same resamples every time.
    """

    spread_gauges: Names = [
        "Hohonu_tide_Bath_ME", "Hohonu_tide_Machias_radar",
        "Hohonu_tide_Machias_ultrasonic"
    ]
    """
    The gauges on tidal rivers a setting of the height is scored on apart
    from the anchors, by the spread of their residuals beside their datum,
    since an error in a gauge's survey moves only their mean, by default
    Bath and the two sensors at Machias.
    """

    surfaces: Surfaces = [Surface.CONTINENTAL_WATER, Surface.OPEN_OCEAN]
    """
    The surface types a selection keeps a Level 2 sample over, by default
    open ocean and continental water.
    """

    uncertainty: Uncertainty = Uncertainty.BOOTSTRAP
    """
    The uncertainty the heights table names as each pass's own, by default
    the bootstrap's, which reads any reduction the same way.
    """

    unsmoothed_reach_m: Meters = 10_000
    """
    The distance in meters from a gauge within which a fetch keeps the SWOT
    samples of a file on the 250 meter grid, meaning PO.DAAC's Level 2
    Unsmoothed file and AVISO's Level 3 Unsmoothed product, bounding
    `radius_m` as well. The default of 10,000 meters is the farthest from a
    gauge that any reading of this product takes a sample, the radius of
    the example the methods page opens on, so no sample past it is fetched
    or stored.
    """

    window_minutes: Annotated[int, Field(ge=1)] = 30
    """
    The most minutes apart the gauge readings on either side of a pass may
    sit for the pass to take the level interpolated between them, by default
    30, where Fan and colleagues interpolate between readings 6 minutes
    apart, since an interpolation across a longer gap spans an outage rather
    than the time between two readings.
    """

    @property
    def nowcasted(self) -> list[str]:
        """
        Lists each gauge whose GoMOFS water level a run reads, each whose
        head `heads` reads from GoMOFS and then each other gauge a sweep
        scores, whose GoMOFS transfer reads it.
        """
        return list(
            dict.fromkeys([*self.headed(HeadSource.GOMOFS), *self.scored_gauges])
        )

    @property
    def scored_gauges(self) -> list[str]:
        """
        Lists every gauge a sweep scores, the anchors `scored_anchors` names
        and then the gauges `spread_gauges` names.
        """
        return [*self.scored_anchors, *self.spread_gauges]

    def across(self, distance: Expr) -> Expr:
        """
        Marks each sample whose `distance` from the nadir track, negative
        on the track's left, falls between `min_cross_track_m` and
        `max_cross_track_m` on either side.
        """
        return distance.abs().is_between(
            self.min_cross_track_m,
            inf if self.max_cross_track_m is None else self.max_cross_track_m
        )

    def drawn(self, *numbers: int, station: str) -> Generator:
        """
        Starts the generator a bootstrap at one gauge draws from, seeded
        with `seed`, any `numbers` such as a pass's cycle and number, and
        the gauge's key, so a run draws the same resamples for each whatever
        else it reduces.
        """
        return default_rng([self.seed, *numbers, *station.encode()])

    @model_validator(mode="after")
    def each_level_is_named_once(self) -> Self:
        """
        Raises where `levels` names a level twice, since a pass takes the
        first level that keeps enough samples and a second mention of it
        would never be reached.
        """
        if len(set(self.levels)) < len(self.levels):
            raise ValueError(f"the levels {self.levels} name a level twice")

        return self

    def headed(self, *sources: "HeadSource") -> list[str]:
        """
        Lists the gauges whose head `heads` reads from any of `sources`.
        """
        return [
            station for station, head in self.heads.items() if head.source in sources
        ]

    def seaward(self, distance: Expr) -> Expr:
        """
        Marks each sample whose `distance` to the coastline reaches
        `min_coast_distance_m`, or every sample where that setting is zero.
        """
        return (
            distance >= self.min_coast_distance_m
            if self.min_coast_distance_m
            else lit(True)
        )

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
        was installed from rather than one in the current working directory,
        which is where pydantic-settings looks by default. The clone is the
        one `Store.repository` resolves through the `direct_url.json` that
        PEP 610 defines, the same file that locates `data/`. A path carrying
        no `pyproject.toml` leaves every setting on its own default.
        """
        return (
            init_settings,
            _pyproject(Store.repository() / "pyproject.toml", settings_cls)
        )

    @model_validator(mode="after")
    def the_coast_distance_sits_inside_the_radius(self) -> Self:
        """
        Raises where the coast distance reaches the search radius, since
        a gauge sits at the shoreline in a harbor or a river mouth, so no
        point within the radius of it lies further from the coast than the
        radius.
        """
        if self.min_coast_distance_m >= self.radius_m:
            raise ValueError(
                f"a coast distance of {self.min_coast_distance_m} m reaches the "
                f"{self.radius_m} m search radius, so no sample can satisfy both"
            )

        return self

    @model_validator(mode="after")
    def the_cross_track_window_opens(self) -> Self:
        """
        Raises where the farthest a sample may lie from the nadir track is
        no farther than the nearest, since no sample lies in such a window.
        """
        if (
            self.max_cross_track_m     is not None
            and self.max_cross_track_m     <= self.min_cross_track_m
        ):
            raise ValueError(
                f"a cross-track window from {self.min_cross_track_m} m to "
                f"{self.max_cross_track_m} m holds no sample"
            )

        return self

    @model_validator(mode="after")
    def the_radius_sits_inside_the_reach(self) -> Self:
        """
        Raises where the search radius reaches past the distance the fetch
        keeps a sample within, since the fetch keeps no sample beyond it.
        """
        if self.radius_m > (reach := min(self.reach_m, self.unsmoothed_reach_m)):
            raise ValueError(
                f"a search radius of {self.radius_m} m reaches past the "
                f"{reach} m a fetch keeps around each gauge"
            )

        return self

    @model_validator(mode="after")
    def the_weighted_reduction_reads_level_2_alone(self) -> Self:
        """
        Raises where the `weighted` reduction would read Level 3, whose
        samples state no random error to weigh them by, so a pass Level 3
        covers would give no height while the passes Level 2 covers would.
        """
        if self.reduction is Reduction.WEIGHTED and Level.L3 in self.levels:
            raise ValueError(
                "the weighted reduction reads Level 2 alone, so `levels` is `l2`"
            )

        return self


def ordered[T: str](names: list[T]) -> list[T]:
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
