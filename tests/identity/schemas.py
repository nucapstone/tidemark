"""
Pins what the palette's record guarantees, meaning that each description
documents its own field, that a malformed palette is refused, and that every
color is reachable by one name.
"""

from pydantic import ValidationError
from pytest   import mark, param, raises

from tidemark.identity.schemas import Color, Emblem, Palette, Roles, Step

SHIPPED = (
    Palette.shipped()
           .model_dump(exclude={"colors": True, "roles": {"pairs": True}})
)


def test_a_name_takes_title_case_whatever_its_declaration_writes():
    """
    Asserts a neutral declared under a lowercase name reaches the page in
    title case, and so does every step of its ramp.
    """
    palette  = Palette.shipped()
    lowered  = palette.neutrals["dark"].model_copy(update={"name": "near black"})
    neutrals = palette.neutrals | {"dark": lowered}
    names    = palette.model_copy(update={"neutrals": neutrals}).names

    assert (names["dark"], names["dark-lift"]) == ("Near Black", "Near Black Lift")


@mark.parametrize(
    "edit, message",
    [
        param(
            {"hues": SHIPPED["hues"] | {"toronto": {"hex": "#5069AD", "purpose": ""}}},
            "String should match",
            id = "uppercase-hex"
        ),
        param(
            {"hues": SHIPPED["hues"] | {"toronto": {"hex": "5069ad", "purpose": ""}}},
            "String should match",
            id = "hex-without-hash"
        ),
        param(
            {"labels": {"toronto": {"hex": "#123456", "purpose": ""}}},
            "more than one color takes the name toronto",
            id = "label-hue-taking-a-hue-name"
        ),
        param(
            {"labels": {"slate": {"hex": "#5069ad", "purpose": ""}}},
            "more than one color takes the hex #5069ad",
            id = "label-hue-taking-a-hue-hex"
        ),
        param(
            {"emblems": {"docs/assets/logo.svg": {"carries": "", "surface": "", "colors": ["slate"]}}},
            "no color is named slate",
            id = "emblem-of-an-unknown-color"
        ),
        param(
            {"ramps": {"toronto": {"mid": {"chroma": 0, "hex": "#7c91c4", "share": 27, "toward": "white"}}}},
            "greater than 0",
            id = "chroma-out-of-range"
        ),
        param(
            {"ramps": SHIPPED["ramps"] | {"indigo": {}}},
            "no color is named indigo",
            id = "unknown-base"
        ),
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
            {"hues": SHIPPED["hues"] | {"ink": {"hex": "#123456", "purpose": ""}}},
            "a color is already named ink",
            id = "color-taking-a-role-name"
        ),
        param(
            {"neutrals": SHIPPED["neutrals"] | {"rule": {"hex": "#123456", "purpose": ""}}},
            "a color is already named rule",
            id = "color-taking-the-rule-name"
        ),
        param(
            {"roles": SHIPPED["roles"] | {"rule": {"color": "slate", "dark": 30, "light": 40}}},
            "no color is named slate",
            id = "rule-of-an-unknown-color"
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
    naming the rule the field broke. The dump carries `colors` and the
    roles' `pairs` for the site to read, and a computed field is written
    rather than accepted, so the round trip leaves both out.
    """
    with raises(ValidationError, match=message):
        Palette.model_validate(SHIPPED | edit)


def test_each_description_sits_on_its_own_field():
    """
    Asserts each description names the field it documents, because the
    formatter reorders a record's fields without moving the attribute
    docstrings beneath them, which would publish each description under
    another field's name.
    """
    described = {
        record.__name__: {name: field.description for name, field in record.model_fields.items()}
        for record in (Color, Emblem, Palette, Roles, Step)
    }

    assert "color of the step" in described["Step"]["hex"]
    assert "factor" in described["Step"]["chroma"]
    assert "percentage" in described["Step"]["share"]
    assert "darkens" in described["Step"]["toward"]
    assert "every surface reads" in described["Color"]["hex"]
    assert "files it under a token" in described["Color"]["name"]
    assert "marks on the site" in described["Color"]["purpose"]
    assert "draws" in described["Emblem"]["carries"]
    assert "fills take" in described["Emblem"]["colors"]
    assert "appears" in described["Emblem"]["surface"]
    assert "state colors" in described["Palette"]["hues"]
    assert "only a label wears" in described["Palette"]["labels"]
    assert "path of its file" in described["Palette"]["emblems"]
    assert "naming what it colors" in described["Palette"]["neutrals"]
    assert "deeper link" in described["Roles"]["deep"]
    assert "set back from the body" in described["Roles"]["quiet"]
    assert "as words" in described["Roles"]["text"]


@mark.parametrize(
    "key, name",
    [
        param("toronto", "Toronto", id="hue"),
        param("titan-white", "Titan White", id="label-hue"),
        param("ground", "Cararra", id="neutral"),
        param("toronto-night", "Toronto Night", id="hue-step"),
        param("dark-lift", "Near Black Lift", id="neutral-step")
    ]
)
def test_each_color_goes_by_one_name(key: str, name: str):
    """
    Asserts a hue and a label hue take the name they are filed under, a
    neutral the name it goes by in place of its token, and a ramp step its
    color's name beside its own.
    """
    assert Palette.shipped().names[key] == name


@mark.parametrize(
    "step, expression",
    [
        param(
            "toronto-deep",
            "color-mix(in oklch, #5069ad, black 22%)",
            id = "whole-chroma"
        ),
        param(
            "toronto-haze",
            "oklch(from color-mix(in oklch, #5069ad, white 27%) l calc(c * 0.5) h)",
            id = "halved-chroma"
        )
    ]
)
def test_each_step_writes_the_css_that_derives_it(expression: str, step: str):
    """
    Asserts a step mixes from its own color toward black or white, and
    a step keeping part of the mix's chroma scales it through a relative
    color, so a tool evaluating the expression reaches the step's hex.
    """
    assert Palette.shipped().mixes[step] == expression


def test_each_emblem_resolves_its_fills_to_the_palette_hexes():
    """
    Asserts each emblem's fills resolve to the hexes the palette holds for
    the colors it names, the title's letters to Toronto Haze.
    """
    assert Palette.shipped().fills == {
        "docs/assets/logo.svg"    : {"#5069ad"},
        "docs/assets/title.svg"   : {"#5069ad", "#8792ac"},
        "docs/public/favicon.svg" : {"#5069ad"}
    }


def test_every_color_is_reachable_by_one_name():
    """
    Asserts `colors` holds each hue and neutral under its own name and each
    ramp step under its color's name joined to its own.
    """
    palette = Palette.shipped()
    colors  = palette.colors

    assert colors["toronto"] == palette.hues["toronto"].hex
    assert colors["heath"] == palette.labels["heath"].hex
    assert colors["ground"] == palette.neutrals["ground"].hex
    assert colors["toronto-deep"] == palette.ramps["toronto"]["deep"].hex
    assert len(colors) == len(palette.declared) + sum(map(len, palette.ramps.values()))


def test_the_cycle_takes_each_series_hue_in_order():
    """
    Asserts `cycle` holds the hex of each hue the series names, in the
    series' own order.
    """
    palette = Palette.shipped()

    assert palette.cycle == [palette.hues[name].hex for name in palette.series]


def test_the_palette_leads_with_toronto():
    """
    Asserts the brand ramp mixes from Toronto, the lead color every surface
    wires its brand tokens to.
    """
    palette = Palette.shipped()

    assert palette.hues["toronto"].hex == "#5069ad"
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


def test_the_title_alone_sets_a_second_color():
    """
    Asserts the logo and the favicon each set Toronto alone, whereas the
    title sets its letters in `toronto-haze` beside it.
    """
    assert {path: mark.colors for path, mark in Palette.shipped().emblems.items()} == {
        "docs/assets/logo.svg"    : ["toronto"],
        "docs/assets/title.svg"   : ["toronto", "toronto-haze"],
        "docs/public/favicon.svg" : ["toronto"]
    }


def test_the_title_letters_are_toronto_mid_at_half_its_chroma():
    """
    Asserts the step the title's letters take mixes as Toronto Mid does
    and keeps half its chroma, the color `docs/assets/title.svg` fills its
    letters with.
    """
    ramp = Palette.shipped().ramps["toronto"]

    assert (
        ramp["haze"].share,
        ramp["haze"].toward
    ) == (ramp["mid"].share, ramp["mid"].toward)
    assert (ramp["haze"].hex, ramp["haze"].chroma) == ("#8792ac", 0.5)
