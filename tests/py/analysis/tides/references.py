"""
Pins the check of the tide fit against the constants NOAA publishes,
covering the vector average of yearly fits, the check over each year of a
synthetic record, and the stretches as long as a low-cost gauge's record.
"""

from common.tides   import tidal
from polars         import DataFrame
from polars.testing import assert_frame_equal
from pytest         import MonkeyPatch, approx, fixture, mark

from tidemark.analysis.tides            import references
from tidemark.analysis.tides.references import ReferenceCheck

pytestmark = mark.reads("src/tidemark")


@fixture
def reference(data: object) -> ReferenceCheck:
    """
    Sets 31 days of synthetic readings at Bath against constants naming M2
    at 1.4 m and K1 at 0.15 m, over 2025.
    """
    series, _ = tidal(days=31)

    return ReferenceCheck(
        constants = DataFrame(
            {
                "amplitude"   : [0.15, 1.4],
                "constituent" : ["K1", "M2"],
                "phase"       : [10.0, 20.0]
            }
        ),
        latitude = 43.9,
        series   = series,
        years    = [2025]
    )


def test_parallel_shortened_matches_inline(
    monkeypatch : MonkeyPatch,
    reference   : ReferenceCheck
):
    """
    Asserts that dispatching shortened stretches across the process pool
    gives the same table as fitting them inline, within single-thread BLAS
    rounding.
    """
    with monkeypatch.context() as patched:
        patched.setattr(references, "PARALLEL", 10_000)
        serial = reference.shortened({"a": 15})

    with monkeypatch.context() as patched:
        patched.setattr(references, "PARALLEL", 2)
        parallel = reference.shortened({"a": 15})

    assert_frame_equal(parallel, serial, abs_tol=1e-12, rel_tol=1e-12)


def test_the_check_sets_each_year_against_noaa(reference: ReferenceCheck):
    """
    Asserts that the check fits the one year the readings span, keeps each
    constituent the constants name, and sets each against them.
    """
    checked = reference.references

    assert checked["constituent"].to_list() == ["K1", "M2"]
    assert checked["years"].to_list() == [1, 1]
    assert checked.filter(constituent="M2")["noaa_amplitude"].item() == 1.4


def test_the_stretches_run_as_long_as_each_record(reference: ReferenceCheck):
    """
    Asserts that two gauges with records of fifteen days share the two whole
    stretches the readings hold, each fit kept M2, and a record longer than
    the readings yields no row.
    """
    shortened = reference.shortened({"a": 15, "b": 15, "c": 60})

    assert set(shortened["gauge"]) == {"a", "b"}
    assert shortened.filter(constituent="M2")["stretches"].to_list() == [2, 2]
    assert shortened.filter(constituent="M2")["resolved"].to_list() == [2, 2]
    assert shortened.filter(constituent="S2")["amplitude_rmsd"].to_list() == [
        None, None
    ]


def test_yearly_fits_average_as_vectors():
    """
    Asserts that two fits of one meter, a quarter turn apart, average to a
    vector of their mean's length pointing midway between them, whereas a
    constituent `CHECKED` leaves out is left out.
    """
    averaged = ReferenceCheck.averaged(
        DataFrame(
            {
                "amplitude"   : [1.0, 1.0, 0.5],
                "constituent" : ["M2", "M2", "M4"],
                "phase"       : [350.0, 80.0, 0.0]
            }
        )
    )

    assert averaged.to_dicts() == [
        {"amplitude": approx(0.5 ** 0.5), "constituent": "M2", "phase": approx(35.0)}
    ]
