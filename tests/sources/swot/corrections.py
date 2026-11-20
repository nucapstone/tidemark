"""
Tests `Correction`, each term separating a SWOT height from a gauge's
reading, against what each level's rebuilt height does with it.
"""

from polars import DataFrame, lit
from pytest import approx, mark

from tidemark.analysis.pipeline.config import Level
from tidemark.sources.swot.corrections import Correction, Treatment


@mark.parametrize(
    ("latitude", "displacement"),
    [(0.0, -0.060325), (45.0, 0.03014375), (90.0, 0.1205)]
)
@mark.parametrize("level", list(Level))
def test_the_permanent_tide_takes_out_the_displacement_the_iers_gives(
    latitude     : float,
    displacement : float,
    level        : Level
):
    """
    Asserts that either level adds the negative of the radial permanent
    displacement equation 7.14a of the IERS Conventions (2010) gives at
    the sample's latitude, −0.060325 m at the equator, 0.03014375 m at 45
    degrees, and 0.1205 m at the pole.
    """
    added = DataFrame({"latitude": [latitude]}).select(
        Correction.PERMANENT_TIDE.added(level)
    )

    assert added.item() == approx(displacement)


@mark.parametrize("level", list(Level))
def test_a_term_the_height_keeps_is_added_only_where_the_anomaly_removed_it(
    level: Level
):
    """
    Asserts that no term the rebuilt height keeps adds anything to a Level
    2 height, which holds each already, whereas Level 3 adds back each kept
    term carried in a column of its own.
    """
    kept = [term for term in Correction if term.treatment is Treatment.KEEPS]

    assert {term for term in kept if term.added(level) is not None} == (
        set()
        if level is Level.L2
        else {term for term in kept if term.column is not None}
    )


@mark.parametrize("term", list(Correction))
def test_a_term_the_gauge_reads_in_full_stays_in_the_height(term: Correction):
    """
    Asserts that the height keeps each term the gauge reads in full and
    keeps none the gauge reads none of.
    """
    assert (term.treatment is Treatment.KEEPS) is (term.gauged == "Yes")


def test_a_level_2_height_holds_no_term_of_the_crust():
    """
    Asserts that a Level 2 height rebuilt from a sample's height takes
    out each tide of the crust and adds the crossover correction, at the
    equator, where the permanent tide adds −0.060325 m.
    """
    frame = DataFrame(
        {
            "height_cor_xover" : [0.05],
            "latitude"         : [0.0],
            "load_tide_fes"    : [0.01],
            "pole_tide"        : [0.002],
            "solid_earth_tide" : [0.1]
        }
    )

    assert frame.select(Correction.rebuilt(lit(1.0), Level.L2)).item() == approx(
        1.0 + 0.05 - 0.01 - 0.002 - 0.1 - 0.060325
    )


@mark.parametrize(
    ("level", "ocean"),
    [(Level.L2, "ocean_tide_fes"), (Level.L3, "ocean_tide")]
)
def test_the_modeled_tide_leaves_out_the_load_tide(level: Level, ocean: str):
    """
    Asserts that the FES tide of a sample of either level is the ocean tide
    its level carries less the load tide.
    """
    frame = DataFrame({"load_tide_fes": [0.01], ocean: [0.5]})

    assert frame.select(Correction.modeled(level)).item() == approx(0.49)


def test_the_table_of_corrections_sets_out_each_term_once():
    """
    Asserts that the table of corrections holds one row for each term,
    ordered by its name.
    """
    rows  = Correction.tabled().splitlines()[2:]
    named = [row.split(" | ")[0].removeprefix("| ") for row in rows]

    assert named == sorted(term.named for term in Correction)
