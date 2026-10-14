"""
Pins what `Title.measured` reads off `docs/assets/title.svg`, meaning each
length the identity page states, which part of the title each outline draws,
and how one path element becomes an outline where the file has moved it.
"""

from matplotlib.path       import Path
from pydantic              import ValidationError
from pytest                import fixture, mark, param, raises
from xml.etree.ElementTree import Element

from tidemark.identity.title import Extent, Glyph, Reading, Title


@fixture(scope="module")
def title() -> Title:
    """
    Measures the title the repository ships once for every case below.
    """
    return Title.measured()


@mark.parametrize(
    "key, value",
    [
        param("height", "106.2", id="height"),
        param("span", "146.4", id="span"),
        param("e", "21.8", id="e"),
        param("a", "20.5", id="a"),
        param("wedge", "42.0", id="wedge"),
        param("shift", "18.8", id="shift"),
        param("face", "165.2", id="face"),
        param("margin", "24.0", id="margin"),
        param("file", "1023 × 211", id="file")
    ]
)
def test_each_length_the_page_states_is_read_off_the_file(
    key   : str,
    title : Title,
    value : str
):
    """
    Asserts each length the identity page lists comes out of the file at the
    value the page states.
    """
    assert {reading.key: reading.value for reading in title.readings}[key] == value


def test_a_glyph_holds_the_very_path_it_is_given():
    """
    Asserts that a glyph keeps the matplotlib `Path` it is given as that
    same object, through a dump of its fields as well, and refuses another
    once built.
    """
    outline = Path([[0, 0], [1, 1]])
    glyph   = Glyph(mark=True, moved=2.0, outline=outline)

    assert (glyph.outline is outline, glyph.model_dump()["outline"] is outline) == (
        True, True
    )
    with raises(ValidationError, match="frozen"):
        glyph.outline = Path([[0, 0], [2, 2]])


def test_a_length_is_written_to_a_thousandth_of_a_unit():
    """
    Pins that a reading keeps each length whole while writing it, and the
    length its ends measure, to a thousandth of a unit, since the extents
    matplotlib reads off a curve differ past that from one processor to
    another.
    """
    reading = Reading(
        ends     = (0.0, 1.23456),
        key      = "span",
        label    = "Stem span",
        outlines = [0],
        says     = "The monogram's stems stand across these columns.",
        value    = "1.2"
    )
    written = reading.model_dump()

    assert reading.ends[1] == 1.23456
    assert (written["ends"], written["length"]) == ((0.0, 1.235), 1.235)


def test_a_move_holding_further_pairs_draws_lines_to_them():
    """
    Asserts the pairs after a move's first are read as lines, as SVG reads
    them, which is how the shipped file writes its letters.
    """
    glyph = Glyph.read(Element("path", {"d": "M0 0 4 0 4 3Z"}))

    assert glyph.outline.codes.tolist() == [
        Path.MOVETO, Path.LINETO, Path.LINETO, Path.CLOSEPOLY
    ]


def test_a_path_reads_each_command_into_its_moved_outline():
    """
    Asserts `H` and `V` each hold one coordinate, `Q` holds a control point
    and an end point, and `Z` closes on the path's start, every vertex moved
    by the translation the element carries.
    """
    element = Element(
        "path",
        {"class": "m", "d": "M0 0H10V5Q5 8 0 5Z", "transform": "translate(2 3)"}
    )
    glyph = Glyph.read(element)

    assert glyph.mark is True
    assert glyph.moved == 2.0
    assert glyph.outline.vertices.tolist() == [
        [2, 3],
        [12, 3],
        [12, 8],
        [7, 11],
        [2, 8],
        [2, 3]
    ]
    assert glyph.outline.codes.tolist() == [
        Path.MOVETO, Path.LINETO, Path.LINETO, Path.CURVE3, Path.CURVE3, Path.CLOSEPOLY
    ]


@mark.parametrize(
    "attributes, message",
    [
        param({"d": "m0 0l4 0z"}, "path command m", id="relative-command"),
        param({"d": "M0 0S1 1 2 2"}, "path command S", id="smooth-curve"),
        param(
            {"d": "M0 0L4 0Z", "transform": "translate(23,184)"},
            "not one translation",
            id = "comma-translation"
        ),
        param(
            {"d": "M0 0L4 0Z", "transform": "translate(23 184) scale(2)"},
            "not one translation",
            id = "scaled-translation"
        )
    ]
)
def test_a_path_this_does_not_read_is_refused(attributes: dict[str, str], message: str):
    """
    Asserts a path written with a command or a transform the reading does
    not follow raises rather than reading as some other outline.
    """
    with raises(ValueError, match=message):
        Glyph.read(Element("path", attributes))


def test_a_path_without_a_translation_stays_where_it_is_drawn():
    """
    Asserts a letter's path carrying no transform is read in place and not
    taken for the monogram.
    """
    glyph = Glyph.read(Element("path", {"d": "M1 1L4 1L4 5Z"}))

    assert glyph.mark is False
    assert glyph.moved == 0.0
    assert Extent.around([glyph.outline]) == Extent(
        x0 = 1,
        x1 = 4,
        y0 = 1,
        y1 = 5
    )
    assert Extent.around([glyph.outline]).height == 4


def test_each_length_but_the_file_states_the_distance_between_its_ends(title: Title):
    """
    Asserts every length but the file's reads as the distance between the
    two places it runs between, so a guide drawn between those places reads
    the value beside it.
    """
    measured = [reading for reading in title.readings if reading.key != "file"]

    assert [reading.value for reading in measured] == [
        f"{reading.length:.1f}" for reading in measured
    ]


def test_each_outline_is_assigned_the_part_of_the_title_it_draws(title: Title):
    """
    Asserts the monogram's two halves open and close the file, with the four
    letters before it and the three after it between them.
    """
    assert title.parts == ["monogram", *["before"] * 4, *["after"] * 3, "monogram"]


def test_the_letters_nearest_the_monogram_are_the_e_and_the_a(title: Title):
    """
    Asserts the last letter before the monogram and the first after it stand
    at places 4 and 5 among the file's outlines, counting from 0, which is
    where the file draws the e and the a.
    """
    assert title.nearest == (4, 5)


@mark.parametrize(
    "key, outlines",
    [
        param("height", [0, 8], id="height"),
        param("e", [0, 4, 8], id="e"),
        param("a", [0, 5, 8], id="a"),
        param("shift", [5, 6, 7], id="shift"),
        param("margin", list(range(9)), id="margin")
    ]
)
def test_each_length_is_read_off_the_outlines_it_measures(
    key      : str,
    outlines : list[int],
    title    : Title
):
    """
    Asserts a length is read off the monogram, a letter beside it, the
    letters after it, or the whole word, as what it measures reaches.
    """
    read = {reading.key: reading.outlines for reading in title.readings}

    assert read[key] == outlines


@mark.parametrize(
    "outline",
    [param([[0, 0], [1, 1]], id="a list"), param("M0 0 1 1", id="text")]
)
def test_a_glyph_refuses_an_outline_that_is_not_a_matplotlib_path(outline: object):
    """
    Asserts that a glyph refuses an outline of any type but matplotlib's
    `Path`, whatever shape the value has.
    """
    with raises(ValidationError, match="outline"):
        Glyph(mark=False, moved=0.0, outline=outline)


def test_the_readings_run_from_the_monogram_out_to_the_file(title: Title):
    """
    Asserts the readings keep the order a reader meets them in, which the
    page's list and the site's drawing both follow.
    """
    assert [reading.key for reading in title.readings] == [
        "height", "span", "e", "a", "wedge",
        "shift", "face", "margin", "file"
    ]
