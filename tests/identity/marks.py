"""
Pins how each mark is drawn above the water, meaning the rows the light
breaks into, the horizon beneath the monogram, the monogram centered on each
tile, the name laid out on the masthead, and the drawing the section cards
set, each from the one declaration of the water.
"""

from functools import reduce
from itertools import pairwise
from operator  import or_
from pathlib   import PurePath
from pytest    import approx, fixture, mark, param, raises
from re        import findall
from xml.etree.ElementTree import Element, fromstring

from tidemark.identity.marks   import Cut, Marks, Monogram, Ripples, Row, SVG, Wordmark
from tidemark.identity.schemas import Palette
from tidemark.identity.shapes  import Shape
from tidemark.identity.title   import Extent, Glyph


@fixture(scope="module")
def marks() -> Marks:
    """
    Builds what every mark is drawn from once for every case below.
    """
    return Marks()


@fixture(scope="module")
def bar() -> Shape:
    """
    Builds a band 150 wide and 50 tall from the top left, standing in for a
    monogram the water is laid beneath.
    """
    return Shape.band(
        bottom = 50,
        left   = 0,
        right  = 150,
        top    = 0
    )


@fixture(scope="module")
def files(marks: Marks) -> dict[str, Element]:
    """
    Draws each mark the palette files once, read back as the element tree
    its file holds, under the mark's path.
    """
    return {path: fromstring(marks.file(path)) for path in marks.palette.emblems}


def classes(drawn: Element) -> list[str]:
    """
    Lists the class of each element a drawing paints, in the order it paints
    them.
    """
    return [named for element in drawn.iter() if (named := element.get("class"))]


def outlines(drawn: Element, *names: str) -> list[Shape]:
    """
    Reads each path a drawing paints in one of `names` as its outline, moved
    by the translation the path carries.
    """
    return [
        Glyph.read(path).outline
        for path in drawn.iter(f"{{{SVG}}}path")
        if path.get("class") in names
    ]


def test_a_path_naming_neither_the_title_nor_a_tile_raises(marks: Marks):
    """
    Asserts the marks draw nothing under a path they hold no drawing for,
    rather than setting the title there.
    """
    with raises(KeyError):
        marks.file("docs/assets/other.svg")


CUTS = [
    param(Marks().card, id="card"),
    param(Marks().masthead.cut, id="title"),
    *(
        param(tile.cut, id=PurePath(path).stem)
        for path, tile in Marks().tiles.items()
        if tile.cut
    )
]


@mark.parametrize("cut", CUTS)
def test_each_row_stands_its_gap_below_the_line_above_it(cut: Cut):
    """
    Asserts each row a mark keeps is drawn at least as thick as the mark
    draws its lines, and stands at least its gap below the horizon's line or
    the row above it, each row fainter than the one above.
    """
    rows = Ripples().rows(
        below   = 52,
        cut     = cut,
        horizon = 50,
        tall    = 68
    )
    lines = [52, *(row.top + row.thick for row in rows)]

    assert len(rows) == (cut.rows or Ripples().count)
    assert round(min(row.top - line for row, line in zip(rows, lines)), 9) >= cut.gap
    assert min(row.thick for row in rows) >= cut.least
    assert all(lower.opacity < upper.opacity for upper, lower in pairwise(rows))


@mark.parametrize("cut", CUTS)
def test_the_streaks_lie_beneath_the_horizon_brightest_first(bar: Shape, cut: Cut):
    """
    Asserts every streak lies beneath the horizon's line, each opacity no
    more than whole and no fainter than a tenth, the brightest first.
    """
    streaks = Ripples().laid(
        below   = 52,
        cut     = cut,
        horizon = 50,
        mark    = bar
    )

    assert min(shape.bounds[1] for shape in streaks.values()) > 52
    assert list(streaks) == sorted(streaks, reverse=True)
    assert 0.1 <= min(streaks) <= max(streaks) <= 1


@mark.parametrize(
    "row",
    [
        param(row, id=f"row-{row.index}")
        for row in Ripples().rows(
            below   = 52,
            cut     = Cut(),
            horizon = 50,
            tall    = 68
        )
    ]
)
def test_each_row_breaks_into_streaks_running_apart_across_its_reach(row: Row):
    """
    Asserts each row breaks into one to five streaks running left to right
    without overlapping, none reaching past the row's reach by more than the
    jitter its pieces are shifted by.
    """
    spans = Ripples().spans(100, row)
    ends  = [end for start, across in spans for end in (start, start + across)]

    assert 1 <= len(spans) <= 5
    assert ends == sorted(ends)
    assert max(map(abs, ends)) <= 107.5


def test_a_row_lies_alike_beneath_a_monogram_of_any_size(bar: Shape):
    """
    Asserts the streaks each row breaks into stand at the same share of the
    monogram's width and height whatever size the monogram is set at.
    """
    laid = [
        Ripples().laid(
            below   = shape.bounds[3],
            cut     = Cut(),
            horizon = shape.bounds[3],
            mark    = shape
        )
        for shape in (bar, bar.moved(3, 0, 0))
    ]

    assert list(laid[0]) == list(laid[1])
    assert [side for shape in laid[1].values() for side in shape.bounds] == approx(
        [3 * side for shape in laid[0].values() for side in shape.bounds]
    )


def test_the_first_row_lies_as_one_streak_across_the_middle_of_its_reach():
    """
    Asserts the row nearest the horizon lies as one streak running across
    the middle four fifths of its reach.
    """
    first, *_ = Ripples().rows(
        below   = 52,
        cut     = Cut(),
        horizon = 50,
        tall    = 68
    )

    assert Ripples().spans(100, first) == [(-80, 160)]


def test_the_monogram_is_set_by_its_width_on_its_foot():
    """
    Asserts the monogram stands about two and a fifth times as wide as it
    is tall, and is set to the width asked with its left edge and its foot
    where they are asked for.
    """
    monogram = Monogram.shipped()

    assert monogram.ratio == approx(2.2, abs=0.01)
    assert monogram.placed(foot=80, left=10, wide=110).bounds == approx(
        (10, 80 - 110 / monogram.ratio, 120, 80),
        abs = 0.01
    )


def test_the_name_sets_the_monogram_as_its_m_with_the_letters_after_it_moved_left():
    """
    Asserts the name sets seven letters beside the monogram, the four before
    it in place and the three after it moved left by one shift, and cuts the
    monogram into two halves that overlap at its middle.
    """
    word  = Wordmark.set()
    moves = [moved for _, moved in word.letters]

    assert len(word.letters) == 7
    assert moves[:4] == [0.0] * 4
    assert len(set(moves[4:])) == 1
    assert moves[4] < 0
    assert word.before.bounds[2] > word.after.bounds[0]
    assert word.mark.bounds == approx(
        (
            word.before.bounds[0],
            word.before.bounds[1],
            word.after.bounds[2],
            word.after.bounds[3]
        )
    )


@mark.parametrize("path", list(Marks().tiles))
def test_each_tile_centers_the_monogram_ink_across_and_down(
    files : dict[str, Element],
    marks : Marks,
    path  : str
):
    """
    Asserts each tile stands the monogram's own ink, without the water
    beneath it, in the middle of the file across and down.
    """
    tile = marks.tiles[path]
    left, top, right, bottom = outlines(files[path], "m")[0].bounds

    assert ((left + right) / 2, (top + bottom) / 2) == approx(
        (tile.across / 2, tile.down / 2),
        abs = 0.06
    )


@mark.parametrize(
    "path, wide, kept, horizon",
    [
        param("docs/assets/logo.svg", 100, 4, (2, 142), id="logo"),
        param("docs/assets/touch.svg", 112, 4, (0, 180), id="touch"),
        param("docs/public/favicon.svg", 30, 0, None, id="favicon")
    ]
)
def test_each_tile_sets_the_monogram_at_its_width_above_the_rows_it_keeps(
    files   : dict[str, Element],
    horizon : tuple[float, float] | None,
    kept    : int,
    path    : str,
    wide    : float
):
    """
    Asserts each tile sets the monogram at the width it is drawn at, above
    the rows of streaks it keeps and the horizon it draws, the favicon
    keeping neither.
    """
    drawn = files[path]

    assert outlines(drawn, "m")[0].wide == approx(wide, abs=0.1)
    assert len(tops(drawn)) == kept
    assert [line.bounds[::2] for line in outlines(drawn, "h")] == (
        [approx(horizon, abs=0.1)] if horizon else []
    )


@mark.parametrize("path", list(Palette.shipped().emblems))
def test_each_mark_holds_everything_it_draws_whole(
    files : dict[str, Element],
    path  : str
):
    """
    Asserts every outline a mark draws, the water's included, stands inside
    the file's own box, so no streak is cut off at an edge.
    """
    drawn          = files[path]
    box            = Extent.around(outlines(drawn, "h", "m", "r", "w"))
    *_, wide, tall = map(float, drawn.get("viewBox").split())

    assert min(box.x0, box.y0) >= 0
    assert box.x1 <= wide
    assert box.y1 <= tall


@mark.parametrize(
    "path, painted",
    [
        param("docs/assets/logo.svg", {"h", "m", "r"}, id="logo"),
        param("docs/assets/title.svg", {"h", "m", "r", "w"}, id="title"),
        param("docs/assets/touch.svg", {"h", "k", "m", "r"}, id="touch"),
        param("docs/public/favicon.svg", {"m"}, id="favicon")
    ]
)
def test_every_mark_but_the_favicon_carries_the_water(
    files   : dict[str, Element],
    painted : set[str],
    path    : str
):
    """
    Asserts every mark draws its horizon and its streaks beneath the
    monogram, the touch icon on a square of its own, and the favicon the
    monogram alone, last of all wherever it is drawn with anything else.
    """
    drawn = files[path]

    assert set(classes(drawn)) == painted
    assert classes(drawn)[-1] == "m"


@mark.parametrize("path", list(Palette.shipped().emblems))
def test_each_mark_colors_only_the_classes_its_drawing_paints(
    files : dict[str, Element],
    path  : str
):
    """
    Asserts each mark's sheet colors every class its drawing paints and no
    class it leaves unpainted.
    """
    drawn = files[path]

    assert set(findall(r"\.(\w)\{", drawn.find(f"{{{SVG}}}style").text)) == set(
        classes(drawn)
    )


@mark.parametrize("path", list(Palette.shipped().emblems))
def test_each_mark_carries_exactly_the_hexes_its_fills_name(marks: Marks, path: str):
    """
    Asserts each mark's file carries the hex of every color its emblem's
    fills name under either scheme and no other.
    """
    assert set(
        findall(r"#[0-9a-f]{6}", marks.file(path))
    ) == marks.palette.carried[path]


@mark.parametrize(
    "edge",
    [param((0, 180), id="edge-to-edge"), param(None, id="past-the-monogram")]
)
def test_the_horizon_runs_from_edge_to_edge_or_past_the_monogram(
    edge  : tuple[float, float] | None,
    marks : Marks
):
    """
    Asserts the horizon stands where the monogram's foot dips below it,
    drawn as thick as the cut draws its lines at least, running flat from
    edge to edge where a mark asks or past either side of the monogram by
    the share of its width the water declares.
    """
    mark  = Monogram.shipped().placed(foot=100, left=40, wide=100)
    water = marks.water
    line  = water.lit(cut=Cut(least=4), edge=edge, mark=mark).line.bounds
    y     = 100 - water.sunk * mark.tall
    span  = edge or (40 - water.reach * 100, 140 + water.reach * 100)

    assert line == approx((span[0], y - 2, span[1], y + 2), abs=0.01)


def test_the_risen_drawing_stands_its_zero_on_the_horizon_at_the_monogram_middle(
    marks: Marks
):
    """
    Asserts the drawing the section cards set opens at the monogram's top,
    reaches as far either side of its zero, and draws its horizon through
    that zero beneath every row of streaks and the monogram.
    """
    drawn              = fromstring(marks.risen)
    left, top, wide, _ = map(float, drawn.get("viewBox").split())
    horizon, *_, mark  = drawn.iter(f"{{{SVG}}}path")
    tall               = Wordmark.set().mark.tall

    assert left == approx(-wide / 2, abs=0.1)
    assert top == approx(-(1 - marks.water.sunk) * tall, abs=0.1)
    assert Shape.read(horizon.get("d")).bounds[1::2] == approx(
        (-marks.water.weight * tall / 2, marks.water.weight * tall / 2),
        abs = 0.1
    )
    assert classes(drawn)[0] == "h"
    assert set(classes(drawn)[1:-1]) == {"r"}
    assert mark.get("class") == "m"
    assert len(tops(drawn)) == marks.water.ripples.count


def test_the_rows_reach_wider_as_they_fall(bar: Shape):
    """
    Asserts the streaks of the rows beneath the second reach further either
    side of the monogram's middle than the second row's own reach.
    """
    left, _, right, _ = reduce(
        or_,
        Ripples().laid(
            below   = 52,
            cut     = Cut(),
            horizon = 50,
            mark    = bar
        ).values()
    ).bounds

    assert min(bar.middle - left, right - bar.middle) > (
        Ripples().reach + Ripples().spread
    ) * bar.wide


def test_the_streaks_fall_where_their_seed_lays_them_and_elsewhere_for_another(
    bar: Shape
):
    """
    Asserts the streaks lie the same way every time they are drawn from one
    seed, and another way from another.
    """
    laid = lambda ripples: {
        step: shape.d
        for step, shape in ripples.laid(
            below   = 51,
            cut     = Cut(),
            horizon = 50,
            mark    = bar
        ).items()
    }

    assert laid(Ripples()) == laid(Ripples())
    assert laid(Ripples()) != laid(Ripples(seed=24))


def test_the_title_sets_the_name_round_its_monogram(files: dict[str, Element]):
    """
    Asserts the title paints its monogram's two halves round the seven
    letters, each letter moved by one translation, the halves drawn where
    they stand.
    """
    drawn   = files[Marks.title]
    painted = [
        path for path in drawn.iter(f"{{{SVG}}}path") if path.get("class") in {"m", "w"}
    ]

    assert [path.get("class") for path in painted] == ["m", *["w"] * 7, "m"]
    assert [path.get("transform") is None for path in painted] == [
        True,
        *[False] * 7,
        True
    ]


def test_the_title_stands_the_name_its_margin_inside_the_file(
    files : dict[str, Element],
    marks : Marks
):
    """
    Asserts the name's ink stands the masthead's margin inside the title's
    top, left, and right edges, and the water's foot as far inside its
    bottom edge.
    """
    drawn          = files[Marks.title]
    name           = Extent.around(outlines(drawn, "m", "w"))
    *_, wide, tall = map(float, drawn.get("viewBox").split())
    margin         = marks.masthead.margin

    assert (
        name.x0, name.y0, name.x1,
        Extent.around(outlines(drawn, "h", "r")).y1
    ) == approx((margin, margin, wide - margin, tall - margin), abs=0.06)


def tops(drawn: Element) -> set[float]:
    """
    Gathers the top of each row of streaks a drawing paints, to a tenth.
    """
    return {
        round(contour.bounds[1], 1)
        for streak in outlines(drawn, "r")
        for contour in streak.path.contours
    }
