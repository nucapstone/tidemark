"""
Pins the lab's ratings the package ships, covering that every gauge the
station catalog holds takes exactly one rating and that no rating names a
gauge the catalog lacks.
"""

from pytest import mark

from tidemark.sources.gauges.catalog import Catalog
from tidemark.sources.gauges.frames  import KEY
from tidemark.sources.gauges.ratings import Ratings


@mark.parametrize("station", Catalog.shipped().stations[KEY])
def test_every_gauge_takes_exactly_one_rating(station: str):
    """
    Asserts that `ratings.toml` rates each gauge the catalog holds once.
    """
    assert Ratings.shipped().frame[KEY].to_list().count(station) == 1


@mark.parametrize("station", Ratings.shipped().frame[KEY])
def test_every_rating_names_a_gauge_the_catalog_holds(station: str):
    """
    Asserts that `ratings.toml` rates no gauge the catalog lacks.
    """
    assert station in Catalog.shipped().stations[KEY]
