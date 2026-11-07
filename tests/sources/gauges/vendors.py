"""
Pins the vendors the station catalog declares, covering the prefix each one
is filed under and the description each of its fields carries.
"""

from pytest import mark

from tidemark.sources.gauges.vendors import Vendor


def test_every_vendor_is_filed_under_its_own_lowercased_prefix(vendor: Vendor):
    """
    Asserts that each vendor is keyed by the prefix it declares and that
    the prefix is lowercased, since a dataset's id is lowercased before the
    catalog looks its vendor up.
    """
    assert Vendor.known()[vendor.prefix.lower()] is vendor


@mark.parametrize(
    "field, says",
    [
        ("address", "home page"),
        ("anchor", "agency"),
        ("name", "writes it"),
        ("prefix", "lowercased")
    ]
)
def test_each_description_sits_on_the_field_it_documents(field: str, says: str):
    """
    Asserts that each field carries the description written beneath it,
    which the formatter's reordering of the fields would otherwise move onto
    the field beside it.
    """
    assert says in Vendor.model_fields[field].description
