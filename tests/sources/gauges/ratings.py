"""
Pins the lab's ratings the package ships, covering that every gauge the
station catalog holds takes exactly one rating, that no rating names a gauge
the catalog lacks, and that each survey the lab names sits in the tier the
lab gives that method.
"""

from operator import attrgetter
from pytest   import mark

from tidemark.sources.gauges.catalog import Catalog
from tidemark.sources.gauges.frames  import KEY
from tidemark.sources.gauges.ratings import Rating, Ratings, Survey, Tier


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


@mark.parametrize(
    "rating",
    [rating for rating in Ratings.shipped().ratings if rating.survey],
    ids = attrgetter("station")
)
def test_every_named_survey_sits_in_its_tier(rating: Rating):
    """
    Asserts that a gauge surveyed from a base station on a benchmark rates
    high, and that one surveyed through a real-time network rates lower
    unless the lab drops it.
    """
    assert rating.tier in {
        Survey.BENCHMARK : {Tier.HIGH},
        Survey.NETWORK   : {Tier.DROPPED, Tier.LOWER}
    }[rating.survey]
