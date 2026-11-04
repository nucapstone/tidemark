"""
Pins what the design values guarantee, meaning that each scale's custom
properties carry the step they are named for in its unit, that a scale out
of order is refused, that a type size shrinking with its box and a mark's
weight each read a declared step, that every measure of the pennant is
a whole number of pixels, that no family of the root's properties writes
over another's name, sets each figure in the middle of its panel, and hangs
an entry's cloth below the baseline its number stands on, that the site's
stylesheet declares every value and takes each duration to a millisecond
for a reader who prefers reduced motion, that the theme Tailwind builds from
clears every default and reads only the properties the stylesheet declares,
and that each face names the family its package serves and the file it
ships.
"""

from collections     import Counter
from fontTools.ttLib import TTFont
from pydantic        import ValidationError
from pytest          import approx, fixture, mark, param, raises
from re              import findall

from tidemark.identity.values import (
    Durations, Faces, Fit, Pauses, Pennant, Values, ruled
)

SHIPPED  = Values.shipped()
DECLARED = SHIPPED.model_dump(exclude={"below", "properties"})

PENNANT = SHIPPED.pennant


@fixture(scope="module")
def theme() -> str:
    """
    Writes the theme Tailwind builds its utilities from once for the module.
    """
    return SHIPPED.tailwind


@mark.parametrize(
    "name, value",
    [
        param("space-4", "4px", id="space"),
        param("stroke-1.75", "1.75px", id="fractional-stroke"),
        param("text-11.5", "11.5px", id="fractional-size"),
        param("leading-1.25", "1.25", id="unitless-leading"),
        param("radius-5", "5px", id="radius"),
        param("time-fade", "200ms", id="duration"),
        param("pause-key", "150ms", id="pause"),
        param("dash-datum", "8 5", id="dash"),
        param("tint-band", "24%", id="tint"),
        param("key-mark", "18px", id="shape"),
        param("glide", "cubic-bezier(0.32, 0.72, 0, 1)", id="glide"),
        param("sine", "cubic-bezier(0.37, 0, 0.63, 1)", id="sine"),
        param("time-turn", "620ms", id="turn"),
        param("fit-sample", "min(var(--tm-text-27), 4.6cqi)", id="fitted-size"),
        param("formula", "1.21em", id="formula"),
        param("pennant-gap", "3px", id="pennant-length"),
        param("pennant-room", "30px", id="pennant-derived-length"),
        param("pennant-inset", "calc((13px - 1cap) / 2)", id="pennant-inset-by-cap"),
        param(
            "pennant-pieced",
            "polygon(5px 0, 100% 0, calc(100% - 5px) 50%, 100% 100%, 5px 100%, 0 50%)",
            id = "pennant-pieced-by-cut"
        ),
        param(
            "pennant-caption-inset",
            "calc((23px - 1cap) / 2)",
            id = "pennant-caption-inset"
        ),
        param(
            "pennant-whole",
            "calc-size(max-content, round(up, size, 1px))",
            id = "pennant-width-rounded"
        ),
        param("tint-cloth", "30%", id="cloth-tint"),
        param("hairline", "var(--tm-stroke-1) solid var(--tm-rule)", id="surface"),
        param("toronto", "#5069ad", id="palette-color")
    ]
)
def test_each_value_is_declared_under_the_name_its_property_takes(
    name  : str,
    value : str
):
    """
    Asserts each declared value reaches the site's root under the name
    its custom property takes after `--tm-`, a scale's step written in the
    scale's unit beside the palette's own colors and roles.
    """
    assert SHIPPED.properties[name] == value


@mark.parametrize(
    "steps",
    [param([2, 1], id="descending"), param([1, 1], id="repeated")]
)
def test_a_scale_out_of_ascending_order_is_refused(steps: list[int]):
    """
    Asserts a scale whose steps fall out of order or repeat a value is
    refused, since two steps holding one value would take one name.
    """
    with raises(ValidationError, match=r"spaces\n.*do not ascend once each"):
        Values(**DECLARED | {"spaces": steps})


@mark.parametrize(
    "size, escaped",
    [param(27, "27", id="whole"), param(11.5, "11\\.5", id="fractional")]
)
def test_a_fitted_size_reads_the_declared_size_it_stands_at(size: float, escaped: str):
    """
    Asserts a type size that shrinks with its box reads the custom property
    of the declared size it stands at, a point in its name escaped.
    """
    assert Fit(share=4, size=size).written == f"min(var(--tm-text-{escaped}), 4cqi)"


def test_a_fitted_size_no_size_declares_is_refused():
    """
    Asserts a type size that shrinks with its box at a size `sizes` does not
    declare is refused, since its custom property would read nothing.
    """
    with raises(ValidationError, match=r"no declared type size holds \[28\]"):
        Values(
            **DECLARED
            | {"fits": {"sample": Fit(share=4.6, size=28)}}
        )


def test_a_mark_weighed_at_no_declared_stroke_is_refused():
    """
    Asserts a mark whose weight is a stroke `strokes` does not declare is
    refused, since its utility would read nothing.
    """
    shapes = SHIPPED.shapes.model_copy(update={"weights": {"trace": 2.7}})

    with raises(ValidationError, match=r"no declared stroke holds \[2\.7\]"):
        Values(**DECLARED | {"shapes": shapes})


@mark.parametrize("model", [Durations, Pauses])
def test_a_time_of_nothing_is_refused(model: type[Durations | Pauses]):
    """
    Asserts every duration and every pause runs for some time, since a
    transition of nothing would read as no transition at all.
    """
    with raises(ValidationError, match="greater than 0"):
        model(**{next(iter(model.model_fields)): 0})


def test_a_rule_nests_its_declarations_one_level_beneath_its_selector():
    """
    Asserts a rule written inside another indents its selector, each of its
    declarations, and its closing brace by its depth, escaping each name.
    """
    assert ruled(
        {"--a.5": "1"},
        ":root",
        depth = 1
    ) == "  :root {\n    --a\\.5: 1;\n  }\n"


def test_a_shadow_is_every_surface_but_the_hairline():
    """
    Asserts the shadows the theme maps are the surfaces drawn as a shadow,
    leaving out the hairline, which a border draws.
    """
    assert SHIPPED.surfaces.shadows.keys() == {
        "frame", "grasp", "groove", "handle", "handled", "highlighted", "knob",
        "knobbed", "knotted", "lift", "looked", "marked", "miniature", "pane",
        "parted", "picked", "railed", "refused", "rim", "rise",
        "ruled", "seam", "sighted", "spotlight", "stone", "stuck",
        "tagged", "tread", "trough", "turn", "turned", "well"
    }


def test_an_entry_stands_its_number_on_its_baseline_and_hangs_its_cloth_below():
    """
    Asserts an entry's pennant in the list of sources, its number standing
    on the entry's baseline, centers its cloth on the middle of its figures'
    cap height, so the cloth's foot hangs below that baseline and the staff
    spanning the cloth reaches past it.
    """
    assert (PENNANT.hang, PENNANT.hoist - PENNANT.hang) == approx((3.58, 9.42))


@mark.parametrize(
    "key, read",
    [
        param("spacing-4", "var(--tm-space-4)", id="spacing"),
        param("text-11\\.5", "var(--tm-text-11\\.5)", id="escaped-size"),
        param("stroke-width-1\\.75", "var(--tm-stroke-1\\.75)", id="stroke"),
        param("ring-width-1", "var(--tm-stroke-1)", id="ring-from-strokes"),
        param("default-border-width", "var(--tm-stroke-1)", id="bare-border"),
        param("stroke-width-mark-trace", "var(--tm-stroke-2\\.5)", id="mark-weight"),
        param("transition-duration-fade", "var(--tm-time-fade)", id="duration"),
        param(
            "default-transition-duration",
            "var(--tm-time-fade)",
            id = "bare-duration"
        ),
        param("ease-glide", "var(--tm-glide)", id="glide"),
        param("ease-sine", "var(--tm-sine)", id="sine"),
        param(
            "default-transition-timing-function",
            "var(--tm-glide)",
            id = "bare-transition"
        ),
        param("text-fit-sample", "var(--tm-fit-sample)", id="fitted-size"),
        param("shadow-rise", "var(--tm-rise)", id="shadow"),
        param("shadow-picked", SHIPPED.surfaces.picked, id="shadow-as-its-value"),
        param(
            "grid-template-columns-counted",
            SHIPPED.grids["counted"],
            id = "grid-as-its-columns"
        ),
        param("color-ink", "var(--tm-ink)", id="role"),
        param("container-460", "460px", id="container-as-its-width"),
        param("breakpoint-40", "40rem", id="breakpoint-as-its-width"),
        param("color-hue", "var(--tm-hue)", id="handed"),
        param("color-vp-code", "var(--vp-code-block-bg)", id="default-theme"),
        param("radius-icon", "var(--tm-radius-icon)", id="keyword"),
        param(
            "max-width-wide",
            "calc(var(--tm-wide-widest) * var(--tm-space-1))",
            id = "count-of-pixels"
        ),
        param("font-text", "var(--vp-font-family-base)", id="face"),
        param("spacing-orbit", "var(--tm-orbit)", id="measure"),
        param("text-ask", "var(--tm-ask)", id="grown-size"),
        param("content-away", "var(--tm-content-away)", id="content"),
        param("share-50", "var(--tm-share-50)", id="share"),
        param("opacity-16", "var(--tm-opacity-16)", id="opacity"),
        param("scale-125", "var(--tm-scale-125)", id="scale"),
        param("tracking-0\\.05", "var(--tm-tracking-0\\.05)", id="tracking"),
        param("font-weight-500", "var(--tm-weight-500)", id="weight"),
        param("spacing-em-0\\.1", "var(--tm-em-0\\.1)", id="em-spacing"),
        param("text-underline-offset-2", "var(--tm-space-2)", id="underline-offset")
    ]
)
def test_the_theme_maps_each_namespace_onto_its_declared_value(
    key   : str,
    read  : str,
    theme : str
):
    """
    Asserts each of Tailwind's theme variables reads the custom property
    holding its value, apart from a container width and a breakpoint, which
    a query reads as written, a count of pixels a widget hands, which the
    theme reads as that many of the one-pixel step, and a grid's columns
    and a shadow reading a value a widget hands, which the theme writes as
    their value.
    """
    assert f"  --{key}: {read};\n" in theme


def test_an_entry_takes_its_pennant_staff_panel_and_gap_ahead_of_its_words():
    """
    Asserts an entry's pennant in the list of sources takes a panel of two
    figures between its pads and its swallowtail, and the room ahead of the
    entry's words its staff, that panel, and the gap after it take.
    """
    assert (PENNANT.panel, PENNANT.room) == (25, 30)


def test_every_measure_of_the_pennant_is_a_whole_number_of_pixels():
    """
    Asserts every measure of the pennant, beside the panel and the room
    an entry's pennant in the list of sources takes, is a whole number of
    pixels, so each lands on a whole device pixel at a pixel ratio of 1 and
    of 2 once the pennant's corner does.
    """
    lengths = PENNANT.lengths.items()

    assert [name for name, length in lengths if not float(length).is_integer()] == []


def test_reduced_motion_takes_every_duration_to_a_millisecond_and_keeps_every_pause():
    """
    Asserts a reader who prefers reduced motion takes each duration as one
    millisecond, so a transition lands at once, while every pause holds.
    """
    _, reduced = SHIPPED.stylesheet.split("@media (prefers-reduced-motion: reduce)")

    assert findall(r"--tm-([\w-]+): 1ms;", reduced) == [
        f"time-{name}" for name in Durations.model_fields
    ]


def test_the_dump_carries_every_property_and_leaves_the_palette_out():
    """
    Asserts the manifest the site imports carries each property a committed
    drawing declares, and leaves the palette to the file written for it.
    """
    dumped = SHIPPED.model_dump()

    assert dumped["properties"] == SHIPPED.properties
    assert "palette" not in dumped


def test_the_faces_run_from_the_titles_down_to_the_numerals():
    """
    Asserts the faces run in `order` from the title face down to the
    numerals, naming every kind of face once, and the dump carries that
    order beside the page Fontsource keeps for each face.
    """
    faces  = Faces()
    dumped = faces.model_dump(mode="json")

    assert [face.family for face in faces.ordered] == [
        "Young Serif", "Literata", "JetBrains Mono"
    ]
    assert sorted(faces.order) == sorted(Faces.model_fields)
    assert dumped["order"] == faces.order
    assert dumped["text"]["listing"] == "https://fontsource.org/fonts/literata"


def test_the_manifest_writes_the_query_held_beneath_each_breakpoint():
    """
    Asserts `below` writes the width query a widget's script reads, under
    each breakpoint's width in rems, and no breakpoint goes without one.
    """
    assert SHIPPED.model_dump()["below"] == SHIPPED.below
    assert SHIPPED.below["40"] == "(width < 40rem)"
    assert SHIPPED.below["60"] == "(width < 60rem)"
    assert len(SHIPPED.below) == len(SHIPPED.breakpoints)


def test_the_root_takes_each_name_from_one_family():
    """
    Asserts no two of the root's families write one name, whose custom
    property would read only the later family's value.
    """
    names = Counter(name for family in SHIPPED.families for name in family)
    assert {name for name, count in names.items() if count > 1} == set()


@mark.parametrize(
    "kind, css",
    [
        param("text", "Literata Variable", id="variable"),
        param("title", "Young Serif", id="static")
    ]
)
def test_each_face_takes_the_family_its_package_serves(css: str, kind: str):
    """
    Asserts a face its package serves as a variable font takes the family
    Fontsource names with `Variable` after it, and a static face its own.
    """
    assert getattr(Faces(), kind).css == css


@mark.parametrize("kind", Faces().order)
def test_each_face_names_the_file_carrying_its_family(kind: str):
    """
    Asserts the file each face names under `fonts/` carries that face's own
    family in its name table, so the site's preview cards and the title set
    the face they name.
    """
    face = getattr(Faces(), kind)

    assert TTFont(face.file)["name"].getBestFamilyName() == face.family


def test_the_stylesheet_declares_every_value_on_the_root():
    """
    Asserts the stylesheet declares each custom property `properties` holds
    on the root, a point in a step's name escaped.
    """
    root, _ = SHIPPED.stylesheet.split("\n@media")

    assert findall(r"--tm-([\w\\.-]+):", root) == [
        name.replace(".", "\\.") for name in SHIPPED.properties
    ]


def test_the_theme_clears_every_default_before_it_maps_a_value(theme: str):
    """
    Asserts the theme opens on clearing every default Tailwind ships inline,
    so a declared value is the only utility Tailwind builds.
    """
    assert theme.startswith("@theme inline {\n  --*: initial;\n")


def test_the_theme_reads_only_values_the_stylesheet_declares(theme: str):
    """
    Asserts every custom property the theme reads is one the stylesheet
    declares, one a widget hands the parts it draws, the count of columns
    or rows a widget hands its grid, the share of a row a widget's rows have
    still to slide, or the display face the faces' sheet sets, so no utility
    reads a value nothing sets.
    """
    set_elsewhere = [
        *Values.handed.values(),
        *Values.counted.values(),
        "--tm-count", "--tm-slid",
        *(face.property for _, face in SHIPPED.faces)
    ]
    assert set(findall(r"var\(--tm-([\w\\.-]+)\)", theme)) - {
        name.replace(".", "\\.") for name in SHIPPED.properties
    } - {name.removeprefix("--tm-") for name in set_elsewhere} == set()


@mark.parametrize("figure", "0123456789")
def test_each_figure_advances_as_far_as_the_zero(figure: str):
    """
    Asserts the numerals face sets its figures tabular, each advancing as
    far as the zero whose advance `Face.figure` measures.
    """
    assert PENNANT.face.advance(figure) == PENNANT.face.figure


@mark.parametrize("ratio", [1, 2])
@mark.parametrize("figure", "0123456789")
def test_each_figure_sits_in_the_middle_of_its_panel(figure: str, ratio: int):
    """
    Asserts the ink of each figure stands within half a device pixel of the
    middle of its panel's field both ways, the swallowtail left out, at a
    pixel ratio of 1 and of 2, where the cap line set the inset below the
    panel's top puts that middle half the cap height above the baseline.
    """
    outlines = PENNANT.face.outlines
    glyph    = outlines["glyf"][outlines.getBestCmap()[ord(figure)]]
    scale    = PENNANT.size / outlines["head"].unitsPerEm
    across   = ((glyph.xMin + glyph.xMax) * scale - PENNANT.advance) / 2
    down     = (PENNANT.cap - (glyph.yMin + glyph.yMax) * scale) / 2

    assert max(abs(across), abs(down)) * ratio <= 0.5


@mark.parametrize(
    "update, match",
    [
        param(
            {"hoist": 16},
            r"a 16 px cloth outgrows a 16 px staff",
            id = "cloth-past-baseline"
        ),
        param(
            {"hoist": 5},
            r"a 5 px cloth stands no taller than the 5\.84 px cap of its figures",
            id = "cloth-short-of-baseline"
        )
    ]
)
def test_a_pennant_landing_off_its_baseline_is_refused(
    update : dict[str, int],
    match  : str
):
    """
    Asserts a pennant whose cloth in a sentence would hang to the words'
    baseline, or whose cloth in the list of sources would stand no taller
    than its figures' cap height, leaving its foot short of the entry's
    baseline, is refused.
    """
    with raises(ValidationError, match=match):
        Pennant(**update)
