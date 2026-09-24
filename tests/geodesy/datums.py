"""
Pins `Datum`, covering the spelling each member hands the CO-OPS Data API
and the spelling the metadata API gives NAVD 88, which names no member.
"""

from pytest import mark, raises

from tidemark.geodesy.datums import Datum


@mark.parametrize("datum", Datum)
def test_each_datum_is_spelled_as_its_own_name(datum: Datum):
    """
    Asserts that a member formats as the name it is declared under, which is
    the spelling the Data API's `datum` parameter takes, so a request built
    from a member sends that spelling.
    """
    assert f"{datum}" == datum.name


def test_the_datums_are_the_options_the_data_api_documents():
    """
    Asserts that the members are exactly the values the Data API documents
    for its `datum` parameter, so a name only another CO-OPS service uses,
    such as the metadata API's `DTL` or `NAVD88`, never joins them.
    """
    assert set(Datum) == {
        "CRD", "IGLD", "LWD", "MHHW", "MHW", "MLLW",
        "MLW", "MSL", "MTL", "NAVD", "STND"
    }


def test_the_spelling_the_metadata_api_gives_navd_88_names_no_datum():
    """
    Asserts that `NAVD88`, the spelling the CO-OPS metadata API and the
    NERACOOS ERDDAP give NAVD 88, is refused, while the Data API's own
    `NAVD` names the member.
    """
    assert Datum("NAVD") is Datum.NAVD

    with raises(ValueError, match="'NAVD88' is not a valid Datum"):
        Datum("NAVD88")
