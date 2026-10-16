"""
Pins what a `Shape` draws, how two shapes combine, and how one writes itself
as path data, meaning the outlines every mark is cut from and the rule the
title measures its stems by.
"""

from pytest import approx, mark, param

from tidemark.identity.shapes import Shape, tenths


@mark.parametrize(
    "shape, box",
    [
        param(
            Shape.band(
                bottom = 4,
                left   = 1,
                right  = 5,
                top    = 2
            ),
            (1, 2, 5, 4),
            id = "band"
        ),
        param(Shape.disc(radius=4, x=10, y=10), (6, 6, 14, 14), id="disc"),
        param(
            Shape.pill(
                left  = 0,
                right = 20,
                tall  = 4,
                top   = 5
            ),
            (0, 5, 20, 9),
            id = "pill"
        ),
        param(
            Shape.lens(
                left   = 0,
                right  = 30,
                weight = 2,
                y      = 10
            ),
            (0, 9, 30, 11),
            id = "lens"
        ),
        param(
            Shape.ring(
                radius = 4,
                weight = 2,
                x      = 10,
                y      = 10
            ),
            (5, 5, 15, 15),
            id = "ring"
        )
    ]
)
def test_each_outline_fills_the_box_it_is_drawn_to(
    box   : tuple[float, float, float, float],
    shape : Shape
):
    """
    Asserts each outline the marks are drawn from fills the box its own
    measurements set.
    """
    assert shape.bounds == approx(box, abs=1e-6)


def test_a_shape_keeps_the_part_of_it_above_a_line():
    """
    Asserts a shape cut above a line keeps what stands over it.
    """
    assert Shape.band(
        bottom = 10,
        left   = 0,
        right  = 10,
        top    = 0
    ).above(4).bounds == approx((0, 0, 10, 4))


@mark.parametrize(
    "combined, area",
    [
        param(
            Shape.band(
                bottom = 4,
                left   = 0,
                right  = 4,
                top    = 0
            ) & Shape.band(
                bottom = 4,
                left   = 2,
                right  = 6,
                top    = 0
            ),
            8,
            id = "kept-where-both-fill"
        ),
        param(
            Shape.band(
                bottom = 4,
                left   = 0,
                right  = 4,
                top    = 0
            ) | Shape.band(
                bottom = 4,
                left   = 2,
                right  = 6,
                top    = 0
            ),
            24,
            id = "joined"
        ),
        param(
            Shape.band(
                bottom = 4,
                left   = 0,
                right  = 4,
                top    = 0
            ) - Shape.band(
                bottom = 4,
                left   = 2,
                right  = 6,
                top    = 0
            ),
            8,
            id = "cut-out"
        ),
        param(
            Shape.band(
                bottom = 4,
                left   = 0,
                right  = 4,
                top    = 0
            ) & Shape.band(
                bottom = 4,
                left   = 5,
                right  = 6,
                top    = 0
            ),
            0,
            id = "apart"
        )
    ]
)
def test_two_shapes_combine_as_their_operator_says(area: float, combined: Shape):
    """
    Asserts `&` keeps the region two shapes share, `|` joins them, and `-`
    cuts one out of the other.
    """
    assert abs(combined.path.area) == approx(area)


def test_a_shape_measures_its_box_and_finds_its_middle():
    """
    Asserts a shape's width, height, and middle across are its box's.
    """
    shape = Shape.band(
        bottom = 9,
        left   = 2,
        right  = 8,
        top    = 1
    )

    assert (shape.wide, shape.tall, shape.middle) == approx((6, 8, 5))


def test_a_shape_scales_then_moves():
    """
    Asserts a shape scales by its factor both ways, or down the page by its
    own factor where one is given, before it moves.
    """
    assert Shape.band(
        bottom = 2,
        left   = 1,
        right  = 2,
        top    = 1
    ).moved(2, 10, 20).bounds == approx((12, 22, 14, 24))
    assert Shape.band(
        bottom = 2,
        left   = 1,
        right  = 2,
        top    = 1
    ).moved(2, 0, 0, down=3).bounds == approx((2, 3, 4, 6))


def test_a_shape_spans_the_columns_its_ink_fills_most_of():
    """
    Asserts the stems of a shape run from the first column whose ink covers
    the share of its height asked to the end of the last, leaving out a
    column filled only near its foot.
    """
    stems = Shape.band(
        bottom = 10,
        left   = 2,
        right  = 4,
        top    = 0
    ) | Shape.band(
        bottom = 10,
        left   = 6,
        right  = 8,
        top    = 0
    ) | Shape.band(
        bottom = 10,
        left   = 0,
        right  = 10,
        top    = 9
    )

    assert stems.columns(10, 0.5) == approx((2, 8))


@mark.parametrize(
    "value, written",
    [
        param(1.0, "1", id="whole"),
        param(1.25, "1.2", id="half-to-even"),
        param(-0.04, "0", id="negative-zero"),
        param(-3.06, "-3.1", id="negative")
    ]
)
def test_a_number_is_written_to_a_tenth_of_a_unit(value: float, written: str):
    """
    Asserts a mark's numbers carry a tenth of a unit at most, with no
    trailing zero and no negative zero.
    """
    assert tenths(value) == written


@mark.parametrize(
    "shape, height",
    [
        param(
            Shape.band(
                bottom = 4,
                left   = 0,
                right  = 2,
                top    = 0
            ) | Shape.band(
                bottom = 8,
                left   = 0,
                right  = 2,
                top    = 3
            ),
            8,
            id = "overlapping-rows-once"
        ),
        param(
            Shape.band(
                bottom = 2,
                left   = 0,
                right  = 2,
                top    = 0
            ) | Shape.band(
                bottom = 8,
                left   = 0,
                right  = 2,
                top    = 6
            ),
            4,
            id = "a-gap-left-out"
        ),
        param(Shape(), 0, id="nothing")
    ]
)
def test_a_shape_counts_each_row_its_ink_fills_once(height: float, shape: Shape):
    """
    Asserts a shape's filled height counts each row its curves fill once,
    however many cross it, and none where it fills nothing.
    """
    assert shape.filled == height


def test_a_shape_writes_path_data_it_reads_back():
    """
    Asserts a shape written as path data reads back as the same outline,
    each coordinate to a tenth of a unit.
    """
    drawn = Shape.band(
        bottom = 3.3,
        left   = 0.04,
        right  = 10.25,
        top    = -0.04
    )

    assert drawn.d == "M0 0H10.2V3.3H0Z"
    assert Shape.read(drawn.d).bounds == approx((0, 0, 10.2, 3.3))
