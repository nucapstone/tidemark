"""
Pins the predicted tide NOAA's CO-OPS Data API gives at a harmonic station,
covering the query each year sends, the year it writes, the years a fetch
leaves alone, the tide it reads at any instant, and the year it lacks.
"""

from common.series import utc
from io            import StringIO
from polars        import Series
from pytest        import MonkeyPatch, approx, raises
from time_machine  import travel
from unittest.mock import MagicMock

from tidemark.sources.gauges.predictions import CoopsPredictions
from tidemark.sources.gauges.schemas     import CoopsLevels

FORT_POINT = "8423898"


def answered(monkeypatch: MonkeyPatch) -> MagicMock:
    """
    Stands in for the Data API, answering each query with two predictions
    six minutes apart at the start of the year the query asks for.
    """
    asked = MagicMock(
        side_effect = lambda header, **query: StringIO(
            f"Date Time, Prediction\n"
            f"{query['begin_date'][:4]}-01-01 00:00,1.000\n"
            f"{query['begin_date'][:4]}-01-01 00:06,1.600\n"
        )
    )
    monkeypatch.setattr(CoopsLevels, "table", asked)

    return asked


@travel("2023-06-01")
def test_a_fetch_asks_for_each_year_from_swot_s_launch_on_mean_sea_level(
    data        : object,
    monkeypatch : MonkeyPatch
):
    """
    Asserts that a fetch asks the Data API for each year's six-minute
    predictions on MSL in GMT, from 2022, the year SWOT launched, through
    the current one, and that a second fetch asks for none.
    """
    asked     = answered(monkeypatch)
    predicted = CoopsPredictions(station=FORT_POINT)

    assert predicted.fetch() == 2
    assert asked.call_args.kwargs == {
        "application" : "tidemark",
        "begin_date"  : "20230101",
        "datum"       : "MSL",
        "end_date"    : "20231231 23:54",
        "format"      : "csv",
        "interval"    : "6",
        "product"     : "predictions",
        "station"     : FORT_POINT,
        "time_zone"   : "gmt",
        "units"       : "metric"
    }
    assert predicted.fetch() == 0
    assert asked.call_count == 2
    assert predicted.item.count == 2


@travel("2023-06-01")
def test_the_tide_reads_between_the_predictions_on_either_side(
    data        : object,
    monkeypatch : MonkeyPatch
):
    """
    Asserts that the tide two minutes past the first prediction sits a third
    of the way to the next.
    """
    answered(monkeypatch)
    predicted = CoopsPredictions(station=FORT_POINT)
    predicted.fetch()

    assert predicted.at(Series([utc(2023, 1, 1, 0, 2)])).to_list() == [approx(1.2)]


@travel("2023-06-01")
def test_an_instant_in_a_year_never_fetched_names_the_task(
    data        : object,
    monkeypatch : MonkeyPatch
):
    """
    Asserts that reading the tide in a year the directory does not hold
    raises, naming the task that fetches it.
    """
    with raises(FileNotFoundError, match="data:fetch:tides"):
        CoopsPredictions(station=FORT_POINT).at(Series([utc(2023, 1, 1)]))


@travel("2023-06-01")
def test_a_year_predicting_nothing_raises(data: object, monkeypatch: MonkeyPatch):
    """
    Asserts that a year the Data API predicts no tide in raises rather than
    writing an empty year.
    """
    monkeypatch.setattr(CoopsLevels, "table", MagicMock(return_value=None))

    with raises(FileNotFoundError, match="predicts no tide"):
        CoopsPredictions(station=FORT_POINT).fetch()
