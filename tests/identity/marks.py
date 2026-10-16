"""
Pins how each mark is drawn above the water, meaning the shimmer the light
breaks into, the halo risen round it, the monogram lit on each tile, the
name set on its strip, and the drawing the section cards set, each from one
declaration of the horizon, the risen mark, and the reflection.
"""

from functools import reduce
from operator  import or_
from pathlib   import PurePath
from pytest    import approx, fixture, mark, param, raises
from re        import findall
from xml.etree.ElementTree import Element, fromstring

from tidemark.identity.marks   import Halo, Marks, Monogram, SVG, Shimmer, Wordmark
from tidemark.identity.schemas import Palette
from tidemark.identity.shapes  import Shape


@fixture(scope="module")
def marks() -> Marks:
    """
    Builds what every mark is drawn from once for every case below.
    """
    return Marks()


@fixture(scope="module")
def files(marks: Marks) -> dict[str, Element]:
    """
    Draws each mark the palette files once, read back as the element tree
    its file holds, under the mark's path.
    """
    return {path: fromstring(marks.file(path)) for path in marks.palette.emblems}


def classes(drawn: Element) -> list[str]:
    """
    Lists the class of each path a drawing paints, in the order it paints
    them.
    """
    return [path.get("class", "") for path in drawn.iter(f"{{{SVG}}}path")]


def laid(shimmer: Shimmer) -> dict[float, str]:
    """
    Writes each streak `shimmer` lays beneath a monogram 68 high as path
    data, under its opacity.
    """
    return {
        step: shape.d
        for step, shape in shimmer.streaks(horizon=0, middle=0, tall=68).items()
    }


def test_a_brighter_shimmer_sets_each_streak_more_opaque():
    """
    Asserts a shimmer set brighter keeps every streak where it lies and
    raises each one's opacity by its brightness, to whole at most.
    """
    dim    = laid(Shimmer(bright=1))
    bright = laid(Shimmer())

    assert list(bright.values()) == list(dim.values())
    assert list(bright) == [min(1.0, step * Shimmer().bright) for step in dim]


@mark.parametrize(
    "shimmer",
    [
        param(Marks().card, id="card"),
        param(Marks().strip.shimmer, id="title"),
        *(
            param(tile.shimmer, id=PurePath(path).stem)
            for path, tile in Marks().tiles.items()
        )
    ]
)
def test_the_shimmer_lies_beneath_the_horizon_brightest_first(shimmer: Shimmer):
    """
    Asserts every streak lies beneath the horizon and no deeper than the
    shimmer runs past its last row, each opacity at most whole and the
    brightest first.
    """
    streaks = shimmer.streaks(horizon=50, middle=100, tall=68)

    assert min(shape.bounds[1] for shape in streaks.values()) > 50
    assert max(shape.bounds[3] for shape in streaks.values()) < (
        50 + shimmer.deep * 68 + 4 * shimmer.coarse
    )
    assert list(streaks) == sorted(streaks, reverse=True)
    assert max(streaks) <= 1


@mark.parametrize("path", list(Palette.shipped().emblems))
def test_each_mark_colors_only_the_classes_its_drawing_paints(
    files : dict[str, Element],
    path  : str
):
    """
    Asserts each mark's sheet colors every class its drawing paints but the
    night's, which takes its gradients, and no class it leaves unpainted.
    """
    drawn = files[path]

    assert set(findall(r"\.(\w)\{", drawn.find(f"{{{SVG}}}style").text)) == {
        element.get("class") for element in drawn.iter() if element.get("class")
    } - {"n"}


@mark.parametrize("path", list(Marks().tiles))
def test_each_tile_runs_its_horizon_from_edge_to_edge(marks: Marks, path: str):
    """
    Asserts each tile's horizon crosses it from edge to edge, running as far
    above its line as below it, by the share of the monogram's height the
    water declares.
    """
    tile = marks.tiles[path]
    lit  = tile.lit(marks.monogram, marks.water)
    half = marks.water.flat * tile.mark / marks.monogram.ratio

    assert lit.line.bounds == approx(
        (0, lit.horizon - half, tile.across, lit.horizon + half)
    )


def test_a_path_naming_neither_the_title_nor_a_tile_raises(marks: Marks):
    """
    Asserts the marks draw nothing under a path they hold no drawing for,
    rather than setting the title there.
    """
    with raises(KeyError):
        marks.file("docs/assets/other.svg")


def test_a_shimmer_brightened_past_whole_keeps_every_streak():
    """
    Asserts streaks whose opacities brighten past whole join under one
    opacity, covering as much water as the same streaks left unbrightened.
    """
    dim    = Shimmer(bright=1).streaks(horizon=0, middle=0, tall=68)
    bright = Shimmer(bright=5).streaks(horizon=0, middle=0, tall=68)

    assert max(bright) == 1
    assert len(bright) < len(dim)
    assert abs(reduce(or_, bright.values()).path.area) == approx(
        abs(reduce(or_, dim.values()).path.area)
    )


def test_the_halo_rises_round_the_light_and_stops_at_the_horizon():
    """
    Asserts the halo's ring stands round a middle a share of the monogram's
    height above the horizon, its radius a share of the monogram's width,
    and is cut off at the horizon.
    """
    halo  = Halo()
    edges = halo.ring(
        horizon = 200,
        middle  = 100,
        tall    = 40,
        wide    = 100
    ).bounds

    assert edges[3] == approx(200)
    assert (edges[0] + edges[2]) / 2 == approx(100)
    assert edges[1] == approx(
        200 - halo.rise * 40 - halo.radius * 100 - halo.weight * 40 / 2,
        abs = 0.1
    )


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


@mark.parametrize(
    "path, window",
    [
        param("docs/assets/logo.svg", "0 0 120 64", id="logo"),
        param("docs/assets/touch.svg", "0 0 180 180", id="touch"),
        param("docs/public/favicon.svg", "0 0 32 32", id="favicon")
    ]
)
def test_each_tile_draws_its_window_and_lights_the_monogram_last(
    files  : dict[str, Element],
    path   : str,
    window : str
):
    """
    Asserts each tile draws its own box, names its gradients and its blur
    after its file, and paints the monogram over everything else.
    """
    drawn = files[path]

    assert drawn.get("viewBox") == window
    assert {element.get("id") for element in drawn.iter() if element.get("id")} == {
        f"{PurePath(path).stem}-{name}" for name in (
            "blur", "clip", "glow", "sky", "water"
        )
    }
    assert classes(drawn)[-1] == "m"


@mark.parametrize(
    "path, halo",
    [
        param("docs/assets/logo.svg", True, id="logo"),
        param("docs/assets/title.svg", True, id="title"),
        param("docs/assets/touch.svg", True, id="touch"),
        param("docs/public/favicon.svg", False, id="favicon")
    ]
)
def test_the_halo_rises_on_every_mark_but_the_smallest(
    files : dict[str, Element],
    halo  : bool,
    path  : str
):
    """
    Asserts the halo rises round the light on every mark but the favicon,
    which leaves it out to hold at 16 pixels.
    """
    assert ("o" in classes(files[path])) is halo


def test_the_risen_drawing_stands_its_zero_on_the_horizon_at_the_monogram_middle(
    marks: Marks
):
    """
    Asserts the drawing the section cards set opens at the monogram's top,
    reaches as far either side of its zero, and draws its horizon through
    that zero beneath the shimmer and the monogram.
    """
    drawn              = fromstring(marks.risen)
    left, top, wide, _ = map(float, drawn.get("viewBox").split())
    horizon, *_, mark  = drawn.iter(f"{{{SVG}}}path")

    assert left == approx(-wide / 2, abs=0.1)
    assert top == approx(-(1 - marks.water.sunk) * Wordmark.set().mark.tall, abs=0.1)
    assert Shape.read(horizon.get("d")).bounds[1::2] == approx((-1.9, 1.9), abs=0.1)
    assert classes(drawn)[0] == "h"
    assert set(classes(drawn)[1:-1]) == {"r"}
    assert mark.get("class") == "m"


@mark.parametrize("path", list(Palette.shipped().emblems))
def test_each_mark_carries_exactly_the_hexes_its_fills_name(marks: Marks, path: str):
    """
    Asserts each mark's file carries the hex of every color its emblem's
    fills name and no other.
    """
    assert set(
        findall(r"#[0-9a-f]{6}", marks.file(path))
    ) == marks.palette.carried[path]


def test_the_shimmer_falls_where_its_seed_lays_it_and_elsewhere_for_another():
    """
    Asserts the streaks lie the same way every time they are drawn from one
    seed, and another way from another.
    """
    first = laid(Shimmer())

    assert first == laid(Shimmer())
    assert first != laid(Shimmer(seed=24))


def test_the_title_lights_the_name_on_its_strip(files: dict[str, Element]):
    """
    Asserts the title paints its monogram's two halves round the seven
    letters, each letter moved by one translation, the halves drawn where
    they stand.
    """
    drawn   = files["docs/assets/title.svg"]
    painted = [
        path for path in drawn.iter(f"{{{SVG}}}path") if path.get("class") in {"m", "w"}
    ]

    assert [path.get("class") for path in painted] == ["m", *["w"] * 7, "m"]
    assert [path.get("transform") is None for path in painted] == [
        True,
        *[False] * 7,
        True
    ]
