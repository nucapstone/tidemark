"""
Pins what `Frontmatter` accepts and rejects, covering the fields it
declares, the labels the registry holds, and the two shapes a `depends`
entry takes.
"""

from pydantic import ValidationError
from pytest   import mark, param, raises

from drafts.schemas import Frontmatter


def test_a_spec_the_rules_allow_validates():
    """
    Pins a frontmatter carrying every field it may, with an issue number and
    a slug among its blockers.
    """
    fields = {
        "title"   : "A title",
        "depends" : [12, "gauge-catalog"],
        "labels"  : ["⛵ tooling"]
    }

    assert Frontmatter.model_validate(fields).depends == (12, "gauge-catalog")


@mark.parametrize(
    ("fields", "location"),
    [
        param({"status": "open"}, ("status",), id="undeclared-field"),
        param({"labels": ["⛵ tools"]}, ("labels", 0), id="unregistered-label"),
        param({"depends": ["Gauge_Catalog"]}, ("depends", 0), id="slug-out-of-shape"),
        param({"depends": [1.5]}, ("depends", 0), id="fractional-number"),
        param({"depends": [True]}, ("depends", 0), id="boolean"),
        param({"depends": [0]}, ("depends", 0), id="zero"),
        param({"depends": [-3]}, ("depends", 0), id="negative-number")
    ]
)
def test_a_field_the_rules_refuse_fails_at_its_location(
    fields   : dict,
    location : tuple
):
    """
    Pins the location each refused field reports, which is the line `Spec`
    names in its finding.
    """
    with raises(ValidationError) as refused:
        Frontmatter.model_validate(fields)

    assert {error["loc"][:2] for error in refused.value.errors()} == {location}
