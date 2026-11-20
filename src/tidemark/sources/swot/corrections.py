"""
Declares `Correction`, each term that separates a SWOT sea surface height
from the water level a gauge reads, beside whether the gauge reads it, what
the rebuilt height does with it, and why. `SampleSchema.selected` rebuilds
each sample's height through `Correction.rebuilt`, and `docs:render` writes
the table of corrections on the heights page through `Correction.tabled`.
"""

from enum      import StrEnum, auto
from functools import reduce
from operator  import add
from polars    import Expr, col

from tidemark.analysis.pipeline.config import Level
from tidemark.site.docs.outputs        import Table

CRUST = ("solid_earth_tide", "pole_tide", "load_tide_fes")
"""
The tides that move the crust a gauge stands on, which the Level 2 pass
height and `surfaced` subtract in the order they are named.
"""

RESTORED = ("mss", "ocean_tide", "dac", "internal_tide")
"""
The terms a Level 3 height adds back to `ssha_unfiltered`, in the order they
are added.
"""


class Treatment(StrEnum):
    """
    Names what the rebuilt height does with a term, each member spelled as
    the table of corrections writes it.
    """

    APPLIES     = "Applies"
    BACKS_OUT   = "Backs out"
    KEEPS       = "Keeps"
    SUBSTITUTES = "Substitutes"


class Correction(StrEnum):
    """
    Names each term that separates a SWOT height from a gauge's reading.

    A gauge rises and falls with the ground it stands on, so it reads the
    water against that ground alone, and the rebuilt height keeps each term
    that moves the water and backs out each term that moves the ground. JPL
    D-56407 describes each Level 2 term in the `comment` attribute of its
    variable, and the DUACS Level 3 handbook names each term the Level 3
    anomaly removes (§6.1).
    """

    ATMOSPHERE       = auto()
    CROSSOVER        = auto()
    EQUILIBRIUM_TIDE = auto()
    INTERNAL_TIDE    = auto()
    LOAD_TIDE        = auto()
    MEAN_SEA_SURFACE = auto()
    NONEQUILIBRIUM   = auto()
    OCEAN_TIDE       = auto()
    PERMANENT_TIDE   = auto()
    POLE_TIDE        = auto()
    SOLID_EARTH_TIDE = auto()
    WET_TROPOSPHERE  = auto()

    @property
    def column(self) -> str | None:
        """
        Names the column a sample carries the term in, or `None` for a term
        no column of its own holds.
        """
        match self:
            case Correction.ATMOSPHERE       : return "dac"
            case Correction.CROSSOVER        : return "height_cor_xover"
            case Correction.INTERNAL_TIDE    : return "internal_tide"
            case Correction.LOAD_TIDE        : return "load_tide_fes"
            case Correction.MEAN_SEA_SURFACE : return "mss"
            case Correction.OCEAN_TIDE       : return "ocean_tide"
            case Correction.POLE_TIDE        : return "pole_tide"
            case Correction.SOLID_EARTH_TIDE : return "solid_earth_tide"
            case _: return None

    @property
    def gauged(self) -> str:
        """
        States whether a gauge's reading holds the term.
        """
        match self:
            case Correction.POLE_TIDE      : return "Its ocean part"
            case Correction.PERMANENT_TIDE : return "No, since its datum is tide-free"
            case (
                Correction.ATMOSPHERE
                | Correction.EQUILIBRIUM_TIDE
                | Correction.INTERNAL_TIDE
                | Correction.MEAN_SEA_SURFACE
                | Correction.NONEQUILIBRIUM
                | Correction.OCEAN_TIDE
            ):
                return "Yes"
            case _: return "No"

    @property
    def named(self) -> str:
        """
        Names the term as the table of corrections writes it.
        """
        match self:
            case Correction.ATMOSPHERE       : return "Dynamic atmospheric correction"
            case Correction.CROSSOVER        : return "Crossover correction"
            case Correction.EQUILIBRIUM_TIDE : return "Long-period equilibrium tide"
            case Correction.INTERNAL_TIDE    : return "Internal tide"
            case Correction.LOAD_TIDE        : return "Load tide"
            case Correction.MEAN_SEA_SURFACE : return "Mean sea surface"
            case Correction.NONEQUILIBRIUM   : return "Long-period nonequilibrium tide"
            case Correction.OCEAN_TIDE       : return "Short-period ocean tide"
            case Correction.PERMANENT_TIDE   : return "Permanent tide"
            case Correction.POLE_TIDE        : return "Pole tide"
            case Correction.SOLID_EARTH_TIDE : return "Solid Earth tide"
            case Correction.WET_TROPOSPHERE  : return "Wet troposphere"

    @property
    def reason(self) -> str:
        """
        States why the rebuilt height treats the term as `treatment` names,
        in the Markdown the table of corrections writes.
        """
        match self:
            case Correction.ATMOSPHERE: return (
                "Air pressure and wind raise and lower the sea itself, so the gauge "
                "reads their effect, which `ssh_karin_2` keeps and Level 3 adds back "
                "as `dac`, as Rong and colleagues did to rebuild the total water "
                "level[^rong2026]"
            )
            case Correction.CROSSOVER: return (
                "The roll and phase errors the crossover calibration estimates tilt "
                "the measured surface without moving the water, so Level 2 adds "
                "`height_cor_xover` as its `comment` attribute directs, Level 3 keeps "
                "the `calibration` its anomaly carries, and [The Last "
                "Correction](../findings/offsets.md#the-last-correction) draws the "
                "spread with each left out"
            )
            case Correction.EQUILIBRIUM_TIDE: return (
                "The fortnightly and longer tides raise and lower the water as the "
                "short-period tide does, so the gauge reads them, and `ssh_karin_2` "
                "keeps them, whereas Level 3 adds them back within `ocean_tide`"
            )
            case Correction.INTERNAL_TIDE: return (
                "The internal tide raises and lowers the surface above waves running "
                "along the layers of the water beneath it, so the gauge reads it, "
                "and JPL D-56407 takes `internal_tide_hret` out of the anomaly "
                "alone, whereas Level 3 adds `internal_tide` back as the handbook "
                "sets out (§6.1)"
            )
            case Correction.LOAD_TIDE: return (
                "The weight of the ocean tide bends the crust, which carries the "
                "gauge with it, so the gauge reads none of it, and both "
                "`ocean_tide_fes` and Level 3's `ocean_tide` hold its short-period "
                "part, so both levels take out `load_tide_fes`"
            )
            case Correction.MEAN_SEA_SURFACE: return (
                "The gauge reads the whole water level, its mean included, so "
                "Level 3 adds `mss` back to the anomaly, whereas `ssh_karin_2` is "
                "already a height above the ellipsoid"
            )
            case Correction.NONEQUILIBRIUM: return (
                "The sea's departure from the long-period equilibrium tide moves "
                "the water as well, so the gauge reads it, and `ssh_karin_2` keeps "
                "it, whereas Level 3 adds it back within `ocean_tide`"
            )
            case Correction.OCEAN_TIDE: return (
                "The tide raises and lowers the water against the gauge's sensor, "
                "so the gauge reads it in full, and `ssh_karin_2` keeps it, whereas "
                "Level 3 adds `ocean_tide` back to the anomaly, and [Against the FES "
                "Tide](../findings/tides.md#against-the-fes-tide) sets it against "
                "each gauge's fitted tide"
            )
            case Correction.PERMANENT_TIDE: return (
                "The product's `solid_earth_tide` leaves out the constant part of "
                "the body tide, putting each height on the mean tide system, "
                "whereas the NAD83(2011) heights GEOID18 is fit to are tide-free, "
                "so each sample takes out the permanent displacement of the crust "
                "at its latitude that equation 7.14a of the [IERS Conventions "
                "(2010)](https://www.iers.org/IERS/EN/Publications/"
                "TechnicalNotes/tn36.html) "
                "gives, as Hay and colleagues put the "
                "permanent tide back into their buoys' heights to compare them "
                "with SWOT's[^hay2025]"
            )
            case Correction.POLE_TIDE: return (
                "`pole_tide` sums the solid Earth, ocean, and load pole tides, so "
                "taking it out removes the ocean part the gauge reads as well, "
                "whereas Ray and colleagues took the ocean pole tide out of each "
                "gauge series, a change at periods of 12 and 14 months[^ray2023] "
                "that a median over several years of passes averages out"
            )
            case Correction.SOLID_EARTH_TIDE: return (
                "The body tide moves the ground and the gauge together, so the "
                "gauge reads none of it, and the Level 3 anomaly already leaves it "
                "out"
            )
            case Correction.WET_TROPOSPHERE: return (
                "Near the coast, land in the radiometer's view spoils its reading of "
                "the water vapor that delays the radar, where a weather model's "
                "correction kept more valid measurements with the same accuracy "
                "against gauges[^gomezenri2026], so the height reads `ssh_karin_2`, "
                "and the `height` setting reads `ssh_karin` in its place"
            )

    @property
    def treatment(self) -> Treatment:
        """
        Names what the rebuilt height does with the term.
        """
        match self:
            case Correction.CROSSOVER       : return Treatment.APPLIES
            case Correction.WET_TROPOSPHERE : return Treatment.SUBSTITUTES
            case (
                Correction.LOAD_TIDE
                | Correction.PERMANENT_TIDE
                | Correction.POLE_TIDE
                | Correction.SOLID_EARTH_TIDE
            ):
                return Treatment.BACKS_OUT
            case _: return Treatment.KEEPS

    def added(self, level: Level) -> Expr | None:
        """
        Expresses what the rebuilt height of a sample of `level` adds
        for the term, or `None` where the height or anomaly of that level
        already holds the term as `treatment` leaves it.

        Level 2 takes out each tide `CRUST` names and adds the crossover
        correction. Level 3 adds back each term `RESTORED` names and takes
        out the load tide `ocean_tide` holds. Both take out the radial
        permanent displacement of the crust at the sample's latitude, in
        meters, from equation 7.14a of the IERS Conventions (2010), which is
        added to a tide-free position to give a mean tide one.
        """
        match self, level, self.column:
            case Correction.PERMANENT_TIDE, _, _:
                legendre = (3 * (
                    col("latitude").radians()
                                   .sin()
                                   .pow(2)
                ) - 1) / 2
                return (0.1206 - 0.0001 * legendre) * legendre
            case Correction.CROSSOVER, Level.L2, column    : return col(column)
            case _, Level.L2, column if column in CRUST    : return -col(column)
            case _, Level.L3, column if column in RESTORED : return col(column)
            case Correction.LOAD_TIDE, Level.L3, column    : return -col(column)
            case _: return None

    @staticmethod
    def modeled(level: Level) -> Expr:
        """
        Expresses the FES2022 ocean tide of a sample of `level` in meters,
        the tide the rebuilt height keeps, read from `ocean_tide_fes` on
        Level 2 and `ocean_tide` on Level 3 less the load tide each holds.
        """
        match level:
            case Level.L2 : ocean = "ocean_tide_fes"
            case Level.L3 : ocean = "ocean_tide"

        return col(ocean) - col("load_tide_fes")

    @classmethod
    def rebuilt(cls, height: Expr, level: Level) -> Expr:
        """
        Rebuilds the height of each sample of `level` from `height`, the
        height or the anomaly that level carries, adding what each term's
        `added` gives it.
        """
        return reduce(
            add,
            (added for term in cls if (added := term.added(level)) is not None),
            height
        )

    @classmethod
    def tabled(cls) -> str:
        """
        Writes the table of corrections on the heights page, one row per
        term in the order of its name.
        """
        return str(
            Table(
                headers = ["Term", "In a Gauge Reading", "$h_S$", "Reason"],
                rows    = [
                    [term.named, term.gauged, term.treatment, term.reason]
                    for term in sorted(cls, key=lambda term: term.named)
                ]
            )
        )
