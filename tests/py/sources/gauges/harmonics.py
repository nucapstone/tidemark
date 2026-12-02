"""
Pins the harmonic constants NOAA publishes for each NOAA station, covering
the request each station's listing takes, the years its comment names, the
table every station's listing fills, the years a station's analysis spans,
the drift between two tables, and the round trip through the shipped file.
"""

from common.services import coops_harmonics
from polars          import DataFrame
from pytest          import mark, param

from tidemark.sources.gauges.harmonics import Harmonics
from tidemark.sources.gauges.schemas   import CoopsHarmonics

STATIONS = DataFrame({"coops_id": ["8418150"], "station": ["NWLON_8418150"]})


def test_a_changed_constant_drifts_the_table(answering: object):
    """
    Asserts that a table whose constant at a station changed drifts on one
    line counting the rows the two share beside how far the row moved, and
    an unchanged one does not.
    """
    answering(CoopsHarmonics, coops_harmonics(("M2", 1.375, 102.2)))
    shipped = Harmonics.assembled(STATIONS)
    answering(CoopsHarmonics, coops_harmonics(("M2", 1.4, 102.2)))

    assert shipped.drift(shipped) == []
    assert shipped.drift(Harmonics.assembled(STATIONS)) == [
        "constants holds 1 rows in the package and 1 in a rebuild, the two sharing 0",
        "  1 rows moved, amplitude by up to 0.025"
    ]


@mark.parametrize(
    "comment, years",
    [
        param(
            "Vector Average of 5 years (2015-2019).",
            [2015, 2016, 2017, 2018, 2019],
            id = "range"
        ),
        param(
            "Vector average of five year LSQHA, 2021 - 2022.",
            [2021, 2022],
            id = "spaced"
        ),
        param("Single analysis.", [], id="none")
    ]
)
def test_the_years_come_from_the_comment_on_m2(
    answering : object,
    comment   : str,
    years     : list[int]
):
    """
    Asserts that the years NOAA's analysis spans come from the first range
    the comment on M2 names, both ends included, and none where it names
    no range.
    """
    answering(CoopsHarmonics, coops_harmonics(("M2", 1.375, 102.2), comment=comment))

    assert CoopsHarmonics.from_station("8418150").years == years


def test_a_station_s_listing_asks_for_metric_constants(answering: object):
    """
    Asserts that the request for a station's listing names the station's
    own address and metric units, and that each constant reads its phase
    from `phase_GMT`.
    """
    answering(CoopsHarmonics, coops_harmonics(("M2", 1.375, 102.2)))
    harmonics = CoopsHarmonics.from_station("8418150")

    assert [(
        each.name, each.phase
    ) for each in harmonics.constituents] == [("M2", 102.2)]
    assert answering.calls(CoopsHarmonics)[0]["url"].endswith(
        "/stations/8418150/harcon.json"
    )
    assert answering.calls(CoopsHarmonics)[0]["params"]["units"] == "metric"


def test_every_station_s_listing_fills_the_table(answering: object):
    """
    Asserts that the table holds each constituent of each station's listing
    under the station's key, beside the years its analysis spans.
    """
    answering(
        CoopsHarmonics,
        coops_harmonics(("M2", 1.375, 102.2), ("K1", 0.144, 201.4))
    )
    harmonics = Harmonics.assembled(STATIONS)

    assert harmonics.constants.to_dicts() == [
        {
            "amplitude"   : 0.144,
            "constituent" : "K1",
            "first_year"  : 2015,
            "last_year"   : 2019,
            "phase"       : 201.4,
            "station"     : "NWLON_8418150"
        },
        {
            "amplitude"   : 1.375,
            "constituent" : "M2",
            "first_year"  : 2015,
            "last_year"   : 2019,
            "phase"       : 102.2,
            "station"     : "NWLON_8418150"
        }
    ]
    assert harmonics.years("NWLON_8418150") == [2015, 2016, 2017, 2018, 2019]
    assert harmonics.years("NWLON_8413320") == []


@mark.usefixtures("shipped")
def test_a_written_table_reads_back_as_it_was(answering: object):
    """
    Asserts that a table written to the shipped file reads back unchanged.
    """
    answering(CoopsHarmonics, coops_harmonics(("M2", 1.375, 102.2)))
    harmonics = Harmonics.assembled(STATIONS)
    harmonics.write()

    assert Harmonics.shipped().drift(harmonics) == []
