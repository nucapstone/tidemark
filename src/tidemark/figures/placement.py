"""
Holds `Place`, one place a label may stand beside the point it names, and
`Placement`, the labels written on one chart, which sets each label at the
first place around the point it names that stays inside the axes, clear of
the key, every mark, and every label already written, and nearer that point
than any other, drawing a leader back to the point where no such place is
free, as the network map labels its gauges.
"""

from collections.abc import Sequence
from dataclasses     import dataclass
from math            import sqrt
from matplotlib.axes import Axes
from matplotlib.collections import PathCollection
from matplotlib.text        import Annotation
from matplotlib.transforms  import Bbox
from numpy    import concatenate, hypot, inf, ndarray
from pydantic import BaseModel
from typing   import Literal, Self


class Place(BaseModel, extra="forbid", frozen=True):
    """
    One place a label may stand beside its point, as its `offset` in
    multiples of the label's own font size beside the `horizontal` and
    `vertical` alignment that sets the label's corner or edge at that
    offset.
    """

    horizontal : Literal["center", "left", "right"]
    offset     : tuple[float, float]
    vertical   : Literal["bottom", "top"]

    def write(
        self,
        at     : tuple[float, float],
        axes   : Axes,
        text   : str,
        leader : dict[str, object] | None = None
    ) -> Annotation:
        """
        Writes `text` at this place beside the point `at`, in the data
        coordinates of `axes`, with `leader` drawn from the label to the
        point where one is given.

        Returns:
            The label written.
        """
        return axes.annotate(
            text,
            at,
            arrowprops = leader,
            ha         = self.horizontal,
            in_layout  = False,
            textcoords = "offset fontsize",
            va         = self.vertical,
            xytext     = self.offset
        )


@dataclass(frozen=True, kw_only=True)
class Placement:
    """
    The labels written on `axes`, with the box of the axes on the figure in
    `frame`, the position on the figure of each point a label may name in
    `stands`, and the box of everything a label stays clear of in `taken`,
    meaning the key, every mark, and every label already written, all in
    pixels, beside the `leader` a label set nearer another point draws, as
    `annotate` reads it in `arrowprops`.
    """

    axes   : Axes
    frame  : Bbox
    leader : dict[str, object]
    stands : ndarray
    taken  : list[Bbox]

    @property
    def places(self) -> list[Place]:
        """
        Lists the places a label tries around its point, six beside it and
        then six further out.
        """
        return [
            Place(
                horizontal = {-1: "right", 0: "center", 1: "left"}[across],
                offset     = (distance * across, distance * up),
                vertical   = "bottom" if up > 0 else "top"
            )
            for distance in (0.5, 1.5)
            for across, up in (
                (1, 0.4),
                (1, -0.4),
                (-1, 0.4),
                (-1, -0.4),
                (0, 1),
                (0, -1)
            )
        ]

    @classmethod
    def around(
        cls,
        axes   : Axes,
        leader : dict[str, object],
        marks  : Sequence[PathCollection]
    ) -> Self:
        """
        Lays the figure out, then takes the box of the axes' key and of
        each mark in `marks`, whose positions are the points a label names,
        and keeps `leader` for a label set nearer another point. A mark `s`
        square points in size is sqrt(s) points wide, and a point spans dpi
        / 72 pixels.
        """
        figure = axes.get_figure()
        figure.draw_without_rendering()

        return cls(
            axes   = axes,
            frame  = axes.get_window_extent(),
            leader = leader,
            stands = concatenate(
                [axes.transData.transform(mark.get_offsets()) for mark in marks]
            ),
            taken = [axes.get_legend().get_window_extent()] + [
                Bbox.from_extents(x, y, x, y).padded(reach)
                for mark in marks
                for reach in [sqrt(mark.get_sizes()[0]) * figure.dpi / 144]
                for x, y in axes.transData.transform(mark.get_offsets())
            ]
        )

    def clear(self, box: Bbox) -> bool:
        """
        Tells whether `box` stays inside the axes and overlaps nothing
        taken.
        """
        return self.frame.count_contains(box.corners()) == 4 and not any(
            box.overlaps(other) for other in self.taken
        )

    def margin(self, box: Bbox, own: ndarray) -> float:
        """
        Measures how much farther the center of `box` lies from the nearest
        other point a label may name than from `own`, the position on the
        figure of the point its label names, in pixels, which is negative
        where another point lies nearer.
        """
        center = box.get_points().mean(axis=0)
        others = self.stands[(self.stands != own).any(axis=1)]

        return min(hypot(*(others - center).T), default=inf) - hypot(*own - center)

    def place(self, at: tuple[float, float], text: str) -> Annotation:
        """
        Writes `text` beside the point `at`, in the axes' data coordinates,
        and takes the box it wrote.

        The label stands at the first clear place whose `margin` is zero
        or more, and failing that at the clear place whose `margin` is
        greatest, with a leader back to the point. Where no place is clear,
        it stands above and to the right of the point.

        Returns:
            The label written.
        """
        own = self.axes.transData.transform(at)

        # Matplotlib moves no label clear of another, so each place is tried in turn.
        tried = [place.write(at, self.axes, text) for place in self.places]
        # Each box grows dpi / 72 pixels, a point, per side, so labels stand two apart.
        boxes = [
            label.get_window_extent().padded(self.axes.get_figure().dpi / 72)
            for label in tried
        ]
        margins = [self.margin(box, own) for box in boxes]
        free    = [index for index, box in enumerate(boxes) if self.clear(box)]
        kept    = next(
            (index for index in free if margins[index] >= 0),
            max(free, default=0, key=margins.__getitem__)
        )

        for label in tried:
            label.remove()
        self.taken.append(boxes[kept])

        return self.places[kept].write(
            at,
            self.axes,
            text,
            leader = self.leader if margins[kept] < 0 else None
        )
