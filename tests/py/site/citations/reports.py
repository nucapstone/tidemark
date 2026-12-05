"""
Pins `Reports`, covering the figures the talks draw from it, the citation
each is listed beside, and the values each record refuses.
"""

from pydantic import ValidationError
from pytest   import Subtests, mark, raises

from tidemark.site.citations.reports import Goal, Reported, Reports
from tidemark.site.citations.schemas import Bibliography


@mark.parametrize(
    ("key", "centimeters", "corrected", "statistic"),
    [
        ("fan2026", 29.5, None, "RMS"),
        ("lichtman2025", 13.7, 10.1, "RMS"),
        ("rong2026", 13, None, "SD"),
        ("hay2025", 3.33, None, "SD")
    ],
    ids = ["fan", "lichtman", "rong", "hay"]
)
def test_each_study_reports_the_error_its_own_words_give(
    centimeters : float,
    corrected   : float | None,
    key         : str,
    statistic   : str
):
    """
    Asserts that each study carries the error, the corrected error, and
    the statistic its paper states, at the place its comment in the module
    names.
    """
    reported = {figure.key: figure for figure in Reports.shipped().reported}[key]

    assert (
        reported.centimeters, reported.corrected, reported.statistic
    ) == (centimeters, corrected, statistic)


def test_a_figure_cited_to_no_study_is_refused():
    """
    Asserts that listing a figure whose key the bibliography holds no entry
    for raises, so no figure reaches a talk uncited.
    """
    reports = Reports(goal=Goal(centimeters=5, key="nobody2099"), reported=[])

    with raises(KeyError):
        reports.listed


def test_each_figure_is_listed_beside_its_citation(
    references : Bibliography,
    subtests   : Subtests
):
    """
    Asserts that the goal and every reported figure are listed beside the
    authors, the first surname, and the year the bibliography cites each by.
    """
    listed = Reports.shipped().listed

    for figure in [listed["goal"], *listed["reported"]]:
        with subtests.test(key=figure["key"]):
            study = references.studies[figure["key"]]

            assert (
                figure["authors"],
                figure["surname"],
                figure["year"]
            ) == (study.authors, study.names[0], study.year)


def test_the_goal_is_the_survey_protocol_the_stakeholder_follows():
    """
    Asserts that the goal every error is read against is the 5 cm the
    SECOORA protocol sets, cited to Baranes et al. 2026.
    """
    assert Reports.shipped().goal == Goal(centimeters=5, key="baranes2026")


@mark.parametrize(
    "fields",
    [
        {"centimeters": 0},
        {"centimeters": 12, "corrected": -1},
        {"centimeters": 12, "statistic": "MAE"}
    ],
    ids = ["no-error", "negative-correction", "unknown-statistic"]
)
def test_a_reported_error_holds_a_positive_size_under_a_known_statistic(
    fields: dict[str, object]
):
    """
    Asserts that a reported error refuses a size of none, a corrected error
    below zero, and a statistic other than a root mean square or a standard
    deviation.
    """
    with raises(ValidationError):
        Reported.model_validate(
            {"key": "fan2026", "scope": "gauges", "statistic": "RMS"} | fields
        )
