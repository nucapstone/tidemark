"""
Holds `Shape`, an outline the marks are cut from, combined with another
through Skia's path operations and written as the path data an SVG
file holds, which `tidemark.identity.marks` draws every mark with and
`tidemark.identity.title` measures the title by.
"""

from dataclasses               import dataclass, field
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.svgLib.path     import parse_path
from pathops import Path, PathOp, op
from typing  import Self

# `KAPPA` sets the handles of the cubic that bends a quarter circle, at
# 4(√2 − 1)/3 of its radius. `REACH` stands past every edge a mark draws, so
# a band cut to it spans the whole drawing.
KAPPA = 0.5522847498
REACH = 1e5


@dataclass(eq=False, frozen=True)
class Shape:
    """
    The region a run of closed curves fills, where `&` keeps what two shapes
    share, `|` joins them, and `-` cuts one out of the other.
    """

    path: Path = field(default_factory=Path)

    def __and__(self, other: Shape) -> Shape:
        """
        Keeps the region both shapes fill.
        """
        return Shape(op(self.path, other.path, PathOp.INTERSECTION))

    def __or__(self, other: Shape) -> Shape:
        """
        Joins the regions the two shapes fill.
        """
        return Shape(op(self.path, other.path, PathOp.UNION))

    def __sub__(self, other: Shape) -> Shape:
        """
        Cuts the region `other` fills out of this one.
        """
        return Shape(op(self.path, other.path, PathOp.DIFFERENCE))

    @property
    def bounds(self) -> tuple[float, float, float, float]:
        """
        Measures the box the shape fills, as its left, top, right, and
        bottom.
        """
        return self.path.bounds

    @property
    def d(self) -> str:
        """
        Writes the shape as SVG path data, each coordinate to a tenth of a
        unit with no trailing zero and no negative zero.
        """
        pen = SVGPathPen(None, ntos=tenths)
        self.path.draw(pen)
        return pen.getCommands()

    @property
    def filled(self) -> float:
        """
        Measures how far down the page the shape's ink runs, counting each
        row it fills once however many of its curves cross that row, and
        nothing where it fills no row at all.
        """
        spans = sorted(contour.bounds[1::2] for contour in self.path.contours)
        held  = 0.0
        reach = None
        for top, bottom in spans:
            if reach is None or top > reach[1]:
                held += 0.0 if reach is None else reach[1] - reach[0]
                reach = [top, bottom]
            else:
                reach[1] = max(reach[1], bottom)
        return held + (0.0 if reach is None else reach[1] - reach[0])

    @property
    def middle(self) -> float:
        """
        Finds the middle of the shape's box across the page.
        """
        return (self.bounds[0] + self.bounds[2]) / 2

    @property
    def tall(self) -> float:
        """
        Measures how far the shape's box runs down the page.
        """
        return self.bounds[3] - self.bounds[1]

    @property
    def wide(self) -> float:
        """
        Measures how far the shape's box runs across the page.
        """
        return self.bounds[2] - self.bounds[0]

    def above(self, y: float) -> Self:
        """
        Keeps the part of the shape standing above the line at `y`.
        """
        return self & self.band(
            bottom = y,
            left   = -REACH,
            right  = REACH,
            top    = -REACH
        )

    @classmethod
    def band(cls, *, bottom: float, left: float, right: float, top: float) -> Self:
        """
        Draws the rectangle between the four edges.
        """
        path = Path()
        pen  = path.getPen()
        pen.moveTo((left, top))
        pen.lineTo((right, top))
        pen.lineTo((right, bottom))
        pen.lineTo((left, bottom))
        pen.closePath()
        return cls(path)

    def columns(self, bands: int, fill: float) -> tuple[float, float]:
        """
        Finds the span of the shape's stems by cutting its box into `bands`
        columns and keeping each column whose ink, counting only the rows it
        fills, covers at least `fill` of the box's height, the span running
        from the first such column to the end of the last.
        """
        left, top, right, bottom = self.bounds
        step = (right - left) / bands
        kept = [
            band
            for band in range(bands)
            if (
                self
                & self.band(
                    bottom = bottom + 1,
                    left   = left + band * step,
                    right  = left + (band + 1) * step,
                    top    = top - 1
                )
            ).filled
            >= fill * (bottom - top)
        ]
        return left + kept[0] * step, left + (kept[-1] + 1) * step

    @classmethod
    def disc(cls, *, radius: float, x: float, y: float) -> Self:
        """
        Draws the circle `radius` round the point at `x` and `y`, four
        cubics each bending a quarter of it.
        """
        path   = Path()
        pen    = path.getPen()
        handle = KAPPA * radius
        pen.moveTo((x + radius, y))
        pen.curveTo((x + radius, y + handle), (x + handle, y + radius), (x, y + radius))
        pen.curveTo((x - handle, y + radius), (x - radius, y + handle), (x - radius, y))
        pen.curveTo((x - radius, y - handle), (x - handle, y - radius), (x, y - radius))
        pen.curveTo((x + handle, y - radius), (x + radius, y - handle), (x + radius, y))
        pen.closePath()
        return cls(path)

    @classmethod
    def lens(cls, *, left: float, right: float, weight: float, y: float) -> Self:
        """
        Draws a line at `y` from `left` to `right` as a spindle `weight`
        thick at its middle and thinning to a point at either end.
        """
        path   = Path()
        pen    = path.getPen()
        middle = (left + right) / 2
        half   = middle - left
        top    = y - weight / 2
        bottom = y + weight / 2
        pen.moveTo((left, y))
        pen.curveTo((left + half / 2, top), (middle - half / 4, top), (middle, top))
        pen.curveTo((middle + half / 4, top), (right - half / 2, top), (right, y))
        pen.curveTo(
            (right - half / 2, bottom),
            (middle + half / 4, bottom),
            (middle, bottom)
        )
        pen.curveTo((middle - half / 4, bottom), (left + half / 2, bottom), (left, y))
        pen.closePath()
        return cls(path)

    def moved(
        self,
        scale : float,
        x     : float,
        y     : float,
        down  : float | None = None
    ) -> Self:
        """
        Scales the shape by `scale` across and by `down` down the page, by
        `scale` both ways where `down` is left out, then moves it by `x`
        and `y`.
        """
        return type(self)(
            self.path.transform(scale, 0, 0, scale if down is None else down, x, y)
        )

    @classmethod
    def pill(cls, *, left: float, right: float, tall: float, top: float) -> Self:
        """
        Draws a bar from `left` to `right`, `tall` high from `top`, its ends
        rounded to half its height, or to half its length where the bar is
        shorter than it is tall.
        """
        radius = min(tall, right - left) / 2
        handle = KAPPA * radius
        bottom = top + tall
        path   = Path()
        pen    = path.getPen()
        pen.moveTo((left + radius, top))
        pen.lineTo((right - radius, top))
        pen.curveTo(
            (right - radius + handle, top),
            (right, top + radius - handle),
            (right, top + radius)
        )
        pen.lineTo((right, bottom - radius))
        pen.curveTo(
            (right, bottom - radius + handle),
            (right - radius + handle, bottom),
            (right - radius, bottom)
        )
        pen.lineTo((left + radius, bottom))
        pen.curveTo(
            (left + radius - handle, bottom),
            (left, bottom - radius + handle),
            (left, bottom - radius)
        )
        pen.lineTo((left, top + radius))
        pen.curveTo(
            (left, top + radius - handle),
            (left + radius - handle, top),
            (left + radius, top)
        )
        pen.closePath()
        return cls(path)

    @classmethod
    def read(cls, d: str) -> Self:
        """
        Reads the outline the SVG path data `d` draws.
        """
        path = Path()
        parse_path(d, path.getPen())
        return cls(path)

    @classmethod
    def ring(cls, *, radius: float, weight: float, x: float, y: float) -> Self:
        """
        Draws the ring `weight` wide whose middle runs `radius` round the
        point at `x` and `y`.
        """
        return cls.disc(radius=radius + weight / 2, x=x, y=y) - cls.disc(
            radius = radius - weight / 2,
            x      = x,
            y      = y
        )


def tenths(value: float) -> str:
    """
    Writes `value` to a tenth of a unit, with no trailing zero and no
    negative zero, as every number a mark's file carries is written.
    """
    return f"{round(value, 1) + 0.0:.1f}".removesuffix(".0")
