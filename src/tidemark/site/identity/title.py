"""
Measures the title `docs/assets/identity/title.svg` draws from what `Marks`
draws into it, by the rule the title places the monogram's stems by, into
the `Title` record, which `docs:render` writes out as the identity page's
list of lengths and for the site's drawing of how the title is built.
"""

from functools import cache, reduce
from operator  import or_
from pydantic  import BaseModel, InstanceOf, PlainSerializer, computed_field
from re        import fullmatch
from typing    import Annotated, Literal, Self
from xml.etree.ElementTree import Element, fromstring

from tidemark.site.identity.marks   import Marks, SVG, Wordmark
from tidemark.site.identity.schemas import Palette
from tidemark.site.identity.shapes  import Shape

# `Units` is a length written to a thousandth of a unit, since curve extents
# differ past it by CPU.
type Units = Annotated[float, PlainSerializer(lambda length: round(length, 3))]


class Extent(BaseModel, extra="forbid", frozen=True):
    """
    The box one or more outlines fill, in the file's own units, measured
    from its left edge and its top.
    """

    x0 : Units
    x1 : Units
    y0 : Units
    y1 : Units

    @classmethod
    def around(cls, outlines: list[Shape]) -> Self:
        """
        Measures the box every one of `outlines` fits inside.
        """
        lefts, tops, rights, bottoms = zip(*(outline.bounds for outline in outlines))
        return cls(
            x0 = min(lefts),
            x1 = max(rights),
            y0 = min(tops),
            y1 = max(bottoms)
        )

    @computed_field
    @property
    def tall(self) -> Units:
        """
        Measures how tall the box stands.
        """
        return self.y1 - self.y0

    @computed_field
    @property
    def wide(self) -> Units:
        """
        Measures how wide the box stands.
        """
        return self.x1 - self.x0


class Glyph(BaseModel, extra="forbid", frozen=True):
    """
    One outline of the name the file draws, the monogram's or a letter's,
    where it has been moved to by the translation the file gives it.
    """

    mark    : bool
    moved   : float
    outline : InstanceOf[Shape]

    @classmethod
    def read(cls, element: Element) -> Self:
        """
        Reads one path element of the file into its outline, moved by the
        one translation the element carries. A transform other than one
        translation raises `ValueError`.
        """
        transform = element.get("transform", "translate(0 0)")
        # Captures the offsets of a path's translation, as in translate(23.0 184.0)
        if not (moved := fullmatch(r"translate\(([-\d.]+) ([-\d.]+)\)", transform)):
            raise ValueError(f"the transform {transform} is not one translation")
        dx, dy = float(moved[1]), float(moved[2])
        return cls(
            mark    = element.get("class") == "m",
            moved   = dx,
            outline = Shape.read(element.get("d")).moved(1, dx, dy)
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
    The title as `docs/assets/identity/title.svg` draws it, measured from
    the file in its own units, where the monogram stands in for the m of the
    face and the letters after it move left to sit past its last stem.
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
    The box the name's outlines fill together, the monogram's halves and the
    letters, leaving out the water beneath them.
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
    def from_svg(cls, svg: str) -> Self:
        """
        Measures the title the SVG text `svg` draws, once per process for
        each text, reading the name's own outlines, the monogram's halves
        and the letters, and leaving out the water the file draws beneath
        them. The monogram's stem span follows the rule `Wordmark` places
        the stems by, which cuts the monogram's box into `Wordmark.bands`
        columns and keeps each whose ink, counting only the rows it fills,
        covers at least `Wordmark.fill` of the box's height, the span
        running from the first such column to the end of the last.
        """
        root   = fromstring(svg)
        glyphs = [
            Glyph.read(element)
            for element in root.iter(f"{{{SVG}}}path")
            if element.get("class") in {"m", "w"}
        ]
        marks   = [glyph.outline for glyph in glyphs if glyph.mark]
        letters = [glyph for glyph in glyphs if not glyph.mark]
        box     = Extent.around(marks)
        middle  = (box.x0 + box.x1) / 2
        extents = [glyph.outline.bounds for glyph in glyphs]
        parts   = [
            "monogram" if glyph.mark else "after" if extent[0] > middle else "before"
            for glyph, extent in zip(glyphs, extents, strict=True)
        ]
        e = max(
            (at for at, part in enumerate(parts) if part == "before"),
            key = lambda at: extents[at][2]
        )
        a = min(
            (at for at, part in enumerate(parts) if part == "after"),
            key = lambda at: extents[at][0]
        )
        width, tall = map(float, root.get("viewBox").split()[2:])
        return cls(
            after    = extents[a][0],
            before   = extents[e][2],
            ink      = Extent.around([glyph.outline for glyph in glyphs]),
            monogram = box,
            nearest  = (e, a),
            parts    = parts,
            shift    = max(g.moved for g in letters) - min(g.moved for g in letters),
            stems    = reduce(or_, marks).columns(Wordmark.bands, Wordmark.fill),
            view     = (width, tall)
        )

    @classmethod
    def measured(cls) -> Self:
        """
        Measures the title as `Marks` draws
        `docs/assets/identity/title.svg`, which is the file `docs:render`
        writes there.
        """
        return cls.from_svg(Marks().file(Marks.title))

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
        palette    = Palette.shipped()
        lit        = {
            name: palette.names[color]
            for name, color in palette.emblems[Marks.title].fills.items()
        }
        lengths = [
            (
                "height", "Monogram height",
                (self.monogram.y0, self.monogram.y1),
                monogram,
                f"The monogram is drawn in {lit['m']} and scaled to the height of the "
                f"face's own m, while the other letters take {lit['w']}."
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
                (0.0, self.ink.x0),
                whole,
                "The word sits this far inside the file's top, left, and right "
                "edges, and the water beneath it as far inside the bottom edge."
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
                says     = "The file's box holds the word, the water beneath its "
                "monogram, and the margin round them.",
                value = f"{self.view[0]:.0f} × {self.view[1]:.0f}"
            )
        ]
