"""
Pins what the palette's record guarantees, meaning that each description
documents its own field, that a malformed palette is refused, that every
color is reachable by one name, that the stylesheet both coverage reports
take declares every role it reads and sets its text at the contrast the
palette asks of text, and that the terminal's styles read the palette,
write no color code where a reader asked for none, and leave a prompt's
parts in the terminal's own ink, and that the roles every page reads are the
palette's own.
"""

from io          import StringIO
from pathlib     import PurePath
from pydantic    import ValidationError
from pytest      import MonkeyPatch, mark, param, raises
from re          import findall, search
from rich.prompt import Confirm
from rich.style  import Style
from rich.text   import Text

from tidemark.site.identity.marks    import Marks
from tidemark.site.identity.schemas  import (
    Color, Emblem, Ink, Mark, Mix, Pair, Palette, RampStep, Report, Role, Roles, Sizing, Terminal,
    channels, contrast
)
from tidemark.site.identity.terminal import Failure, Sheet, Status

SHIPPED = Palette.shipped().model_dump(exclude_computed_fields=True)
LOGO    = SHIPPED["emblems"]["docs/assets/identity/logo.svg"]
PANES   = Marks().panes
WORDS   = [PurePath(path).name for path in PANES]


def resized(**size: object) -> dict[str, object]:
    """
    Writes an edit to the palette that leaves the logo its only emblem, with
    `size` replacing the fields of its sizes it names.
    """
    return {
        "emblems": {
            "docs/assets/identity/logo.svg": LOGO | {"size": LOGO["size"] | size}
        }
    }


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
            {
                "emblems": {
                    "docs/assets/identity/logo.svg": LOGO | {"fills": {"m": "slate"}}
                }
            },
            "no color is named slate",
            id = "emblem-of-an-unknown-color"
        ),
        param(
            resized(shown=60),
            "a mark shown at 60 px falls outside 14 to 56 px",
            id = "emblem-shown-past-its-largest-size"
        ),
        param(
            resized(side="depth"),
            "'height' or 'width'",
            id = "emblem-sized-along-no-side"
        ),
        param(
            resized(least=0),
            "greater than 0",
            id = "emblem-shown-at-no-size"
        ),
        param(
            {
                "ramps": {
                    "toronto": {
                        "mid": {
                            "chroma" : 0,
                            "hex"    : "#7c91c4",
                            "share"  : 27,
                            "toward" : "white"
                        }
                    }
                }
            },
            "greater than 0",
            id = "chroma-out-of-range"
        ),
        param(
            {"ramps": SHIPPED["ramps"] | {"indigo": {}}},
            "no color is named indigo",
            id = "unknown-base"
        ),
        param(
            {
                "ramps": {
                    "toronto": {
                        "mid": {"hex": "#7c91c4", "share": 100, "toward": "white"}
                    }
                }
            },
            "less than 100",
            id = "share-out-of-range"
        ),
        param(
            {
                "ramps": {
                    "toronto": {
                        "mid": {"hex": "#7c91c4", "share": 27, "toward": "gray"}
                    }
                }
            },
            "'black' or 'white'",
            id = "unknown-end-color"
        ),
        param(
            {"ramps": {"toronto": {"mid": {"share": 27, "toward": "white"}}}},
            "Field required",
            id = "ramp-step-without-its-color"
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
            {"seasonal": ["october", "pumpkin"]},
            "no hue is named pumpkin",
            id = "unknown-seasonal"
        ),
        param(
            {
                "roles":
                    SHIPPED["roles"] | {"quiet": {"dark": "muted", "light": "slate"}}
            },
            "no color is named slate",
            id = "role-of-an-unknown-color"
        ),
        param(
            {
                "roles": SHIPPED["roles"] | {
                    "page": {"dark": "dark", "kind": "text", "light": "ground"}
                }
            },
            "Input should be 'ground'",
            id = "ground-declared-as-text"
        ),
        param(
            {"hues": SHIPPED["hues"] | {"ink": {"hex": "#123456", "purpose": ""}}},
            "more than one color or role takes the name ink",
            id = "color-taking-a-role-name"
        ),
        param(
            {
                "neutrals":
                    SHIPPED["neutrals"] | {"rule": {"hex": "#123456", "purpose": ""}}
            },
            "more than one color or role takes the name rule",
            id = "color-taking-the-rule-name"
        ),
        param(
            {
                "roles": SHIPPED["roles"] | {
                    "rule": {"color": "slate", "dark": 30, "light": 40}
                }
            },
            "no color is named slate",
            id = "rule-of-an-unknown-color"
        ),
        param(
            {
                "roles": SHIPPED["roles"] | {
                    "sheer": {"color": "slate", "dark": 75, "light": 75}
                }
            },
            "no color is named slate",
            id = "surface-of-an-unknown-color"
        ),
        param(
            {
                "roles": SHIPPED["roles"] | {
                    "sheer": {"color": "rule", "dark": 75, "light": 75}
                }
            },
            "no color is named rule",
            id = "surface-laying-another-mix"
        ),
        param(
            {
                "neutrals":
                    SHIPPED["neutrals"] | {"sheer": {"hex": "#123456", "purpose": ""}}
            },
            "more than one color or role takes the name sheer",
            id = "color-taking-the-surface-name"
        ),
        param(
            {
                "roles": SHIPPED["roles"] | {
                    "text": SHIPPED["roles"]["text"] | {
                        "indigo": {"dark": "ube-lift", "light": "ube-ink"}
                    }
                }
            },
            "no color is named indigo",
            id = "ramp-step-filed-under-an-unknown-color"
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


def test_a_label_may_wear_every_color_the_palette_sets_and_each_label_hue():
    """
    Asserts `wearable` holds each hex `colors` gives beside the hex of each
    hue the palette keeps for a label alone.
    """
    palette = Palette.shipped()

    assert palette.wearable == {
        *palette.colors.values(),
        *(hue.hex for hue in palette.labels.values())
    }
    assert palette.labels["titan-white"].hex in palette.wearable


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


def test_a_name_takes_title_case_whatever_its_declaration_writes():
    """
    Asserts a neutral declared under a lowercase name reaches the page in
    title case, and so does each of its ramp steps.
    """
    palette  = Palette.shipped()
    lowered  = palette.neutrals["dark"].model_copy(update={"name": "near black"})
    neutrals = palette.neutrals | {"dark": lowered}
    names    = palette.model_copy(update={"neutrals": neutrals}).names

    assert (names["dark"], names["dark-lift"]) == ("Near Black", "Near Black Lift")


def test_a_prompt_asks_in_the_terminals_own_ink():
    """
    Asserts that Rich's prompt, asked on a console the terminal builds,
    prints its choices, its default, and the line refusing an answer with no
    color code, as every word but a status word and a column's name prints.
    """
    console = Terminal.shipped().console(
        color_system   = "truecolor",
        file           = StringIO(),
        force_terminal = True
    )

    assert Confirm.ask(
        "Fetch?",
        console = console,
        default = False,
        stream  = StringIO("x\ny\n")
    )
    assert console.file.getvalue() == (
        "Fetch? [y/n] (n): Please enter Y or N\nFetch? [y/n] (n): "
    )


@mark.parametrize(
    "key, name",
    [
        param("toronto", "Toronto", id="hue"),
        param("ground", "Cararra", id="neutral"),
        param("toronto-night", "Toronto Night", id="hue-ramp-step"),
        param("dark-lift", "Near Black Lift", id="neutral-ramp-step")
    ]
)
def test_each_color_goes_by_one_name(key: str, name: str):
    """
    Asserts a hue takes the name it is filed under, a neutral the name it
    goes by in place of its token, and a ramp step its color's name beside
    its own.
    """
    assert Palette.shipped().names[key] == name


@mark.parametrize(
    "ramp_step, expression",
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
def test_each_ramp_step_writes_the_css_that_derives_it(expression: str, ramp_step: str):
    """
    Asserts a ramp step mixes from its own color toward black or white, and
    one keeping part of the mix's chroma scales it through a relative color,
    so a tool evaluating the expression reaches the ramp step's hex.
    """
    assert Palette.shipped().expressions[ramp_step] == expression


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


def test_a_role_taking_one_color_under_both_schemes_is_listed_once():
    """
    Asserts a role that takes the same color under each scheme lists under
    that color once, as taken under both.
    """
    palette = Palette.model_validate(
        SHIPPED | {
            "roles": SHIPPED["roles"] | {
                "cite": {"dark": "ground", "kind": "text", "light": "ground"}
            }
        }
    )

    assert "cite · both" in palette.uses["ground"]
    assert "cite · light" not in palette.uses["ground"]


def test_a_terminal_refuses_a_style_naming_a_color_the_palette_lacks():
    """
    Asserts that a terminal style naming a color the palette does not hold
    is refused when the terminal is built, rather than printing in Rich's
    default.
    """
    with raises(ValidationError, match="no color is named nowhere"):
        Terminal(styles={"word": Ink(color="nowhere")})


def test_an_emblem_lists_each_color_its_fills_take_once():
    """
    Asserts an emblem's colors are the palette colors its classes take, each
    once and in alphabetical order, however many classes take one.
    """
    emblem = Emblem.model_validate(
        LOGO
        | {"dark": {}, "fills": {"g": "toronto-mid", "h": "toronto-mid", "m": "ground"}}
    )

    assert emblem.colors == ["ground", "toronto-mid"]


def test_an_emblem_sheet_colors_gradient_stops_when_gradient_is_set():
    """
    Asserts an emblem with `gradient` fills that class from `#g` and writes
    each light and dark color as a `stop-color` rule.
    """
    palette = Palette.shipped()

    assert palette.emblems["docs/assets/identity/logo.svg"].sheet(palette.colors) == (
        ".m{fill:url(#g)}.s{stop-color:#5069ad}.t{stop-color:#37497b}"
        "@media (prefers-color-scheme:dark)"
        "{.s{stop-color:#9babd3}.t{stop-color:#7c91c4}}"
    )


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
    "size",
    [param(emblem.size, id=path) for path, emblem in Palette.shipped().emblems.items()]
)
def test_each_emblem_rests_at_a_size_it_can_be_set_to(size: Sizing):
    """
    Asserts each emblem rests at a size between the least and the most a
    reader can set it to.
    """
    assert size.least <= size.shown <= size.most


def test_each_description_sits_on_its_own_field():
    """
    Asserts each description names the field it documents, because the
    formatter reorders a record's fields without moving the attribute
    docstrings beneath them, which would publish each description under
    another field's name.
    """
    described = {
        record.__name__: {
            name: field.description
            for name, field in record.model_fields.items()
        }
        for record in (Color, Emblem, Palette, RampStep, Roles, Sizing)
    }

    assert "color of the ramp step" in described["RampStep"]["hex"]
    assert "factor" in described["RampStep"]["chroma"]
    assert "percentage" in described["RampStep"]["share"]
    assert "darkens" in described["RampStep"]["toward"]
    assert "every surface reads" in described["Color"]["hex"]
    assert "files it under a token" in described["Color"]["name"]
    assert "marks on the site" in described["Color"]["purpose"]
    assert "draws" in described["Emblem"]["carries"]
    assert "named as `Palette.colors`" in described["Emblem"]["fills"]
    assert "dark color scheme" in described["Emblem"]["dark"]
    assert "linear gradient" in described["Emblem"]["gradient"]
    assert "appears" in described["Emblem"]["surface"]
    assert "sizes it" in described["Emblem"]["size"]
    assert "smallest" in described["Sizing"]["least"]
    assert "largest" in described["Sizing"]["most"]
    assert "rests at" in described["Sizing"]["shown"]
    assert "side a size measures" in described["Sizing"]["side"]
    assert "state colors" in described["Palette"]["hues"]
    assert "only a label wears" in described["Palette"]["labels"]
    assert "path of its file" in described["Palette"]["emblems"]
    assert "naming what it colors" in described["Palette"]["neutrals"]
    assert "pointer rests on it" in described["Roles"]["deep"]
    assert "set back from the body" in described["Roles"]["quiet"]
    assert "show through" in described["Roles"]["sheer"]
    assert "as words" in described["Roles"]["text"]


def test_each_emblem_is_sized_along_its_side():
    """
    Asserts the title and each pane of Where to Start are sized by their
    width, and the logo, the touch icon, and the favicon by their height.
    """
    assert {
        path: emblem.size.side for path, emblem in Palette.shipped().emblems.items()
    } == {
        "docs/assets/identity/logo.svg"  : "height",
        **dict.fromkeys(PANES, "width"),
        "docs/assets/identity/title.svg" : "width",
        "docs/assets/identity/touch.svg" : "height",
        "docs/public/favicon.svg"        : "height"
    }


def test_each_emblem_resolves_its_fills_to_the_palette_hexes():
    """
    Asserts each emblem's fills resolve to the hexes the palette holds for
    the colors it names under either scheme, the logo's t+m symbol washed
    from Toronto Deep to Toronto and from Toronto Mid to Toronto Pale under
    a dark scheme, the title's monogram and streaks in Toronto beside its
    letters in Toronto Haze and glints in Toronto Pale, the touch icon's t+m
    symbol in Cararra on its square of Toronto, the favicon's t+m symbol in
    Toronto Pale under a dark scheme, and each pane's word in Toronto Deep
    on Cararra, turning to Cararra on Toronto Night under a dark scheme.
    """
    assert Palette.shipped().carried == {
        "docs/assets/identity/logo.svg"  : {"#37497b", "#5069ad", "#7c91c4", "#9babd3"},
        **dict.fromkeys(
            PANES,
            {"#1f2a4b", "#37497b", "#5069ad", "#7c91c4", "#9babd3", "#f2f1ee"}
        ),
        "docs/assets/identity/title.svg" : {"#5069ad", "#8792ac", "#9babd3"},
        "docs/assets/identity/touch.svg" : {"#5069ad", "#f2f1ee"},
        "docs/public/favicon.svg"        : {"#5069ad", "#9babd3"}
    }


@mark.parametrize(
    "dark, sheet",
    [
        param({}, ".h{fill:#5069ad}.m{fill:#f2f1ee}", id="one-scheme"),
        param(
            {"m": "toronto-pale"},
            ".h{fill:#5069ad}.m{fill:#f2f1ee}"
            "@media (prefers-color-scheme:dark){.m{fill:#9babd3}}",
            id = "dark-scheme"
        )
    ]
)
def test_an_emblem_sheet_fills_each_class_and_its_dark_fill_under_a_dark_scheme(
    dark  : dict[str, str],
    sheet : str
):
    """
    Asserts an emblem's sheet fills each class with its fill's hex in the
    order the classes sort, and closes on the dark fills under a dark color
    scheme only where the emblem takes any.
    """
    emblem = Palette.shipped().emblems["docs/public/favicon.svg"].model_copy(
        update = {"dark": dark, "fills": {"h": "toronto", "m": "ground"}}
    )

    assert emblem.sheet(Palette.shipped().colors) == sheet


def test_each_role_says_what_it_colors_in_the_order_the_page_lists_it():
    """
    Asserts the meanings run through the named roles in the order their
    fields are declared, then each color's shown ramp steps and its text
    ramp steps, each saying what a page sets in it by its kind's phrase and
    its color's name.
    """
    palette  = Palette.shipped()
    roles    = palette.roles
    meanings = {meaning.role: meaning.says for meaning in palette.meanings}

    assert list(meanings) == [
        *(name for name in Roles.model_fields if name not in ("shown", "text")),
        *(f"{color}-shown" for color in roles.shown),
        *(f"{color}-text" for color in roles.text)
    ]
    assert meanings["ink"] == "Body text."
    assert meanings["celadon-shown"] == f"{Mark.sets} Celadon."
    assert meanings["ube-text"] == "Words set in Ube."
    assert [(meaning.role, meaning.color) for meaning in palette.meanings][-2:] == [
        ("celadon-text", "celadon"),
        ("ube-text", "ube")
    ]
    assert palette.meanings[0].color is None


def test_every_color_is_reachable_by_one_name():
    """
    Asserts `colors` holds each hue and neutral under its own name and each
    ramp step under its color's name joined to its own, leaving out a hue
    only a label wears.
    """
    palette = Palette.shipped()
    colors  = palette.colors

    assert colors["toronto"] == palette.hues["toronto"].hex
    assert "titan-white" not in colors
    assert colors["ground"] == palette.neutrals["ground"].hex
    assert colors["toronto-deep"] == palette.ramps["toronto"]["deep"].hex
    assert len(colors) == len(palette.declared) + sum(map(len, palette.ramps.values()))


def test_the_contrast_runs_from_one_to_twenty_one_as_wcag_measures_it():
    """
    Asserts black on white reads at 21:1, a color against itself at 1:1, and
    a hex reads as its three channels from 0 to 1.
    """
    assert contrast(channels("#000000"), channels("#ffffff")) == 21
    assert contrast(channels("#5069ad"), channels("#5069ad")) == 1
    assert channels("#ff8000") == (1.0, 128 / 255, 0.0)


@mark.parametrize(
    "color, recipe, along",
    [
        param("toronto", "As declared", 50, id="declared"),
        param("toronto-deep", "22% toward black", 39, id="toward-black"),
        param("toronto-haze", "27% toward white · 50% chroma", 63.5, id="halved-chroma")
    ]
)
def test_each_color_says_how_it_is_made_and_where_it_stands(
    along  : float,
    color  : str,
    recipe : str
):
    """
    Asserts a declared color reads as declared and stands halfway between
    black and white, and a ramp step names its mix and stands half its share
    of the way from its color toward the end it mixes toward.
    """
    palette = Palette.shipped()

    assert (palette.recipes[color], palette.along[color]) == (recipe, along)


@mark.parametrize(
    "scheme, name, value",
    [
        param("light", "link", "var(--tm-toronto-deep)", id="pair-light"),
        param("dark", "link", "var(--tm-toronto-pale)", id="pair-dark"),
        param(
            "dark",
            "sheer",
            "color-mix(in srgb, var(--tm-raised) 75%, transparent)",
            id = "mix-of-a-role"
        )
    ]
)
def test_each_role_is_written_under_one_scheme_alone(
    name   : str,
    scheme : str,
    value  : str
):
    """
    Asserts every role is written as its custom property takes it under one
    scheme alone, a mix naming a role reading that role's own property, so a
    part of a page redeclaring every role under one scheme lays the mix over
    the color it takes there.
    """
    scoped = Palette.shipped().scoped

    assert scoped[scheme][name] == value
    assert scoped[scheme].keys() == Palette.shipped().roles.every.keys()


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


@mark.parametrize(
    "color, ladder",
    [
        param(
            "toronto",
            [
                "toronto-night", "toronto-deep", "toronto",
                "toronto-mid", "toronto-haze", "toronto-pale"
            ],
            id = "toronto"
        ),
        param("chambray", ["chambray"], id="no-ramp")
    ]
)
def test_each_ladder_runs_a_color_and_its_ramp_steps_from_dark_to_light(
    color  : str,
    ladder : list[str]
):
    """
    Asserts a color's ladder holds the color among its ramp steps, from the
    darkest to the lightest, and a color with no ramp stands alone on it.
    """
    assert Palette.shipped().ladders[color] == ladder


@mark.parametrize(
    "color, ink",
    [param("toronto", "ground", id="toronto"), param("cashmere", "dark", id="cashmere")]
)
def test_each_color_names_the_ink_that_reads_on_it(color: str, ink: str):
    """
    Asserts a color names whichever of body text's two colors reads on it
    with the more contrast.
    """
    assert Palette.shipped().inks[color] == ink


@mark.parametrize(
    "color, uses",
    [
        param(
            "muted",
            ["muted-shown · dark", "rule · both"],
            id = "role-and-translucent"
        ),
        param(
            "toronto",
            ["logo.svg", *WORDS, "title.svg", "touch.svg", "favicon.svg", "series 1"],
            id = "marks"
        ),
        param(
            "toronto-deep",
            [
                "deep · light", "link · light", "toronto-shown · light",
                "tint · light", "logo.svg",
                *WORDS
            ],
            id = "translucent-over-a-role"
        ),
        param(
            "ground-lift",
            ["raised · light", "sunken · light", "sheer · light"],
            id = "surface-over-a-role"
        ),
        param("eureka", [], id="none")
    ]
)
def test_each_color_lists_where_the_palette_sets_it(color: str, uses: list[str]):
    """
    Asserts a color lists each role that takes it and under which scheme,
    each translucent role that lays it, each mark, and each place in the
    series, and a color nothing sets lists none.
    """
    assert Palette.shipped().uses[color] == uses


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
    Asserts the dump the site reads carries every color's name, every ramp
    step's expression and the color it mixes from, every role's kind, its
    color under each scheme, and its meaning on one line, and the schemes in
    the order `light-dark()` takes them, so the site reads each rather than
    working it out again.
    """
    dumped = Palette.shipped().model_dump()
    mix    = "color-mix(in oklch, #5069ad, black 22%)"

    assert dumped["names"]["toronto-haze"] == "Toronto Haze"
    assert dumped["expressions"]["toronto-deep"] == mix
    assert (
        dumped["ramp_steps"]["toronto-deep"]["color"],
        dumped["ramp_steps"]["toronto-deep"]["name"]
    ) == (
        "toronto", "deep"
    )
    assert [dumped["roles"]["pairs"][role]["kind"] for role in (
        "page", "ink", "celadon-shown"
    )] == [
        "ground", "text", "mark"
    ]
    assert dumped["shades"]["dark"]["link"] == dumped["colors"]["toronto-pale"]
    assert dumped["schemes"] == ["light", "dark"]
    assert {
        "color" : None,
        "role"  : "deep",
        "says"  : (
            "The color a link takes while the pointer rests on it, and the color "
            "of a link on a tinted ground."
        )
    } in dumped["meanings"]


def test_the_groups_set_the_colors_out_in_the_rows_the_page_shows():
    """
    Asserts the series hues lead in the order a chart takes them, the state
    hues follow as the hues neither the series nor the seasonal hues hold,
    the seasonal hues follow them, and the neutrals close from the lightest
    to the darkest.
    """
    palette = Palette.shipped()

    assert [(group.label, group.colors) for group in palette.groups] == [
        ("Series hues", palette.series),
        ("State hues", ["apricot", "eureka"]),
        ("Seasonal hues", palette.seasonal),
        ("Neutrals", ["ground", "muted", "grid", "dark"])
    ]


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
    page   = channels(shade["page"])
    washes = {
        name: tuple(
            share * channel + (1 - share) * under
            for share in [getattr(mix, scheme) / 100]
            for channel, under in zip(channels(palette.shade(mix.color, scheme)), page)
        )
        for name, mix in report.mixes.items()
    }
    grounds = {"page": page, "raised": channels(shade["raised"])} | {
        name: wash for name, wash in washes.items() if name != "missed-fill"
    }
    links = {"page": "link", "raised": "link"} | dict.fromkeys(
        (name for name in report.mixes if name.endswith("-wash")),
        "deep"
    )
    readings = {
        f"{text} on {ground}": contrast(channels(shade[text]), color)
        for ground, color in grounds.items()
        for text in ("ink", "quiet", "string", Palette.token("ube", "text"))
    } | {
        f"{link} on {ground}": contrast(channels(shade[link]), grounds[ground])
        for ground, link in links.items()
    } | {
        f"on-mark on {level}": contrast(
            channels(shade["on-mark"]),
            channels(shade[level])
        )
        for level in ("missed", "partial")
    } | {"ink on missed-fill": contrast(channels(shade["ink"]), washes["missed-fill"])}

    assert {
        pair: ratio
        for pair, ratio in readings.items()
        if ratio < palette.contrasts["text"]
    } == {}


def test_the_roles_every_page_reads_are_the_palettes_own():
    """
    Asserts the roles the theme reads on every page are the pairs and the
    shown ramp steps the palette's roles carry, as the palette's file writes
    them.
    """
    roles = Palette.shipped().roles

    assert roles.paged.keys() == {"pairs", "shown"}
    assert roles.paged.items() <= roles.model_dump().items()


@mark.parametrize(
    "name, value",
    [
        param("toronto", "#5069ad", id="color"),
        param(
            "link",
            "light-dark(var(--tm-toronto-deep), var(--tm-toronto-pale))",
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


@mark.parametrize(
    "ink, style",
    [
        param(Ink(), Style(), id="terminal ink"),
        param(
            Ink(bold=True, color="toronto"),
            Style(bold=True, color="#5069ad"),
            id = "named"
        ),
        param(
            Ink(color="muted-ink", dim=True),
            Style(color="#848484", dim=True),
            id = "dimmed"
        )
    ]
)
def test_an_ink_reads_each_color_it_names_from_the_palette(ink: Ink, style: Style):
    """
    Asserts that a terminal style reads the color it names from the palette
    and leaves unset whatever it does not turn on, so a part naming nothing
    prints in the terminal's own ink.
    """
    assert ink.style(Palette.shipped()) == style


@mark.parametrize(
    "variables, terminal, colored",
    [
        param(
            {"COLORTERM": "truecolor", "TERM": "xterm-256color"},
            True,
            True,
            id = "color terminal"
        ),
        param(
            {"COLORTERM": "truecolor", "TERM": "xterm-256color"},
            False,
            False,
            id = "pipe"
        ),
        param(
            {"COLORTERM": "truecolor", "NO_COLOR": "1", "TERM": "xterm-256color"},
            True,
            False,
            id = "no color"
        ),
        param({"TERM": "dumb"}, True, False, id="dumb terminal")
    ]
)
def test_a_console_writes_color_codes_to_a_color_terminal_alone(
    colored     : bool,
    monkeypatch : MonkeyPatch,
    terminal    : bool,
    variables   : dict[str, str]
):
    """
    Asserts that a console the terminal builds writes a color code only
    where its stream is a terminal, `NO_COLOR` is unset, and `TERM` is not
    `dumb`, as Rich decides once nothing forces color on, so the quickstart
    reads plain text. Each terminal here reads 24-bit color, because Rich
    keeps the escape codes it first writes for a style on the style itself,
    which every console in the process shares, so a style first written in
    256 colors would carry those codes into a later case.
    """
    for name, value in variables.items():
        monkeypatch.setenv(name, value)

    console = (
        Terminal.shipped()
                .console(file=StringIO(), force_terminal=terminal)
    )
    console.print(
        Failure(item="nowhere", problem="not a step", remedy="tidemark run STEP"),
        Sheet(heads=("table", "rows")),
        Text("Computing", style=Status.UNDERWAY)
    )

    assert bool(findall(r"\x1b\[[0-9;]*[34]8;", console.file.getvalue())) == colored


def test_the_title_letters_are_toronto_mid_at_half_its_chroma():
    """
    Asserts the ramp step the title's letters take mixes as Toronto Mid does
    and keeps half its chroma, the color `docs/assets/identity/title.svg`
    fills its letters with.
    """
    ramp = Palette.shipped().ramps["toronto"]

    assert (
        ramp["haze"].share,
        ramp["haze"].toward
    ) == (ramp["mid"].share, ramp["mid"].toward)
    assert (ramp["haze"].hex, ramp["haze"].chroma) == ("#8792ac", 0.5)


def test_the_translucent_roles_gather_every_role_laid_over_its_ground():
    """
    Asserts `translucent` holds the rule and the surface the front page lays
    over the water under the names their custom properties take, the surface
    laying the raised role rather than one palette color.
    """
    translucent = Palette.shipped().roles.translucent

    assert translucent.keys() == {"rule", "sheer", "tint"}
    assert translucent["sheer"].color == "raised"
