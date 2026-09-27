"""
Pins what the palette's record guarantees, meaning that each description
documents its own field, that a malformed palette is refused, and that every
color is reachable by one name.
"""

from pydantic import ValidationError
from pytest   import mark, param, raises

from tidemark.identity.schemas import Palette, Roles, Step

SHIPPED = Palette.shipped().model_dump(exclude_computed_fields=True)


def test_each_step_description_sits_on_its_own_field():
    """
    Asserts each description names the field it documents, because the
    formatter reorders a record's fields without moving the attribute
    docstrings beneath them, which would publish each description under
    another field's name.
    """
    described = {name: field.description for name, field in Step.model_fields.items()}
    roles     = {name: field.description for name, field in Roles.model_fields.items()}

    assert "color of the step" in described["hex"]
    assert "percentage" in described["share"]
    assert "darkens" in described["toward"]
    assert "deeper link" in roles["deep"]
    assert "set back from the body" in roles["quiet"]
    assert "show through" in roles["sheer"]
    assert "as words" in roles["text"]


@mark.parametrize(
    "edit, message",
    [
        param(
            {"hues": {"toronto": "#5069AD"}},
            "String should match",
            id = "uppercase-hex"
        ),
        param(
            {"hues": {"toronto": "5069ad"}},
            "String should match",
            id = "hex-without-hash"
        ),
        param({"ramps": {"indigo": {}}}, "no color is named indigo", id="unknown-base"),
        param(
            {"ramps": {"toronto": {"mid": {"hex": "#7c91c4", "share": 100, "toward": "white"}}}},
            "less than 100",
            id = "share-out-of-range"
        ),
        param(
            {"ramps": {"toronto": {"mid": {"hex": "#7c91c4", "share": 27, "toward": "gray"}}}},
            "'black' or 'white'",
            id = "unknown-end-color"
        ),
        param(
            {"ramps": {"toronto": {"mid": {"share": 27, "toward": "white"}}}},
            "Field required",
            id = "step-without-its-color"
        ),
        param(
            {"series": ["toronto", "indigo"]},
            "no hue is named indigo",
            id = "unknown-series"
        ),
        param(
            {"series": ["toronto", "dark"]},
            "no hue is named dark",
            id = "neutral-series"
        ),
        param(
            {"roles": SHIPPED["roles"] | {"quiet": {"dark": "muted", "light": "slate"}}},
            "no color is named slate",
            id = "role-of-an-unknown-color"
        ),
        param(
            {"hues": SHIPPED["hues"] | {"ink": "#123456"}},
            "a color is already named ink",
            id = "color-taking-a-role-name"
        ),
        param(
            {"neutrals": SHIPPED["neutrals"] | {"rule": "#123456"}},
            "a color is already named rule",
            id = "color-taking-the-rule-name"
        ),
        param(
            {"roles": SHIPPED["roles"] | {"rule": {"color": "slate", "dark": 30, "light": 40}}},
            "no color is named slate",
            id = "rule-of-an-unknown-color"
        ),
        param(
            {"roles": SHIPPED["roles"] | {"sheer": {"color": "slate", "dark": 75, "light": 75}}},
            "no color is named slate",
            id = "surface-of-an-unknown-color"
        ),
        param(
            {"roles": SHIPPED["roles"] | {"sheer": {"color": "rule", "dark": 75, "light": 75}}},
            "no color is named rule",
            id = "surface-laying-another-mix"
        ),
        param(
            {"neutrals": SHIPPED["neutrals"] | {"sheer": "#123456"}},
            "a color is already named sheer",
            id = "color-taking-the-surface-name"
        ),
        param(
            {
                "roles": SHIPPED["roles"] | {
                    "text": SHIPPED["roles"]["text"] | {"indigo": {"dark": "ube-lift", "light": "ube-ink"}}
                }
            },
            "no color is named indigo",
            id = "step-filed-under-an-unknown-color"
        )
    ]
)
def test_a_malformed_palette_is_refused(edit: dict[str, object], message: str):
    """
    Asserts that one drifted field makes the palette refuse to validate,
    naming the rule the field broke. The dump carries its computed fields
    for the site to read, and a computed field is written rather than
    accepted, so the round trip leaves every one out.
    """
    with raises(ValidationError, match=message):
        Palette.model_validate(SHIPPED | edit)


def test_every_color_is_reachable_by_one_name():
    """
    Asserts `colors` holds each hue and neutral under its own name and each
    ramp step under its color's name joined to its own.
    """
    palette = Palette.shipped()
    colors  = palette.colors

    assert colors["toronto"] == palette.hues["toronto"]
    assert colors["ground"] == palette.neutrals["ground"]
    assert colors["toronto-deep"] == palette.ramps["toronto"]["deep"].hex
    assert len(colors) == len(palette.hues) + len(palette.neutrals) + sum(
        map(len, palette.ramps.values())
    )


def test_the_cycle_takes_each_series_hue_in_order():
    """
    Asserts `cycle` holds the hex of each hue the series names, in the
    series' own order.
    """
    palette = Palette.shipped()

    assert palette.cycle == [palette.hues[name] for name in palette.series]


def test_the_palette_leads_with_toronto():
    """
    Asserts the brand ramp mixes from Toronto, the lead color every surface
    wires its brand tokens to.
    """
    palette = Palette.shipped()

    assert palette.hues["toronto"] == "#5069ad"
    assert "toronto" in palette.ramps


def test_the_series_leave_out_the_state_colors():
    """
    Asserts the series open on Toronto and never reach Eureka or Apricot,
    which mark a warning and a failure, so no series is colored like an
    alarm.
    """
    series = Palette.shipped().series

    assert series[0] == "toronto"
    assert {"apricot", "eureka"}.isdisjoint(series)


def test_the_translucent_roles_gather_every_role_laid_over_its_ground():
    """
    Asserts `translucent` holds the rule and the surface the front page lays
    over the water under the names their custom properties take, the surface
    laying the raised role rather than one palette color.
    """
    translucent = Palette.shipped().roles.translucent

    assert translucent.keys() == {"rule", "sheer"}
    assert translucent["sheer"].color == "raised"
