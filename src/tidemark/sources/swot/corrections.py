"""
Declares `Correction`, each term that separates a SWOT sea surface height
from the water level a gauge reads, beside whether the gauge reads it, what
the rebuilt height does with it, and why. `SampleSchema.selected` rebuilds
each sample's height through `Correction.rebuilt`, and `docs:render` writes
the table of corrections on the heights page through `Correction.tabled`.
"""

from enum   import StrEnum, auto
from polars import Expr, col, when

from tidemark.analysis.pipeline.config import Level
from tidemark.site.docs.outputs        import Table

CRUST = ("solid_earth_tide", "pole_tide", "load_tide_fes")
"""
The columns holding the tides that move the crust a gauge stands on.
"""

GROUND = 0.6207 / (0.6870 + 0.6207)
"""
The share of `pole_tide` over the ocean that the body pole tide makes up,
the ground's own motion, h₂ over one plus k₂. The IERS Conventions (2010)
give the pole tide an h₂ of 0.6207 (§7.1.4) and a γ, which is one plus k₂
less h₂, of 0.6870 (§7.1.5).
"""

RESTORED = ("mss", "ocean_tide", "dac", "internal_tide")
"""
The terms a Level 3 height adds back to `ssha_unfiltered`, which the AVISO
fetch reads and sums in the order they are named.
"""

OCEANIC = col("ocean_tide_fes").is_not_null()
"""
Whether a Level 2 sample lies over the ocean, where its file gives an ocean
tide.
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
    DRY_TROPOSPHERE  = auto()
    EQUILIBRIUM_TIDE = auto()
    INTERNAL_TIDE    = auto()
    IONOSPHERE       = auto()
    LOAD_TIDE        = auto()
    MEAN_SEA_SURFACE = auto()
    NONEQUILIBRIUM   = auto()
    OCEAN_TIDE       = auto()
    PERMANENT_TIDE   = auto()
    POLE_TIDE        = auto()
    SEA_STATE_BIAS   = auto()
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
            case Correction.PERMANENT_TIDE : return (
                "No, since the NAD83(2011) heights GEOID18 is fit to are tide-free, "
                "whatever tide system NAVD 88 itself is on"
            )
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
            case Correction.DRY_TROPOSPHERE  : return "Dry troposphere"
            case Correction.EQUILIBRIUM_TIDE : return "Long-period equilibrium tide"
            case Correction.INTERNAL_TIDE    : return "Internal tide"
            case Correction.IONOSPHERE       : return "Ionosphere"
            case Correction.LOAD_TIDE        : return "Load tide"
            case Correction.MEAN_SEA_SURFACE : return "Mean sea surface"
            case Correction.NONEQUILIBRIUM   : return "Long-period nonequilibrium tide"
            case Correction.OCEAN_TIDE       : return "Short-period ocean tide"
            case Correction.PERMANENT_TIDE   : return "Permanent tide"
            case Correction.POLE_TIDE        : return "Pole tide"
            case Correction.SEA_STATE_BIAS   : return "Sea state bias"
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
            case Correction.DRY_TROPOSPHERE: return (
                "The delay dry air puts on the radar pulse moves no water, and the "
                "product applies `model_dry_tropo_cor` to `ssh_karin` and "
                "`ssh_karin_2` alike (§4.3.6)"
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
            case Correction.IONOSPHERE: return (
                "The delay the ionosphere puts on the radar pulse moves no water, "
                "and the product applies `iono_cor_gim_ka` to `ssh_karin` and "
                "`ssh_karin_2` alike (§4.3.6)"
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
                "Over the ocean `pole_tide` sums the solid Earth, ocean, and load "
                "pole tides, and over land it leaves the ocean one out (§4.3.5), so "
                "a sample over the ocean takes out 0.475 of it, the share the Love "
                "numbers of the [IERS Conventions (2010)](https://www.iers.org/IERS/"
                "EN/Publications/TechnicalNotes/tn36.html) give the ground's own "
                "motion, and a sample over land takes out all of it. The Level "
                "3 anomaly leaves the whole term out, so a Level 3 sample adds the "
                "rest back, whereas Ray and colleagues took the ocean pole tide out "
                "of each gauge series[^ray2023]"
            )
            case Correction.SEA_STATE_BIAS: return (
                "The radar reads the surface nearer the wave troughs than its "
                "mean, and the product takes the bias out before it makes "
                "`ssh_karin` and `ssh_karin_2`, from `sea_state_bias_cor` and "
                "`sea_state_bias_cor_2`, which differ in their wave heights and "
                "winds and are both zero over land (§4.3.7)"
            )
            case Correction.SOLID_EARTH_TIDE: return (
                "The body tide moves the ground and the gauge together, so the "
                "gauge reads none of it, and the Level 3 anomaly already leaves it "
                "out"
            )
            case Correction.WET_TROPOSPHERE: return (
                "Near the coast, land in the radiometer's view spoils its reading of "
                "the water vapor that delays the radar, where a weather model's "
                "correction kept more valid measurements[^gomezenri2026], and of "
                "the 894 passes at the six anchors 823 keep five samples of "
                "`ssh_karin_2` within the radius against 264 of `ssh_karin`, where "
                "the 264 passes both keep differ by 0.5 cm in the median against a "
                "spread of 2.4 cm, so $h_S$ reads `ssh_karin_2`, "
                "and the `height` setting reads either product height in its "
                "place. `ssh_karin_2` also swaps the sea state bias, since "
                "`ssh_karin` takes `rad_wet_tropo_cor` and `sea_state_bias_cor` "
                "where `ssh_karin_2` takes `model_wet_tropo_cor` and "
                "`sea_state_bias_cor_2` (§4.1.3)"
            )

    @property
    def treatment(self) -> Treatment:
        """
        Names what the rebuilt height does with the term.
        """
        match self:
            case Correction.WET_TROPOSPHERE: return Treatment.SUBSTITUTES
            case (
                Correction.CROSSOVER
                | Correction.DRY_TROPOSPHERE
                | Correction.IONOSPHERE
                | Correction.SEA_STATE_BIAS
            ):
                return Treatment.APPLIES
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
        correction. Its `pole_tide` sums the body, ocean, and load pole
        tides over the ocean and the body and load ones alone over land (JPL
        D-56407 §4.3.5, Table 4), so it takes out the `GROUND` share of the
        term where the sample holds an ocean tide and all of it elsewhere.
        Level 3 adds back each term `RESTORED` names and the rest of the
        pole tide, all of which its anomaly leaves out, and takes out the
        load tide `ocean_tide` holds. The load pole tide, far smaller than
        either, stays with the ocean one. Both take out the radial permanent
        displacement of the crust at the sample's latitude, in meters, from
        equation 7.14a of the IERS Conventions (2010), which is added to a
        tide-free position to give a mean tide one.
        """
        match self, level, self.column:
            case Correction.PERMANENT_TIDE, _, _:
                legendre = (3 * (
                    col("latitude").radians()
                                   .sin()
                                   .pow(2)
                ) - 1) / 2
                return (0.1206 - 0.0001 * legendre) * legendre
            case Correction.POLE_TIDE, Level.L2, column:
                return -col(column) * when(OCEANIC).then(GROUND).otherwise(1.0)
            case Correction.POLE_TIDE, Level.L3, column: return (1 - GROUND) * col(
                column
            )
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
        return sum(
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
                headers = ["Term", "In a Gauge Reading", "In $h_S$", "Reason"],
                rows    = [
                    [term.named, term.gauged, term.treatment, term.reason]
                    for term in sorted(cls, key=lambda term: term.named)
                ]
            )
        )
