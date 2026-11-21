"""
Tests `Correction`, each term separating a SWOT height from a gauge's
reading, against what each level's rebuilt height does with it.
"""

from polars import DataFrame, lit
from pytest import approx, mark, param
from re     import sub

from tidemark.analysis.pipeline.config import Level
from tidemark.site.docs.outputs        import Table
from tidemark.sources.swot.corrections import CRUST, Correction, RESTORED, Treatment


@mark.parametrize(
    ("latitude", "displacement"),
    [(0.0, -0.060325), (45.0, 0.03014375), (90.0, 0.1205)]
)
def test_the_permanent_tide_takes_out_the_displacement_the_iers_gives(
    latitude     : float,
    displacement : float
):
    """
    Asserts that a height adds the negative of the radial permanent
    displacement equation 7.14a of the IERS Conventions (2010) gives at
    the sample's latitude, −0.060325 m at the equator, 0.03014375 m at 45
    degrees, and 0.1205 m at the pole.
    """
    added = DataFrame({"latitude": [latitude]}).select(
        Correction.PERMANENT_TIDE.added(Level.L2)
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


@mark.parametrize(
    ("named", "treatment"),
    [(CRUST, Treatment.BACKS_OUT), (RESTORED, Treatment.KEEPS)]
)
def test_each_named_column_carries_a_term_of_its_treatment(
    named     : tuple[str, ...],
    treatment : Treatment
):
    """
    Asserts that `CRUST` names the column of each term the height backs out
    and `RESTORED` the column of each term it keeps, each once.
    """
    assert sorted(named) == sorted(
        term.column
        for term in Correction
        if term.treatment is treatment and term.column is not None
    )


@mark.parametrize(
    ("level", "terms", "expected"),
    [
        param(
            Level.L2,
            {
                "height_cor_xover" : 0.05,
                "load_tide_fes"    : 0.01,
                "pole_tide"        : 0.002,
                "solid_earth_tide" : 0.1
            },
            1.0 + 0.05 - 0.01 - 0.002 - 0.1 - 0.060325,
            id = "level 2 takes out the crust"
        ),
        param(
            Level.L3,
            {
                "dac"           : 0.03,
                "internal_tide" : 0.004,
                "load_tide_fes" : 0.01,
                "mss"           : 20.0,
                "ocean_tide"    : 0.5
            },
            1.0 + 20.0 + 0.5 + 0.03 + 0.004 - 0.01 - 0.060325,
            id = "level 3 restores the anomaly"
        )
    ]
)
def test_a_rebuilt_height_holds_the_terms_its_level_keeps(
    level    : Level,
    terms    : dict[str, float],
    expected : float
):
    """
    Asserts that a rebuilt height adds each term its level restores and
    takes out each term it backs out, at the equator, where the permanent
    tide adds −0.060325 m.
    """
    frame = DataFrame(
        {"latitude": [0.0]} | {name: [value] for name, value in terms.items()}
    )

    assert frame.select(Correction.rebuilt(lit(1.0), level)).item() == approx(expected)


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


def test_each_header_of_the_table_of_corrections_holds_words_beside_its_math():
    """
    Asserts that each header of the table of corrections keeps words once
    its math is taken out, since a header holding only a formula reads as
    empty to a screen reader.
    """
    headers = Table.read(Correction.tabled()).headers

    assert all(sub(r"\$[^$]*\$", "", header).strip() for header in headers)


def test_the_table_of_corrections_sets_out_each_term_once():
    """
    Asserts that the table of corrections holds one row for each term,
    ordered by its name.
    """
    rows = Table.read(Correction.tabled()).rows

    assert [row[0] for row in rows] == sorted(term.named for term in Correction)
