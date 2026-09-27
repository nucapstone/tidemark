"""
Pins what the palette's record guarantees, meaning that each description
documents its own field, that a malformed palette is refused, that every
color is reachable by one name, and that the stylesheet both coverage
reports take declares every role it reads and sets its text at the contrast
the palette asks of text.
"""

from matplotlib.colors import to_rgb
from pydantic          import ValidationError
from pytest            import mark, param, raises
from re                import findall, search

from tidemark.identity.schemas import (
    Color, Emblem, Mix, Pair, Palette, Report, Role, Roles, Step
)

SHIPPED = Palette.shipped().model_dump(exclude_computed_fields=True)


def contrast(first: tuple[float, ...], second: tuple[float, ...]) -> float:
    """
    Measures the contrast ratio WCAG 2.2 defines between two sRGB colors,
    the lighter one's relative luminance over the darker one's, each raised
    by 0.05.
    """
    lighter, darker = sorted((luminance(first), luminance(second)), reverse=True)
    return (lighter + 0.05) / (darker + 0.05)


def luminance(color: tuple[float, ...]) -> float:
    """
    Measures the relative luminance WCAG 2.2 defines for an sRGB color whose
    channels run from 0 to 1.
    """
    red, green, blue = (
        channel / 12.92 if channel <= 0.04045 else ((channel + 0.055) / 1.055) ** 2.4
        for channel in color
    )
    return 0.2126 * red + 0.7152 * green + 0.0722 * blue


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
            "more than one color or role takes the name toronto",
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
            {"roles": SHIPPED["roles"] | {"page": {"dark": "dark", "kind": "text", "light": "ground"}}},
            "Input should be 'ground'",
            id = "ground-declared-as-text"
        ),
        param(
            {"hues": SHIPPED["hues"] | {"ink": {"hex": "#123456", "purpose": ""}}},
            "more than one color or role takes the name ink",
            id = "color-taking-a-role-name"
        ),
        param(
            {"neutrals": SHIPPED["neutrals"] | {"rule": {"hex": "#123456", "purpose": ""}}},
            "more than one color or role takes the name rule",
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
            {"neutrals": SHIPPED["neutrals"] | {"sheer": {"hex": "#123456", "purpose": ""}}},
            "more than one color or role takes the name sheer",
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
    "role, value",
    [
        param(Pair(dark="dark", light="dark"), "#1a1a1a", id="one-color"),
        param(
            Pair(dark="dark", light="ground"),
            "light-dark(#f2f1ee, #1a1a1a)",
            id = "light-first"
        ),
        param(
            Mix(color="dark", dark=30, light=40),
            "light-dark(color-mix(in srgb, #1a1a1a 40%, transparent), "
            "color-mix(in srgb, #1a1a1a 30%, transparent))",
            id = "mix-light-first"
        ),
        param(
            Mix(color="dark", dark=20, light=20),
            "color-mix(in srgb, #1a1a1a 20%, transparent)",
            id = "one-mix"
        ),
        param(
            Mix(color="raised", dark=75, light=75),
            "light-dark(color-mix(in srgb, #f8f8f6 75%, transparent), "
            "color-mix(in srgb, #232323 75%, transparent))",
            id = "mix-of-a-role"
        )
    ]
)
def test_a_role_is_switched_with_the_light_scheme_first(role: Role, value: str):
    """
    Asserts that a role is written as one value where both schemes agree,
    and as a `light-dark()` naming the light scheme's value first where they
    differ, which is the order `light-dark()` reads its two values in. A mix
    naming a role lays that role's own color under each scheme.
    """
    assert role.switched(Palette.shipped().shade) == value


def test_a_role_is_written_under_the_scheme_it_is_named_with():
    """
    Asserts a role holding one color per scheme writes the color it takes
    under the scheme named, and that naming it without a scheme raises
    rather than falling back on the light one.
    """
    palette    = Palette.shipped()
    role, pair = next(iter(palette.roles.pairs.items()))

    assert palette.written(role, "dark") == f"`{role}` `{palette.colors[pair.dark]}`"
    with raises(KeyError):
        palette.written(role)


def test_code_inside_a_coverage_mark_takes_the_marks_ink():
    """
    Asserts every token inside a statement, function, or branch the site's
    report marks takes the mark's own ink rather than its syntax color.
    """
    rule = search(
        r":is\(([^)]+)\) \* \{\s*color\s*: inherit !important;\s*\}",
        Report.shipped().stylesheet
    )

    assert rule and set(rule.group(1).split(", ")) == {
        ".cbranch-no", ".cstat-no", ".fstat-no"
    }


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
    assert Palette.shipped().expressions[step] == expression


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
    assert "pointer rests on it" in described["Roles"]["deep"]
    assert "set back from the body" in described["Roles"]["quiet"]
    assert "show through" in described["Roles"]["sheer"]
    assert "as words" in described["Roles"]["text"]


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


def test_the_coverage_sheet_declares_each_role_as_it_switches():
    """
    Asserts that each role the coverage stylesheet declares holds the
    value `switched` writes for it, whether the role is a shared one or the
    report's own, so the sheet and the contrast test read the same records.
    """
    palette  = Palette.shipped()
    report   = Report.shipped()
    declared = dict(findall(r"--tm-([a-z-]+)\s*:\s*([^;]+);", report.stylesheet))
    written  = {
        name: report.roles[name].switched(palette.shade)
        for name in declared.keys() & report.roles.keys()
    }

    assert written
    assert {name: declared[name] for name in written} == written


def test_the_coverage_stylesheet_declares_every_property_its_rules_read():
    """
    Asserts that every custom property the coverage rules read through
    `var()` is one the sheet declares, on its root as a role or a face or
    inside the rules themselves, so a color renamed in the palette or a role
    the sheet never declares fails here rather than falling back unseen in
    a report.
    """
    report = Report.shipped()

    assert report.reads - report.declared.keys() <= set(
        findall(r"--tm-([a-z-]+)\s*:", report.rules)
    )


def test_the_dump_carries_each_name_mix_and_meaning_the_site_reads():
    """
    Asserts the dump the site reads carries every color's name, every step's
    expression and the color it mixes from, every role's kind, its color
    under each scheme, and its meaning on one line, and the schemes in the
    order `light-dark()` takes them, so the site reads each rather than
    working it out again.
    """
    dumped = Palette.shipped().model_dump()
    mix    = "color-mix(in oklch, #5069ad, black 22%)"

    assert dumped["names"]["toronto-haze"] == "Toronto Haze"
    assert dumped["expressions"]["toronto-deep"] == mix
    assert (
        dumped["steps"]["toronto-deep"]["color"],
        dumped["steps"]["toronto-deep"]["name"]
    ) == (
        "toronto", "deep"
    )
    assert [dumped["roles"]["pairs"][role]["kind"] for role in (
        "page", "ink", "celadon-shown"
    )] == [
        "ground", "text", "mark"
    ]
    assert dumped["shades"]["dark"]["link"] == dumped["colors"]["toronto-mid"]
    assert dumped["schemes"] == ["light", "dark"]
    assert dumped["roles"]["meanings"].keys() == Roles.model_fields.keys()
    assert dumped["roles"]["meanings"]["deep"] == (
        "The color a link takes while the pointer rests on it, and the color "
        "of a link on a tinted ground."
    )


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


@mark.parametrize("scheme", ["light", "dark"])
def test_every_reading_in_a_coverage_report_stands_at_four_and_a_half_to_one(
    scheme: str
):
    """
    Asserts that every color a coverage report sets text in reaches at
    least the contrast the palette asks of text, under either color scheme,
    against each ground it sits on:

    - The ink, the quiet text, the strings, and the numbers on the page, on
      a raised surface, on each level's wash, and on a skipped line's wash
    - A link on the page and on a raised surface, and the color the `deep` role takes
      on each level's wash
    - The text on a solid mark against the missed and the partial marks,
      and the ink on the fill of a missed statement
    """
    palette = Palette.shipped()
    report  = Report.shipped()
    shade   = palette.shades[scheme] | {
        name: pair.under(palette.shade, scheme) for name, pair in report.pairs.items()
    }
    page   = to_rgb(shade["page"])
    washes = {
        name: tuple(
            share * channel + (1 - share) * under
            for share in [getattr(mix, scheme) / 100]
            for channel, under in zip(to_rgb(palette.shade(mix.color, scheme)), page)
        )
        for name, mix in report.mixes.items()
    }
    grounds = {"page": page, "raised": to_rgb(shade["raised"])} | {
        name: wash for name, wash in washes.items() if name != "missed-fill"
    }
    links = {"page": "link", "raised": "link"} | dict.fromkeys(
        (name for name in report.mixes if name.endswith("-wash")),
        "deep"
    )
    readings = {
        f"{text} on {ground}": contrast(to_rgb(shade[text]), color)
        for ground, color in grounds.items()
        for text in ("ink", "quiet", "string", Palette.token("ube", "text"))
    } | {
        f"{link} on {ground}": contrast(to_rgb(shade[link]), grounds[ground])
        for ground, link in links.items()
    } | {
        f"on-mark on {level}": contrast(to_rgb(shade["on-mark"]), to_rgb(shade[level]))
        for level in ("missed", "partial")
    } | {"ink on missed-fill": contrast(to_rgb(shade["ink"]), washes["missed-fill"])}

    assert {pair: ratio for pair, ratio in readings.items() if ratio < palette.contrasts["text"]} == {}


def test_the_translucent_roles_gather_every_role_laid_over_its_ground():
    """
    Asserts `translucent` holds the rule and the surface the front page lays
    over the water under the names their custom properties take, the surface
    laying the raised role rather than one palette color.
    """
    translucent = Palette.shipped().roles.translucent

    assert translucent.keys() == {"rule", "sheer", "tint"}
    assert translucent["sheer"].color == "raised"


@mark.parametrize(
    "name, value",
    [
        param("toronto", "#5069ad", id="color"),
        param(
            "link",
            "light-dark(var(--tm-toronto), var(--tm-toronto-mid))",
            id = "pair"
        ),
        param(
            "sheer",
            "color-mix(in srgb, var(--tm-raised) 75%, transparent)",
            id = "mix-of-a-role"
        )
    ]
)
def test_the_site_declares_each_role_against_the_properties_it_names(
    name  : str,
    value : str
):
    """
    Asserts the site's root holds each color as its hex and each role
    written against the custom properties of the colors and roles it names,
    so the site prints each value rather than working a role out again.
    """
    assert Palette.shipped().properties[name] == value
