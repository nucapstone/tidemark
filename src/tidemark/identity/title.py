"""
Measures the title `docs/assets/title.svg` draws from the file itself into
the `Title` record, by the rule the script that renders the marks places the
monogram's stems by, which `docs:render` writes out as the identity page's
list of lengths and for the site's drawing of how the title is built.
"""

from functools       import cache
from matplotlib.path import Path as Outline
from numpy           import arange, array, column_stack, meshgrid, zeros
from pathlib         import Path
from pydantic        import BaseModel, PlainSerializer, computed_field
from re              import findall, fullmatch
from typing          import Annotated, Literal, Self
from xml.etree.ElementTree import Element, fromstring

# `Units` is a length written to a thousandth of a unit, since curve extents
# differ past it by CPU.
type Units = Annotated[float, PlainSerializer(lambda length: round(length, 3))]
SVG        = "{http://www.w3.org/2000/svg}"


class Extent(BaseModel, extra="forbid", frozen=True):
    """
    The box one or more outlines fill, in the file's own units, measured
    from its left edge and its top.
    """

    x0 : Units
    x1 : Units
    y0 : Units
    y1 : Units

    @property
    def height(self) -> float:
        """
        Measures how tall the box stands.
        """
        return self.y1 - self.y0

    @classmethod
    def around(cls, outlines: list[Outline]) -> Self:
        """
        Measures the box every one of `outlines` fits inside.
        """
        boxes = array([outline.get_extents().extents for outline in outlines])
        return cls(
            x0 = boxes[:, 0].min(),
            x1 = boxes[:, 2].max(),
            y0 = boxes[:, 1].min(),
            y1 = boxes[:, 3].max()
        )


class Glyph(BaseModel, extra="forbid", frozen=True, arbitrary_types_allowed=True):
    """
    One outline the file draws, the monogram's or a letter's, where it has
    been moved to by the translation the file gives it.
    """

    mark    : bool
    moved   : float
    outline : Outline

    @classmethod
    def read(cls, element: Element) -> Self:
        """
        Reads one path element of the file into its outline, following its
        absolute commands, where `H` and `V` hold one coordinate each and
        every other command holds pairs. A command other than `M`, `L`, `C`,
        `Q`, `H`, `V`, and `Z`, or a transform other than one translation,
        raises `ValueError`.
        """
        transform = element.get("transform", "translate(0 0)")
        # Captures the offsets of a path's translation, as in translate(23.0 184.0)
        if not (moved := fullmatch(r"translate\(([-\d.]+) ([-\d.]+)\)", transform)):
            raise ValueError(f"the transform {transform} is not one translation")
        dx, dy = float(moved[1]), float(moved[2])
        codes  = {
            "C" : Outline.CURVE4,
            "L" : Outline.LINETO,
            "M" : Outline.MOVETO,
            "Q" : Outline.CURVE3
        }
        verts, kinds, at, start = [], [], (0.0, 0.0), (0.0, 0.0)
        for command, argued in findall(r"([A-Za-z])([^A-Za-z]*)", element.get("d")):
            if command not in "CHLMQVZ":
                raise ValueError(f"the path command {command} is not one this reads")
            numbers = [float(number) for number in findall(r"-?[\d.]+", argued)]
            if command == "Z":
                verts.append(start)
                kinds.append(Outline.CLOSEPOLY)
                at = start
                continue
            if command in "HV":
                numbers = [
                    value for one in numbers
                    for value in ((one, at[1]) if command == "H" else (at[0], one))
                ]
            points = list(zip(numbers[::2], numbers[1::2], strict=True))
            kind   = codes.get(command, Outline.LINETO)
            if command == "M":
                start = points[0]
            verts.extend(points)
            kinds.extend(
                [kind] + [Outline.LINETO if kind == Outline.MOVETO else kind] * (len(
                    points
                ) - 1)
            )
            at = points[-1]
        return cls(
            mark    = element.get("class") == "m",
            moved   = dx,
            outline = Outline(array(verts) + [dx, dy], kinds)
        )


class Reading(BaseModel, extra="forbid", frozen=True):
    """
    One length the title is built from, named, beside its value in the
    file's units, a sentence saying what it measures, the two places in
    the file it runs between, across the file for a width and down it for a
    height, and the outlines it is read off, by their place in the file.
    """

    ends     : tuple[Units, Units]
    key      : str
    label    : str
    outlines : list[int]
    says     : str
    value    : str

    @computed_field
    @property
    def length(self) -> Units:
        """
        Measures how far apart the length's ends stand, in the file's units.
        """
        return self.ends[1] - self.ends[0]


class Title(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    The title as `docs/assets/title.svg` draws it, measured from the file
    in its own units, where the monogram stands in for the m of the face and
    the letters after it move left to sit past its last stem.
    """

    after: Units
    """
    Where the first letter after the monogram, the a, begins.
    """

    before: Units
    """
    Where the last letter before the monogram, the e, ends.
    """

    ink: Extent
    """
    The box every outline of the file fills together.
    """

    monogram: Extent
    """
    The box the monogram fills, both of its halves together.
    """

    nearest: tuple[int, int]
    """
    Where the letters nearest the monogram stand among the file's outlines,
    the e before it and the a after it.
    """

    parts: list[Literal["after", "before", "monogram"]]
    """
    Which part of the title each outline of the file draws, in the order the
    file draws them.
    """

    shift: Units
    """
    How far the letters after the monogram move left from where the face
    would set them.
    """

    stems: tuple[Units, Units]
    """
    Where the monogram's stem span starts and ends.
    """

    view: tuple[Units, Units]
    """
    The width and height of the file's own box.
    """

    def drawing(self, part: Literal["after", "before", "monogram"]) -> list[int]:
        """
        Finds where each outline drawing `part` of the title stands among
        the file's outlines.
        """
        return [at for at, drawn in enumerate(self.parts) if drawn == part]

    @classmethod
    @cache
    def from_svg(cls, svg: bytes, *, bands: int, fill: float, scale: int) -> Self:
        """
        Measures the title the SVG text `svg` draws, once per process for
        each text and settings. The monogram's stem span follows the rule
        the marks' renderer places the stems by, which cuts the monogram's
        box into `bands` columns and keeps each whose ink, counting only the
        rows it fills, covers at least `fill` of the box's height, the span
        running from the first such column to the end of the last. Its ink
        is read off a grid of `scale` points per unit.
        """
        root    = fromstring(svg)
        glyphs  = [Glyph.read(element) for element in root.iter(f"{SVG}path")]
        marks   = [glyph.outline for glyph in glyphs if glyph.mark]
        letters = [glyph for glyph in glyphs if not glyph.mark]
        box     = Extent.around(marks)
        xs      = arange(box.x0, box.x1, 1 / scale) + 0.5 / scale
        ys      = arange(box.y0, box.y1, 1 / scale) + 0.5 / scale
        grid    = column_stack([axis.ravel() for axis in meshgrid(xs, ys)])
        inked   = zeros(len(grid), bool)
        for outline in marks:
            inked |= outline.contains_points(grid)
        inked = inked.reshape(len(ys), len(xs))
        step  = (box.x1 - box.x0) / bands
        hits  = [
            band for band in range(bands)
            if (
                inked[
                    :, (xs >= box.x0 + band * step) & (xs < box.x0 + (band + 1) * step)
                ]
                .any(axis=1)
                .sum()
            ) / scale >= fill * box.height
        ]
        middle  = (box.x0 + box.x1) / 2
        extents = [glyph.outline.get_extents() for glyph in glyphs]
        parts   = [
            "monogram" if glyph.mark else "after" if extent.x0 > middle else "before"
            for glyph, extent in zip(glyphs, extents, strict=True)
        ]
        e = max(
            (at for at, part in enumerate(parts) if part == "before"),
            key = lambda at: extents[at].x1
        )
        a = min(
            (at for at, part in enumerate(parts) if part == "after"),
            key = lambda at: extents[at].x0
        )
        width, tall = map(float, root.get("viewBox").split()[2:])
        return cls(
            after    = extents[a].x0,
            before   = extents[e].x1,
            ink      = Extent.around([glyph.outline for glyph in glyphs]),
            monogram = box,
            nearest  = (e, a),
            parts    = parts,
            shift    = max(g.moved for g in letters) - min(g.moved for g in letters),
            stems    = (box.x0 + hits[0] * step, box.x0 + (hits[-1] + 1) * step),
            view     = (width, tall)
        )

    @classmethod
    def measured(
        cls,
        path  : Path  = Path("docs/assets/title.svg"),
        bands : int   = 240,
        fill  : float = 0.5,
        scale : int   = 10
    ) -> Self:
        """
        Measures the title the file at `path` draws, reading the file on
        every call and measuring the text it holds through `from_svg`.
        """
        return cls.from_svg(path.read_bytes(), bands=bands, fill=fill, scale=scale)

    @computed_field
    @property
    def readings(self) -> list[Reading]:
        """
        Names each length the title is built from beside its value, one
        decimal place in the file's units, in the order a reader meets them
        from the monogram out to the file's own box. Each length's value is
        the distance between its ends, except the file's, which states both
        sides of the file's own box.
        """
        start, end = self.stems
        monogram   = self.drawing("monogram")
        whole      = list(range(len(self.parts)))
        lengths    = [
            (
                "height", "Monogram height",
                (self.monogram.y0, self.monogram.y1),
                monogram,
                "The monogram is drawn in Toronto and scaled to the height of the "
                "face's own m, while the other letters take Toronto Haze."
            ),
            (
                "span",
                "Stem span",
                self.stems,
                monogram,
                "The monogram's stems stand across every column whose ink covers at "
                "least half its height."
            ),
            (
                "e", "Past the e",
                (self.before, start),
                sorted([*monogram, self.nearest[0]]),
                "The monogram's stems start where the face sets its own m's, this "
                "far past the e."
            ),
            (
                "a", "Before the a",
                (end, self.after),
                sorted([*monogram, self.nearest[1]]),
                "The letters after the monogram sit this far past its last stem, "
                "as the a sits past the face's own m."
            ),
            (
                "wedge", "Entry wedge",
                (self.monogram.x0, start),
                monogram,
                "The monogram's entry wedge and its left tail reach this far left "
                "of its stems, beneath the e."
            ),
            (
                "shift", "Letters move left",
                (self.after, self.after + self.shift),
                self.drawing("after"),
                "The letters after the monogram move this far left, the width the "
                "face's m spans beyond the monogram's stems."
            ),
            (
                "face", "Face's m span",
                (start, end + self.shift),
                monogram,
                "The face's own m spans its stems and the distance the letters "
                "after it move left together."
            ),
            (
                "margin", "Margin",
                (0.0, min(self.ink.x0, self.ink.y0)),
                whole, "The word sits this far inside the file's left and top edges."
            )
        ]
        return [
            Reading(
                ends     = ends,
                key      = key,
                label    = label,
                outlines = outlines,
                says     = says,
                value    = f"{ends[1] - ends[0]:.1f}"
            )
            for key, label, ends, outlines, says in lengths
        ] + [
            Reading(
                ends     = (0.0, self.view[0]),
                key      = "file",
                label    = "The file",
                outlines = whole,
                says  = "The file's own box holds the word and the margin around it.",
                value = f"{self.view[0]:.0f} × {self.view[1]:.0f}"
            )
        ]
