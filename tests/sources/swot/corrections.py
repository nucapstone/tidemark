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
                "ocean_tide_fes"   : 0.5,
                "pole_tide"        : 0.010,
                "solid_earth_tide" : 0.1
            },
            1.0 + 0.05 - 0.01 - 0.0047465 - 0.1 - 0.060325,
            id = "level 2 takes out the crust"
        ),
        param(
            Level.L2,
            {
                "height_cor_xover" : 0.05,
                "load_tide_fes"    : 0.01,
                "ocean_tide_fes"   : None,
                "pole_tide"        : 0.010,
                "solid_earth_tide" : 0.1
            },
            1.0 + 0.05 - 0.01 - 0.010 - 0.1 - 0.060325,
            id = "level 2 takes the whole pole tide out over land"
        ),
        param(
            Level.L3,
            {
                "dac"           : 0.03,
                "internal_tide" : 0.004,
                "load_tide_fes" : 0.01,
                "mss"           : 20.0,
                "ocean_tide"    : 0.5,
                "pole_tide"     : 0.010
            },
            1.0 + 20.0 + 0.5 + 0.03 + 0.004 - 0.01 + 0.0052535 - 0.060325,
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
    takes out each term it backs out, of the pole tide only the ground's
    own part over the ocean, at the equator, where the permanent tide adds
    −0.060325 m.
    """
    frame = DataFrame(
        {"latitude": [0.0]} | {name: [value] for name, value in terms.items()}
    )
    rebuilt = frame.select(Correction.rebuilt(lit(1.0), level)).item()

    assert rebuilt == approx(expected, abs=1e-6)


def test_each_header_of_the_table_of_corrections_holds_words_beside_its_math():
    """
    Asserts that each header of the table of corrections keeps words once
    its math is taken out, since a header holding only a formula reads as
    empty to a screen reader.
    """
    headers = Table.read(Correction.tabled()).headers

    assert all(sub(r"\$[^$]*\$", "", header).strip() for header in headers)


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


def test_either_level_keeps_the_ocean_part_of_the_pole_tide():
    """
    Asserts that a Level 2 sample over the ocean takes out the share of
    `pole_tide` the crust's own motion holds, and that a Level 3 sample adds
    back the rest, since its anomaly already leaves the whole term out.
    """
    frame  = DataFrame({"ocean_tide_fes": [0.5, None], "pole_tide": [0.010, 0.010]})
    level2 = Correction.POLE_TIDE.added(Level.L2)
    level3 = Correction.POLE_TIDE.added(Level.L3)

    assert level2 is not None
    assert level3 is not None
    assert frame.select(level2.alias("added"))["added"].to_list() == approx(
        [-0.0047465, -0.010],
        abs = 1e-6
    )
    assert frame.select(level3.alias("added"))["added"][0] == approx(
        0.0052535,
        abs = 1e-6
    )
    assert Correction.POLE_TIDE.gauged == "Its ocean part"


def test_the_table_of_corrections_sets_out_each_term_once():
    """
    Asserts that the table of corrections holds one row for each term,
    ordered by its name, among them the sea state bias and the path delays
    JPL D-56407 applies to both Level 2 heights (§4.3.6, §4.3.7).
    """
    rows = Table.read(Correction.tabled()).rows

    assert [row[0] for row in rows] == sorted(term.named for term in Correction)
    assert {tuple(row[:3]) for row in rows} >= {
        ("Dry troposphere", "No", "Applies"),
        ("Ionosphere", "No", "Applies"),
        ("Sea state bias", "No", "Applies")
    }


def test_the_wet_troposphere_rests_on_the_passes_each_height_keeps():
    """
    Asserts that the reason the default height reads `ssh_karin_2` counts
    the passes at the anchors each height keeps and how far the two differ
    where both do, rather than stating the two match the gauges alike, which
    the comparison here does not measure.
    """
    reason = Correction.WET_TROPOSPHERE.reason

    assert "same accuracy" not in reason
    assert "of the 894 passes at the six anchors 823 keep five samples" in reason
    assert "differ by 0.5 cm in the median against a spread of 2.4 cm" in reason
