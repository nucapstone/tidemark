"""
Pins `Datum`, covering the spelling each member hands the CO-OPS Data API
and the spelling the metadata API gives NAVD 88, which names no member but
reads as one through `Datum.from_listed`.
"""

from pytest import mark, raises

from tidemark.analysis.geodesy.datums import Datum


@mark.parametrize("datum", Datum)
def test_each_datum_reads_back_from_the_name_the_services_list_it_under(datum: Datum):
    """
    Asserts that each member reads back from its `listed` spelling, which is
    `NAVD88` for NAVD 88 and the member's own name for every other datum.
    """
    assert datum.listed == ("NAVD88" if datum is Datum.NAVD else datum.name)
    assert Datum.from_listed(datum.listed) is datum


@mark.parametrize("name", ["DTL", "NAVD", "navd", None])
def test_a_name_no_datum_is_listed_under_reads_as_none(name: str | None):
    """
    Asserts that a name the services list for no member, such as the
    metadata API's `DTL`, the Data API's own `NAVD`, a member's value, and
    no name at all, each read as no datum.
    """
    assert Datum.from_listed(name) is None


@mark.parametrize("datum", Datum)
def test_each_datum_is_spelled_as_its_name_in_lowercase(datum: Datum):
    """
    Asserts that a member formats as the name it is declared under, in
    lowercase, which the Data API's `datum` parameter accepts, so a request
    built from a member sends that spelling.
    """
    assert f"{datum}" == datum.name.lower()


def test_the_datums_are_the_options_a_maine_station_can_offer():
    """
    Asserts that the members are named exactly as the values the Data API
    documents for its `datum` parameter outside the Columbia River and the
    Great Lakes, so neither a regional datum nor a name only another CO-OPS
    service uses, such as the metadata API's `DTL` or `NAVD88`, joins them.
    """
    assert {datum.name for datum in Datum} == {
        "MHHW", "MHW", "MLLW", "MLW", "MSL", "MTL", "NAVD", "STND"
    }


def test_the_spelling_the_metadata_api_gives_navd_88_names_no_datum():
    """
    Asserts that `NAVD88`, the spelling the CO-OPS metadata API and the
    NERACOOS ERDDAP give NAVD 88, is refused, while the Data API's own
    `NAVD`, in lowercase, names the member.
    """
    assert Datum("navd") is Datum.NAVD

    with raises(ValueError, match="'NAVD88' is not a valid Datum"):
        Datum("NAVD88")
